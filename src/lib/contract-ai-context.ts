import { AI_LIMITS } from "./ai-config";
import { normalizedSource, type DocumentLine } from "./ai-document-identities";

export type Format = "docx" | "pdf";
export type ContractContextLine = DocumentLine;
export type Company = { ten_cong_ty: string; ma_so_thue: string | null };

// Chỉ phân ranh bố cục. Không loại câu có từ "đại diện", "địa chỉ", "chữ ký"...
const article = /^(?:điều|chương|mục|article|section)\s+(?:\d+|[ivx]+|một)(?:\s|[.：:)]|$)/iu;
const signature = /^(?:đại diện(?: hợp pháp)? (?:của )?(?:các )?bên(?:\s+(?:[a-z]|mua|bán|cho thuê|thuê|giao|nhận|thứ nhất|thứ hai|cung cấp|sử dụng))?|chữ ký (?:của )?các bên|bên [a-z]\s+bên [a-z]|ký[, ]+ghi rõ họ tên|ký và đóng dấu|signatures?)(?:\s+đại diện bên .{1,24})?(?:\s*\(.*\))?\s*[:：]?$/iu;
const signHere = /^\(?\s*ký(?: tên)?(?:[, ]+| và )(?:ghi rõ|đóng dấu|ghi họ tên|ghi đầy đủ)/iu;

export function sourceLines(fragments: string[], format: Format) {
  const lines: DocumentLine[] = [];
  for (const [index, fragment] of fragments.entries()) {
    const location = (format === "pdf" ? "Trang " : "Đoạn ") + (index + 1);
    for (const raw of fragment.split(/[\r\n]+/u)) {
      let quote = normalizedSource(raw);
      const previous = lines.at(-1);
      // PDF có thể ngắt ngay giữa một khoảng ngày hoặc đơn vị đo trên cùng trang.
      if (format === "pdf" && previous?.location === location &&
        previous.quote.length + quote.length + 1 <= AI_LIMITS.contracts.lineChars &&
        (/^đến(?: hết)? ngày /iu.test(quote) || (/ngày$/iu.test(previous.quote) && /^\d/u.test(quote)) ||
          (/\/m$/iu.test(previous.quote) && /^[23]$/u.test(quote)))) {
        previous.text = previous.quote += " " + quote;
        continue;
      }
      while (quote) {
        const limit = AI_LIMITS.contracts.lineChars;
        let end = quote.length;
        if (end > limit) {
          const space = quote.lastIndexOf(" ", limit);
          end = space > 0 ? space : limit;
        }
        const part = quote.slice(0, end);
        lines.push({ id: "", quote: part, text: part, location });
        quote = quote.slice(end).trimStart();
      }
    }
  }
  // Dòng tên người đại diện ở giữa điều khoản không phải điểm kết thúc tài liệu.
  const lastArticle = lines.findLastIndex(line => article.test(line.quote));
  const stop = lines.findIndex(({ quote }, i) => i > lastArticle && (signHere.test(quote) ||
    (signature.test(quote) && (lines.slice(i + 1, i + 5).some(l => signHere.test(l.quote) || signature.test(l.quote)) ||
      i >= lines.length / 2))));
  return stop < 0 ? lines : lines.slice(0, stop);
}

export function documentParts(fragments: string[], format: Format) {
  const lines = sourceLines(fragments, format);
  const { partChars, articlesPerPart } = AI_LIMITS.contracts;
  const parts: DocumentLine[][] = [];
  const first = lines.findIndex(line => article.test(line.quote));
  const pageEnd = format === "pdf" ? lines.findIndex(l => l.location !== lines[0].location) : -1;
  // Không có tiêu đề chuẩn vẫn đọc đủ văn bản, kể cả tệp chỉ có một đoạn.
  const split = first >= 0 ? first : pageEnd > 0 ? pageEnd : Math.ceil(lines.length / 2);
  let current: DocumentLine[] = [], size = 0, headings = 0;
  let clauseId = 0;
  for (const [index, line] of lines.entries()) {
    const heading = article.test(line.quote);
    if (current.length && (index === split || size + line.quote.length > partChars ||
      (heading && headings >= articlesPerPart))) {
      parts.push(current);
      current = [];
      size = headings = 0;
    }
    current.push({ ...line, id: !parts.length && split > 0 ? "H" + (index + 1) : "C" + ++clauseId });
    if (heading) headings++;
    size += line.quote.length + 32;
  }
  if (current.length) parts.push(current);
  return parts;
}
