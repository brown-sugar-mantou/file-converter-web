import asyncio
import io

import pymupdf
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import main


@pytest.fixture
def tasks_dir(tmp_path, monkeypatch):
    path = tmp_path / "tasks"
    path.mkdir()
    monkeypatch.setattr(main, "BASE_UPLOAD_DIR", str(path))
    # asyncio.Lock 會綁定第一次競爭時的 event loop，每個測試換一把新的
    monkeypatch.setattr(main, "_job_lock", asyncio.Lock())
    return path


@pytest.fixture
def client(tasks_dir):
    return TestClient(main.app, raise_server_exceptions=False)


def make_pdf(pages=1, text="hello", password=None):
    doc = pymupdf.open()
    for i in range(pages):
        page = doc.new_page()
        page.insert_text((72, 100), f"{text} {i + 1}", fontsize=20)
    options = {}
    if password:
        options = {
            "encryption": pymupdf.PDF_ENCRYPT_AES_256,
            "user_pw": password,
            "owner_pw": password,
        }
    data = doc.tobytes(**options)
    doc.close()
    return data


def make_image(color, fmt="JPEG"):
    buf = io.BytesIO()
    Image.new("RGB", (200, 200), color).save(buf, format=fmt)
    return buf.getvalue()


def convert(client, mode, files, **data):
    return client.post(
        "/api/convert",
        data={"mode": mode, **data},
        files=[("files", (name, content)) for name, content in files],
    )


def fetch_result(client, response):
    assert response.status_code == 200, response.text
    result = client.get(response.json()["download_url"])
    assert result.status_code == 200, result.text
    return result.content
