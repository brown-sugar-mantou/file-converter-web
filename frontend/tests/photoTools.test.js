import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PDFDocument, PDFDict, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { unzipSync } from 'fflate';
import { canProcessLocally, processLocally } from '../src/localTools.js';

const JPEG = readFileSync(new URL('./fixtures/plain.jpg', import.meta.url));

/** Node 沒有畫布，所以用檔名描述尺寸 (例如 "4000x3000.jpg")，並記下要求輸出的規格 */
const fakeCodec = () => {
  const outputs = [];
  return {
    outputs,
    open: async ({ name }) => {
      const [, width, height] = name.match(/(\d+)x(\d+)/).map(Number);
      return { width, height, close() {} };
    },
    encode: async (photo, spec) => {
      outputs.push(spec);
      return new Blob([JPEG], { type: spec.type });
    }
  };
};
const photo = (name) => ({ name, pages: null, rawFile: new File([JPEG], name) });
const run = async (toolId, names, params, onProgress) => {
  const codec = fakeCodec();
  const result = await processLocally(toolId, names.map(photo), params, onProgress, codec);
  return { ...result, outputs: codec.outputs };
};
const zipNames = async (blob) => Object.keys(unzipSync(new Uint8Array(await blob.arrayBuffer())));

test('照片壓縮：長邊縮到指定大小，直拍橫拍都一樣，小圖不放大', async () => {
  const { outputs } = await run('compress_images', ['a4000x3000.jpg', 'b3000x4000.jpg', 'c640x480.jpg'],
    { maxDimension: 1024, quality: 25, outFormat: 'JPEG' });
  assert.deepEqual(outputs.map(o => [o.width, o.height]), [[1024, 768], [768, 1024], [640, 480]]);
  assert.deepEqual(outputs[0], { width: 1024, height: 768, type: 'image/jpeg', quality: 0.25 });
});

test('照片壓縮：單張直接給圖片，多張打包成 ZIP，檔名與伺服器版本相同', async () => {
  const params = { maxDimension: 1024, quality: 25, outFormat: 'WebP' };
  const single = await run('compress_images', ['貓 80x60.png'], params);
  assert.equal(single.filename, '貓 80x60_compressed.webp');
  assert.equal(single.outputs[0].type, 'image/webp');

  const many = await run('compress_images', ['貓 80x60.png', '狗 80x60.jpg'], params);
  assert.equal(many.filename, '轉換成果打包.zip');
  assert.deepEqual(await zipNames(many.blob), ['貓 80x60_compressed.webp', '狗 80x60_compressed.webp']);
});

test('同名的照片不會互相覆蓋', async () => {
  const { blob } = await run('heic_to_jpg', ['IMG 80x60.heic', 'img 80x60.HEIC', 'IMG 80x60.heif'], { quality: 92 });
  assert.deepEqual(await zipNames(blob), ['IMG 80x60.jpg', 'img 80x60 (2).jpg', 'IMG 80x60 (3).jpg']);
});

test('HEIC 轉 JPG 保持原始解析度', async () => {
  const { filename, outputs } = await run('heic_to_jpg', ['IMG 4032x3024.heic'], { quality: 92 });
  assert.equal(filename, 'IMG 4032x3024.jpg');
  assert.deepEqual(outputs[0], { width: 4032, height: 3024, type: 'image/jpeg', quality: 0.92 });
});

const placements = async (blob) => {
  const doc = await PDFDocument.load(await blob.arrayBuffer());
  return doc.getPages().map((page) => {
    const { width, height } = page.getSize();
    const contents = page.node.Contents();
    const streams = contents.asArray ? contents.asArray().map(r => doc.context.lookup(r)) : [contents];
    const code = streams.filter(s => s instanceof PDFRawStream)
      .map(s => Buffer.from(decodePDFRawStream(s).decode()).toString('latin1')).join('\n');
    // 每張圖依序是 位移、旋轉、縮放、傾斜 四個矩陣
    const matrices = [...code.matchAll(/([-\d.e]+ [-\d.e]+ [-\d.e]+ [-\d.e]+ [-\d.e]+ [-\d.e]+) cm/g)]
      .map(m => m[1].split(' ').map(Number));
    const images = [];
    for (let i = 0; i + 3 < matrices.length; i += 4) {
      const [move, , scale] = matrices.slice(i, i + 4);
      images.push({ x: move[4], y: move[5], w: scale[0], h: scale[3] });
    }
    const resources = page.node.Resources().lookup(PDFName.of('XObject'), PDFDict);
    return { size: [Math.round(width), Math.round(height)], images, count: resources.keys().length };
  });
};

test('A4 排版：每頁 2 張時由上而下，等比例置中且不超出頁面', async () => {
  const { blob, filename, outputs } = await run('images_to_a4_pdf', ['a4000x3000.jpg', 'b300x400.jpg', 'c400x300.jpg'],
    { layout: '2_up', orientation: 'portrait' });
  assert.equal(filename, '照片排版A4報告.pdf');
  // 太大的照片縮到 1600，小的不放大
  assert.deepEqual(outputs.map(o => [o.width, o.height]), [[1600, 1200], [300, 400], [400, 300]]);

  const pages = await placements(blob);
  assert.deepEqual(pages.map(p => p.images.length), [2, 1]);
  assert.deepEqual(pages[0].size, [595, 842]);
  const [top, bottom] = pages[0].images;
  assert.ok(top.y > bottom.y + bottom.h, '第一張應該在上面');
  for (const [img, ratio] of [[top, 4 / 3], [bottom, 3 / 4]]) {
    assert.ok(Math.abs(img.w / img.h - ratio) < 0.01);
    assert.ok(img.x >= 24 - 0.01 && img.x + img.w <= 595.28 - 24 + 0.01);
    assert.ok(Math.abs(img.x + img.w / 2 - 595.28 / 2) < 0.1, '左右置中');
  }
});

test('A4 排版：橫式每頁 4 張', async () => {
  const names = Array.from({ length: 5 }, (_, i) => `p${i}-400x300.jpg`);
  const pages = await placements((await run('images_to_a4_pdf', names, { layout: '4_up', orientation: 'landscape' })).blob);
  assert.deepEqual(pages.map(p => p.images.length), [4, 1]);
  assert.deepEqual(pages[0].size, [842, 595]);
  const [a, b, c] = pages[0].images;
  assert.ok(b.x > a.x + a.w && Math.abs(a.y - b.y) < 0.1, '第二張在右邊');
  assert.ok(c.y + c.h < a.y && Math.abs(a.x - c.x) < 0.1, '第三張在下一列');
});

test('處理失敗時說明是哪一張照片，並回報進度', async () => {
  const progress = [];
  await run('heic_to_jpg', ['a 80x60.heic', 'b 80x60.heic'], { quality: 92 }, p => progress.push(p));
  assert.deepEqual(progress, [0.5, 1]);

  const codec = { ...fakeCodec(), open: async () => { throw new Error('壞檔'); } };
  await assert.rejects(processLocally('heic_to_jpg', [photo('壞 1x1.heic')], { quality: 92 }, () => {}, codec), /「壞 1x1.heic」/);
});

test('瀏覽器沒有背景畫布功能時，照片工具改由伺服器處理', () => {
  const ua = 'Mozilla/5.0 Safari/605';
  assert.equal(canProcessLocally('compress_images', ua, false), false);
  assert.equal(canProcessLocally('compress_images', ua, true), true);
  assert.equal(canProcessLocally('merge_pdf', ua, false), true);
  assert.equal(canProcessLocally('heic_to_jpg', `${ua} Line/13.0`, true), false);
  assert.equal(canProcessLocally('pdf_to_word', ua, true), false);
});
