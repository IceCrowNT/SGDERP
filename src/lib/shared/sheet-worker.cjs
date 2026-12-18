/* eslint-disable @typescript-eslint/no-require-imports -- Node worker entry point is CommonJS. */
// Chỉ đọc bảng tính trong hạn mức. Không chạy mã sinh tự động, macro hay truy cập mạng.
const { parentPort, workerData } = require('node:worker_threads');
// Máy chủ gửi giới hạn từ shared/document-limits.ts khi tạo worker.
const DOCUMENT_LIMITS = workerData.limits;
const XLSX = require('xlsx');
try {
  const buffer = Buffer.from(workerData.buffer), kind = workerData.kind;
  let workbook;
  if (kind === 'csv') {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    if (text.includes('\0')) throw Error('CSV phải dùng UTF-8.');
    workbook = XLSX.read(text, { type: 'string', raw: true, cellFormula: false });
  } else workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true, cellFormula: true, bookVBA: false });
  if (workbook.SheetNames.length > DOCUMENT_LIMITS.sheets.maxSheets) throw Error(`Tối đa ${DOCUMENT_LIMITS.sheets.maxSheets} sheet trong một tệp.`);
  let cells = 0, totalRows = 0;
  const sheets = workbook.SheetNames.map(name => {
    const sheet = workbook.Sheets[name], range = XLSX.utils.decode_range(sheet['!ref'] || 'A1');
    const height = range.e.r + 1, width = range.e.c + 1;
    totalRows += height; cells += height * width;
    if (totalRows > DOCUMENT_LIMITS.sheets.maxRows || cells > DOCUMENT_LIMITS.sheets.maxCells || width > DOCUMENT_LIMITS.sheets.maxColumns) throw Error(`Bảng tính vượt ${DOCUMENT_LIMITS.sheets.maxRows.toLocaleString("vi-VN")} dòng, ${DOCUMENT_LIMITS.sheets.maxCells.toLocaleString("vi-VN")} ô hoặc ${DOCUMENT_LIMITS.sheets.maxColumns} cột. Hãy chia tệp.`);
    let formulas = 0, missingFormulaValues = 0;
    const rows = Array.from({ length: height }, (_, r) => Array.from({ length: width }, (_, c) => {
      const cell = sheet[XLSX.utils.encode_cell({ r, c })];
      if (cell && cell.f) { formulas++; if (cell.v == null) missingFormulaValues++; }
      if (!cell || cell.v == null) return null;
      if (cell.t === 'n' && typeof cell.v === 'number' && Number.isFinite(cell.v)) return cell.v;
      const value = cell.v instanceof Date ? cell.v.toISOString() : String(cell.v);
      if (value.length > DOCUMENT_LIMITS.sheets.cellChars) throw Error(`Một ô vượt ${DOCUMENT_LIMITS.sheets.cellChars.toLocaleString("vi-VN")} ký tự. Hãy chia nội dung ô.`);
      return value;
    }));
    return { name, rows, formulas, missingFormulaValues };
  });
  if (JSON.stringify(sheets).length > DOCUMENT_LIMITS.sheets.extractedChars) throw Error('Nội dung bảng tính quá lớn sau trích xuất. Hãy chia tệp.');
  parentPort.postMessage({ sheets });
} catch (error) {
  const message = error instanceof Error ? error.message : '';
  parentPort.postMessage({ error: /^(Tối đa|Bảng tính vượt|Một ô vượt|Nội dung bảng tính|CSV phải)/.test(message) ? message : 'Không đọc được bảng tính. Dùng XLSX không mật khẩu hoặc CSV UTF-8.' });
}
