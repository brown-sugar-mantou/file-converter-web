/** 在背景執行緒執行 processLocally，處理大檔時畫面才不會凍結；signal 取消時立刻停止 */
export const runLocally = (toolId, files, params, onProgress, signal) => new Promise((resolve, reject) => {
  const worker = new Worker(new URL('./localTools.worker.js', import.meta.url), { type: 'module' });
  const stop = (settle, value) => {
    worker.terminate();
    settle(value);
  };
  signal.addEventListener('abort', () => stop(reject, signal.reason), { once: true });
  worker.onmessage = ({ data }) => {
    if (data.progress !== undefined) return onProgress(data.progress);
    if (data.result) stop(resolve, data.result);
    else stop(reject, new Error(data.error));
  };
  worker.onerror = (e) => stop(reject, new Error(e.message || '背景執行緒無法啟動'));
  worker.postMessage({ toolId, files, params });
});
