const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});

const crc32 = (bytes) => {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
};

const pack = (fields) => {
  const view = new DataView(new ArrayBuffer(fields.reduce((sum, [size]) => sum + size, 0)));
  let pos = 0;
  for (const [size, value] of fields) {
    if (size === 2) view.setUint16(pos, value, true);
    else view.setUint32(pos, value, true);
    pos += size;
  }
  return view.buffer;
};

const UTF8_NAMES = 0x0800;
const DOS_DATE_1980_01_01 = 0x0021;

/**
 * 把多個 { name, blob } 打包成不壓縮的 ZIP (照片與 PDF 本身已壓縮過)。
 * 一次只讀一個檔案進記憶體，成品直接引用原本的 Blob，手機打包上百張照片才不會記憶體不足
 */
export const zipBlobs = async (files) => {
  const parts = [];
  const directory = [];
  let offset = 0;
  for (const { name, blob } of files) {
    const encodedName = new TextEncoder().encode(name);
    const crc = crc32(new Uint8Array(await blob.arrayBuffer()));
    const common = [
      [2, 20], [2, UTF8_NAMES], [2, 0], [2, 0], [2, DOS_DATE_1980_01_01],
      [4, crc], [4, blob.size], [4, blob.size], [2, encodedName.length], [2, 0]
    ];
    parts.push(pack([[4, 0x04034B50], ...common]), encodedName, blob);
    directory.push(pack([[4, 0x02014B50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]), encodedName);
    offset += 30 + encodedName.length + blob.size;
  }
  const directorySize = directory.reduce((sum, part) => sum + part.byteLength, 0);
  const end = pack([[4, 0x06054B50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, directorySize], [4, offset], [2, 0]]);
  return new Blob([...parts, ...directory, end], { type: 'application/zip' });
};

/** 只有一個檔案就直接給，多個才打包 */
export const packageFiles = async (files) => files.length === 1
  ? { blob: files[0].blob, filename: files[0].name }
  : { blob: await zipBlobs(files), filename: '轉換成果打包.zip' };
