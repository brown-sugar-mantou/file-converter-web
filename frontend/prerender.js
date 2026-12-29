import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HOME_DESC, HOME_TITLE, SITE_NAME, SITE_URL, TOOLS, toolPath, toolTitle } from './src/tools.js';

const PLACEHOLDER = '<!--page-meta-->';

const escapeHtml = (text) => text
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const pageMeta = (title, desc, path) => {
  const [t, d, url] = [title, desc, SITE_URL + path].map(escapeHtml);
  return [
    `<title>${t}</title>`,
    `<meta name="description" content="${d}" />`,
    `<link rel="canonical" href="${url}" />`,
    '<meta property="og:type" content="website" />',
    '<meta property="og:locale" content="zh_TW" />',
    `<meta property="og:site_name" content="${escapeHtml(SITE_NAME)}" />`,
    `<meta property="og:title" content="${t}" />`,
    `<meta property="og:description" content="${d}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${SITE_URL}/og.png" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta name="twitter:card" content="summary_large_image" />'
  ].join('\n    ');
};

const HOME_META = pageMeta(HOME_TITLE, HOME_DESC, '/');

export const insertHomeMeta = (html) => html.replace(PLACEHOLDER, () => HOME_META);

/**
 * 產生每個工具的 HTML 與給搜尋引擎的檔案，回傳 { 檔名: 內容 }。
 * LINE、Facebook 產生預覽時不會執行 JavaScript，所以標題與說明必須直接寫在各頁的 HTML 裡
 */
export const renderToolPages = (homeHtml) => {
  if (!homeHtml.includes(HOME_META)) throw new Error('index.html 裡找不到首頁的標題與說明');
  const pages = Object.fromEntries(TOOLS.map(tool => [
    `${tool.slug}.html`,
    homeHtml.replace(HOME_META, () => pageMeta(toolTitle(tool), tool.desc, toolPath(tool)))
  ]));
  const urls = ['/', ...TOOLS.map(toolPath)].map(path => `  <url><loc>${SITE_URL}${path}</loc></url>`);
  pages['sitemap.xml'] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    ''
  ].join('\n');
  pages['robots.txt'] = `User-agent: *\nDisallow: /api/\n\nSitemap: ${SITE_URL}/sitemap.xml\n`;
  return pages;
};

/** Vite 外掛：建置完成後，在輸出目錄補上每個工具的頁面 */
export const toolPages = () => {
  let outDir;
  return {
    name: 'tool-pages',
    configResolved(config) { outDir = config.build.outDir; },
    transformIndexHtml: insertHomeMeta,
    closeBundle() {
      const home = readFileSync(join(outDir, 'index.html'), 'utf8');
      for (const [name, content] of Object.entries(renderToolPages(home))) writeFileSync(join(outDir, name), content);
    }
  };
};
