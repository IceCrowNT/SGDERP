import { layoutScore } from "./contract-compare-layout";
import { contractVersionPath } from "./contract-link";
import type { PageLine, ReadPage } from "./contract-compare-read";
import { comparisonFlags, ContractComparisonSchema, ContractCompareError,
  type ContractComparisonIssue as Issue, type ContractComparisonPage as Page } from "./contract-compare-types";

type Source = ReadPage & { id: number };
type Kind = Issue["kind"];
const fold = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");
const key = (text: string) => text.replace(/\s+/gu, " ").trim();
const issue = (kind: Kind, clause: string, before = "", after = ""): Issue =>
  ({ kind, clause, before, after, printRect: null, scanRect: null });

// Đầu và cuối các văn bản thường giống nhau. Chấm điểm cả nội dung bằng
// cụm ba ký tự, giữ cả chữ số khi ghép trang, bỏ dấu chỉ ở bước ghép.
function fingerprint(lines: PageLine[]) {
  const text = key(fold(lines.map(l => l.text).join(" ")));
  const grams = new Set<string>();
  for (let i = 0; i < text.length; i++) grams.add(text.slice(i, i + 3));
  return grams;
}
function similarity(a: Set<string>, b: Set<string>) {
  if (a.size > b.size) return similarity(b, a);
  if (!a.size) return 0;
  let common = 0;
  for (const word of a) if (b.has(word)) common++;
  return 2 * common / (a.size + b.size);
}

function splitPage(page: ReadPage) {
  // Bản cũ ghi số V cùng dòng ký nháy. Bản mới có thêm một dòng tên để không che QR.
  const start = page.lines.findIndex(l => l.rect.y > 0.7 && /^nguoi lap ky nhay/iu.test(fold(l.text)));
  const hasName = start >= 0 && /^ban (hoan thanh tham dinh|sau thuong thao)( lan \d+)?$/u.test(fold(page.lines[start + 1]?.text ?? ""));
  const footer = start < 0 ? [] : page.lines.slice(start, start + (hasName ? 4 : 3))
    .filter(l => Math.abs(l.rect.x - page.lines[start].rect.x) < 0.04);
  const lines = page.lines.filter(l => !footer.includes(l));
  return { lines, footer, grams: fingerprint(lines) };
}
type Body = ReturnType<typeof splitPage>;

// So khớp phần chữ có cùng thứ tự trước. Chỉ ghép thay thế giữa hai dòng
// neo giống nhau, tránh báo hàng loạt thay đổi khi có một dòng mới.
function align(left: PageLine[], right: PageLine[]) {
  const a = left.map(l => key(l.text)), b = right.map(l => key(l.text));
  if ((a.length + 1) * (b.length + 1) > 1_000_000)
    throw new ContractCompareError("Quá nhiều dòng trên cùng trang để đối chiếu an toàn.");
  const scores = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) {
    scores[i][j] = a[i] === b[j] ? 1 + scores[i + 1][j + 1] : Math.max(scores[i + 1][j], scores[i][j + 1]);
  }
  const pairs: [PageLine | undefined, PageLine | undefined][] = [];
  let i = 0, j = 0, x = 0, y = 0;
  function flush() {
    while (x < i || y < j) pairs.push([x < i ? left[x++] : undefined, y < j ? right[y++] : undefined]);
  }
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      flush();
      pairs.push([left[i++], right[j++]]);
      x = i;
      y = j;
    } else if (scores[i + 1][j] >= scores[i][j + 1]) i++;
    else j++;
  }
  i = a.length;
  j = b.length;
  flush();
  return pairs;
}

const dates = /\d{1,4}\s*[-./]\s*\d{1,2}\s*[-./]\s*\d{1,4}(?!\d)|(?:ngày\s*)?\d{1,2}\s*tháng\s*\d{1,2}\s*năm\s*\d{4}|\d+\s*(?:ngày|tuần|tháng|năm)(?!\p{L})/giu;
const money = /\d[\d., ]{0,30}\s*(?:tỷ|tỉ|triệu|nghìn|ngàn)?\s*(?:VNĐ|VND|USD|EUR|đồng|đ|₫|%)(?!\p{L})|\d{1,3}(?:[., ]\d{3})+(?!\d)/giu;
export function kinds(a: string, b: string) {
  const changes: Kind[] = [];
  const compare = (pattern: RegExp) => {
    const values = (text: string) => text.match(pattern)?.map(key).join("|");
    if (values(a) !== values(b)) {
      a = a.replace(pattern, "");
      b = b.replace(pattern, "");
      return true;
    }
    return false;
  };
  if (compare(dates)) changes.push("date");
  if (compare(money)) changes.push("amount");
  if (!changes.length || key(a) !== key(b)) changes.push("text");
  return changes;
}

function short(text: string) {
  return text.length > 600 ? text.slice(0, 599) + "…" : text;
}
// Khi chỉ đoạn cuối của một dòng dài thay đổi, giữ trích đoạn quanh
// ký tự đầu tiên khác nhau để hai cột trên báo cáo vẫn chỉ rõ chỗ sửa.
function excerpts(a: string, b: string) {
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  const part = (text: string) => short(start < 500 ? text : "…" + text.slice(start - 150));
  return { before: part(a), after: part(b) };
}
function compareLines(a: Body, b: Body, issues: Issue[], fallback: boolean) {
  let clause = "";
  for (const [left, right] of align(a.lines, b.lines)) {
    const old = left?.text ?? "", next = right?.text ?? "";
    const title = old || next;
    if (/^(?:(?:dieu|article|khoan|muc|phu luc)\s*[\diVx]+|\d+\.\d+\b)/iu.test(fold(title)))
      clause = title.slice(0, 125);
    const same = key(old) === key(next);
    const weak = Math.min(left?.confidence ?? 100, right?.confidence ?? 100) < 70;
    const changed = same ? [] : kinds(old, next);
    if (weak) changed.push("uncertain");
    for (const kind of fallback && changed.length ? ["uncertain" as const] : changed) {
      issues.push({
        ...issue(kind, (fallback ? "OCR dự phòng · " : "") + (clause || "Nội dung trang")), ...excerpts(old, next),
        printRect: left?.rect ?? null, scanRect: right?.rect ?? null,
      });
    }
  }
}

function unreadable(body: Body) {
  return !body.lines.some(l => /[\p{L}\d]/u.test(l.text) && l.confidence >= 40);
}

function inspect(print: Source, scan: ReadPage, a: Body, b: Body, expected: string | null, issues: Issue[], includeText: boolean) {
  if ((scan.qr && expected && scan.qr !== expected) || (print.qr && expected && print.qr !== expected)) {
    issues.push(issue("wrong", "Mã QR hợp đồng", "Bộ đã ký nháy", "Mã dẫn tới hồ sơ, phiên bản hoặc tệp khác."));
  } else if (expected && !scan.qr) {
    issues.push(issue("uncertain", "Mã QR hợp đồng", "Góc trái dưới", "Không đọc được mã. Kiểm tra lại đúng bản in."));
  }
  if (scan.rotated || print.landscape !== scan.landscape ||
      (print.direction !== undefined && scan.direction !== undefined && print.direction !== scan.direction)) {
    issues.push(issue("rotation", "Chiều trang", "Theo bản trình ký", "Kiểm tra chiều trang và quét lại."));
    return;
  }
  const blankPrint = print.layout?.blank ?? unreadable(a);
  const blankScan = scan.layout?.blank ?? unreadable(b);
  if (blankPrint || blankScan) {
    issues.push(issue("unreadable", "Không đủ chữ để đối chiếu", blankPrint ? "Không đọc được bản số." : "",
      blankScan ? "Trang trống hoặc quá mờ. Hãy quét lại." : ""));
    return;
  }
  if (includeText && similarity(a.grams, b.grams) < 0.22 && !a.lines.every(l => b.lines.some(r => l.text === r.text))) {
    issues.push(issue("wrong", "Chưa xác định được hai trang cùng nội dung",
      short(a.lines[0].text), short(b.lines[0].text)));
  }
  if (includeText) compareLines(a, b, issues, !!(print.raster || scan.raster));
  const caption = (body: Body) => body.footer.map(l => l.text).join(" ");
  if (includeText && caption(a) !== caption(b)) {
    const version = (body: Body) => body.footer[0]?.text.match(/V\s*(\d+)$/iu)?.[1]
      ?? (body.footer.length === 4 ? fold(body.footer[1].text) : undefined);
    const before = version(a), after = version(b);
    const different = before && after && before !== after;
    issues.push({ ...issue(different ? "wrong" : "uncertain", "Kiểm tra thông tin ký nháy",
      short(caption(a)), short(caption(b))), printRect: a.footer[0]?.rect ?? null, scanRect: b.footer[0]?.rect ?? null });
  }
  if (scan.ink && !print.ink) issues.push({
    ...issue("signature", "Vùng có thể có chữ ký hoặc dấu", "", "Có thêm nét màu. Đối chiếu với bản giấy."),
    scanRect: scan.ink,
  });
}

export function comparePages(originals: Source[], scans: ReadPage[], contractId?: number, versionId?: number, includeText = true) {
  const prints = originals.map(splitPage), images = scans.map(splitPage);
  const content = (body: Body) => body.lines.map(l => l.text).join("\n");
  const printedText = prints.map(content), scannedText = images.map(content);
  const expected = originals.map(p => contractId && versionId ? contractVersionPath(contractId, versionId, p.id) : p.qr);
  // Ghép các trang giống nhất và đúng tệp trước. Không ép trang sau một
  // trang thiếu đi lệch toàn bộ. Một trang quét chỉ được ghép đúng một lần.
  const candidates = prints.flatMap((a, i) => images.map((b, j) => {
    const matchingQr = expected[i] && scans[j].qr === expected[i];
    const left = originals[i].layout, right = scans[j].layout;
    const score = left && right ? layoutScore(left, right) : similarity(a.grams, b.grams);
    return { i, j, score: score + (matchingQr ? 1 : 0) };
  }));
  candidates.sort((a, b) => b.score - a.score || Math.abs(a.i - a.j) - Math.abs(b.i - b.j));
  const pairs = new Map<number, number>(), unused = new Set(scans.map((_, i) => i));
  for (const { i, j, score } of candidates) {
    if (score < 0.5) break;
    if (pairs.has(i) || !unused.has(j)) continue;
    pairs.set(i, j);
    unused.delete(j);
  }
  const rest = [...unused];
  for (let i = 0; i < prints.length && rest.length; i++) if (!pairs.has(i)) {
    const j = rest.shift()!;
    pairs.set(i, j);
    unused.delete(j);
  }
  const pages: Page[] = originals.map((print, i) => {
    const j = pairs.get(i);
    const issues: Issue[] = [];
    if (j === undefined) issues.push(issue("missing", "Thiếu trang trong bản quét", short(prints[i].lines[0]?.text ?? "")));
    else {
      if ([...pairs].some(([x, y]) => (i - x) * (j - y) < 0))
        issues.push(issue("order", "Thứ tự trang", "Trang thứ " + (i + 1) + " trong bộ", "Trang thứ " + (j + 1)));
      if (includeText && scannedText[j] && printedText[i] !== scannedText[j] && printedText.includes(scannedText[j]) &&
          scannedText.some((text, index) => index !== j && text === scannedText[j]))
        issues.push(issue("wrong", "Trang quét bị lặp", "Kiểm tra lại trang gốc.", "Nội dung trùng trang khác trong cùng bộ."));
      inspect(print, scans[j], prints[i], images[j], expected[i], issues, includeText);
    }
    return { printId: print.id, printPage: print.page, scanPage: j === undefined ? null : scans[j].page, issues, priority: false };
  });
  for (const j of unused) pages.push({
    printId: null, printPage: null, scanPage: scans[j].page, priority: false,
    issues: [issue("extra", "Trang thừa trong bản quét", "", short(images[j].lines[0]?.text ?? ""))],
  });
  return ContractComparisonSchema.parse({ pages, ...comparisonFlags(pages) });
}
