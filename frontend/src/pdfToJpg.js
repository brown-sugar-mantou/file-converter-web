import { fillWhite } from './canvas.js';
import { uniqueStems } from './fileNames.js';
import { packageFiles } from './zip.js';

/** 把 PDF 每一頁轉成 JPG。PDF.js 需要網頁的字型功能，所以在主執行緒執行，不能放進 Web Worker */
const DPI = 150;
const JPEG_QUALITY = 0.92;

/**
 * 監看 PDF.js 載入的字型與圖片。
 * 遇到沒有內嵌的中文字型或解不開的圖片時，PDF.js 不會報錯，只會讓那些內容消失
 */
export const createWatcher = () => {
  const watched = new Set();
  let incomplete = false;

  const isUnsafe = (item) => item === null // 圖片解不開
    || typeof item === 'string' // 字型載入失敗的錯誤訊息
    || (item.missingFile === true && (item.composite || /symbol|dingbat/i.test(item.name)));

  const intercept = (objs) => {
    if (watched.has(objs)) return;
    watched.add(objs);
    const resolve = objs.resolve.bind(objs);
    objs.resolve = (id, item = null) => {
      if (isUnsafe(item)) incomplete = true;
      resolve(id, item);
    };
  };

  return {
    /** 要在渲染該頁之前呼叫 */
    watch(page) {
      intercept(page.commonObjs);
      intercept(page.objs);
    },
    get incomplete() { return incomplete; }
  };
};

const renderPage = async (page, canvas) => {
  const viewport = page.getViewport({ scale: DPI / 72 });
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const canvasContext = canvas.getContext('2d');
  fillWhite(canvasContext);
  // PDF.js 放大低解析度圖片時會關掉平滑處理，螢幕截圖的文字會變鋸齒
  Object.defineProperty(canvasContext, 'imageSmoothingEnabled', { get: () => true, set() {}, configurable: true });
  canvasContext.imageSmoothingQuality = 'high';

  for (;;) {
    // 分頁切到背景時，瀏覽器會停掉 PDF.js 平常用的動畫計時器，要改用列印模式才會繼續
    const task = page.render({ canvasContext, viewport, intent: document.hidden ? 'print' : 'display' });
    const restartIfHidden = () => { if (document.hidden) task.cancel(); };
    document.addEventListener('visibilitychange', restartIfHidden);
    try {
      await task.promise;
      break;
    } catch (err) {
      if (err?.name !== 'RenderingCancelledException') throw err;
    } finally {
      document.removeEventListener('visibilitychange', restartIfHidden);
    }
  }
};

const toJpeg = (canvas) => new Promise((resolve, reject) => {
  canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('無法輸出 JPG'))), 'image/jpeg', JPEG_QUALITY);
});

export const convertPdfsToJpg = async (openPdf, files, onProgress, signal) => {
  const stems = uniqueStems(files.map(f => f.name));
  const canvas = document.createElement('canvas');
  const results = [];
  for (const [i, { name, rawFile }] of files.entries()) {
    const doc = await openPdf(rawFile);
    try {
      const watcher = createWatcher();
      for (let n = 1; n <= doc.numPages; n++) {
        signal.throwIfAborted();
        const page = await doc.getPage(n);
        watcher.watch(page);
        await renderPage(page, canvas);
        if (watcher.incomplete) throw new Error(`「${name}」有沒內嵌的字型或特殊圖片，瀏覽器會漏字`);
        results.push({
          name: doc.numPages === 1 ? `${stems[i]}.jpg` : `${stems[i]}_page_${n}.jpg`,
          blob: await toJpeg(canvas)
        });
        page.cleanup();
        onProgress((i + n / doc.numPages) / files.length);
      }
    } finally {
      doc.destroy();
    }
  }
  canvas.width = canvas.height = 0; // iOS 要這樣才會立刻釋放畫布記憶體
  return packageFiles(results);
};
