import heifWasmUrl from 'libheif-js/libheif-wasm/libheif.wasm?url';
import { fillWhite } from './canvas.js';

/** 用瀏覽器的背景畫布解碼、編碼照片，在 Web Worker 裡使用 */

// HEIC 解碼器約 1.5 MB，只有瀏覽器本身看不懂 HEIC 時才下載
let heifPromise = null;
const loadHeif = () => {
  heifPromise ??= Promise.all([
    import('libheif-js/libheif-wasm/libheif.js'),
    fetch(heifWasmUrl).then((res) => {
      if (!res.ok) throw new Error('HEIC 解碼器下載失敗');
      return res.arrayBuffer();
    })
  ]).then(([module, wasmBinary]) => module.default({ wasmBinary })).catch((err) => {
    heifPromise = null;
    throw err;
  });
  return heifPromise;
};

/** iPhone 照片使用色域較廣的 Display P3，要告訴畫布，否則顏色會變淡 */
const isDisplayP3 = (bytes) => /D\0?i\0?s\0?p\0?l\0?a\0?y\0? \0?P\0?3/
  .test(new TextDecoder('latin1').decode(bytes.subarray(0, 65536)));

const decodeHeic = async (rawFile) => {
  const heif = await loadHeif();
  const bytes = new Uint8Array(await rawFile.arrayBuffer());
  const images = new heif.HeifDecoder().decode(bytes);
  if (!images.length) throw new Error('無法讀取，檔案可能已損毀');
  try {
    const [image] = images;
    const pixels = new ImageData(image.get_width(), image.get_height(), {
      colorSpace: isDisplayP3(bytes) ? 'display-p3' : 'srgb'
    });
    await new Promise((resolve, reject) => {
      image.display(pixels, result => (result ? resolve() : reject(new Error('無法讀取，檔案可能已損毀'))));
    });
    return await createImageBitmap(pixels);
  } finally {
    images.forEach(image => image.free());
  }
};

const decode = async ({ name, rawFile }) => {
  try {
    return await createImageBitmap(rawFile); // 會自動依拍攝方向轉正
  } catch {
    if (/\.hei[cf]$/i.test(name)) return decodeHeic(rawFile);
    throw new Error('無法讀取，檔案可能已損毀');
  }
};

export const browserCodec = {
  open: decode,

  encode: async (bitmap, { width, height, type, quality }) => {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    fillWhite(ctx);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, width, height);

    const blob = await canvas.convertToBlob({ type, quality });
    // Safari 不支援輸出 WebP，會默默改成 PNG
    if (blob.type !== type) throw new Error('無法在這個瀏覽器轉成 WebP');
    return blob;
  }
};
