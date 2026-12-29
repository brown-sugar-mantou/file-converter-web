"""任意檔案讀取與跨任務下載的回歸測試。"""
import pytest
from conftest import convert, make_pdf


@pytest.mark.parametrize("path", [
    "//etc/passwd",
    "/%2e%2e/app/main.py",
    "/..%2frequirements.txt",
    "/%00",
])
def test_static_route_never_serves_files_outside_static_dir(client, path):
    res = client.get("http://testserver" + path)
    assert res.status_code in (200, 404)
    assert "root:" not in res.text
    assert "import os" not in res.text
    assert "pymupdf" not in res.text


@pytest.mark.parametrize("task_id", ["%2e", "%2e%2e", "not-a-task-id"])
def test_download_rejects_task_ids_that_are_not_generated_ids(client, task_id):
    done = convert(client, "merge_pdf", [("a.pdf", make_pdf()), ("b.pdf", make_pdf())])
    name = done.json()["filename"]
    res = client.get(f"http://testserver/api/download/{task_id}", params={"filename": name})
    assert res.status_code == 404


def test_uploaded_originals_are_deleted_once_conversion_finishes(client, tasks_dir):
    done = convert(client, "merge_pdf", [("a.pdf", make_pdf()), ("b.pdf", make_pdf())])
    task = tasks_dir / done.json()["task_id"]
    assert task.is_dir()
    assert [p.name for p in task.rglob("*.pdf")] == [done.json()["filename"]]


def test_errors_do_not_reveal_server_paths(client, tasks_dir):
    res = convert(client, "merge_pdf", [("bad.pdf", b"junk"), ("b.pdf", make_pdf())])
    assert res.status_code == 400
    assert "bad.pdf" in res.json()["detail"]
    assert str(tasks_dir) not in res.text
