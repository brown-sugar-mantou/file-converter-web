import os
import re
import shutil
import time

# 檔案系統上限為 255 bytes，中文每字 3 bytes；預留空間給「_整理完成.pdf」等後綴
MAX_STEM_BYTES = 150


def sanitize_filename(filename: str) -> str:
    """清理檔名，防止路徑穿越、特殊字元與過長檔名異常"""
    safe_pattern = r'[^\w\u4e00-\u9fff\u3040-\u309f\u30a0-\u30ff\uac00-\ud7af\s\.\-_\(\)\[\]~!@#$%^&+=,;]'
    safe_name = re.sub(safe_pattern, '', filename)
    match = re.fullmatch(r'(.*)(\.[A-Za-z0-9]{1,10})', safe_name.strip(), re.DOTALL)
    stem, ext = match.groups() if match else (safe_name, "")
    stem = stem.strip(" .\t\r\n")
    stem = stem.encode("utf-8")[:MAX_STEM_BYTES].decode("utf-8", "ignore").rstrip()
    return (stem or "unnamed_file") + ext


def unique_filename(filename: str, used_stems: set) -> str:
    """
    避免同一批上傳互相覆蓋。以主檔名判斷而非完整檔名，
    因為 image.jpg 與 image.png 轉檔後會輸出成同一個檔名
    """
    stem, ext = os.path.splitext(filename)
    candidate, n = stem, 2
    while candidate.lower() in used_stems:
        candidate = f"{stem} ({n})"
        n += 1
    used_stems.add(candidate.lower())
    return candidate + ext


def clean_expired_tasks(base_dir: str, max_age_seconds: int = 1800):
    """清理超過 30 分鐘的過期暫存目錄"""
    now = time.time()
    if not os.path.exists(base_dir):
        return
    for item in os.listdir(base_dir):
        item_path = os.path.join(base_dir, item)
        if os.path.isdir(item_path):
            if now - os.path.getmtime(item_path) > max_age_seconds:
                shutil.rmtree(item_path, ignore_errors=True)
