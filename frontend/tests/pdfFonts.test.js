import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createWatcher } from '../src/pdfToJpg.js';

const pdfjs = createRequire(import.meta.url)('pdfjs-dist/legacy/build/pdf.js');

/** 載入每一頁用到的字型，回傳是否安全到可以在瀏覽器轉成圖片 */
const canRender = async (fixture) => {
  const data = new Uint8Array(readFileSync(new URL(`./fixtures/${fixture}`, import.meta.url)));
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false, verbosity: 0 }).promise;
  const watcher = createWatcher();
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    watcher.watch(page);
    await page.getOperatorList();
  }
  return !watcher.incomplete;
};

test('中文字型沒有內嵌的 PDF 會漏字，必須交給伺服器', async () => {
  assert.equal(await canRender('cjk-not-embedded.pdf'), false);
});

test('字型有內嵌，或只用標準英文字型的 PDF 可以在瀏覽器處理', async () => {
  assert.equal(await canRender('embedded.pdf'), true);
  assert.equal(await canRender('helvetica.pdf'), true);
});

test('圖片解不開的 PDF 會變成空白，必須交給伺服器', async () => {
  assert.equal(await canRender('broken-image.pdf'), false);
});
