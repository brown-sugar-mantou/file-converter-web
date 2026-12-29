import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.js?url';

// PDF.js 體積很大，真的選了 PDF 才載入，首頁才會快
let pdfjsPromise = null;
const loadPdfjs = () => {
  pdfjsPromise ??= import('pdfjs-dist').then(lib => {
    lib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    return lib;
  }).catch(err => {
    pdfjsPromise = null;
    throw err;
  });
  return pdfjsPromise;
};

export const openPdf = async (file) => {
  const pdfjs = await loadPdfjs();
  const data = await file.arrayBuffer();
  // isEvalSupported: false 用來防堵 CVE-2024-4367（惡意 PDF 可在網頁中執行程式）
  return pdfjs.getDocument({ data, isEvalSupported: false }).promise;
};
