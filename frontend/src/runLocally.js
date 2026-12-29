/** 在背景執行緒執行 processLocally，處理大檔時畫面才不會凍結 */
export const runLocally = (toolId, files, params, onProgress) => new Promise((resolve, reject) => {
  const worker = new Worker(new URL('./localTools.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.progress !== undefined) return onProgress(data.progress);
    worker.terminate();
    if (data.result) resolve(data.result);
    else reject(new Error(data.error));
  };
  worker.onerror = (e) => {
    worker.terminate();
    reject(new Error(e.message || '背景執行緒無法啟動'));
  };
  worker.postMessage({ toolId, files, params });
});
