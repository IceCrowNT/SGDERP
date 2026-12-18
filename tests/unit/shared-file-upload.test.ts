import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { AttachmentError } from "../../src/lib/shared/attachment";
import { DOCUMENT_LIMITS } from "../../src/lib/shared/document-limits";
import { validateUploadedFile } from "../../src/lib/shared/file-upload";
import { TaskError } from "../../src/lib/support-task-access";
import { validateTaskFile } from "../../src/lib/support-task-storage";
import { wordFixture, zipFixture } from "../helpers/ai-file-fixtures";

test("Nhận dạng theo nội dung, giữ nguyên bản và làm sạch tên tệp", async () => {
  const bytes = wordFixture();
  const file = new File([new Uint8Array(bytes)], "A/B\nC.DOCX", { type: "image/png" });
  const result = await validateUploadedFile(file);
  assert.equal(result.name, "A_B_C.DOCX");
  assert.equal(result.mime, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  assert.deepEqual(result.bytes, bytes);
  assert.equal(result.sha, createHash("sha256").update(bytes).digest("hex"));
  assert.deepEqual(await validateTaskFile(file), result);
});

test("Từ chối tệp rỗng, tệp vượt hạn mức chung hoặc hạn mức nơi nhận", async () => {
  const empty = new File([], "empty.pdf");
  await assert.rejects(validateUploadedFile(empty), AttachmentError);
  await assert.rejects(validateTaskFile(empty), TaskError);
  const large = new File([new Uint8Array(DOCUMENT_LIMITS.files.maxBytes + 1)], "large.pdf");
  await assert.rejects(validateUploadedFile(large), /10 MiB/);
  const bytes = await (await PDFDocument.create()).save();
  const file = new File([new Uint8Array(bytes)], "valid.pdf");
  await assert.rejects(validateUploadedFile(file, { maxBytes: file.size - 1 }), AttachmentError);
  assert.equal((await validateUploadedFile(file, { maxBytes: file.size })).mime, "application/pdf");
});

test("Không nhận tệp giả định dạng hoặc CSV làm chứng từ", async () => {
  const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: "white" } }).png().toBuffer();
  const file = (name: string) => new File([new Uint8Array(png)], name);
  assert.equal((await validateUploadedFile(file("anh.png"))).mime, "image/png");
  for (const name of ["anh.jpg", "anh.pdf", "anh.xlsx"]) {
    await assert.rejects(validateUploadedFile(file(name)), AttachmentError);
  }
  await assert.rejects(validateUploadedFile(new File(["a,b\n"], "data.csv")), AttachmentError);
});

test("Chỉ nhận thiết lập in Excel khi được phép, luôn chặn macro", async () => {
  const workbook = (part: string) => new File([new Uint8Array(zipFixture({
    "[Content_Types].xml": '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="bin" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.printerSettings"/></Types>',
    "xl/workbook.xml": "<workbook/>",
    [part]: "preferences",
  }))], "sheet.xlsx");
  const file = workbook("xl/printerSettings/printerSettings1.bin");
  await assert.rejects(validateUploadedFile(file), AttachmentError);
  await assert.rejects(validateTaskFile(file), TaskError);
  const options = { allowExcelPrintSettings: true };
  assert.match((await validateUploadedFile(file, options)).mime, /spreadsheetml\.sheet$/);
  await assert.rejects(validateUploadedFile(workbook("xl/vbaProject.bin"), options), AttachmentError);
});
