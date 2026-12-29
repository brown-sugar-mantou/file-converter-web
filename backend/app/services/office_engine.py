import os
import shutil
import signal
import subprocess
import gc
from pdf2docx import Converter

from app.errors import ConversionError

LIBREOFFICE_TIMEOUT_SECONDS = 120

def pdf_to_word_converter(pdf_path: str, output_docx: str) -> bool:
    """PDF 轉 Word 文件 (.docx)"""
    cv = None
    try:
        cv = Converter(os.path.abspath(pdf_path))
        cv.convert(os.path.abspath(output_docx), start=0, end=None)
        return True
    except Exception as e:
        raise RuntimeError(f"PDF 轉 Word 失敗: {e}")
    finally:
        if cv:
            try:
                cv.close()
            except Exception:
                pass
        gc.collect()

def word_to_pdf_libreoffice(word_path: str, output_folder: str) -> str:
    """
    Word 轉 PDF (使用 LibreOffice 無頭模式，具備跨平台伺服器穩定性)
    需要系統已安裝 libreoffice
    """
    cmd = [
        "libreoffice",
        "--headless",
        "--convert-to", "pdf",
        os.path.abspath(word_path),
        "--outdir", os.path.abspath(output_folder)
    ]
    
    if os.name == 'nt' and not shutil.which("libreoffice"):
        win_lo = r"C:\Program Files\LibreOffice\program\soffice.exe"
        if os.path.exists(win_lo):
            cmd[0] = win_lo

    # start_new_session 讓 soffice 的子行程同屬一組，逾時才能整組結束
    proc = subprocess.Popen(
        cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True, start_new_session=True
    )
    try:
        _, stderr = proc.communicate(timeout=LIBREOFFICE_TIMEOUT_SECONDS)
    except subprocess.TimeoutExpired:
        if os.name == 'nt':
            proc.kill()
        else:
            os.killpg(proc.pid, signal.SIGKILL)
        proc.communicate()
        raise ConversionError("Word 轉 PDF 逾時，文件可能過大或內容過於複雜")
    if proc.returncode != 0:
        raise RuntimeError(f"LibreOffice 轉換失敗: {stderr}")

    base_name = os.path.splitext(os.path.basename(word_path))[0]
    expected_pdf = os.path.join(output_folder, f"{base_name}.pdf")
    if not os.path.exists(expected_pdf):
        raise FileNotFoundError("未找到轉換後的 PDF 檔案")
    return expected_pdf
