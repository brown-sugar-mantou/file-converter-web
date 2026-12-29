export const stemOf = (name) => name.replace(/\.[^.]*$/, '');

/** 取得每個檔案的主檔名，重複的加上 (2)、(3)，輸出時才不會互相覆蓋 */
export const uniqueStems = (names) => {
  const used = new Set();
  return names.map((name) => {
    const stem = stemOf(name);
    let candidate = stem;
    for (let n = 2; used.has(candidate.toLowerCase()); n++) candidate = `${stem} (${n})`;
    used.add(candidate.toLowerCase());
    return candidate;
  });
};
