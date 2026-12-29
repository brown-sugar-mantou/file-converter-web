/** 網站與工具的基本資料。網頁本身與建置時產生的各工具頁面 (prerender.js) 共用這一份 */
export const SITE_NAME = '黑糖饅頭';
export const SITE_URL = 'https://tony-pdf.onrender.com';
export const HOME_TITLE = `${SITE_NAME}｜免費 PDF 與照片工具`;
export const HOME_DESC = '免費、免註冊的線上 PDF 與照片工具：合併、拆分、旋轉刪頁、壓縮、加密解鎖、HEIC 轉 JPG、PDF 與 Word 互轉。';

export const TOOLS = [
  {
    id: 'merge_pdf',
    slug: 'merge-pdf',
    category: 'organize',
    title: '合併PDF',
    desc: '合併多個 PDF 文檔，拖曳卡片即可自由排列順序！',
    badges: ['PDF'],
    iconBg: 'bg-[#FF6B6B]',
    icon: ['M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-5 14H7v-2h7v2zm3-4H7v-2h10v2zm0-4H7V7h10v2z'],
    accept: '.pdf',
    buttonText: '選擇多個 PDF 檔案',
    actionText: '合併 PDF →'
  },
  {
    id: 'split_pdf',
    slug: 'split-pdf',
    category: 'organize',
    title: '拆分PDF',
    desc: '視覺化點選想留下的頁面，或全部拆為獨立單頁。',
    badges: ['PDF'],
    iconBg: 'bg-[#FECA57]',
    icon: ['M9.64 7.64c.23-.5.36-1.05.36-1.64 0-2.21-1.79-4-4-4S2 3.79 2 6s1.79 4 4 4c.59 0 1.14-.13 1.64-.36L10 12l-2.36 2.36C7.14 14.13 6.59 14 6 14c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4c0-.59-.13-1.14-.36-1.64L12 14l7 7h3v-1L9.64 7.64zM6 8c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm0 12c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm6-7.5c-.28 0-.5-.22-.5-.5s.22-.5.5-.5.5.22.5.5-.22.5-.5.5zM19 3l-6 6 2 2 7-7V3h-3z'],
    accept: '.pdf',
    buttonText: '選擇 PDF 檔案',
    actionText: '拆分 PDF →'
  },
  {
    id: 'organize_pdf',
    slug: 'organize-pdf',
    category: 'organize',
    title: 'PDF 旋轉刪頁',
    desc: '單頁旋轉 90°、刪除空白頁、調整前後頁序一氣呵成！',
    badges: ['PDF'],
    iconBg: 'bg-[#FF9F43]',
    icon: ['M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z'],
    accept: '.pdf',
    buttonText: '選擇 PDF 檔案',
    actionText: '儲存整理結果 →'
  },
  {
    id: 'compress_pdf',
    slug: 'compress-pdf',
    category: 'optimize',
    title: 'PDF 極限壓縮',
    desc: '文字維持清晰、可選取，自動逼近目標 MB 或手動壓到最小。',
    badges: ['PDF'],
    iconBg: 'bg-[#48DBFB]',
    icon: ['M19 12h-2v3h-3v2h5v-5zM7 9h3V7H5v5h2V9zm14-6H3c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16.01H3V4.99h18v14.02z'],
    accept: '.pdf',
    buttonText: '選擇 PDF 檔案',
    actionText: '開始極限壓縮 →'
  },
  {
    id: 'compress_images',
    slug: 'compress-photos',
    category: 'optimize',
    title: '照片批次壓縮',
    desc: '多張照片一次縮放瘦身成 JPEG 或 WebP，寄信上傳都方便。',
    badges: ['JPG', 'PNG', 'HEIC'],
    iconBg: 'bg-[#10AC84]',
    icon: ['M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z'],
    accept: '.jpg,.jpeg,.png,.webp,.bmp,.heic,.heif',
    buttonText: '選擇多張照片',
    actionText: '批次極限壓縮 →'
  },
  {
    id: 'images_to_a4_pdf',
    slug: 'photos-to-a4',
    category: 'convert',
    title: '照片排版 A4',
    desc: '多張照片自動依每頁 1 / 2 / 4 張整齊排進 A4 PDF。',
    badges: ['JPG', 'PNG', 'HEIC'],
    iconBg: 'bg-[#EE5253]',
    icon: ['M4 4h7v7H4V4zm9 0h7v7h-7V4zM4 13h7v7H4v-7zm9 0h7v7h-7v-7z'],
    accept: '.jpg,.jpeg,.png,.webp,.bmp,.heic,.heif',
    buttonText: '選擇多張照片',
    actionText: '產生 A4 PDF →'
  },
  {
    id: 'heic_to_jpg',
    slug: 'heic-to-jpg',
    category: 'convert',
    title: 'HEIC 轉 JPG',
    desc: '將蘋果手機的 HEIC 照片快速轉成通用 JPG 並自動轉正。',
    badges: ['HEIC', 'HEIF'],
    iconBg: 'bg-[#FF9F43]',
    icon: [null, 'HEIC'],
    accept: '.heic,.heif',
    buttonText: '選擇 HEIC 照片',
    actionText: '轉換為 JPG →'
  },
  {
    id: 'pdf_to_word',
    slug: 'pdf-to-word',
    category: 'convert',
    title: 'PDF 轉 Word',
    desc: '輕鬆將 PDF 轉為可編輯的 DOCX 文檔。',
    badges: ['PDF', 'DOCX'],
    iconBg: 'bg-[#1DD1A1]',
    icon: [null, 'W'],
    accept: '.pdf',
    buttonText: '選擇 PDF 檔案',
    actionText: '轉換為 Word →'
  },
  {
    id: 'word_to_pdf',
    slug: 'word-to-pdf',
    category: 'convert',
    title: 'Word 轉 PDF',
    desc: '將 DOC 或 DOCX 轉換為 PDF 文檔，保持排版品質。',
    badges: ['DOCX', 'DOC'],
    iconBg: 'bg-[#54A0FF]',
    icon: [null, 'W'],
    accept: '.docx,.doc',
    buttonText: '選擇 Word 文件',
    actionText: '轉換為 PDF →'
  },
  {
    id: 'pdf_to_jpg',
    slug: 'pdf-to-jpg',
    category: 'convert',
    title: 'PDF轉JPG',
    desc: '將 PDF 每一頁快速轉存為高畫質 JPG 圖片。',
    badges: ['PDF', 'JPG'],
    iconBg: 'bg-[#FECA57]',
    icon: ['M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z'],
    accept: '.pdf',
    buttonText: '選擇 PDF 檔案',
    actionText: '轉換為 JPG →'
  },
  {
    id: 'jpg_to_pdf',
    slug: 'jpg-to-pdf',
    category: 'convert',
    title: 'JPG轉PDF',
    desc: '將多張圖片依序合併轉換為一份 PDF 文件。',
    badges: ['JPG', 'PNG'],
    iconBg: 'bg-[#FF6B6B]',
    icon: ['M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-5 14H7v-2h7v2zm3-4H7v-2h10v2zm0-4H7V7h10v2z'],
    accept: '.jpg,.jpeg,.png',
    buttonText: '選擇多張圖片',
    actionText: '合併為 PDF →'
  },
  {
    id: 'security_pdf',
    slug: 'protect-pdf',
    category: 'security',
    title: 'PDF 加密 / 解鎖',
    desc: '幫重要 PDF 設定開啟密碼，或移除已知密碼的 PDF 限制。',
    badges: ['PDF', 'AES-256'],
    iconBg: 'bg-[#5F27CD]',
    icon: ['M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z'],
    accept: '.pdf',
    buttonText: '選擇 PDF 檔案',
    actionText: '執行安全處理 →'
  }
];

export const toolPath = (tool) => `/${tool.slug}`;
export const toolTitle = (tool) => `${tool.title}｜${SITE_NAME}`;

/** 由網址找出對應的工具；首頁或不存在的網址回傳 undefined */
export const findToolByPath = (path) => TOOLS.find(tool => toolPath(tool) === path.replace(/\/$/, ''));
