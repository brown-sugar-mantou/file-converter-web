"""PDF 壓縮：保留可選取的文字，只重壓圖片。"""
import io
import os

import pymupdf
import pytest
from conftest import convert, fetch_result
from PIL import Image, ImageChops, ImageDraw, ImageStat

from app.services.isolated import run_isolated
from app.services.pdf_compress import compress_pdf

TEXT = "Searchable text 1234"
PHOTO_RECT = pymupdf.Rect(72, 200, 360, 416)  # 4 x 3 吋
BACKGROUND = (0.8, 0.9, 1.0)


def make_photo(size=(2400, 1800)):
    """有漸層、色塊與雜訊的照片，壓縮行為接近真實相片"""
    small = (size[0] // 16, size[1] // 16)
    channels = [Image.linear_gradient("L").resize(size),
                Image.radial_gradient("L").resize(size),
                Image.effect_noise(small, 60).resize(size)]
    photo = Image.merge("RGB", channels)
    ImageDraw.Draw(photo).rectangle((100, 100, size[0] // 3, size[1] // 3), fill="red")
    return photo


def encode(image, fmt, **options):
    buf = io.BytesIO()
    image.save(buf, format=fmt, **options)
    return buf.getvalue()


def make_report(image_bytes, pages=2):
    doc = pymupdf.open()
    for _ in range(pages):
        page = doc.new_page()
        page.draw_rect(page.rect, fill=BACKGROUND, color=None)
        page.insert_text((72, 100), TEXT, fontsize=18, color=(0.8, 0, 0))
        page.insert_image(PHOTO_RECT, stream=image_bytes)
        page.insert_link({"kind": pymupdf.LINK_URI, "from": pymupdf.Rect(72, 80, 200, 105), "uri": "https://example.com"})
    data = doc.tobytes()
    doc.close()
    return data


@pytest.fixture(scope="module")
def report():
    return make_report(encode(make_photo(), "JPEG", quality=95))


def compress(client, pdf, **options):
    res = convert(client, "compress_pdf", [("a.pdf", pdf)], **options)
    data = fetch_result(client, res)
    return pymupdf.open("pdf", data), data, res.json()


def render(page):
    pix = page.get_pixmap(dpi=50)
    return Image.frombytes("RGB", (pix.width, pix.height), pix.samples)


def visual_difference(before, after):
    return sum(ImageStat.Stat(ImageChops.difference(render(before), render(after))).mean) / 3


@pytest.mark.parametrize("preset", ["auto", "extreme", "strong", "medium"])
def test_text_and_links_survive_while_photos_shrink(client, report, preset):
    doc, data, _ = compress(client, report, compress_preset=preset)
    assert len(data) < len(report) * 0.3
    for page in doc:
        assert page.search_for(TEXT)
        assert page.get_links()[0]["uri"] == "https://example.com"


def test_photos_are_scaled_to_the_requested_dpi_at_their_printed_size(client, report):
    doc, _, _ = compress(client, report, compress_preset="custom", dpi=80, quality=50)
    _, _, width, height, *_ = doc[0].get_images(full=True)[0]
    assert (width, height) == (4 * 80, 3 * 80)


def _with_color_key(pdf):
    """把純紅色設為透明色 (color key mask)"""
    doc = pymupdf.open("pdf", pdf)
    for page in doc:
        doc.xref_set_key(page.get_images(full=True)[0][0], "Mask", "[250 255 0 5 0 5]")
    return doc.tobytes()


def _transparent(photo):
    photo = photo.convert("RGBA")
    photo.putalpha(Image.linear_gradient("L").resize(photo.size))
    return photo


@pytest.mark.parametrize("kind, build", [
    ("一般照片", lambda p: make_report(encode(p, "JPEG", quality=95))),
    ("CMYK 印刷圖", lambda p: make_report(encode(p.convert("CMYK"), "JPEG", quality=95))),
    ("灰階", lambda p: make_report(encode(p.convert("L"), "PNG"))),
    ("調色盤", lambda p: make_report(encode(p.convert("P"), "PNG"))),
    ("半透明", lambda p: make_report(encode(_transparent(p), "PNG"))),
    ("指定透明色", lambda p: _with_color_key(make_report(encode(p, "PNG")))),
    ("黑白掃描", lambda p: make_report(encode(p.convert("1"), "PNG"))),
])
def test_every_kind_of_image_still_looks_the_same(client, kind, build):
    original = build(make_photo((1200, 900)))
    doc, _, _ = compress(client, original, compress_preset="medium")
    assert visual_difference(pymupdf.open("pdf", original)[0], doc[0]) < 3, kind


def test_grayscale_option_removes_all_color_but_keeps_text(client, report):
    doc, data, _ = compress(client, report, compress_preset="medium", keep_color="false")
    red, green, blue = render(doc[0]).split()
    assert max(ImageChops.difference(red, green).getextrema()[1], ImageChops.difference(red, blue).getextrema()[1]) <= 3
    assert doc[0].search_for(TEXT)
    assert len(data) < len(report) * 0.3


def test_auto_uses_the_best_quality_that_fits_the_target(client):
    doc = pymupdf.open()
    for _ in range(4):
        page = doc.new_page()
        page.insert_image(page.rect, stream=encode(make_photo((1240, 1754)), "JPEG", quality=95))
    pdf = doc.tobytes()
    _, roomy, roomy_info = compress(client, pdf, compress_preset="auto", target_mb=5)
    tight_mb = len(roomy) * 0.6 / 1024 / 1024
    assert tight_mb > 0.1  # 0.1 MB 是目標的下限，樣本太小就測不出差別

    _, tight, tight_info = compress(client, pdf, compress_preset="auto", target_mb=tight_mb)
    assert len(tight) <= tight_mb * 1024 * 1024
    assert roomy_info["target_missed"] is False
    assert tight_info["target_missed"] is False


def test_missing_the_target_is_reported(client):
    # 大量向量線條無法靠壓縮圖片變小
    doc = pymupdf.open()
    page = doc.new_page()
    shape = page.new_shape()
    for i in range(20000):
        shape.draw_line((i * 37 % 595, i * 91 % 842), (i * 53 % 595, i * 17 % 842))
    shape.finish(width=0.1)
    shape.commit()
    pdf = doc.tobytes(deflate=True)
    assert len(pdf) > 0.1 * 1024 * 1024
    _, _, info = compress(client, pdf, compress_preset="auto", target_mb=0.1)
    assert info["target_missed"] is True


def test_pages_become_pictures_when_keeping_text_is_turned_off(client, report):
    doc, data, _ = compress(client, report, compress_preset="medium", keep_text="false")
    assert doc[0].get_text().strip() == ""
    assert len(data) < len(report) * 0.3


def test_one_unreadable_image_does_not_fail_the_whole_file(client, report):
    doc = pymupdf.open("pdf", report)
    broken = doc[0].get_images(full=True)[0][0]
    doc.update_stream(broken, b"not a jpeg", compress=False)
    doc.xref_set_key(broken, "Filter", "/DCTDecode")
    result, _, _ = compress(client, doc.tobytes(), compress_preset="medium")
    assert result[0].search_for(TEXT)


def _peak_memory_mb(*args, **kwargs):
    compress_pdf(*args, **kwargs)
    with open("/proc/self/status") as status:
        return next(int(line.split()[1]) // 1024 for line in status if line.startswith("VmHWM"))


@pytest.mark.skipif(not os.path.exists("/proc/self/status"), reason="只有 Linux 能這樣量記憶體")
def test_grayscale_needs_no_more_memory_than_color(tmp_path):
    doc = pymupdf.open()
    for i in range(16):
        noise = Image.effect_noise((3000 + i, 2250), 80).convert("RGB")
        doc.new_page().insert_image(PHOTO_RECT, stream=encode(noise, "JPEG", quality=50))
    source, output = str(tmp_path / "a.pdf"), str(tmp_path / "out.pdf")
    doc.save(source)
    color, gray = [run_isolated(_peak_memory_mb, source, output, preset="medium", keep_color=keep_color)
                   for keep_color in (True, False)]
    assert gray - color < 30


def test_grayscale_keeps_the_same_image_sizes_as_color(client):
    """同一張圖在不同頁大小不同、一頁有多張圖時，都要依各自最大的顯示尺寸縮放"""
    doc = pymupdf.open()
    shared = encode(make_photo((1600, 1200)), "JPEG", quality=95)
    first = doc.new_page()
    xref = first.insert_image(pymupdf.Rect(20, 20, 92, 74), stream=shared)
    first.insert_image(pymupdf.Rect(100, 100, 460, 370), stream=encode(make_photo((1601, 1200)), "JPEG", quality=95))
    second = doc.new_page()
    second.insert_image(pymupdf.Rect(20, 20, 380, 290), xref=xref)
    second.insert_image(pymupdf.Rect(20, 300, 164, 408), stream=encode(make_photo((1602, 1200)), "PNG"))
    # 第三頁的圖包在表單物件 (Form XObject) 裡，很多排版軟體會這樣輸出
    doc.new_page().show_pdf_page(pymupdf.Rect(0, 0, 595, 842), pymupdf.open("pdf", make_report(shared, pages=1)), 0)
    pdf = doc.tobytes()

    def image_sizes(**options):
        result, _, _ = compress(client, pdf, compress_preset="custom", dpi=72, quality=60, **options)
        return [sorted((i[2], i[3]) for i in page.get_images(full=True)) for page in result]

    colored = image_sizes()
    assert colored[1] == [(144, 108), (360, 270)]
    assert image_sizes(keep_color="false") == colored
