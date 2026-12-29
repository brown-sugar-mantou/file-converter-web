import multiprocessing

from app.errors import ConversionError

# 超過這個秒數沒有完成任何一頁，就視為卡住。以單頁計算，頁數多的檔案不受影響
STALL_SECONDS = 60

_progress = None  # 只有在獨立行程裡才會有值


def report_progress():
    """告訴主行程又完成了一頁；不在獨立行程裡時不做任何事"""
    if _progress is not None:
        _progress.send(("progress", None))


def run_isolated(func, *args, **kwargs):
    """
    在獨立行程執行 func 並回傳結果。
    PyMuPDF 渲染單一頁面時會占住整個 Python 行程，遇到複雜頁面會讓所有人的網頁停住數分鐘，
    而且無法從外部中斷；放到獨立行程後網站照常回應，卡住時也能直接結束它
    """
    # 網站是多執行緒的，用 fork 可能死結，所以一律 spawn
    context = multiprocessing.get_context("spawn")
    receiver, sender = context.Pipe(duplex=False)
    process = context.Process(target=_run, args=(sender, func, args, kwargs), daemon=True)
    process.start()
    sender.close()  # 只留子行程那一端，子行程當掉時 recv 才會立刻收到 EOFError
    try:
        while True:
            if not receiver.poll(STALL_SECONDS):
                raise ConversionError("這份檔案的頁面太複雜，轉成圖片花太久，已停止處理")
            kind, value = receiver.recv()
            if kind == "result":
                return value
            if kind == "error":
                raise value
    except EOFError:
        raise ConversionError("處理時意外中斷，檔案可能太大或太複雜，請拆分後再試")
    finally:
        process.kill()
        process.join()
        receiver.close()


def _run(sender, func, args, kwargs):
    global _progress
    _progress = sender
    report_progress()
    try:
        message = ("result", func(*args, **kwargs))
    except Exception as error:
        message = ("error", error)
    sender.send(message)
