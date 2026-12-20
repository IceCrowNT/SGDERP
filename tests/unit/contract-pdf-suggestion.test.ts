import assert from "node:assert/strict";
import test from "node:test";
import { PDFDict, PDFDocument, PDFName, PDFRawStream, PDFString, StandardFonts, decodePDFRawStream } from "pdf-lib";
import { applyContractPdfSuggestions, ContractPdfSuggestionError } from "../../src/lib/contract-pdf-suggestion";

const area = (y: number) => ({ x: 0.09, y, width: 0.8, height: 0.04 });
function edit(quote: string, replacement: string, y = 0.22, id = 1) {
  return { id, anchor: { page: 1, quote, rects: [area(y)] }, replacement };
}

async function fixture() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const p = doc.addPage([600, 800]);
  p.drawText("Sao Do  -  Term: 30 days. Amount 100.000.000 VND", { font, size: 14, x: 60, y: 600 });
  p.drawText("Sao Do  -  Term: 30 days.", { font, size: 14, x: 60, y: 400 });
  doc.addPage([600, 800]).drawText("Term: 30 days.", { font, size: 14, x: 60, y: 600 });
  return Buffer.from(await doc.save());
}

async function read(bytes: Buffer) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loader = getDocument({ data: Uint8Array.from(bytes), useSystemFonts: true });
  try {
    const pdf = await loader.promise;
    const pages = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const content = await (await pdf.getPage(i)).getTextContent();
      pages.push(content.items.map(item => "str" in item ? item.str : "").join("").replace(/\s+/gu, " "));
    }
    return pages;
  } finally { await loader.destroy(); }
}

test("PDF vẫn giữ bản gốc, thay nhiều đề xuất tiếng Việt đúng trang và đúng dòng trùng", async () => {
  const original = await fixture();
  const copy = Buffer.from(original);
  const changed = await applyContractPdfSuggestions(original, [
    edit("30 days", "45 ngày", 0.48),
    edit("100.000.000", "120.000.000", 0.22, 2),
    edit("Sao Do", "Sao Đỏ", 0.22, 3),
  ]);
  assert.deepEqual(original, copy);
  assert.deepEqual(await read(changed), [
    "Sao Đỏ - Term: 30 days. Amount 120.000.000 VNDSao Do - Term: 45 ngày.",
    "Term: 30 days.",
  ]);
  const doc = await PDFDocument.load(changed);
  // Đoạn cũ không nằm bên dưới một lớp chữ vẽ đè, kể cả trong luồng PDF bỏ tham chiếu.
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) continue;
    const contents = Buffer.from(decodePDFRawStream(object).decode()).toString("latin1").toLowerCase();
    assert(!contents.includes(Buffer.from("100.000.000").toString("hex")));
  }
});

test("PDF không nhận đề xuất mơ hồ, sai vị trí, vùng chồng lấn, một phần số hoặc thay quá dài", async () => {
  const bytes = await fixture();
  const ambiguous = edit("30 days", "40 days");
  ambiguous.anchor.rects.push(area(0.48));
  await assert.rejects(applyContractPdfSuggestions(bytes, [ambiguous]), /khớp duy nhất/);
  await assert.rejects(applyContractPdfSuggestions(bytes, [edit("Sao Do", "Việt", 0.09)]), /khớp duy nhất/);
  await assert.rejects(applyContractPdfSuggestions(bytes, [
    edit("30 days", "45 ngày"), edit("days", "ngày", 0.22, 2),
  ]), (e: unknown) => e instanceof ContractPdfSuggestionError && e.changeIndex === 1 && /chồng/.test(e.message));
  await assert.rejects(applyContractPdfSuggestions(bytes, [edit("100.000", "120.000")]), /một phần của số/);
  await assert.rejects(applyContractPdfSuggestions(bytes, [edit("30", "nội dung quá dài")]), /quá dài/);
});

test("PDF từ chối luồng trang dùng chung và tệp sai định dạng", async () => {
  const doc = await PDFDocument.load(await fixture());
  const [page1, page2] = doc.getPages();
  const change = edit("30 days", "45 days");
  page2.node.set(PDFName.Contents, page1.node.get(PDFName.Contents)!);
  await assert.rejects(applyContractPdfSuggestions(Buffer.from(await doc.save()), [change]), ContractPdfSuggestionError);
  await assert.rejects(applyContractPdfSuggestions(Buffer.from("invalid"), [change]), ContractPdfSuggestionError);
});

// Mô phỏng tệp đã có trường ký và hình hiển thị riêng, không dùng chứng thư thật.
async function withWidgets() {
  const doc = await PDFDocument.load(await fixture());
  const ctx = doc.context;
  const value = ctx.register(ctx.obj({
    Type: "Sig", ByteRange: [0, 1, 2, 3], Contents: PDFString.of("sample-cert"),
  }));
  const qr = ctx.register(ctx.stream("sample-qr-appearance", {
    Type: "XObject", Subtype: "Form", BBox: [0, 0, 40, 40],
  }));
  const fields = doc.getPages().map((page, index) => {
    const widget = ctx.register(ctx.obj({
      Type: "Annot", Subtype: "Widget", Rect: [10, 10, 50, 50],
      FT: "Sig", T: PDFString.of("sign" + index), V: value, AP: { N: qr }, P: page.ref,
    }));
    page.node.set(PDFName.Annots, ctx.obj([widget]));
    return widget;
  });
  doc.catalog.set(PDFName.of("AcroForm"), ctx.obj({ Fields: fields, SigFlags: 3 }));
  doc.catalog.set(PDFName.of("Perms"), ctx.obj({ DocMDP: value }));
  return doc;
}

test("PDF có trường ký tạo bản thương thảo riêng, bỏ hình ký và chứng nhận, không thêm chữ vào trang", async () => {
  const input = await withWidgets();
  const original = Buffer.from(await input.save({ updateFieldAppearances: false, useObjectStreams: false }));
  const copy = Buffer.from(original);
  const bytes = await applyContractPdfSuggestions(original, [
    edit("30 days", "45 ngày", 0.48),
    edit("100.000.000", "120.000.000", 0.22, 2),
    edit("Sao Do", "Sao Đỏ", 0.22, 3),
  ]);
  assert.deepEqual(copy, original);
  assert(original.includes("sample-qr-appearance") && original.includes("sample-cert"));
  assert(!bytes.includes("sample-qr-appearance") && !bytes.includes("sample-cert"));
  const doc = await PDFDocument.load(bytes);
  assert(!doc.catalog.has(PDFName.of("AcroForm")) && !doc.catalog.has(PDFName.of("Perms")));
  assert(doc.getPages().every(p => !p.node.Annots()?.size()));
  assert.deepEqual(doc.getPages().map(p => p.getSize()), input.getPages().map(p => p.getSize()));
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFDict)) continue;
    assert(!obj.has(PDFName.of("ByteRange")));
    assert.notEqual(String(obj.get(PDFName.of("FT"))), "/Sig");
    assert.notEqual(String(obj.get(PDFName.of("Type"))), "/Sig");
  }
  assert.equal(doc.getTitle(), "Bản thương thảo chưa ký");
  assert.deepEqual(await read(bytes), [
    "Sao Đỏ - Term: 30 days. Amount 120.000.000 VNDSao Do - Term: 45 ngày.",
    "Term: 30 days.",
  ]);
  const next = await applyContractPdfSuggestions(bytes, [edit("30 days", "35 ngày")]);
  assert.deepEqual(await read(next), [
    "Sao Đỏ - Term: 35 ngày. Amount 120.000.000 VNDSao Do - Term: 45 ngày.",
    "Term: 30 days.",
  ]);
  const supplement = await applyContractPdfSuggestions(original, [edit("30 days", "45 ngày")], "BO_SUNG");
  assert.equal((await PDFDocument.load(supplement)).getTitle(), "Bản dự thảo chưa ký");
  assert((await read(supplement)).every(page => !page.includes("CHƯA KÝ")));
});

test("Dừng khi bản đã ký có trường nhập liệu hoặc hình ảnh không thể tách chắc chắn", async () => {
  const change = edit("30 days", "45 days");
  const form = await withWidgets();
  const field = form.context.register(form.context.obj({ Subtype: "Widget", FT: "Tx", V: PDFString.of("1234") }));
  form.getPage(1).node.Annots()!.push(field);
  await assert.rejects(applyContractPdfSuggestions(Buffer.from(await form.save()), [change]), /trường nhập liệu/);
  const image = await withWidgets();
  const png = await image.embedPng(Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64",
  ));
  image.getPage(1).drawImage(png, { x: 24, y: 24, width: 40, height: 40 });
  await assert.rejects(applyContractPdfSuggestions(Buffer.from(await image.save()), [change]), /chữ ký/);
});
