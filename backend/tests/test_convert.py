"""轉檔結果正確性的回歸測試。"""
import io
import zipfile

import pymupdf
import pytest
from conftest import convert, fetch_result, make_image, make_pdf


def test_files_with_the_same_name_do_not_overwrite_each_other(client):
    res = convert(client, "jpg_to_pdf", [
        ("image.jpg", make_image("red")),
        ("image.jpg", make_image("blue")),
    ])
    doc = pymupdf.open("pdf", fetch_result(client, res))
    red, blue = (page.get_pixmap().pixel(20, 20) for page in doc)
    assert red[0] > 200 and red[2] < 50
    assert blue[2] > 200 and blue[0] < 50


def test_same_stem_with_different_extension_yields_separate_outputs(client):
    res = convert(client, "compress_images", [
        ("image.jpg", make_image("red")),
        ("image.png", make_image("green", "PNG")),
    ])
    names = zipfile.ZipFile(io.BytesIO(fetch_result(client, res))).namelist()
    assert len(names) == 2
    assert len(set(names)) == 2


@pytest.mark.parametrize("name", ["a&b #1.pdf", "100%+折扣.pdf", "..", ".pdf", "會議紀錄" * 40 + ".pdf"])
def test_result_is_downloadable_whatever_the_upload_is_called(client, name):
    res = convert(client, "organize_pdf", [(name, make_pdf())], page_ops='[{"page":1,"rotate":90}]')
    doc = pymupdf.open("pdf", fetch_result(client, res))
    assert doc[0].rotation == 90


def test_merging_a_password_protected_pdf_is_reported_instead_of_dropped(client):
    res = convert(client, "merge_pdf", [
        ("open.pdf", make_pdf()),
        ("locked.pdf", make_pdf(password="pw")),
    ])
    assert res.status_code == 400
    assert "locked.pdf" in res.json()["detail"]
    assert "密碼" in res.json()["detail"]


@pytest.mark.parametrize("mode", ["split_pdf", "organize_pdf", "compress_pdf", "pdf_to_jpg", "pdf_to_word"])
def test_password_protected_pdf_gets_a_clear_message(client, mode):
    res = convert(client, mode, [("locked.pdf", make_pdf(password="pw"))],
                  page_ops='[{"page":1,"rotate":0}]')
    assert res.status_code == 400
    assert "密碼" in res.json()["detail"]


def test_split_with_zero_chunk_size_is_a_client_error(client):
    res = convert(client, "split_pdf", [("a.pdf", make_pdf(3))], split_mode="fixed_count", chunk_size=0)
    assert res.status_code == 400
    assert "range()" not in res.text


@pytest.mark.parametrize("preset", ["auto", "extreme", "strong", "medium"])
def test_compressed_pdf_is_never_larger_than_the_original(client, preset):
    original = make_pdf(3)
    res = convert(client, "compress_pdf", [("a.pdf", original)], compress_preset=preset)
    result = fetch_result(client, res)
    assert len(result) <= len(original)
    assert len(pymupdf.open("pdf", result)) == 3


def test_every_file_is_encrypted_when_several_are_uploaded(client):
    res = convert(client, "security_pdf", [("a.pdf", make_pdf()), ("b.pdf", make_pdf())],
                  security_action="encrypt", pdf_password="pw")
    archive = zipfile.ZipFile(io.BytesIO(fetch_result(client, res)))
    assert len(archive.namelist()) == 2
    for name in archive.namelist():
        assert pymupdf.open("pdf", archive.read(name)).needs_pass


def test_unlock_removes_the_password(client):
    res = convert(client, "security_pdf", [("a.pdf", make_pdf(password="pw"))],
                  security_action="unlock", pdf_password="pw")
    assert not pymupdf.open("pdf", fetch_result(client, res)).needs_pass


def test_unlock_with_wrong_password_is_rejected(client):
    res = convert(client, "security_pdf", [("a.pdf", make_pdf(password="pw"))],
                  security_action="unlock", pdf_password="nope")
    assert res.status_code == 400
    assert "密碼錯誤" in res.json()["detail"]
