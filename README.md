# DocuMorph Pro - 現代化多功能檔案轉換 Web 平台

由桌面端 PyQt6 專案全面現代化轉移之 Web 專案，採用 FastAPI (後端) + Vue 3 / Vite / Tailwind CSS (前端)。

## 系統特性
- 📑 **PDF 合併/拆分**：自訂範圍、全部分解、定額分卷，支援流暢卡片排序。
- 🖼️ **PDF ↔ JPG/PNG**：採用 PyMuPDF 核心高速光柵化，自動垃圾回收防記憶體洩漏。
- 📝 **PDF 轉 Word**：整合 pdf2docx 高精確度文件結構解析。
- 📄 **Word 轉 PDF**：跨平台使用 LibreOffice Headless 轉換，免 Windows COM 依賴。
- ⚡ **本機處理**：合併、拆分、旋轉刪頁、JPG 轉 PDF、PDF 轉 JPG 與所有照片工具直接在瀏覽器完成，檔案不必上傳；含表單或字型沒內嵌的 PDF 等特殊檔案，以及 LINE / FB / IG 內建瀏覽器，會自動改由伺服器處理。
- 🔗 **獨立網址**：每個工具有自己的頁面（例如 `/merge-pdf`）、標題與分享預覽，由 `frontend/prerender.js` 在建置時產生。網站名稱、網址與工具清單在 `frontend/src/tools.js`。
- 🗜️ **PDF 壓縮**：預設只重壓頁內圖片，文字與連結維持可選取；也可改成整頁圖片以追求最小體積。
- 📦 **自動打包**：多檔案轉換完成後自動封裝為 .zip 供單鍵下載。
- ⏳ **生命週期防禦**：背景定時自動銷毀 30 分鐘前過期暫存檔案。

## 目錄架構
- `backend/`: FastAPI 後端程式碼、Dockerfile、轉檔服務引擎
- `frontend/`: Vue 3 + Vite + Tailwind CSS 前端專案

## 使用限制
- 單次上傳總量上限 100 MB，可用環境變數 `MAX_UPLOAD_MB` 調整（同時要改 `frontend/src/App.vue` 的 `SERVER_LIMITS`）。
- 照片類工具在瀏覽器處理時單次最多 100 張 / 500 MB，改由伺服器處理時為 20 張 / 50 MB。
- PyMuPDF 不支援多執行緒，轉檔會排隊一件一件處理，期間網站仍可正常瀏覽。

## 開發
```bash
# 後端（http://127.0.0.1:8000）
cd backend && pip install -r requirements-dev.txt
uvicorn app.main:app --reload
pytest

# 前端（http://127.0.0.1:5173，/api 會轉給後端）
cd frontend && npm install && npm run dev
npm test   # 瀏覽器端處理與頁面產生的測試
```

正式環境由後端直接提供 `backend/static` 內的前端檔案。修改前端後，執行 `npm run build`，再用 `frontend/dist` 的內容整個取代 `backend/static`。

## 第三方元件
瀏覽器內的 HEIC 解碼使用 [libheif-js](https://github.com/catdad-experiments/libheif-js)（LGPL-3.0），以獨立檔案載入，未經修改。
