import { stemOf } from './fileNames.js';
import { compressImages, heicToJpg, imagesToA4 } from './photoTools.js';
import { packageFiles } from './zip.js';

/**
 * 直接在使用者的瀏覽器裡處理檔案，不必上傳。
 * 遇到處理不了的檔案一律丟出例外，由呼叫端改用伺服器的 /api/convert。
 */
const LOCAL_TOOLS = ['merge_pdf', 'split_pdf', 'organize_pdf', 'jpg_to_pdf', 'pdf_to_jpg'];
// 這些還需要背景畫布 (OffscreenCanvas)，2023 年以前的 Safari 沒有
const LOCAL_PHOTO_TOOLS = ['compress_images', 'heic_to_jpg', 'images_to_a4_pdf'];

// 這些 App 的內建瀏覽器無法儲存網頁自己產生的檔案，只能從伺服器下載
const IN_APP_BROWSER = /\bLine\/|FBAN|FBAV|Instagram|MicroMessenger/i;

export const canProcessLocally = (toolId, userAgent, hasOffscreenCanvas = typeof OffscreenCanvas !== 'undefined') =>
  (LOCAL_TOOLS.includes(toolId) || (hasOffscreenCanvas && LOCAL_PHOTO_TOOLS.includes(toolId)))
  && !IN_APP_BROWSER.test(userAgent);

/** 解析 "1-3, 5, 8-10"，回傳由小到大且不重複的頁碼；看不懂的片段會略過 */
export const parsePageRanges = (text, maxPage) => {
  const pages = new Set();
  for (const part of text.split(',')) {
    const match = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) continue;
    const from = Number(match[1]);
    const to = Number(match[2] ?? match[1]);
    const last = Math.min(maxPage, Math.max(from, to));
    for (let page = Math.max(1, Math.min(from, to)); page <= last; page++) pages.add(page);
  }
  return [...pages].sort((a, b) => a - b);
};

/** 在 Web Worker 裡執行。pdf_to_jpg 不在這裡，見 pdfToJpg.js */
export const processLocally = async (toolId, files, params, onProgress = () => {}, codec = null) => {
  if (toolId === 'compress_images') return compressImages(codec, files, params, onProgress);
  if (toolId === 'heic_to_jpg') return heicToJpg(codec, files, params, onProgress);

  const lib = await import('pdf-lib');
  switch (toolId) {
    case 'images_to_a4_pdf': return imagesToA4(lib, codec, files, params, onProgress);
    case 'merge_pdf': return mergePdfs(lib, files, onProgress);
    case 'split_pdf': return splitPdf(lib, files[0], params, onProgress);
    case 'organize_pdf': return organizePdf(lib, files[0], params);
    case 'jpg_to_pdf': return imagesToPdf(lib, files, onProgress);
    default: throw new Error(`不支援在瀏覽器處理: ${toolId}`);
  }
};

// ======================== 各工具 ========================
const mergePdfs = async (lib, files, onProgress) => {
  const out = await newPdf(lib);
  for (const [i, file] of files.entries()) {
    const src = await loadPdf(lib, file);
    copyPages(lib, out, src, src.getPageIndices());
    onProgress((i + 1) / files.length);
  }
  return pdfResult(out, '合併完成文件.pdf');
};

const splitPdf = async (lib, file, { mode, rangesStr }, onProgress) => {
  const src = await loadPdf(lib, file);
  const stem = stemOf(file.name);

  if (mode === 'ranges') {
    const pages = parsePageRanges(rangesStr, src.getPageCount());
    if (pages.length === 0) throw new Error('指定的頁碼範圍無效');
    const out = await newPdf(lib);
    copyPages(lib, out, src, pages.map(p => p - 1));
    return pdfResult(out, `${stem}_提取頁.pdf`);
  }

  const total = src.getPageCount();
  const entries = [];
  for (let i = 0; i < total; i++) {
    const out = await newPdf(lib);
    copyPages(lib, out, src, [i]);
    const { blob, filename } = await pdfResult(out, `${stem}_第${i + 1}頁.pdf`);
    entries.push({ name: filename, blob });
    onProgress((i + 1) / total);
  }
  return packageFiles(entries);
};

const organizePdf = async (lib, file, { pages }) => {
  const src = await loadPdf(lib, file);
  const out = await newPdf(lib);
  const copied = copyPages(lib, out, src, pages.map(p => p.page - 1));
  copied.forEach((page, i) => {
    page.setRotation(lib.degrees((page.getRotation().angle + pages[i].rotate) % 360));
  });
  return pdfResult(out, `${stemOf(file.name)}_整理完成.pdf`);
};

const imagesToPdf = async (lib, files, onProgress) => {
  const out = await newPdf(lib);
  for (const [i, file] of files.entries()) {
    const bytes = new Uint8Array(await file.rawFile.arrayBuffer());
    const info = readImageInfo(bytes);
    const image = info.type === 'jpeg' ? await out.embedJpg(bytes) : await out.embedPng(bytes);
    drawImagePage(lib, out, image, info);
    onProgress((i + 1) / files.length);
  }
  return pdfResult(out, '圖片合併.pdf');
};

// ======================== PDF 共用 ========================
const newPdf = (lib) => lib.PDFDocument.create({ updateMetadata: false });

const pdfResult = async (doc, filename) => ({
  blob: new Blob([await doc.save()], { type: 'application/pdf' }),
  filename
});

const loadPdf = async (lib, { name, pages, rawFile }) => {
  const { PDFArray, PDFDict, PDFDocument, PDFName } = lib;
  const doc = await PDFDocument.load(await rawFile.arrayBuffer(), {
    updateMetadata: false,
    throwOnInvalidObject: true
  });
  // 預覽用的 PDF.js 是另一套解析器，兩邊頁數不同代表檔案結構特殊，不能相信這裡的解析結果
  if (doc.getPageCount() !== pages) throw new Error(`${name} 頁數不一致`);

  const form = doc.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
  if (form?.lookupMaybe(PDFName.of('Fields'), PDFArray)?.size() > 0) {
    throw new Error(`${name} 含有表單欄位，pdf-lib 複製頁面時會遺失`);
  }
  return doc;
};

/**
 * 複製頁面到新文件。不用 pdf-lib 內建的 copyPages，因為它遇到頁內連結時會：
 * 1. 把連結指向一份多餘的頁面副本，點了沒反應
 * 2. 把沒被選到的頁面也一起帶進檔案，使用者以為刪掉的內容其實還在
 */
const copyPages = (lib, out, src, indices) => {
  const { PDFNull, PDFObjectCopier, PDFPage } = lib;
  const copier = PDFObjectCopier.for(src.context, out.context);
  const srcPages = src.getPages();
  // 事先告訴複製器每一頁對應到哪裡：選到的指向新頁面，沒選到的變成 null
  srcPages.forEach((page, i) => {
    copier.traversedObjects.set(page.ref, indices.includes(i) ? out.context.nextRef() : PDFNull);
  });

  return indices.map((i) => {
    const node = copier.copy(srcPages[i].node);
    const ref = copier.traversedObjects.get(srcPages[i].ref);
    out.context.assign(ref, node);
    return out.addPage(PDFPage.of(node, ref, out));
  });
};

// ======================== 圖片共用 ========================
const drawImagePage = (lib, out, image, { dpi, orientation }) => {
  const width = image.width * 72 / dpi;
  const height = image.height * 72 / dpi;
  const sideways = orientation === 6 || orientation === 8;
  const [pageW, pageH] = sideways ? [height, width] : [width, height];
  // pdf-lib 以 (x, y) 為圓心逆時針旋轉
  const placement = {
    1: { x: 0, y: 0, angle: 0 },
    3: { x: pageW, y: pageH, angle: 180 },
    6: { x: 0, y: pageH, angle: -90 },
    8: { x: pageW, y: 0, angle: 90 }
  }[orientation];
  if (!placement) throw new Error('鏡像翻轉的照片');
  out.addPage([pageW, pageH]).drawImage(image, {
    x: placement.x, y: placement.y, width, height, rotate: lib.degrees(placement.angle)
  });
};

const DEFAULT_DPI = 96;
const saneDpi = (dpi) => (dpi >= 72 && dpi <= 4800 ? dpi : null);

/** 依檔案內容（而非副檔名）判斷格式，並讀出拍攝方向與 DPI */
const readImageInfo = (bytes) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint16(0) === 0xFFD8) return { type: 'jpeg', ...readJpegInfo(view) };
  if (view.getUint32(0) === 0x89504E47) return { type: 'png', orientation: 1, dpi: readPngDpi(view) ?? DEFAULT_DPI };
  throw new Error('不是 JPG 或 PNG');
};

const readJpegInfo = (view) => {
  let orientation = 1;
  let jfifDpi = null;
  let exifDpi = null;

  let pos = 2;
  while (pos + 4 <= view.byteLength && view.getUint8(pos) === 0xFF) {
    const marker = view.getUint8(pos + 1);
    if (marker === 0xDA) break; // 影像資料開始，後面不會再有標頭
    const length = view.getUint16(pos + 2);
    const body = pos + 4;
    if (marker === 0xE0 && view.getUint32(body) === 0x4A464946) { // "JFIF"
      const unit = view.getUint8(body + 7);
      const density = view.getUint16(body + 8);
      jfifDpi = saneDpi(unit === 1 ? density : unit === 2 ? density * 2.54 : 0);
    } else if (marker === 0xE1 && view.getUint32(body) === 0x45786966) { // "Exif"
      const exif = readExif(new DataView(view.buffer, view.byteOffset + body + 6, length - 8));
      orientation = exif.orientation || 1; // 0 代表未指定
      exifDpi = saneDpi(exif.dpi);
    }
    pos += 2 + length;
  }
  return { orientation, dpi: exifDpi ?? jfifDpi ?? DEFAULT_DPI };
};

const readExif = (tiff) => {
  const little = tiff.getUint16(0) === 0x4949;
  const u16 = (o) => tiff.getUint16(o, little);
  const u32 = (o) => tiff.getUint32(o, little);
  const ifd = u32(4);
  const tags = {};
  for (let i = 0; i < u16(ifd); i++) {
    const entry = ifd + 2 + i * 12;
    tags[u16(entry)] = entry + 8;
  }
  const xRes = tags[0x011A] ? u32(tags[0x011A]) : null;
  const perUnit = xRes ? u32(xRes) / u32(xRes + 4) : 0;
  const isCm = tags[0x0128] && u16(tags[0x0128]) === 3;
  return {
    orientation: tags[0x0112] ? u16(tags[0x0112]) : null,
    dpi: isCm ? perUnit * 2.54 : perUnit
  };
};

const readPngDpi = (view) => {
  for (let pos = 8; pos + 12 <= view.byteLength; pos += 12 + view.getUint32(pos)) {
    const type = view.getUint32(pos + 4);
    if (type === 0x49444154) return null; // "IDAT"：影像資料開始
    if (type === 0x70485973 && view.getUint8(pos + 16) === 1) { // "pHYs"，單位為公尺
      return saneDpi(Math.round(view.getUint32(pos + 8) * 0.0254));
    }
  }
  return null;
};
