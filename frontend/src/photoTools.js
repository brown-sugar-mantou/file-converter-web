import { uniqueStems } from './fileNames.js';
import { packageFiles } from './zip.js';

/**
 * 照片類工具。尺寸、檔名與排版都和伺服器版本 (backend/app/main.py) 一致。
 * codec 負責解碼與編碼圖片，瀏覽器用的是 photoCodec.js
 */
const clamp = (value, min, max) => Math.max(min, Math.min(max, Number(value)));

const fitWithin = ({ width, height }, maxSide) => {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.trunc(width * scale)), height: Math.max(1, Math.trunc(height * scale)) };
};

/** 逐張解碼、縮放並重新編碼。一次只處理一張，避免記憶體不足 */
const convertEach = async (codec, files, onProgress, sizeOf, output) => {
  const results = [];
  for (const [i, file] of files.entries()) {
    try {
      const photo = await codec.open(file);
      try {
        const size = sizeOf(photo);
        results.push({ ...size, blob: await codec.encode(photo, { ...size, ...output }) });
      } finally {
        photo.close();
      }
    } catch (err) {
      throw new Error(`「${file.name}」${err.message}`);
    }
    onProgress((i + 1) / files.length);
  }
  return results;
};

const packagePhotos = (files, photos, suffix) => {
  const stems = uniqueStems(files.map(f => f.name));
  return packageFiles(photos.map(({ blob }, i) => ({ name: stems[i] + suffix, blob })));
};

export const compressImages = async (codec, files, { maxDimension, quality, outFormat }, onProgress) => {
  const isWebp = outFormat.toUpperCase() === 'WEBP';
  const maxSide = clamp(maxDimension, 300, 4000);
  const photos = await convertEach(codec, files, onProgress, photo => fitWithin(photo, maxSide), {
    type: isWebp ? 'image/webp' : 'image/jpeg',
    quality: clamp(quality, 5, 95) / 100
  });
  return packagePhotos(files, photos, isWebp ? '_compressed.webp' : '_compressed.jpg');
};

export const heicToJpg = async (codec, files, { quality }, onProgress) => {
  const photos = await convertEach(codec, files, onProgress, ({ width, height }) => ({ width, height }), {
    type: 'image/jpeg',
    quality: clamp(quality, 50, 100) / 100
  });
  return packagePhotos(files, photos, '.jpg');
};

const A4 = [595.28, 841.89];
const A4_MARGIN = 24;
const A4_GAP = 14;
const A4_PHOTO_MAX_SIDE = 1600;

export const imagesToA4 = async (lib, codec, files, { layout, orientation }, onProgress) => {
  const isLandscape = orientation === 'landscape';
  const [pageW, pageH] = isLandscape ? [A4[1], A4[0]] : A4;
  const [cols, rows] = { '1_up': [1, 1], '4_up': [2, 2] }[layout] ?? (isLandscape ? [2, 1] : [1, 2]);
  const cellW = (pageW - 2 * A4_MARGIN - (cols - 1) * A4_GAP) / cols;
  const cellH = (pageH - 2 * A4_MARGIN - (rows - 1) * A4_GAP) / rows;

  const photos = await convertEach(codec, files, onProgress, photo => fitWithin(photo, A4_PHOTO_MAX_SIDE), {
    type: 'image/jpeg',
    quality: 0.88
  });

  const doc = await lib.PDFDocument.create({ updateMetadata: false });
  let page;
  for (const [i, { blob, width, height }] of photos.entries()) {
    const slot = i % (cols * rows);
    if (slot === 0) page = doc.addPage([pageW, pageH]);
    const scale = Math.min(cellW / width, cellH / height);
    const [w, h] = [width * scale, height * scale];
    const cellX = A4_MARGIN + (slot % cols) * (cellW + A4_GAP);
    const cellTop = pageH - A4_MARGIN - Math.floor(slot / cols) * (cellH + A4_GAP);
    page.drawImage(await doc.embedJpg(await blob.arrayBuffer()), {
      x: cellX + (cellW - w) / 2, y: cellTop - (cellH + h) / 2, width: w, height: h
    });
  }
  return { blob: new Blob([await doc.save()], { type: 'application/pdf' }), filename: '照片排版A4報告.pdf' };
};
