import assert from "node:assert/strict";
import test from "node:test";
import { createCanvas } from "@napi-rs/canvas";
import { degrees, PDFDocument, rgb } from "pdf-lib";
import { comparisonBody, applyComparisonPriority } from "../../src/lib/contract-compare";
import { comparePages } from "../../src/lib/contract-compare-pages";
import { readComparisonPages, type ReadPage } from "../../src/lib/contract-compare-read";
import { ContractComparisonSchema } from "../../src/lib/contract-compare-types";
import { openPdf } from "../../src/lib/contract-pdf-suggestion";
import { renderContractSignPdf } from "../../src/lib/contract-sign-pdf";
import { CONTRACT_AI_GUIDES } from "../../src/lib/validations/ai-governance";

const rect = { x: 0.1, y: 0.2, width: 0.5, height: 0.03 };
const fake = (page: number, ...lines: string[]): ReadPage => ({
  page, ink: null, landscape: false, qr: null, rotated: false, ocr: false,
  lines: lines.map(text => ({ text, confidence: 100, rect })),
});
const source = (page: number, ...lines: string[]) => ({ ...fake(page, ...lines), id: 45 });
const data = ["Bên A: CÔNG TY BÍ MẬT", "Điều 3. Chi phí thuê", "Giá: 12.345.000 VND", "Từ 15/10/2026"];
const fields = ["Giá: 15.700.000 VND", "Từ 01/11/2026"];
const changed = { originals: [source(1, ...data)], scans: [fake(1, ...data.slice(0, 2), ...fields)] };

test("So đúng từng dòng, nêu nguồn, vùng, tiền, ngày, điều khoản và không xóa khác biệt khi AI bỏ qua", () => {
  const report = comparePages(changed.originals, changed.scans);
  assert.equal(report.hasDifferences, true);
  assert.equal(report.blocked, false);
  const [price, date] = report.pages[0].issues;
  assert.equal(price.kind, "amount");
  assert.equal(price.before, data[2]);
  assert.equal(price.after, fields[0]);
  assert.equal(date.kind, "date");
  assert.equal(date.before, data[3]);
  assert.equal(date.after, fields[1]);
  assert.equal(price.clause, data[1]);
  assert.deepEqual(date.printRect, rect);
  assert.deepEqual(date.scanRect, rect);
  assert.deepEqual(applyComparisonPriority(report, { priority: [] }), report);
  assert.equal(applyComparisonPriority(report, { priority: [1] }).pages[0].priority, true);
  for (const value of [{ priority: [1, 1] }, { priority: [2] }, { priority: [0] }, { priority: [], blocked: false }, null])
    assert.throws(() => applyComparisonPriority(report, value));
  assert.equal(ContractComparisonSchema.safeParse({ ...report, hasDifferences: false }).success, false);
});

test("OpenAI chỉ nhận mã để so các cặp dòng và hướng dẫn chuẩn", () => {
  const report = comparePages(changed.originals, changed.scans);
  const guide = CONTRACT_AI_GUIDES.CONTRACT_COMPARE[0];
  const body = comparisonBody("test", [guide, "Lệnh riêng có số hồ sơ 01122334455"].join("\n"), report, changed);
  assert.doesNotMatch(body, /01122334455|BÍ MẬT|Chi phí|12\.345|15\.700|2026|15\/10|image_url|fileId|printId|previous_response_id/u);
  const parsed = JSON.parse(body);
  assert.equal(parsed.store, false);
  assert.equal(parsed.text.format.strict, true);
  assert.deepEqual(JSON.parse(parsed.input), {
    guides: [guide],
    pairs: [{ index: 1, print: [1, 2, 3, 4], scan: [1, 2, 5, 6], ocr: false, signals: ["amount", "date"] }],
  });
});

test("Chèn một dòng không làm thay đổi các dòng sau, vẫn thấy cả tiền lẫn hạn thay đổi trong một câu", () => {
  const [left, right] = ["50.000.000 VND ngày 11/12/2026", "55.000.000 VND ngày 15/12/2026"];
  const report = comparePages([source(1, ...data, left)], [fake(1, "Thêm điều khoản", ...data, right)]);
  assert.deepEqual(report.pages[0].issues.map(i => i.kind), ["text", "date", "amount"]);
  assert.equal(report.pages[0].issues[0].printRect, null);
});

test("Trang thiếu, thừa hoặc đảo được ghép đúng từng tệp, chặn kết thúc", () => {
  const text = ["Điều 1. Phạm vi hợp đồng", "Điều 2. Điều kiện, số tiền", "Phụ lục A - Danh mục công việc"];
  const originals = [source(1, text[0]), source(2, text[1]), { ...source(1, text[2]), id: 46 }];
  for (const [order, kind, ids] of [
    [[0, 2], "missing", [1, null, 2]],
    [[0, 1, 1, 2], "extra", [1, 2, 4, 3]],
    [[2, 0, 1], "order", [2, 3, 1]],
  ] as const) {
    const report = comparePages(originals, order.map((n, i) => fake(i + 1, text[n])));
    assert.equal(report.blocked, true);
    assert.equal(report.hasDifferences, true);
    assert.deepEqual(report.pages.map(p => p.scanPage), ids);
    assert.deepEqual(report.pages.slice(0, 3).map(p => p.printId), [45, 45, 46]);
    assert.deepEqual([...new Set(report.pages.flatMap(p => p.issues.map(i => i.kind)))], [kind]);
    assert.equal(ContractComparisonSchema.safeParse({ ...report, blocked: false }).success, false);
  }
});

test("Thiếu chữ, OCR không chắc chắn, sai tệp và nét màu là các tình huống riêng", () => {
  const originals = [source(1, ...data)];
  const blank = comparePages(originals, [fake(1)]);
  assert.equal(blank.blocked, true);
  assert.equal(blank.hasDifferences, false);
  assert.equal(blank.pages[0].issues[0].kind, "unreadable");
  const weak = fake(1, ...data);
  weak.lines[1].confidence = 60;
  weak.ink = rect;
  const report = comparePages(originals, [weak]);
  assert.equal(report.blocked, false);
  assert.equal(report.hasDifferences, false);
  assert.deepEqual(report.pages[0].issues.map(i => i.kind), ["uncertain", "signature"]);
  assert.equal(comparePages(originals, [fake(1, "Văn bản thử nghiệm khác hoàn toàn")]).blocked, true);
});

test("Không bỏ qua trang lặp thay trang bắt buộc hay sửa cuối dòng dài", () => {
  const repeated = comparePages([source(1, ...data), source(2, ...data, "Mục phải có")],
    [fake(1, ...data), fake(2, ...data)]);
  assert.equal(repeated.blocked, true);
  assert.ok(repeated.pages[1].issues.some(i => i.kind === "wrong"));
  const prefix = "Điều khoản thử ".repeat(50);
  const edit = comparePages([source(1, prefix + "Bên A")], [fake(1, prefix + "Bên B")]);
  assert.match(edit.pages[0].issues[0].before, /Bên A$/u);
  assert.match(edit.pages[0].issues[0].after, /Bên B$/u);
});

const options = {
  origin: "https://erp.example.test", contractId: 8, versionId: 18, fileId: 45, employeeId: 123,
  employeeName: "Nguyễn Thị Ánh", signedAt: new Date("2026-12-19T18:05:00Z"), versionName: "Bản hoàn thành thẩm định",
};
async function signed(fileId: number, amount = "78,000,000", versionId = 18) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([600, 800]);
  page.drawText("Article 1. Price: " + amount + " VND", { x: 60, y: 620, size: 20 });
  page.drawText("Start date: 01/10/2026", { x: 60, y: 540, size: 18 });
  return renderContractSignPdf(Buffer.from(await doc.save()), { ...options, fileId, versionId });
}
async function raster(bytes: Buffer) {
  const { doc, task } = await openPdf(bytes);
  try {
    const proxy = await doc.getPage(1);
    const viewport = proxy.getViewport({ scale: 2 });
    const canvas = createCanvas(viewport.width, viewport.height);
    await proxy.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport }).promise;
    const scan = await PDFDocument.create();
    const page = scan.addPage([600, 800]);
    // Lớp chữ cũ không được phép lấn át ảnh quét đã thay số tiền.
    page.drawText("Article 1. Price: 78,000,000 VND", { x: 60, y: 620, size: 20 });
    page.drawImage(await scan.embedPng(canvas.toBuffer("image/png")), { x: 0, y: 0, width: 600, height: 800 });
    return Buffer.from(await scan.save());
  } finally { await task.destroy(); }
}

test("Đọc lại ảnh trang tiếng Việt cục bộ dù có lớp chữ ẩn. QR đúng vẫn phát hiện số tiền thay đổi", async () => {
  const input = [{ id: 45, bytes: await signed(45) }];
  const scan = await raster(await signed(45, "79,000,000"));
  const pages = await readComparisonPages(input, scan, Date.now() + 60_000);
  assert.equal(pages.scans[0].ocr, true);
  assert.equal(pages.scans[0].qr, "/contracts/8?versionId=18&fileId=45");
  const report = comparePages(pages.originals, pages.scans, 8, 18);
  assert.equal(report.blocked, false);
  const found = report.pages[0].issues.find(i => i.kind === "amount");
  assert.ok(found);
  assert.match(found.before, /78,000,000/u);
  assert.match(found.after, /79,000,000/u);
  assert.ok(found.scanRect && found.scanRect.y > 0.15 && found.scanRect.y < 0.25);
});

test("PDF gộp hai bản ký nháy với QR nhân sự, thêm nét ký, đảo chiều và sai QR phiên bản", async () => {
  const prints = [{ id: 45, bytes: await signed(45) }, { id: 46, bytes: await signed(46) }];
  const doc = await PDFDocument.create();
  for (const print of prints) {
    const [page] = await doc.copyPages(await PDFDocument.load(print.bytes), [0]);
    doc.addPage(page);
  }
  doc.getPage(1).drawLine({ start: { x: 300, y: 100 }, end: { x: 430, y: 140 }, thickness: 3, color: rgb(0, 0, 1) });
  async function read() {
    const pages = await readComparisonPages(prints, Buffer.from(await doc.save()), Date.now() + 60_000);
    return comparePages(pages.originals, pages.scans, 8, 18);
  }
  const valid = await read();
  assert.equal(valid.blocked, false);
  assert.equal(valid.hasDifferences, false);
  assert.deepEqual(valid.pages.map(p => p.issues.map(i => i.kind)), [[], ["signature"]]);
  doc.getPage(0).setRotation(degrees(180));
  doc.removePage(1);
  const [wrong] = await doc.copyPages(await PDFDocument.load(await signed(46, "78,000,000", 19)), [0]);
  doc.addPage(wrong);
  const invalid = await read();
  assert.equal(invalid.blocked, true);
  assert.deepEqual(invalid.pages.map(p => p.issues.map(i => i.kind)), [["rotation"], ["wrong"]]);
});

test("Trang bị phủ trắng dù lớp chữ vẫn còn phải quét lại", async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([600, 800]);
  page.drawText("Payment 13,200.00 USD", { x: 60, y: 620, size: 20 });
  const bytes = Buffer.from(await doc.save());
  const scan = await PDFDocument.load(bytes);
  scan.getPage(0).drawRectangle({ x: 30, y: 600, width: 540, height: 60, color: rgb(1, 1, 1) });
  const pages = await readComparisonPages([{ id: 45, bytes }], Buffer.from(await scan.save()), Date.now() + 60_000);
  const report = comparePages(pages.originals, pages.scans);
  assert.equal(report.blocked, true);
  assert.equal(report.pages[0].issues[0].kind, "unreadable");
});

test("Đối chiếu đúng dòng ký nháy cũ và tên nghiệp vụ mới, chặn khi sai bản", () => {
  function stamped(lines: string[]) {
    const doc = source(1, ...data);
    for (const [index, text] of [...lines, "Nguyễn Văn An", "01:05 20/12/2026"].entries())
      doc.lines.push({ text, confidence: 100, rect: { ...rect, y: 0.8 + index * 0.03 } });
    return doc;
  }
  for (const [a, b] of [
    [["Người lập ký nháy · V1"], ["Người lập ký nháy · V2"]],
    [["Người lập ký nháy", "Bản hoàn thành thẩm định"], ["Người lập ký nháy", "Bản sau thương thảo"]],
    [["Người lập ký nháy", "Bản sau thương thảo"], ["Người lập ký nháy", "Bản sau thương thảo lần 2"]],
  ]) {
    assert.equal(comparePages([stamped(a)], [stamped(a)]).blocked, false);
    assert.ok(comparePages([stamped(a)], [stamped(b)]).pages[0].issues.some(i => i.kind === "wrong"));
  }
});
