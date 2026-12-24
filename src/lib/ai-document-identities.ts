// Chỉ tạo trong phạm vi một lần đọc. Không chuyển bảng này sang client, DB hoặc lượt AI sau.
export type DocumentLine = { id: string; text: string; quote: string; location: string };
export type Identity = { id: string; value: string; code: string };

export function normalizedSource(text: string) {
  return text.normalize("NFC").replace(/\s+/gu, " ").trim();
}

const word = /[\p{L}\p{M}\p{N}]/u;
export function sourceSpan(text: string, value: string) {
  const haystack = text.toLowerCase(), needle = normalizedSource(value).toLowerCase();
  if (!needle) return;
  for (let i = haystack.indexOf(needle); i >= 0; i = haystack.indexOf(needle, i + 1)) {
    const end = i + needle.length;
    if (i && word.test(needle[0]) && word.test(text[i - 1])) continue;
    if (word.test(needle.at(-1)!) && word.test(text[end] ?? "")) continue;
    return { start: i, end, value: text.slice(i, end) };
  }
}

// Tên trong bảng Word hoặc PDF có thể nằm trên nhiều dòng liên tiếp.
export function sourceGroup(lines: DocumentLine[], index: number, value: string, limit = 4) {
  if (index < 0 || index >= lines.length) return;
  const group: DocumentLine[] = [];
  for (const line of lines.slice(index, index + limit)) {
    group.push(line);
    const span = sourceSpan(group.map(l => l.text).join(" "), value);
    if (!span) continue;
    if (span.start >= group[0].text.length) return;
    const quote = group.map(l => l.quote).join(" ");
    if (sourceSpan(quote, span.value)) return { span, quote, group };
    return;
  }
}

// AI chọn vai trò. Mã chỉ có ý nghĩa trong tài liệu đang đọc.
const codePattern = /^(?:DOANH_NGHIEP|DAI_DIEN|NHAN_SU|MST|TAI_KHOAN|NGAN_HANG|DIA_CHI|SDT|EMAIL|GIAY_TO|SO_HD|DINH_DANH|GIA_TRI|NGAY)(?:_[A-Z])?(?:_\d{1,3})?$/u;

export class DocumentIdentities {
  private readonly replacements = new Map<string, string>();
  private readonly codes = new Set<string>();
  private sequence = 0;

  remember(value: string, code: string) {
    const key = normalizedSource(value).toLowerCase();
    if (!key || this.replacements.has(key)) return this.replacements.get(key);
    let token = "[" + code + "]";
    if (!codePattern.test(code) || this.codes.has(token)) {
      const kind = codePattern.test(code) ? code.replace(/_\d+$/u, "") : "DINH_DANH";
      do { token = "[" + kind + "_" + ++this.sequence + "]"; } while (this.codes.has(token));
    }
    this.codes.add(token);
    this.replacements.set(key, token);
    return token;
  }

  learn(lines: DocumentLine[], identities: Identity[]) {
    const byId = new Map(lines.map((line, index) => [line.id, index]));
    const aliases = new Map<string, string>();
    for (const { id, value, code } of identities) {
      if (this.codes.has(value)) continue;
      const match = sourceGroup(lines, byId.get(id) ?? -1, value);
      if (!match) throw new Error("Định danh không khớp văn bản gốc.");
      const existing = aliases.get(code);
      if (existing) {
        this.replacements.set(normalizedSource(match.span.value).toLowerCase(), existing);
      } else {
        const token = this.remember(match.span.value, code);
        if (token && codePattern.test(code)) aliases.set(code, token);
      }
    }
  }

  // Chỉ khôi phục khi mã thực sự có trên dòng đã gửi và trỏ tới đúng một giá trị ở dòng gốc.
  originalValue(line: DocumentLine, token: string) {
    if (!this.codes.has(token) || !line.text.includes(token) || line.quote.includes(token)) return;
    let value: string | undefined;
    for (const [alias, code] of this.replacements) {
      if (code !== token) continue;
      const match = sourceSpan(line.quote, alias);
      if (!match) continue;
      if (value) return;
      value = match.value;
    }
    return value;
  }

  mask(lines: DocumentLine[]) {
    if (!this.replacements.size) return lines;
    // Ghép cả các dòng để thay được tên đã biết khi tài liệu xuống dòng. Ưu tiên cụm dài.
    const keys = [...this.replacements.keys()].sort((a, b) => b.length - a.length);
    const pattern = new RegExp(keys.map(key => {
      const escaped = key.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
      return (word.test(key[0]) ? "(?<![\\p{L}\\p{M}\\p{N}])" : "") + escaped +
        (word.test(key.at(-1)!) ? "(?![\\p{L}\\p{M}\\p{N}])" : "");
    }).join("|"), "giu");
    const text = lines.map(l => l.quote).join(" ");
    const result = lines.map(l => ({ ...l, text: "" }));
    let index = 0, start = 0, cursor = 0;
    const copyUntil = (end: number, keep: boolean) => {
      while (cursor < end) {
        const line = result[index], next = start + line.quote.length;
        if (keep) line.text += text.slice(cursor, Math.min(end, next));
        cursor = Math.min(end, next + 1);
        if (cursor > next) { index++; start = cursor; }
      }
    };
    for (const match of text.matchAll(pattern)) {
      copyUntil(match.index, true);
      result[index].text += this.replacements.get(match[0].toLowerCase());
      copyUntil(match.index + match[0].length, false);
    }
    copyUntil(text.length, true);
    return result;
  }
}
