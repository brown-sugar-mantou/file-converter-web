import io
import logging
import math
import os
import shutil

import pymupdf
from PIL import Image

from app.services.isolated import run_isolated
from app.services.pdf_engine import finish_page

logger = logging.getLogger("uvicorn.error")

PRESETS = {
    "extreme": (60, 12),
    "strong": (75, 20),
    "medium": (95, 30),
}
# 自動模式依序嘗試的 (DPI, 畫質)，第一個達到目標大小的就採用
AUTO_KEEP_TEXT = [(150, 60), (110, 40), (95, 30), (80, 20), (55, 10)]
AUTO_AS_PICTURES = [(95, 30), (80, 20), (68, 15), (55, 10)]


def compress_pdf(
    input_path: str,
    output_path: str,
    preset: str = "auto",
    target_mb: float = 4.5,
    manual_dpi: int = 75,
    manual_quality: int = 20,
    keep_color: bool = True,
    keep_text: bool = True,
) -> bool:
    """
    壓縮 PDF，結果保證不會比原檔大。
    keep_text=True 只重壓頁內圖片，文字與連結不變；False 則把每頁變成一張圖片。
    回傳是否達到目標大小 (只有 auto 模式有目標，其他模式一律回傳 True)
    """
    if preset == "custom":
        attempts = [(max(40, min(200, int(manual_dpi))), max(5, min(95, int(manual_quality))))]
    elif preset in PRESETS:
        attempts = [PRESETS[preset]]
    else:
        attempts = AUTO_KEEP_TEXT if keep_text else AUTO_AS_PICTURES
    has_target = preset != "custom" and preset not in PRESETS

    original_bytes = os.path.getsize(input_path)
    target_bytes = max(0.1, float(target_mb)) * 1024 * 1024

    for dpi, quality in attempts:
        # 圖片累計超過目標就不必做完，直接換下一級；最後一級一定要做完才有成品
        is_last = (dpi, quality) == attempts[-1]
        budget = math.inf if is_last else min(target_bytes, original_bytes)
        attempt = (input_path, output_path, dpi, quality, keep_color, budget)
        finished = _shrink_images(*attempt) if keep_text else run_isolated(_render_pages_as_pictures, *attempt)
        if finished and os.path.getsize(output_path) <= min(target_bytes, original_bytes):
            break

    if os.path.getsize(output_path) >= original_bytes:
        # 以文字為主的 PDF 轉成圖片反而更大，改用無損瘦身，仍沒變小就保留原檔
        with pymupdf.open(input_path) as doc:
            _save(doc, output_path)
        if os.path.getsize(output_path) >= original_bytes:
            shutil.copyfile(input_path, output_path)

    return not has_target or os.path.getsize(output_path) <= target_bytes


def _save(doc, output_path: str):
    doc.save(output_path, garbage=4, deflate=True, use_objstms=1)


# ======================== 保留文字：只重壓圖片 ========================
def _shrink_images(input_path: str, output_path: str, dpi: int, quality: int, keep_color: bool, budget: float) -> bool:
    """回傳是否完成；圖片總量超過 budget 時提前放棄並回傳 False"""
    with pymupdf.open(input_path) as doc:
        finished_images = set()
        for image, printed_size in _images_with_printed_size(doc):
            xref = image[0]
            try:
                if _shrink_image(doc, image, printed_size, dpi, quality, keep_color):
                    finished_images.add(xref)
            except Exception:
                # 單張圖片無法解讀時維持原樣，不影響整份文件
                logger.warning("略過無法重壓的圖片 xref=%s", xref, exc_info=True)
            finish_page()
            budget -= len(doc.xref_stream_raw(xref))
            if budget < 0:
                return False

        if not keep_color:
            for page in doc:
                _turn_page_gray(doc, page, finished_images)
                finish_page()
        _save(doc, output_path)
        return True


def _turn_page_gray(doc, page, finished_images: set):
    """
    把文字、線條與尚未處理的圖片轉成灰階。
    recolor 會連圖片一起重新編碼成未壓縮的大圖，所以之後要把已經縮好的灰階圖放回去。
    必須在縮小圖片之後才呼叫，否則所有原尺寸圖片會同時留在記憶體裡
    """
    before = page.get_images(full=True)
    page.recolor(1)
    after = page.get_images(full=True)
    if [image[2:4] for image in before] != [image[2:4] for image in after]:
        return  # 對不回原本的圖片時就採用 recolor 的結果，只是檔案稍大
    for old, new in zip(before, after):
        if old[0] in finished_images and old[0] != new[0]:
            doc.xref_copy(old[0], new[0])


def _images_with_printed_size(doc) -> list:
    """
    列出文件中每張圖片，以及它在頁面上最大的顯示尺寸 (吋)。
    以像素尺寸比對圖片與顯示位置：同尺寸的圖片會取較大者，最多是畫質略高，不會過度壓縮
    """
    found = {}
    for page in doc:
        shown = {}
        for info in page.get_image_info():
            a, b, c, d, _, _ = info["transform"]
            key = (info["width"], info["height"])
            shown[key] = _larger(shown.get(key), (math.hypot(a, b) / 72, math.hypot(c, d) / 72))

        page_size = (page.rect.width / 72, page.rect.height / 72)
        for image in page.get_images(full=True):
            xref, _, width, height = image[:4]
            previous = found.get(xref, (image, None))[1]
            found[xref] = (image, _larger(previous, shown.get((width, height), page_size)))
    return list(found.values())


def _larger(a, b):
    return b if a is None else (max(a[0], b[0]), max(a[1], b[1]))


def _shrink_image(doc, image, printed_size, dpi: int, quality: int, keep_color: bool) -> bool:
    """重壓單張圖片。回傳 False 代表這種圖片不適合處理，維持原樣"""
    xref, smask, width, height, bits, colorspace, _, _, encoding = image[:9]
    has_color_key = doc.xref_get_key(xref, "Mask")[0] == "array"
    has_matte = smask and doc.xref_get_key(smask, "Matte")[0] != "null"
    # 黑白圖轉 JPEG 會變大變糊；另外兩種的透明效果依賴原始像素值，改動後會破圖
    if bits == 1 or has_color_key or has_matte:
        return False

    scale = min(1.0, max(printed_size[0] * dpi / width, printed_size[1] * dpi / height))
    target = (max(1, round(width * scale)), max(1, round(height * scale)))

    picture, new_colorspace = _decode_image(doc, xref, colorspace, encoding, target)
    if picture.size != target:
        picture = picture.resize(target, Image.Resampling.LANCZOS)
    turned_gray = not keep_color and picture.mode != "L"
    if turned_gray:
        picture, new_colorspace = picture.convert("L"), "/DeviceGray"
    buf = io.BytesIO()
    picture.save(buf, format="JPEG", quality=quality, optimize=True, progressive=True)

    if buf.tell() >= len(doc.xref_stream_raw(xref)) and not turned_gray:
        return True
    doc.update_stream(xref, buf.getvalue(), compress=False)
    entries = {
        "Filter": "/DCTDecode",
        "DecodeParms": "null",
        "Decode": "null",
        "BitsPerComponent": "8",
        "Width": str(picture.width),
        "Height": str(picture.height),
    }
    if new_colorspace:
        entries["ColorSpace"] = new_colorspace
    for key, value in entries.items():
        doc.xref_set_key(xref, key, value)
    return True


def _decode_image(doc, xref: int, colorspace: str, encoding: str, target):
    """回傳 (圖片, 新的色彩空間)；色彩空間為 None 代表沿用原本的設定"""
    is_plain_jpeg = (
        encoding == "DCTDecode"
        and colorspace in ("DeviceRGB", "DeviceGray", "ICCBased")
        and doc.xref_get_key(xref, "Decode")[0] == "null"
        and doc.xref_get_key(xref, "DecodeParms")[0] == "null"
    )
    if is_plain_jpeg:
        picture = Image.open(io.BytesIO(doc.xref_stream_raw(xref)))
        if picture.mode in ("RGB", "L"):
            # 直接以縮小倍率解碼，手機照片可快十倍以上；像素值不變，所以保留原本的 ICC 色彩描述
            picture.draft(picture.mode, target)
            picture.load()
            return picture, None

    pix = pymupdf.Pixmap(doc, xref)
    is_gray = "Gray" in pix.colorspace.name
    pix = pymupdf.Pixmap(pymupdf.csGRAY if is_gray else pymupdf.csRGB, pix)
    if pix.alpha:
        pix = pymupdf.Pixmap(pix, 0)
    picture = Image.frombytes("L" if is_gray else "RGB", (pix.width, pix.height), pix.samples)
    return picture, "/DeviceGray" if is_gray else "/DeviceRGB"


# ======================== 不保留文字：整頁變成圖片 ========================
def _render_pages_as_pictures(input_path: str, output_path: str, dpi: int, quality: int, keep_color: bool, budget: float) -> bool:
    """使用 PyMuPDF 渲染頁面並交由 Pillow 進行 4:2:0 JPEG 極限壓縮；超過 budget 時提前放棄並回傳 False"""
    matrix = pymupdf.Matrix(dpi / 72, dpi / 72)
    colorspace = pymupdf.csRGB if keep_color else pymupdf.csGRAY
    mode = "RGB" if keep_color else "L"

    with pymupdf.open(input_path) as src, pymupdf.open() as out:
        for page in src:
            pix = page.get_pixmap(matrix=matrix, colorspace=colorspace, alpha=False)
            picture = Image.frombytes(mode, (pix.width, pix.height), pix.samples)
            pix = None  # 立即釋放記憶體，避免雲端環境 OOM
            buf = io.BytesIO()
            picture.save(buf, format="JPEG", quality=quality, optimize=True, progressive=True)

            new_page = out.new_page(width=page.rect.width, height=page.rect.height)
            new_page.insert_image(new_page.rect, stream=buf.getvalue())
            finish_page()
            budget -= buf.tell()
            if budget < 0:
                return False
        out.save(output_path, garbage=4, deflate=True)
        return True
