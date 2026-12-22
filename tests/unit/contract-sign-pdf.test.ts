import assert from "node:assert/strict";
import test from "node:test";
import { createCanvas } from "@napi-rs/canvas";
import jsQR from "jsqr";
import { PDFDocument, PDFName, PDFString, degrees, rgb } from "pdf-lib";
import { ContractPdfQrError, stampContractPdfQr } from "../../src/lib/contract-pdf-qr";
import { hasSignatureFields, openPdf } from "../../src/lib/contract-pdf-suggestion";
import { renderContractSignPdf } from "../../src/lib/contract-sign-pdf";

const options = {
  origin: "https://erp.example.test", contractId: 8, versionId: 18, fileId: 45, employeeId: 123,
  employeeName: "Nguyễn Thị Ánh", signedAt: new Date("2026-12-19T18:05:00Z"), versionName: "Bản hoàn thành thẩm định",
};
const fileUrl = "https://erp.example.test/contracts/8?versionId=18&fileId=45";
const personUrl = "https://erp.example.test/employees?employeeId=123";

async function readPrint(bytes: Buffer) {
  const pdf = await openPdf(bytes);
  try {
    const pages = [];
    for (let index = 1; index <= pdf.doc.numPages; index++) {
      const page = await pdf.doc.getPage(index);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = createCanvas(viewport.width, viewport.height);
      await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport }).promise;
      const codeAt = (x: number) => {
        const pixels = canvas.getContext("2d").getImageData(x, canvas.height - 170, 170, 170).data;
        return jsQR(new Uint8ClampedArray(pixels), 170, 170)?.data;
      };
      const { items } = await page.getTextContent();
      const ops = await page.getOperatorList();
      pages.push({
        contract: codeAt(0), employee: codeAt(canvas.width - 170),
        images: ops.fnArray.filter(op => op === pdf.OPS.paintImageXObject).length,
        text: items.flatMap(item => "str" in item && item.str.trim() ? [item.str] : []),
        original: items.flatMap(item => "str" in item && item.str === "PC01" ? [item.transform] : []),
        rotation: page.rotate, view: page.view, userUnit: page.userUnit,
      });
      page.cleanup();
    }
    return pages;
  } finally { await pdf.task.destroy(); }
}

test("Bản trình ký giữ khổ và vị trí chữ, QR đúng tệp ở mọi trang, QR nhân sự và giờ Việt Nam trên trang cuối", async () => {
  const doc = await PDFDocument.create();
  const rotations = [0, 90, 180, 270];
  for (const rotation of rotations) {
    const page = doc.addPage([320, 420]);
    page.setCropBox(12, 19, 280, 380);
    page.setRotation(degrees(rotation));
    page.drawText("PC01", { size: 12, x: 120, y: 210 });
    if (rotation === 270) page.node.set(PDFName.of("UserUnit"), doc.context.obj(1.5));
  }
  const source = Buffer.from(await doc.save());
  const backup = Buffer.from(source);
  const result = await renderContractSignPdf(source, options);
  assert.deepEqual(source, backup);
  assert.equal((await PDFDocument.load(result)).getTitle(), "Bản trình ký · Bản hoàn thành thẩm định");
  const pages = await readPrint(result);
  assert.equal(pages.length, rotations.length);
  for (const [index, page] of pages.entries()) {
    const last = index === pages.length - 1;
    assert.equal(page.rotation, rotations[index]);
    assert.equal(page.userUnit, last ? 1.5 : 1);
    assert.deepEqual(page.view, [12, 19, 292, 399]);
    assert.deepEqual(page.original, [[12, 0, 0, 12, 120, 210]]);
    assert.equal(page.contract, fileUrl);
    assert.equal(page.employee, last ? personUrl : undefined);
    assert.equal(page.images, last ? 2 : 1);
    assert.deepEqual(page.text, last ? ["PC01", "Người lập ký nháy", options.versionName, options.employeeName, "01:05 20/12/2026"] : ["PC01"]);
  }
});

test("Lề bận chỉ thu đồng tỷ lệ trang liên quan, cả khi xoay và cắt khung trang", async () => {
  const doc = await PDFDocument.create();
  for (const rotation of [0, 90, 180, 270]) {
    const page = doc.addPage([400, 500]);
    page.setCropBox(10, 10, 380, 480);
    page.setRotation(degrees(rotation));
    page.drawRectangle({ x: 0, y: 0, width: 400, height: 500, color: rgb(0.8, 0.8, 0.8) });
    page.drawText("PC01", { size: 12, x: 150, y: 240 });
  }
  const last = doc.addPage([400, 500]);
  last.drawText("PC01", { size: 12, x: 300, y: 38 });
  const pages = await readPrint(await renderContractSignPdf(Buffer.from(await doc.save()), options));
  assert.equal(pages.length, 5);
  for (const page of pages) {
    const [width, , , height] = page.original[0];
    assert(width < 12 && width > 9);
    assert.equal(width, height);
    assert.equal(page.contract, fileUrl);
  }
  assert.equal(pages.at(-1)?.employee, personUrl);
  assert(pages.at(-1)!.original[0][5] > 76);
});

test("Thay riêng mã thương thảo, không đóng ký nháy lần nữa hoặc dùng nhầm ID tệp phụ lục", async () => {
  const doc = await PDFDocument.create();
  doc.addPage([400, 500]).drawText("PC01", { size: 12, x: 130, y: 240 });
  const source = Buffer.from(await doc.save());
  const previous = await stampContractPdfQr(source, fileUrl.replace("45", "29"));
  const result = await renderContractSignPdf(previous, options);
  const [printed] = await readPrint(result);
  assert.equal(printed.images, 2);
  assert.equal(printed.contract, fileUrl);
  assert.equal(printed.employee, personUrl);
  const [attachment] = await readPrint(await renderContractSignPdf(source, { ...options, fileId: 46 }));
  assert.equal(attachment.contract, fileUrl.replace("45", "46"));
  assert.equal(attachment.employee, personUrl);
  await assert.rejects(renderContractSignPdf(result, options), /đã có dấu ký nháy/);
  assert.deepEqual(await stampContractPdfQr(result, fileUrl.replace("45", "29")), result);
});

test("Chỉ bỏ trường ký trống trên bản in, chặn PDF có chữ ký, dấu hoặc biểu mẫu chưa hỗ trợ", async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([400, 500]);
  page.drawText("PC01", { size: 12, x: 130, y: 240 });
  const widget = doc.context.obj({ Type: "Annot", Subtype: "Widget", Rect: [10, 20, 60, 80], FT: "Sig", T: PDFString.of("Initial") });
  const ref = doc.context.register(widget);
  page.node.addAnnot(ref);
  doc.catalog.set(PDFName.of("AcroForm"), doc.context.obj({ Fields: [ref] }));
  const serialize = async () => Buffer.from(await doc.save({ updateFieldAppearances: false }));
  const source = await serialize();
  assert(hasSignatureFields(await PDFDocument.load(source)));
  const result = await renderContractSignPdf(source, options);
  assert(!hasSignatureFields(await PDFDocument.load(result)));
  assert(hasSignatureFields(await PDFDocument.load(source)));
  assert.equal((await readPrint(result))[0].contract, fileUrl);
  widget.set(PDFName.of("V"), doc.context.obj({ Type: "Sig", ByteRange: [0, 90] }));
  await assert.rejects(renderContractSignPdf(await serialize(), options), /ký số/);
  widget.delete(PDFName.of("V"));
  widget.set(PDFName.of("AP"), doc.context.obj({}));
  await assert.rejects(renderContractSignPdf(await serialize(), options), /trường chữ ký/);
  widget.set(PDFName.of("FT"), PDFName.of("Tx"));
  await assert.rejects(renderContractSignPdf(await serialize(), options), /biểu mẫu/);
  doc.context.register(doc.context.obj({ ByteRange: [0, 90] }));
  doc.catalog.delete(PDFName.of("AcroForm"));
  await assert.rejects(renderContractSignPdf(await serialize(), options), /ký số/);
});

test("Dừng toàn tệp nếu có trang quá nhỏ, nguồn hỏng hoặc thiếu thông tin ký", async () => {
  const doc = await PDFDocument.create();
  doc.addPage([500, 700]);
  doc.addPage([75, 75]);
  doc.addPage([500, 700]);
  const source = Buffer.from(await doc.save());
  await assert.rejects(renderContractSignPdf(source, options), /trang 2/);
  await assert.rejects(renderContractSignPdf(source, { ...options, fileId: 0 }), /không hợp lệ/);
  await assert.rejects(renderContractSignPdf(Buffer.from("invalid"), options), ContractPdfQrError);
});

test("Bản in giữ chữ của liên kết Web, chỉ gỡ vùng bấm vô hình và chặn chú thích có viền", async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([400, 500]);
  page.drawText("example.test", { size: 12, x: 30, y: 32 });
  const link = doc.context.obj({
    Type: "Annot", Subtype: "Link", Rect: [30, 30, 120, 50], Border: [0, 0, 0],
    A: { S: "URI", URI: PDFString.of("https://example.test") },
  });
  page.node.addAnnot(doc.context.register(link));
  const result = await renderContractSignPdf(Buffer.from(await doc.save()), options);
  const [printed] = await readPrint(result);
  assert.equal(printed.text[0], "example.test");
  assert.equal(printed.contract, fileUrl);
  assert.equal((await PDFDocument.load(result)).getPage(0).node.Annots()?.size() ?? 0, 0);
  link.set(PDFName.of("Border"), doc.context.obj([0, 0, 1]));
  await assert.rejects(renderContractSignPdf(Buffer.from(await doc.save()), options), /chú thích/);
});
