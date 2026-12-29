/**
 * 把畫布塗白 (JPEG 沒有透明)，並確認畫布真的能用。有兩種情況瀏覽器不會報錯，輸出卻是壞的：
 * 1. 尺寸超過手機上限，只會得到一片透明
 * 2. 開啟防追蹤的瀏覽器會把畫布內容換成雜訊
 */
export const fillWhite = (ctx) => {
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  if (ctx.getImageData(0, 0, 1, 1).data.some(value => value < 250)) {
    throw new Error('圖片尺寸太大，或瀏覽器的隱私設定限制了圖片處理');
  }
};
