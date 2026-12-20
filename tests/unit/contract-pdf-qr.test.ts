import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createCanvas } from "@napi-rs/canvas";
import fontkit from "@pdf-lib/fontkit";
import jsQR from "jsqr";
import { PDFDocument, PDFName, degrees, rgb } from "pdf-lib";
import { ContractPdfQrError, stampContractPdfQr } from "../../src/lib/contract-pdf-qr";
import { applyContractPdfSuggestions, openPdf } from "../../src/lib/contract-pdf-suggestion";

const url = "https://erp.example.test/contracts/8?version=2&file=2703";

async function readPages(bytes: Buffer) {
  const pdf = await openPdf(bytes);
  try {
    const result = [];
    for (let i = 1; i <= pdf.doc.numPages; i++) {
      const page = await pdf.doc.getPage(i);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = createCanvas(viewport.width, viewport.height);
      await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport }).promise;
      const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
      const code = jsQR(new Uint8ClampedArray(pixels), canvas.width, canvas.height);
      const { items } = await page.getTextContent();
      const text = items.flatMap(item => "str" in item && item.str.trim() ? [[item.str, item.transform]] : []);
      const ops = await page.getOperatorList();
      result.push({
        page: { view: page.view, rotation: page.rotate, unit: page.userUnit, text },
        url: code?.data, inCorner: !!code && code.location.topRightCorner.x < 155 &&
          code.location.topLeftCorner.y > canvas.height - 155,
        images: ops.fnArray.filter(n => n === pdf.OPS.paintImageXObject).length,
      });
    }
    return result;
  } finally { await pdf.task.destroy(); }
}

test("QR nằm ở góc trái dưới mọi trang, không lệch chữ, giữ khổ, CropBox, góc xoay và UserUnit", async () => {
  const doc = await PDFDocument.create();
  for (const rotation of [0, 90, 180, 270]) {
    const page = doc.addPage([320, 420]);
    page.setCropBox(12, 19, 280, 380);
    page.setRotation(degrees(rotation));
    page.drawText("PC01", { size: 12, x: 120, y: 210 });
    if (rotation === 270) page.node.set(PDFName.of("UserUnit"), doc.context.obj(1.5));
  }
  const original = Buffer.from(await doc.save());
  const copy = Buffer.from(original);
  const stamped = await stampContractPdfQr(original, url);
  assert.deepEqual(original, copy);
  assert.deepEqual(stamped, await stampContractPdfQr(original, url));
  const before = await readPages(original), after = await readPages(stamped);
  assert.deepEqual(after.map(r => r.page), before.map(r => r.page));
  for (const r of after) {
    assert.equal(r.images, 1);
    assert.equal(r.url, url);
    assert(r.inCorner);
  }
});

test("Bản nhập lại còn lớp QR ERP được cập nhật đúng một mã sau khi thay chữ", async () => {
  const doc = await PDFDocument.create();
  doc.addPage([320, 420]).drawText("Term: 30 days.", { size: 12, x: 80, y: 210 });
  const first = await stampContractPdfQr(Buffer.from(await doc.save()), url);
  const afterEdit = await applyContractPdfSuggestions(first, [{
    id: 1, anchor: { page: 1, quote: "30 days", rects: [{ x: 0.2, y: 0.42, width: 0.6, height: 0.1 }] },
    replacement: "45 days",
  }]);
  const newUrl = url + "&round=2";
  const [second] = await readPages(await stampContractPdfQr(afterEdit, newUrl));
  assert.equal(second.images, 1);
  assert.equal(second.url, newUrl);
  assert(second.inCorner);
  assert.match(second.page.text.map(t => t[0]).join(""), /45 days/);
});

test("Không đè nội dung hoặc mã khác và không thay đổi PDF có chữ ký", async () => {
  const doc = await PDFDocument.create();
  doc.addPage([320, 420]);
  doc.addPage([320, 420]).drawRectangle({ x: 16, y: 25, width: 8, height: 8 });
  const bytes = Buffer.from(await doc.save());
  await assert.rejects(stampContractPdfQr(bytes, url), /Trang 2/);
  doc.catalog.set(PDFName.of("AcroForm"), doc.context.obj({ Fields: [{ FT: "Sig" }] }));
  const signed = Buffer.from(await doc.save({ updateFieldAppearances: false }));
  assert.deepEqual(await stampContractPdfQr(signed, url), signed);
  await assert.rejects(stampContractPdfQr(Buffer.from("not a PDF"), url), ContractPdfQrError);
});

test("Chỉ gỡ nhãn đỏ do ERP đóng ở lề, giữ cùng câu trong thân hợp đồng", async () => {
  const bold = await readFile("/System/Library/Fonts/Supplemental/Times New Roman Bold.ttf")
    .catch(() => readFile(process.env.PDF_FONT_PATH || "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"));
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(bold, { subset: true });
  const labels = ["BẢN THƯƠNG THẢO · CHƯA KÝ", "BẢN DỰ THẢO · CHƯA KÝ"];
  for (const [index, label] of labels.entries()) {
    const page = doc.addPage([400, 420]);
    const x = (400 - font.widthOfTextAtSize(label, 11)) / 2;
    page.drawText(label, { font, x, y: index === 0 ? 399 : 10, size: 11, color: rgb(0.72, 0.08, 0.05) });
  }
  const body = doc.addPage([400, 420]);
  body.drawText(labels[0], { font, x: (400 - font.widthOfTextAtSize(labels[0], 11)) / 2,
    y: 210, size: 11, color: rgb(0.72, 0.08, 0.05) });
  const bytes = Buffer.from(await doc.save());
  const before = await readPages(bytes);
  assert(before.every(r => r.page.text.length === 1));
  const after = await readPages(await stampContractPdfQr(bytes, url));
  assert.deepEqual(after.map(r => r.page.text), [[], [], before[2].page.text]);
  assert(after.every(r => r.url === url));
});
