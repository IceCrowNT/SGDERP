import { AI_LIMITS } from "@/lib/ai-config";
import * as XLSX from "xlsx";
import { FileAnalyzeSchema, FileReadSchema, type AttachmentTable } from "./ai-attachments";
import { AttachmentError } from "./shared/attachment";
import type { Cell, ParsedFile } from "./shared/document-parser";

export function readFileData(data: ParsedFile, name: string, raw: unknown): { table?: AttachmentTable; output: unknown } {
  const v = FileReadSchema.parse(raw);
  if (data.kind === "image") return { output: { file: name, note: data.note, image: true } };
  if (data.kind === "pdf") return { output: { file: name, pages: data.pdf.pages, fields: data.pdf.fields.slice(v.start - 1, v.start - 1 + v.limit), totalFields: data.pdf.fields.length, next: v.start + v.limit <= data.pdf.fields.length ? v.start + v.limit : null, note: data.note } };
  if (data.kind === "docx") {
    const paragraphs = data.paragraphs.slice(v.start - 1, v.start - 1 + v.limit).map((text, i) => ({ paragraph: v.start + i, text }));
    if (JSON.stringify(paragraphs).length > AI_LIMITS.files.readChars) throw new AttachmentError("Phần văn bản quá dài; giảm số đoạn mỗi lần đọc.");
    return { output: { file: name, paragraphs, totalParagraphs: data.paragraphs.length, next: v.start + v.limit <= data.paragraphs.length ? v.start + v.limit : null, note: data.note } };
  }
  const sheet = data.sheets.find(s => s.name === v.sheet) ?? (v.sheet === null && data.sheets.length === 1 ? data.sheets[0] : undefined);
  if (!sheet) throw new AttachmentError("Chọn đúng tên sheet từ danh sách tệp.");
  const rows = sheet.rows.slice(v.start - 1, v.start - 1 + v.limit).map((r, i) => [v.start + i, ...r]);
  if (JSON.stringify(rows).length > AI_LIMITS.files.readChars) throw new AttachmentError("Vùng dữ liệu quá dài; giảm số dòng mỗi lần đọc.");
  const table = { source: `${name} · ${sheet.name} · dòng ${v.start}–${v.start + rows.length - 1}`, columns: ["Dòng", ...Array.from({ length: sheet.rows[0]?.length ?? 0 }, (_, c) => XLSX.utils.encode_col(c))], rows, note: `${data.note} Ô công thức thiếu kết quả: ${sheet.missingFormulaValues}.` };
  return { table, output: { ...table, totalRows: sheet.rows.length, next: v.start + v.limit <= sheet.rows.length ? v.start + v.limit : null } };
}
function numberValue(value: Cell) { return typeof value === "number" ? value : typeof value === "string" && /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(value.trim()) ? Number(value.trim()) : null; }
export function analyzeSheet(data: ParsedFile, name: string, raw: unknown): { table: AttachmentTable; output: unknown } {
  const v = FileAnalyzeSchema.parse(raw);
  if (!("sheets" in data)) throw new AttachmentError("Tệp này không phải bảng tính.");
  const sheet = data.sheets.find(s => s.name === v.sheet);
  if (!sheet || v.headerRow > sheet.rows.length) throw new AttachmentError("Sheet hoặc dòng tiêu đề không hợp lệ.");
  const index = (column: string) => { if (!/^[A-Z]{1,3}$/.test(column)) throw new AttachmentError("Cột dùng chữ A, B, C…"); const n = XLSX.utils.decode_col(column); if (n >= (sheet.rows[0]?.length ?? 0)) throw new AttachmentError("Cột ngoài phạm vi sheet."); return n; };
  const group = v.groupColumn === null ? null : index(v.groupColumn), value = v.valueColumn === null ? null : index(v.valueColumn);
  if (v.operation !== "count" && value === null) throw new AttachmentError("Chọn cột số cần tính.");
  const filters = v.filters.map(f => ({ index: index(f.column), value: f.equals.trim().toLocaleLowerCase("vi") }));
  const groups = new Map<string, { count: number; numbers: number; skipped: number; sum: number; min: number; max: number }>();
  let matched = 0;
  for (const row of sheet.rows.slice(v.headerRow)) {
    if (row.every(x => x === null || x === "") || filters.some(f => String(row[f.index] ?? "").trim().toLocaleLowerCase("vi") !== f.value)) continue;
    matched++;
    const key = group === null ? "Tất cả" : String(row[group] ?? "(trống)");
    const g = groups.get(key) ?? { count: 0, numbers: 0, skipped: 0, sum: 0, min: Infinity, max: -Infinity };
    g.count++;
    if (value !== null) { const n = numberValue(row[value]); if (n !== null && Number.isFinite(n)) { g.numbers++; g.sum += n; g.min = Math.min(g.min, n); g.max = Math.max(g.max, n); } else g.skipped++; }
    groups.set(key, g); if (groups.size > AI_LIMITS.files.groups) throw new AttachmentError(`Kết quả quá ${AI_LIMITS.files.groups} nhóm; hãy thêm điều kiện lọc.`);
  }
  const rows: Cell[][] = [...groups].map(([key, g]) => [key, g.count, v.operation === "count" ? g.count : !g.numbers ? null : v.operation === "sum" ? g.sum : v.operation === "average" ? g.sum / g.numbers : v.operation === "min" ? g.min : g.max, g.skipped]);
  if (rows.some(r => r.some(c => typeof c === "number" && !Number.isFinite(c)))) throw new AttachmentError("Kết quả số vượt phạm vi tính toán.");
  const label = (column: string) => `${String(sheet.rows[v.headerRow - 1][index(column)] ?? column).slice(0,120)} (${column})`;
  const operation = { count: "Đếm", sum: "Tổng", average: "Trung bình", min: "Nhỏ nhất", max: "Lớn nhất" }[v.operation];
  const filtersText = v.filters.length ? v.filters.map(f => `${label(f.column)} = ${f.equals}`).join("; ") : "không lọc";
  const note = `Xét toàn bộ ${sheet.rows.length - v.headerRow} dòng sau dòng ${v.headerRow}; khớp ${matched} dòng. ${operation}${v.valueColumn ? ` cột ${label(v.valueColumn)}` : ""}. Điều kiện: ${filtersText}.${sheet.formulas ? ` Dùng giá trị công thức đã lưu; ${sheet.missingFormulaValues} ô thiếu kết quả.` : ""}`;
  const table = { source: `${name} · ${sheet.name}`, columns: [v.groupColumn ? label(v.groupColumn) : "Phạm vi", "Số dòng", operation, "Ô bỏ qua (không phải số)"], rows, note };
  return { table, output: table };
}
