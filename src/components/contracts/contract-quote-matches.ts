import type { ContractAnchor } from "@/lib/contract";

type Position = { item: number; start: number; end: number };
export type QuoteHit = Pick<ContractAnchor, "page" | "rects"> & {
  before: string; text: string; after: string;
};

const normalize = (s: string) => s.normalize("NFC").replace(/\s+/gu, " ");
const word = /[\p{L}\p{N}\p{M}_]/u;

export function pageQuotes(items: {str: string; hasEOL: boolean}[], quote: string) {
  const needle = normalize(quote.trim());
  const matches: (Pick<QuoteHit, "before" | "text" | "after"> & {first: Position; last: Position})[] = [];
  if (!needle) return matches;
  const parts = items.map(({str, hasEOL}) => hasEOL ? str + "\n" : str);
  const raw = parts.join("");
  const text = normalize(raw);
  // Chỉ dò chữ theo nghĩa đen. Không dùng trực tiếp nội dung hợp đồng làm biểu thức.
  const literal = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu");
  if (!literal.test(text)) return matches;
  literal.lastIndex = 0;

  // Chỉ trang có cụm trùng mới cần bản đồ từ chữ đã chuẩn hóa về chỉ số UTF-16
  // của PDF.js. Một dấu tiếng Việt đôi khi nằm ở mảnh chữ khác với nguyên âm.
  let item = 0, start = 0;
  function position(offset: number): Position {
    while (item < parts.length - 1 && start + parts[item].length <= offset) {
      start += parts[item++].length;
    }
    return {item, start:offset-start, end:offset-start+1};
  }
  const offsets: number[] = [];
  for (const group of raw.matchAll(/\s+|\S\p{M}*/gu)) {
    const size = normalize(group[0]).length;
    for (let i=0; i<size; i++) offsets.push(group.index);
  }
  offsets.push(raw.length);
  for (const match of text.matchAll(literal)) {
    const i = match.index, end = i + match[0].length;
    // Tránh gợi ý một phần số hoặc một phần từ dài hơn.
    if ((word.test(needle[0]) && word.test(text[i-1] ?? "")) ||
        (word.test(needle.at(-1)!) && word.test(text[end] ?? ""))) continue;
    matches.push({
      first:position(offsets[i]), last:position(offsets[end]-1), text:match[0],
      before:text.slice(Math.max(0,i-32), i), after:text.slice(end,end+32),
    });
  }
  return matches;
}

export function overlapsSelection(hit: Pick<QuoteHit, "page" | "rects">, anchor: ContractAnchor) {
  return hit.page === anchor.page && hit.rects.some(r => anchor.rects.some(a =>
    Math.abs(r.x+r.width/2 - a.x-a.width/2) < Math.max(r.width,a.width)/2 &&
    Math.abs(r.y+r.height/2 - a.y-a.height/2) < Math.max(r.height,a.height)/2));
}
