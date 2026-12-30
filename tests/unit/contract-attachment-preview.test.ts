import assert from "node:assert/strict";
import test from "node:test";
import JSZip from "jszip";
import { PDFDocument, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import sharp from "sharp";
import * as XLSX from "xlsx";
import { prepareContractAttachment } from "../../src/lib/contract-attachment-preview";
import { ContractFileError, contractFileLimit } from "../../src/lib/contract-files";
import { runDocumentWorker } from "../../src/lib/shared/document-runtime";
import { wordNamespaces } from "../../src/lib/shared/word-qr";
import { wordFixture, zipFixture } from "../helpers/ai-file-fixtures";

function workbook() {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Đơn giá"], [25000]]), "Báo giá");
  return XLSX.write(book, { bookType: "xlsx", type: "buffer" }) as Buffer;
}

test("Word kèm dùng cùng quy tắc khung trang đầu, giữ nguyên tệp tải lên và chữ trên cả hai trang",
  { skip: process.env.TEST_LIBREOFFICE !== "1", timeout: 120000 }, async () => {
    const zip = await JSZip.loadAsync(wordFixture("Trang 1"));
    const part = "word/document.xml";
    const xml = await zip.file(part)!.async("string");
    zip.file(part, xml.replace("</w:body>", `
      <w:p><w:pPr><w:pageBreakBefore/></w:pPr><w:r><w:t>Trang 2</w:t></w:r></w:p>
      <w:sectPr>
        <w:pgSz w:w="11907" w:h="16840"/>
        <w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1418" w:header="720" w:footer="288" w:gutter="0"/>
        <w:pgBorders w:display="firstPage">
          <w:top w:val="thinThickSmallGap" w:sz="24" w:space="1" w:color="auto"/>
          <w:left w:val="thinThickSmallGap" w:sz="24" w:space="4" w:color="auto"/>
          <w:bottom w:val="thickThinSmallGap" w:sz="24" w:space="1" w:color="auto"/>
          <w:right w:val="thickThinSmallGap" w:sz="24" w:space="4" w:color="auto"/>
        </w:pgBorders><w:titlePg/>
      </w:sectPr></w:body>`));
    const bytes = await zip.generateAsync({ type: "nodebuffer" });
    const original = Buffer.from(bytes);
    const file = await prepareContractAttachment("Phụ lục.docx", bytes);
    assert.deepEqual(bytes, original);
    assert.ok(file.preview);
    assert.equal(file.warning, undefined);
    const pdf = await PDFDocument.load(file.preview);
    assert.equal(pdf.getPageCount(), 2);
    for (const [i, page] of pdf.getPages().entries()) {
      const stream = page.node.Contents();
      assert.ok(stream instanceof PDFRawStream);
      const commands = Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1");
      assert.equal(commands.match(/ l S\nQ\n/g)?.length ?? 0, i === 0 ? 8 : 0);
      const rendered = await runDocumentWorker("read_pdf_page", { page: i + 1 }, [{ bytes: file.preview }]);
      assert.equal(rendered.pdfPage!.text.trim(), "Trang " + (i + 1));
    }
  });

async function wordWithLink(target: string) {
  const zip = await JSZip.loadAsync(wordFixture("phapche@example.org"));
  const xml = await zip.file("word/document.xml")!.async("string");
  zip.file("word/document.xml", xml.replace("<w:r>",
    `<w:hyperlink xmlns:r="${wordNamespaces.rel}" r:id="rId7"><w:r>`).replace("</w:r>", "</w:r></w:hyperlink>"));
  zip.file("word/_rels/document.xml.rels", `<Relationships xmlns="${wordNamespaces.packageRel}">
    <Relationship Id="rId7" Type="${wordNamespaces.rel}/hyperlink" TargetMode="External" Target="${target}"/>
  </Relationships>`);
  return zip.generateAsync({ type: "nodebuffer" });
}

async function trackedEmail(address = "phapche@example.org") {
  const zip = await JSZip.loadAsync(wordFixture("phapche@example.org"));
  const xml = await zip.file("word/document.xml")!.async("string");
  const before = `<w:ins w:id="1" w:author="Reviewer">
      <w:r><w:fldChar w:fldCharType="begin"/></w:r>
      <w:r><w:instrText>HYPERLINK "mailto:</w:instrText></w:r>
    </w:ins>
    <w:r><w:instrText>${address}</w:instrText></w:r>
    <w:ins w:id="2" w:author="Reviewer">
      <w:r><w:instrText>"</w:instrText></w:r>
      <w:r><w:fldChar w:fldCharType="separate"/></w:r>
    </w:ins>`;
  const after = '<w:ins w:id="3" w:author="Reviewer"><w:r><w:fldChar w:fldCharType="end"/></w:r></w:ins>';
  zip.file("word/document.xml", xml.replace("<w:p>", "<w:p>" + before).replace("</w:p>", after + "</w:p>"));
  return zip.generateAsync({ type: "nodebuffer" });
}

test("Preview PDF, PNG and JPEG natively, checking content and sanitizing names", async () => {
  const document = await PDFDocument.create();
  document.addPage();
  assert.deepEqual(await prepareContractAttachment("HĐ/phụ lục.PDF", Buffer.from(await document.save())),
    { name: "HĐ_phụ lục.PDF", mime: "application/pdf" });
  const image = sharp({ create: { width: 2, height: 3, channels: 3, background: "white" } });
  const png = await image.png().toBuffer(), jpeg = await image.jpeg().toBuffer();
  assert.deepEqual(await prepareContractAttachment("ảnh.PNG", png), { name: "ảnh.PNG", mime: "image/png" });
  for (const name of ["ảnh.jpg", "ảnh.JPEG"])
    assert.deepEqual(await prepareContractAttachment(name, jpeg), { name, mime: "image/jpeg" });
  await assert.rejects(prepareContractAttachment("ảnh.jpg", png), ContractFileError);
});

test("Reject invalid, oversize, unsupported, mislabeled and macro-enabled files", async () => {
  const zip = await JSZip.loadAsync(wordFixture());
  zip.file("word/vbaProject.bin", "macro");
  const files: [string, Buffer][] = [
    ["empty.pdf", Buffer.alloc(0)], ["huge.docx", Buffer.alloc(contractFileLimit + 1)],
    ["fake.PDF", Buffer.from("%PDF-invalid")], ["invalid.png", Buffer.from("<svg/>")],
    ["file.docx.html", wordFixture()], ["file.xlsx", wordFixture()], ["file.docx", workbook()],
    ["fake.docx", zipFixture({ "word/document.xml": "<invalid/>" })],
    ["macro.docx", await zip.generateAsync({ type: "nodebuffer" })],
  ];
  for (const [name, bytes] of files) await assert.rejects(prepareContractAttachment(name, bytes), ContractFileError, name);
});

test("Keep unsupported links, mismatched email fields and extra instructions download-only", async () => {
  for (const bytes of [
    await wordWithLink("https://example.org/"),
    await trackedEmail("other@example.org"),
    await trackedEmail('phapche@example.org" \\o "other'),
  ]) {
    assert.deepEqual(await prepareContractAttachment("HĐ.docx", bytes), {
      name: "HĐ.docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
  }
});

test("Render a Word mailto link and Excel to separate PDFs without changing originals",
  { skip: process.env.TEST_LIBREOFFICE !== "1", timeout: 120000 }, async () => {
    const files: [string, Buffer][] = [
      ["HĐ.docx", await wordWithLink("mailto:phapche@example.org")],
      ["Chỉnh lý.docx", await trackedEmail()],
      ["Phụ lục.XLSX", workbook()],
    ];
    for (const [name, bytes] of files) {
      const original = Buffer.from(bytes);
      const file = await prepareContractAttachment(name, bytes);
      assert.deepEqual(bytes, original);
      assert.ok(file.preview, name);
      assert.ok((await PDFDocument.load(file.preview)).getPageCount() > 0);
      if (name.endsWith(".docx")) {
        const rendered = await runDocumentWorker("read_pdf_page", { page: 1 }, [{ bytes: file.preview }]);
        assert.match(rendered.pdfPage!.text, /phapche@example\.org/);
        assert.doesNotMatch(rendered.pdfPage!.text, /HYPERLINK|mailto:/i);
      }
    }
  });
