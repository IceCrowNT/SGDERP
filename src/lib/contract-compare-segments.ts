import { alignLayout, whiteGap, type PageLayout } from "./contract-compare-layout";
import type { PageLine, ReadPage } from "./contract-compare-read";

type Band = { from: number; until: number; top: number; bottom: number };
export type CompareSegment = {
  page: number;
  kind: "party" | "identity" | "clauses" | "signature";
  original: Band;
  scan: Band;
};

const party = /(?:^|\s)(?:\d+[.)]\s*)?bên\s*(?:mua|bán|cho thuê|thuê|giao|nhận|cung cấp)?\s*\(?bên\s+[a-z]\)?\s*[:：]|^\s*(?:\d+[.)]\s*)?bên [a-z]\s*[:：]/iu;
const signature = /^(?:bên bán bên mua|bên mua bên bán|đại diện (?:của )?bên [a-z]|người lập ký nháy|chữ ký (?:của )?các bên)(?:\s|$)/iu;
const named = /(?:^|[^\p{L}])(?:Ông|ông|Bà|bà|ÔNG|BÀ|Mr|Ms|Mrs|Họ và tên|Họ tên)[:.\s]+\p{Lu}\p{L}*/u;
const surnames = "Nguyễn|Trần|Lê|Phạm|Hoàng|Huỳnh|Phan|Vũ|Võ|Đặng|Bùi|Đỗ|Hồ|Ngô|Dương|Lý|Tạ|Đào|Đinh|Mai|Hà|Trịnh|Đoàn|Mạc|Cao|Lưu|Đồng|Trương|Vương|Bạch|Đàm|Văn";
const surname = new RegExp(String.raw`(?:^|[^\p{L}])(?:${surnames}|${surnames.toUpperCase()})(?:\s+\p{Lu}\p{L}+){2,}`, "u");
const contact = /@|(?:\d[. ()-]*){8,}|(?:mã\s*số\s*thuế|\bmst\b|cccd|cmnd|tài\s*khoản|địa\s*chỉ|chức vụ|đại diện)\s*[:：]|công ty\s+(?:cổ phần|tnhh|cp\b)|doanh nghiệp tư nhân/iu;
const clean = (s: string) => s.normalize("NFC").replace(/\s+/gu, " ").trim();

function band(lines: PageLine[], from: number, until: number, layout?: PageLayout): Band {
  const cut = (index: number) => {
    if (!index) return 0;
    if (index === lines.length) return 1;
    const previous = lines[index - 1].rect;
    const end = previous.y + previous.height, start = lines[index].rect.y;
    if (layout) return whiteGap(layout, (end + start) / 2);
    if (!Number.isFinite(end + start) || end >= start || end <= 0 || start >= 1)
      throw new Error("Không tách được hai vùng chữ liền nhau.");
    return (end + start) / 2;
  };
  return { from, until, top: cut(from), bottom: cut(until) };
}

// Tách trên cặp trang đã ghép. Không dùng số dòng PDF làm tọa độ ảnh quét.
// Nếu hai bản lệch dòng, chỉ tách được khi có mốc chữ ký độc lập trên cả hai bản.
function textSegments(a: ReadPage, b: ReadPage, known: readonly string[] = []): CompareSegment[] {
  const left = a.lines.map(l => clean(l.text)), right = b.lines.map(l => clean(l.text));
  const signAt = (lines: string[]) => {
    const at = lines.findIndex(l => signature.test(l));
    return at === -1 ? lines.length : at;
  };
  const end = signAt(left);
  if (!left.length || !right.length || a.page !== b.page || a.rotated || b.rotated ||
    a.landscape !== b.landscape || end !== signAt(right) || (end < left.length) !== (end < right.length))
    throw new Error("Cần kiểm tra lại cặp trang trước khi tách vùng.");
  const labels = known.map(s => clean(s).toLowerCase()).filter(Boolean);
  // Hai giá tiền ở cột kề nhau không phải một số điện thoại dài.
  const sensitive = (s: string) => named.test(s) || surname.test(s) ||
    contact.test(/^(?:\d+\s|tổng|thuế)/iu.test(s) && /\d[.,]\d{3}[.,]\d{3}/u.test(s)
      ? s.replace(/\b\d{1,3}(?:[.,]\d{3})+(?!\d)/gu, "#") : s)
    || labels.some(key => s.toLowerCase().includes(key));
  const segments: CompareSegment[] = [];
  function add(kind: CompareSegment["kind"], from: number, until: number) {
    if (from === until) return;
    segments.push({ page: a.page, kind, original: band(a.lines, from, until, a.layout),
      scan: band(b.lines, from, kind === "signature" ? right.length : until, b.layout) });
  }
  const either = (i: number, re: RegExp) => re.test(left[i]) || re.test(right[i]);
  const headings = left.slice(0, end).flatMap((_, i) => either(i, party) ? [i] : []);
  let start = 0;
  // Phần mở đầu có thể nhắc tên bên thứ nhất trước cả tiêu đề Bên A.
  if (a.page <= 2 && headings.length >= 2) {
    const stop = left.findIndex((_, i) => i > headings[headings.length - 1] &&
      either(i, /^(?:điều\s+\d+|sau khi thỏa thuận)/iu));
    const last = stop < 0 ? end : Math.min(stop, end);
    for (const until of [...headings.slice(1), last]) {
      add("party", start, until);
      start = until;
    }
  }
  for (let i = start; i < end; i++) {
    if (!sensitive(left[i]) && !sensitive(right[i])) continue;
    add("clauses", start, i);
    // Một người liên hệ có thể chiếm hai dòng, dòng thứ hai chứa email.
    const until = i + 1 < end && either(i, /\d{6}/u) && either(i + 1, /@|^Trang \d+ trong tổng số/iu) ? i + 2 : i + 1;
    add("identity", i, until);
    start = until;
    i = until - 1;
  }
  add("clauses", start, end);
  add("signature", end, left.length);
  return segments;
}

// Tìm ranh giới trên bản trình ký rồi chiếu sang khoảng trắng của ảnh quét.
// Không phụ thuộc số dòng nhận dạng. Mỗi điểm cắt dùng chung cho hai vùng kề nhau.
export function segmentPage(a: ReadPage, b: ReadPage, known: readonly string[] = []): CompareSegment[] {
  if (!a.layout || !b.layout) return textSegments(a, b, known);
  if (a.lines.length && a.lines.length === b.lines.length) return textSegments(a, b, known);
  const project = alignLayout(a.layout, b.layout);
  const layout = b.layout;
  let parts: CompareSegment[];
  if (a.lines.length) {
    parts = textSegments(a, a, known);
  } else {
    // Tệp kèm chỉ có ảnh không có nhãn để phân bên. Tách dải độc lập.
    parts = [];
    let top = 0;
    for (const target of [0.25, 0.5, 0.75, 1]) {
      const bottom = target === 1 ? 1 : whiteGap(a.layout, target);
      const original = { from: 0, until: 0, top, bottom };
      parts.push({ page: a.page, kind: "identity", original, scan: original });
      top = bottom;
    }
  }
  let top = 0, from = 0;
  return parts.map(part => {
    const end = part.original.bottom;
    const bottom = end === 1 ? 1 : whiteGap(layout, project(end));
    if (bottom <= top || end <= part.original.top) throw new Error("Vùng ảnh bị chồng.");
    let until = from;
    while (until < b.lines.length && b.lines[until].rect.y < bottom) until++;
    const scan = { top, bottom, from, until };
    from = until;
    top = bottom;
    return { ...part, scan };
  });
}

type Groupable = CompareSegment & { left?: ReadPage & { id?: number } };

// Chỉ gom chân trang cùng tệp, cùng số hợp đồng, không lẫn dòng liên hệ hay thông tin ký.
function footerKey({ kind, left, original }: Groupable) {
  if (kind !== "identity" || !left?.id || original.top < 0.8 || original.bottom !== 1 ||
      original.until !== left.lines.length || original.until - original.from !== 2) return;
  const number = clean(left.lines[original.from].text);
  const pagination = clean(left.lines[original.from + 1].text);
  if (!/^(?:Số:\s*)?[\p{L}\d.-]+(?:\/[\p{L}\d.-]+)+$/iu.test(number) ||
      !/^Trang \d+ trong tổng số \d+ trang$/iu.test(pagination)) return;
  return left.id + ":" + number;
}

// Mỗi phần vẫn là một cặp ảnh độc lập để trả đúng vị trí trên từng trang.
export function groupSegments<T extends Groupable>(segments: T[], limit = 12) {
  const groups: T[][] = [];
  const batches = new Map<string, T[]>();
  for (const part of segments) {
    const key = part.kind === "clauses" ? "clauses" : footerKey(part);
    if (!key) {
      groups.push([part]);
      continue;
    }
    let batch = batches.get(key);
    if (!batch || batch.length >= limit) {
      batch = [];
      batches.set(key, batch);
      groups.push(batch);
    }
    batch.push(part);
  }
  return groups;
}
