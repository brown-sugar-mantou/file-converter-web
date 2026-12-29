import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zipBlobs } from '../src/zip.js';

test('ZIP 可以用標準工具解開，中文檔名與內容完整', async () => {
  const zip = await zipBlobs([
    { name: '第1頁 貓.jpg', blob: new Blob(['hello']) },
    { name: 'b.jpg', blob: new Blob([new Uint8Array(300000).fill(7)]) },
    { name: '空的.txt', blob: new Blob([]) }
  ]);
  const path = join(mkdtempSync(join(tmpdir(), 'zip-')), 'a.zip');
  writeFileSync(path, Buffer.from(await zip.arrayBuffer()));
  const script = `
import json, sys, zipfile
z = zipfile.ZipFile(sys.argv[1])
assert z.testzip() is None
print(json.dumps([[i.filename, i.file_size, z.read(i)[:5].hex()] for i in z.infolist()]))`;
  assert.deepEqual(JSON.parse(execFileSync('python3', ['-c', script, path])), [
    ['第1頁 貓.jpg', 5, Buffer.from('hello').toString('hex')], ['b.jpg', 300000, '0707070707'], ['空的.txt', 0, '']
  ]);
});
