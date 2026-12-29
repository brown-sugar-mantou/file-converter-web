import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { unzipSync } from 'fflate';
import { canProcessLocally, parsePageRanges, processLocally } from '../src/localTools.js';

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0 Safari/537.36';

const fixture = (name, pages = null) => ({
  name, pages, rawFile: new File([readFileSync(new URL(`./fixtures/${name}`, import.meta.url))], name)
});

// 用不同頁寬辨認頁面：第 n 頁的寬度是 base + n
const makePdf = async (name, count, base = 100) => {
  const doc = await PDFDocument.create();
  for (let i = 1; i <= count; i++) doc.addPage([base + i, 300]);
  return { name, pages: count, rawFile: new File([await doc.save()], name) };
};

const load = async (blob) => PDFDocument.load(await blob.arrayBuffer());
const widths = (doc) => doc.getPages().map(p => Math.round(p.getWidth()));

const allStreamText = (doc) => doc.context.enumerateIndirectObjects()
  .filter(([, obj]) => obj instanceof PDFRawStream)
  .map(([, obj]) => { try { return Buffer.from(decodePDFRawStream(obj).decode()).toString('latin1'); } catch { return ''; } })
  .join('\n');

const linkTargets = (doc, pageIndex) => {
  const refs = doc.getPages().map(p => p.ref);
  const annots = doc.getPage(pageIndex).node.Annots();
  return annots.asArray().map(ref => doc.context.lookup(ref, PDFDict)).flatMap(annot => {
    const action = annot.lookupMaybe(PDFName.of('A'), PDFDict);
    const dest = annot.lookup(PDFName.of('Dest')) ?? action?.lookup(PDFName.of('D'));
    return dest instanceof PDFArray ? [refs.indexOf(dest.get(0))] : [];
  });
};

test('合併會照順序輸出所有頁面', async () => {
  const { blob, filename } = await processLocally('merge_pdf', [await makePdf('b.pdf', 2, 200), await makePdf('a.pdf', 3, 100)], {});
  assert.deepEqual(widths(await load(blob)), [201, 202, 101, 102, 103]);
  assert.equal(filename, '合併完成文件.pdf');
  assert.equal(blob.type, 'application/pdf');
});

test('合併後頁內連結仍指向正確的頁面', async () => {
  const { blob } = await processLocally('merge_pdf', [await makePdf('a.pdf', 3), fixture('links.pdf', 4)], {});
  assert.deepEqual(linkTargets(await load(blob), 3).sort(), [4, 5]);
});

test('自選頁面拆分只留下指定頁，並依頁碼排序', async () => {
  const { blob, filename } = await processLocally('split_pdf', [await makePdf('報告.v2.pdf', 6)], { mode: 'ranges', rangesStr: '5, 1-2, 2' });
  assert.deepEqual(widths(await load(blob)), [101, 102, 105]);
  assert.equal(filename, '報告.v2_提取頁.pdf');
});

test('全部拆單頁會打包成 ZIP，每頁一個檔案', async () => {
  const { blob, filename } = await processLocally('split_pdf', [await makePdf('報告.pdf', 3)], { mode: 'all_single' });
  const entries = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  assert.equal(filename, '轉換成果打包.zip');
  assert.deepEqual(Object.keys(entries), ['報告_第1頁.pdf', '報告_第2頁.pdf', '報告_第3頁.pdf']);
  assert.deepEqual(widths(await PDFDocument.load(entries['報告_第2頁.pdf'])), [102]);
});

test('只有一頁的 PDF 拆單頁時直接給 PDF', async () => {
  const { filename } = await processLocally('split_pdf', [await makePdf('單頁.pdf', 1)], { mode: 'all_single' });
  assert.equal(filename, '單頁_第1頁.pdf');
});

test('旋轉刪頁會套用新順序，並疊加原本的旋轉角度', async () => {
  const src = await PDFDocument.create();
  for (let i = 1; i <= 3; i++) src.addPage([100 + i, 300]);
  const { degrees } = await import('pdf-lib');
  src.getPage(2).setRotation(degrees(270));
  const file = { name: 'x.pdf', pages: 3, rawFile: new File([await src.save()], 'x.pdf') };
  const { blob, filename } = await processLocally('organize_pdf', [file], { pages: [{ page: 3, rotate: 180 }, { page: 1, rotate: 0 }] });
  const doc = await load(blob);
  assert.deepEqual(widths(doc), [103, 101]);
  assert.deepEqual(doc.getPages().map(p => p.getRotation().angle), [90, 0]);
  assert.equal(filename, 'x_整理完成.pdf');
});

test('被刪除的頁面內容不會殘留在檔案裡，即使還有連結指向它', async () => {
  const before = await load(fixture('links.pdf').rawFile);
  const marker = (n) => new RegExp(Buffer.from(`LINK-${n}`).toString('hex'), 'i');
  assert.match(allStreamText(before), marker(2));

  const { blob } = await processLocally('organize_pdf', [fixture('links.pdf', 4)], { pages: [{ page: 1, rotate: 0 }, { page: 3, rotate: 0 }] });
  const doc = await load(blob);
  const text = allStreamText(doc);
  assert.match(text, marker(1));
  assert.match(text, marker(3));
  assert.doesNotMatch(text, marker(2));
  assert.doesNotMatch(text, marker(4));
  assert.deepEqual(linkTargets(doc, 0).filter(i => i >= 0), [1]);
});

for (const [name, pages, why] of [
  ['form.pdf', 2, '含表單欄位'],
  ['owneronly.pdf', 2, '有編輯權限密碼'],
  ['links.pdf', 99, '頁數與預覽不一致，代表解析可能有誤'],
  ['links.pdf', null, '預覽時就無法開啟'],
]) {
  test(`交給伺服器處理：${why}`, async () => {
    await assert.rejects(processLocally('merge_pdf', [await makePdf('a.pdf', 1), fixture(name, pages)], {}));
  });
}

test('圖片依序轉成 PDF，每張一頁', async () => {
  const { blob, filename } = await processLocally('jpg_to_pdf', [fixture('plain.jpg'), fixture('plain.png')], {});
  const doc = await load(blob);
  assert.deepEqual(doc.getPages().map(p => p.getSize()), [{ width: 45, height: 22.5 }, { width: 45, height: 22.5 }]);
  assert.equal(filename, '圖片合併.pdf');
});

test('有標示 DPI 的掃描圖維持實際紙張大小', async () => {
  const { blob } = await processLocally('jpg_to_pdf', [fixture('scan300.jpg'), fixture('scan300.png')], {});
  for (const page of (await load(blob)).getPages()) {
    assert.ok(Math.abs(page.getWidth() - 14.4) < 0.05, `寬度 ${page.getWidth()}`);
  }
});

test('手機直拍照片會依 EXIF 轉正', async () => {
  const { blob } = await processLocally('jpg_to_pdf', [fixture('rotated.jpg')], {});
  assert.deepEqual((await load(blob)).getPage(0).getSize(), { width: 22.5, height: 45 });
});

test('副檔名與實際內容不符，或鏡像照片，交給伺服器處理', async () => {
  await assert.rejects(processLocally('jpg_to_pdf', [fixture('actually-webp.jpg')], {}));
  await assert.rejects(processLocally('jpg_to_pdf', [fixture('mirrored.jpg')], {}));
});

test('頁碼範圍解析', () => {
  assert.deepEqual(parsePageRanges('1-3, 5, 8-10', 9), [1, 2, 3, 5, 8, 9]);
  assert.deepEqual(parsePageRanges('3-1, 2', 9), [1, 2, 3]);
  assert.deepEqual(parsePageRanges('0, 99, abc, 2-, -, 1.5', 9), []);
});

test('只有指定工具會在瀏覽器處理', () => {
  for (const id of ['merge_pdf', 'split_pdf', 'organize_pdf', 'jpg_to_pdf']) assert.ok(canProcessLocally(id, CHROME), id);
  for (const id of ['compress_pdf', 'pdf_to_word', 'word_to_pdf', 'security_pdf']) assert.ok(!canProcessLocally(id, CHROME), id);
});

test('LINE、Facebook、IG 內建瀏覽器無法儲存本機產生的檔案，改走伺服器', () => {
  for (const ua of [
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari Line/14.10.0',
    'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36 [FBAN/EMA;FBAV/420.0]',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 340.0',
  ]) assert.ok(!canProcessLocally('merge_pdf', ua), ua);
});
