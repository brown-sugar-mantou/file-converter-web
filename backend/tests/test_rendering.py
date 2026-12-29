"""頁面轉圖片在獨立行程執行：不拖累網站，卡住或當掉也只影響那一份檔案。"""
import io
import os
import threading
import time

import pymupdf
import pytest
from conftest import convert, fetch_result, make_pdf
from PIL import Image

from app.errors import ConversionError
from app.services import isolated


def make_line_drawing(lines):
    """像工程圖一樣線條極多的頁面，5000 條約需 1.5 秒才能轉成圖片"""
    doc = pymupdf.open()
    shape = doc.new_page().new_shape()
    for i in range(lines):
        shape.draw_line((i * 37 % 595, i * 91 % 842), (i * 53 % 595, i * 17 % 842))
    shape.finish(width=0.05)
    shape.commit()
    return doc.tobytes(deflate=True)


RENDERING_JOBS = [
    ("compress_pdf", {"keep_text": "false", "compress_preset": "medium"}),
    ("pdf_to_jpg", {}),
]


@pytest.mark.parametrize("mode, options", RENDERING_JOBS)
def test_complex_page_does_not_freeze_the_site(client, mode, options):
    assert longest_freeze_during(client, make_line_drawing(5000), mode, options) < 0.5


def test_grayscale_photos_do_not_freeze_the_site(client):
    photo = io.BytesIO()
    Image.effect_noise((6000, 4500), 80).convert("RGB").save(photo, "JPEG", quality=50)
    doc = pymupdf.open()
    doc.new_page().insert_image(pymupdf.Rect(50, 50, 450, 350), stream=photo.getvalue())
    options = {"keep_color": "false", "compress_preset": "medium"}
    assert longest_freeze_during(client, doc.tobytes(), "compress_pdf", options) < 0.5


def longest_freeze_during(client, pdf, mode, options):
    longest_freeze = 0
    done = threading.Event()

    def watch():
        nonlocal longest_freeze
        last = time.monotonic()
        while not done.is_set():
            time.sleep(0.01)
            now = time.monotonic()
            longest_freeze = max(longest_freeze, now - last)
            last = now

    watcher = threading.Thread(target=watch)
    watcher.start()
    try:
        res = convert(client, mode, [("a.pdf", pdf)], **options)
    finally:
        done.set()
        watcher.join()
    fetch_result(client, res)
    return longest_freeze


@pytest.mark.parametrize("mode, options", RENDERING_JOBS)
def test_page_that_takes_too_long_is_stopped_with_an_explanation(client, monkeypatch, mode, options):
    monkeypatch.setattr(isolated, "STALL_SECONDS", 3)
    started = time.monotonic()
    res = convert(client, mode, [("a.pdf", make_line_drawing(40000))], **options)
    assert res.status_code == 400
    assert "太複雜" in res.json()["detail"]
    assert time.monotonic() - started < 10

    # 停掉之後，下一份檔案要能正常處理
    monkeypatch.undo()
    fetch_result(client, convert(client, mode, [("b.pdf", make_pdf())], **options))


def test_time_limit_is_per_page_not_for_the_whole_file(client, monkeypatch):
    monkeypatch.setattr(isolated, "STALL_SECONDS", 3)
    doc = pymupdf.open("pdf", make_line_drawing(5000))
    for _ in range(3):
        doc.fullcopy_page(0)
    started = time.monotonic()
    fetch_result(client, convert(client, "pdf_to_jpg", [("a.pdf", doc.tobytes())]))
    assert time.monotonic() - started > 3


def test_crashed_process_is_reported_instead_of_hanging():
    with pytest.raises(ConversionError, match="中斷"):
        isolated.run_isolated(os._exit, 1)


def test_errors_keep_their_original_message():
    with pytest.raises(ValueError, match="invalid literal"):
        isolated.run_isolated(int, "abc")
