import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SITE_NAME, SITE_URL, TOOLS, findToolByPath, toolPath } from '../src/tools.js';
import { insertHomeMeta, renderToolPages } from '../prerender.js';

const template = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('每個工具都有自己的網址，而且能從網址找回工具', () => {
  assert.equal(TOOLS.length, 12);
  assert.equal(new Set(TOOLS.map(toolPath)).size, 12);
  for (const tool of TOOLS) {
    assert.match(toolPath(tool), /^\/[a-z0-9-]+$/);
    assert.equal(findToolByPath(toolPath(tool)), tool);
    assert.equal(findToolByPath(`${toolPath(tool)}/`), tool);
  }
  for (const path of ['/', '/index.html', '/unknown', '/merge-pdf/extra']) assert.equal(findToolByPath(path), undefined);
});

test('每一頁都有專屬的標題、說明與分享預覽，不需要執行 JavaScript', () => {
  const home = insertHomeMeta(template);
  const pages = { 'index.html': home, ...renderToolPages(home) };
  const pick = (html, re) => html.match(re)?.[1];
  assert.equal(pick(home, /<title>(.*?)<\/title>/), `${SITE_NAME}｜免費 PDF 與照片工具`);

  for (const tool of TOOLS) {
    const html = pages[`${tool.slug}.html`];
    const url = `${SITE_URL}${toolPath(tool)}`;
    assert.equal(pick(html, /<title>(.*?)<\/title>/), `${tool.title}｜${SITE_NAME}`);
    assert.equal(pick(html, /<link rel="canonical" href="(.*?)"/), url);
    assert.equal(pick(html, /<meta property="og:url" content="(.*?)"/), url);
    assert.equal(pick(html, /<meta property="og:title" content="(.*?)"/), `${tool.title}｜${SITE_NAME}`);
    assert.equal(pick(html, /<meta name="description" content="(.*?)"/), tool.desc);
    assert.equal(html.match(/<title>/g).length, 1);
    assert.match(html, /<div id="app">/);
  }
  assert.match(home, /og:image" content="https:\/\/[^"]+\/og\.png"/);
});

test('sitemap 列出首頁與所有工具，robots.txt 指向它', () => {
  const pages = renderToolPages(insertHomeMeta(template));
  const urls = [...pages['sitemap.xml'].matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);
  assert.deepEqual(urls, [`${SITE_URL}/`, ...TOOLS.map(t => SITE_URL + toolPath(t))]);
  assert.match(pages['robots.txt'], new RegExp(`Sitemap: ${SITE_URL}/sitemap.xml`));
  assert.match(pages['robots.txt'], /Disallow: \/api\//);
});
