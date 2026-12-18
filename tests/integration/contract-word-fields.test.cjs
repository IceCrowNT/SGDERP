/* eslint-disable @typescript-eslint/no-require-imports -- Kiểm tra DOCX với node --require tsx/cjs --test. */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { Document, Footer, PageNumber, Packer, Paragraph, TextRun } = require("docx");
const JSZip = require("jszip");
const { zipFixture } = require("../helpers/ai-file-fixtures.ts");
const { validateEditableOffice, convertOfficeToPdf, runDocumentWorker } = require("../../src/lib/shared/document-runtime.ts");

const print = { allowFooterPageNumber: "complex" };
const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const marker = type => '<w:r><w:fldChar w:fldCharType="' + type + '"/></w:r>';
const begin = marker("begin"), separate = marker("separate"), end = marker("end");
const instruction = text => '<w:r><w:instrText xml:space="preserve">' + text + '</w:instrText></w:r>';
const page = begin + instruction(" PAGE   \\* MERGEFORMAT ") + separate + "<w:r><w:t>1</w:t></w:r>" + end;
const footer = parts => '<w:ftr xmlns:w="' + word + '"><w:p>' + parts + "</w:p></w:ftr>";
const file = (parts, extra) => zipFixture({ "word/document.xml": "<w:body/>", "word/footer1.xml": footer(parts), ...extra });
const check = bytes => validateEditableOffice(bytes, "docx", false, print);

test("PC01 xuất PDF có số trang tự động và tổng số trang từ Word, giữ nguyên tệp nguồn", async () => {
  const doc = new Document({ sections: [{
    children: [new Paragraph("A"), new Paragraph({ text: "B", pageBreakBefore: true })],
    footers: { default: new Footer({ children: [new Paragraph({ children: [
      new TextRun({ children: ["Trang ", PageNumber.CURRENT, "/", PageNumber.TOTAL_PAGES] }),
    ] })] }) },
  }] });
  const zip = await JSZip.loadAsync(await Packer.toBuffer(doc));
  const path = "word/footer1.xml";
  const xml = await zip.file(path).async("string");
  zip.file(path, xml.replace(">PAGE<", "> PAGE   \\* MERGEFORMAT <"));
  const bytes = await zip.generateAsync({ type: "nodebuffer" });
  const original = Buffer.from(bytes);
  const pdf = await convertOfficeToPdf(bytes, "docx", print);
  const { textPages } = await runDocumentWorker("extract_pdf_text", {}, [{ bytes: pdf }]);
  assert.deepEqual(bytes, original);
  assert.equal(textPages.length, 2);
  assert.match(textPages[0], /Trang\s*1\s*\/\s*2/);
  assert.match(textPages[1], /Trang\s*2\s*\/\s*2/);
});

test("PC01 nhận PAGE đơn giản, lệnh tách đoạn và lệnh chưa có kết quả, giữ chính sách các luồng khác", async () => {
  await check(file(page));
  await check(file('<w:fldSimple w:instr=" PAGE "/>' + begin + instruction(" PA") + instruction("GE ") + end));
  await assert.rejects(validateEditableOffice(file(page), "docx", false, { allowFooterPageNumber: true }), /chưa hỗ trợ/);
  await assert.rejects(validateEditableOffice(file(page), "docx"), /chưa hỗ trợ/);
});

test("PC01 chặn lệnh ngoài phạm vi, trường thiếu hoặc lồng và trường ngoài chân trang", async () => {
  for (const value of [
    instruction("PAGE"), begin + instruction("PAGE"), end, begin + page + end,
    begin + instruction("PAGE") + separate + instruction("PAGE") + end,
    begin + instruction("PAGE") + instruction(" OTHER") + end,
    page + '<w:fldSimple w:instr="DATE"/>', page.replace("PAGE", "AUTHOR"),
    page.replace("MERGEFORMAT", "OTHER"), page.replace("instrText", "delInstrText"),
    page.replace("PAGE", "<w:t>PAGE</w:t>"), page.replace("PAGE", "PAG&#69; OTHER"),
  ]) await assert.rejects(check(file(value)), /chưa hỗ trợ/);
  for (const path of ["word/header1.xml", "word/document.xml"])
    await assert.rejects(check(file(page, { [path]: footer(page) })), /chưa hỗ trợ/);
});

test("PC01 vẫn chặn liên kết ngoài, đối tượng nhúng, macro và XML không an toàn khi có số trang", async () => {
  for (const extra of [
    { "word/_rels/footer1.xml.rels": '<Relationship TargetMode="External"/>' },
    { "word/embeddings/part.xml": "<part/>" }, { "word/vbaProject.bin": "test" },
    { "word/footer1.xml": "<!DOCTYPE ftr>" + footer(page) },
    { "word/footer1.xml": footer(page + "<w:altChunk/>") },
    { "word/footer1.xml": footer(page).replace(word, "urn:unknown") },
  ]) await assert.rejects(check(file(page, extra)), /chưa hỗ trợ|macro/);
});
