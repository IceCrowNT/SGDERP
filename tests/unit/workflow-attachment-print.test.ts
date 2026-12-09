import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument, degrees, rgb } from "pdf-lib";
import jsQR from "jsqr";
import { createCanvas } from "@napi-rs/canvas";
import { renderWorkflowAttachmentPrint } from "../../src/lib/workflow-attachment-print";

const url = "https://erp.example.test/workflows/27";

test("preserves the visible cropped page at every rotation and places a decodable workflow QR at bottom right", async () => {
  const input = await PDFDocument.create();
  for (const angle of [0, 90, 180, 270]) {
    const page = input.addPage([440, 510]);
    page.setCropBox(32, 65, 320, 400);
    page.setRotation(degrees(angle));
    page.drawRectangle({ x: 32, y: 65, width: 320, height: 400, color: rgb(0.95, 0.95, 0.95) });
    page.drawRectangle({ x: 32, y: 65, width: 50, height: 50, color: rgb(1, 0, 0) });
  }
  input.addPage([320, 400]);
  const source = Buffer.from(await input.save());
  const before = Buffer.from(source);
  const result = await renderWorkflowAttachmentPrint(source, "Tài liệu.PDF", url);
  assert.deepEqual(source, before);
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: new Uint8Array(result) });
  try {
    const pdf = await task.promise;
    assert.equal(pdf.numPages, 5);
    const expectedRedCorners = ["bottom-left", "top-left", "top-right", "bottom-right"];
    for (let i = 0; i < pdf.numPages; i++) {
      const page = await pdf.getPage(i + 1);
      const vp = page.getViewport({ scale: 1.5 });
      assert.equal(vp.width, i % 2 ? 600 : 480);
      const canvas = createCanvas(vp.width, vp.height);
      const ctx = canvas.getContext("2d");
      await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport: vp }).promise;
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(new Uint8ClampedArray(data), canvas.width, canvas.height);
      assert.equal(code?.data, url);
      assert.ok(code.location.topLeftCorner.x > canvas.width / 2 && code.location.topLeftCorner.y > canvas.height / 2);
      if (i < 4) {
        let xSum = 0, ySum = 0, redPixels = 0;
        for (let j = 0; j < data.length; j += 4) {
          if (data[j] > 200 && data[j + 1] < 40 && data[j + 2] < 40) {
            xSum += (j / 4) % canvas.width;
            ySum += Math.floor((j / 4) / canvas.width);
            redPixels++;
          }
        }
        assert.ok(redPixels > 300);
        const y = ySum / redPixels > (canvas.height - 38 * (72 / 25.4) * 1.5) / 2 ? "bottom" : "top";
        const x = xSum / redPixels > canvas.width / 2 ? "right" : "left";
        assert.equal([y, x].join("-"), expectedRedCorners[i]);
      }
    }
  } finally {
    await task.destroy();
  }
});

test("declines to generate a flattened print that would discard form annotations", async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage();
  doc.getForm().createTextField("paid").addToPage(page);
  const original = Buffer.from(await doc.save());
  await assert.rejects(renderWorkflowAttachmentPrint(original, "form.pdf", url), /PDF phẳng/);
});
