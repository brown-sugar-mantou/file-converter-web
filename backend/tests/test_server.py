"""伺服器穩定性：阻塞、排隊、上限、清理、快取。"""
import asyncio
import os
import re
import stat
import time

import httpx
from conftest import convert, make_pdf
from fastapi.testclient import TestClient

from app import main
from app.services import office_engine


def _async_client():
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://testserver")


def _merge_request(client):
    files = [("files", ("a.pdf", make_pdf())), ("files", ("b.pdf", make_pdf()))]
    return client.post("/api/convert", data={"mode": "merge_pdf"}, files=files)


def test_site_stays_responsive_while_a_conversion_runs(tasks_dir, monkeypatch):
    def slow_merge(paths, output):
        time.sleep(1.0)
        with open(output, "wb") as f:
            f.write(b"done")
        return len(paths)

    monkeypatch.setattr(main, "merge_pdfs", slow_merge)

    async def scenario():
        async with _async_client() as client:
            job = asyncio.create_task(_merge_request(client))
            await asyncio.sleep(0.2)
            started = time.perf_counter()
            await client.get("/")
            waited = time.perf_counter() - started
            return waited, job.done(), await job

    waited, finished_first, result = asyncio.run(scenario())
    assert result.status_code == 200
    assert not finished_first
    assert waited < 0.5


def test_conversions_never_overlap_because_pymupdf_is_not_thread_safe(tasks_dir, monkeypatch):
    running, peak = 0, 0

    def tracked_merge(paths, output):
        nonlocal running, peak
        running += 1
        peak = max(peak, running)
        time.sleep(0.1)
        running -= 1
        with open(output, "wb") as f:
            f.write(b"done")
        return len(paths)

    monkeypatch.setattr(main, "merge_pdfs", tracked_merge)

    async def scenario():
        async with _async_client() as client:
            return await asyncio.gather(*(_merge_request(client) for _ in range(4)))

    results = asyncio.run(scenario())
    assert [r.status_code for r in results] == [200] * 4
    assert peak == 1


def test_oversized_upload_is_rejected(client, tasks_dir, monkeypatch):
    monkeypatch.setattr(main, "MAX_UPLOAD_BYTES", 1024)
    res = convert(client, "merge_pdf", [("a.pdf", b"x" * 5000)])
    assert res.status_code == 413
    assert "上限" in res.json()["detail"]
    assert list(tasks_dir.iterdir()) == []


def test_expired_tasks_are_removed_without_any_traffic(tasks_dir, monkeypatch):
    monkeypatch.setattr(main, "CLEANUP_INTERVAL_SECONDS", 0.05)
    expired, fresh = tasks_dir / "expired", tasks_dir / "fresh"
    expired.mkdir()
    fresh.mkdir()
    long_ago = time.time() - 3600
    os.utime(expired, (long_ago, long_ago))

    with TestClient(main.app):
        time.sleep(0.4)
    assert not expired.exists()
    assert fresh.exists()


def test_hashed_assets_are_cached_and_the_page_is_revalidated(client):
    page = client.get("/")
    assert page.headers["cache-control"] == "no-cache"
    asset = re.search(r'/assets/[^"]+\.js', page.text).group(0)
    assert "immutable" in client.get(asset).headers["cache-control"]


def test_stuck_libreoffice_is_killed(client, tmp_path, monkeypatch):
    marker = tmp_path / "still-running"
    fake = tmp_path / "bin" / "libreoffice"
    fake.parent.mkdir()
    # 模擬 soffice：外層 script 再開子行程，逾時必須整組一起結束
    fake.write_text(f"#!/bin/sh\n(sleep 2; touch '{marker}') &\nwait\n")
    fake.chmod(fake.stat().st_mode | stat.S_IEXEC)
    monkeypatch.setenv("PATH", f"{fake.parent}{os.pathsep}{os.environ['PATH']}")
    monkeypatch.setattr(office_engine, "LIBREOFFICE_TIMEOUT_SECONDS", 0.5)

    started = time.perf_counter()
    res = convert(client, "word_to_pdf", [("a.docx", b"whatever")])
    assert time.perf_counter() - started < 1.5
    assert res.status_code == 400
    assert "逾時" in res.json()["detail"]
    time.sleep(2)
    assert not marker.exists()


def test_each_tool_url_serves_its_own_page(client, tmp_path, monkeypatch):
    for name in ("index.html", "merge-pdf.html", "robots.txt"):
        (tmp_path / name).write_text(name)
    (tmp_path.parent / "secret.html").write_text("secret")
    monkeypatch.setattr(main, "STATIC_DIR", str(tmp_path))

    assert client.get("/merge-pdf").text == "merge-pdf.html"
    assert client.get("/merge-pdf").headers["content-type"].startswith("text/html")
    assert client.get("/merge-pdf/").text == "merge-pdf.html"
    assert client.get("/robots.txt").headers["content-type"].startswith("text/plain")
    assert client.get("/").text == "index.html"
    assert client.get("/unknown").text == "index.html"
    assert client.get("/%2e%2e/secret").text == "index.html"
