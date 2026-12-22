import assert from "node:assert/strict";
import test from "node:test";
import JSZip from "jszip";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { applyReviewedWordSuggestions, ContractWordSuggestionError, wordSelectionText } from "../../src/lib/contract-word-suggestion";
import { readWordPart, wordNamespaces } from "../../src/lib/shared/word-qr";
import { zipFixture } from "../helpers/ai-file-fixtures";

const { word } = wordNamespaces;
const main = "word/document.xml";
const run = (text: string, style = "") => `<w:r>${style}<w:t xml:space="preserve">${text}</w:t></w:r>`;
const paragraph = (text: string) => `<w:p>${run(text)}</w:p>`;
const listStyle = '<w:pPr><w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="7"/></w:numPr></w:pPr>';
const item = (text: string) => `<w:p>${listStyle}${run(text, "<w:rPr><w:b/></w:rPr>")}</w:p>`;
const docx = (body: string, format: "bullet" | "decimal" = "bullet") => zipFixture({
  [main]: `<w:document xmlns:w="${word}"><w:body>${body}</w:body></w:document>`,
  "word/numbering.xml": `<w:numbering xmlns:w="${word}"><w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0">
    <w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${format === "bullet" ? "•" : "%1."}"/>
    </w:lvl></w:abstractNum><w:num w:numId="7"><w:abstractNumId w:val="1"/></w:num></w:numbering>`,
});

async function pdf(rows: string[]) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([600, 800]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  rows.forEach((line, i) => page.drawText(line, { x: 60, y: 720 - i * 40, size: 14, font }));
  return Buffer.from(await doc.save());
}

// Một dòng trên PDF có thể chỉ là phần tiếp theo của cùng một mục Word.
function proposal(quote: string, replacement: string, firstRow = 0, lastRow = firstRow) {
  const rects = Array.from({ length: lastRow - firstRow + 1 }, (_, i) => ({
    x: 0.09, y: 0.08 + (firstRow + i) * 0.05, width: 0.84, height: 0.025,
  }));
  return { anchor: { page: 1, quote, rects }, replacement };
}

async function paragraphs(bytes: Buffer) {
  const doc = await readWordPart(await JSZip.loadAsync(bytes), main);
  return Array.from(doc.getElementsByTagNameNS(word, "p"));
}

test("HĐ-22 gộp năm mục tự động thành một, giữ dấu câu và đoạn kế tiếp khi chọn hoặc chừa dấu chấm", async () => {
  const items = ["Civil code;", "Housing law;", "Enterprise law and its amendments;", "Other laws;", "Needs of both parties."];
  const original = docx(paragraph("Basis") + items.map(item).join("") + paragraph("Today"));
  const copy = Buffer.from(original);
  const rows = ["Basis", "• Civil code;", "• Housing law;", "• Enterprise law", "and its amendments;",
    "• Other laws;", "• Needs of both parties.", "Today"];
  const preview = await pdf(rows);
  const quote = rows.slice(1, -1).join(" ");
  for (const change of [
    proposal(quote.slice(2, -1), "Bộ luật nội bộ Sao Đỏ", 1, 6),
    proposal(quote, "Bộ luật nội bộ Sao Đỏ.", 1, 6),
  ]) {
    const prefill = await wordSelectionText(original, preview, change.anchor);
    assert.equal(prefill, change.anchor.quote.replace(/ • /g, "\n• "));
    const result = await paragraphs(await applyReviewedWordSuggestions(original, preview, [change]));
    assert.deepEqual(result.map(p => p.textContent), ["Basis", "Bộ luật nội bộ Sao Đỏ.", "Today"]);
    assert.equal(result[1].getElementsByTagNameNS(word, "numId")[0].getAttributeNS(word, "val"), "7");
    assert.equal(result[2].getElementsByTagNameNS(word, "numPr").length, 0);
  }
  assert.deepEqual(original, copy);
});

test("Phân biệt dòng PDF tự ngắt và Enter, xóa Enter để gộp mà giữ nguyên chữ", async () => {
  const original = docx(paragraph("First long line") + paragraph("Second line"));
  const preview = await pdf(["First long", "line", "Second line"]);
  const selection = proposal("First long line Second line", "First long line Second line", 0, 2);
  const prefill = await wordSelectionText(original, preview, selection.anchor);
  assert.equal(prefill, "First long line\nSecond line");
  selection.anchor.quote = prefill;
  const result = await paragraphs(await applyReviewedWordSuggestions(original, preview, [selection]));
  assert.deepEqual(result.map(p => p.textContent), ["First long line Second line"]);
  await assert.rejects(applyReviewedWordSuggestions(original, preview, [{...selection, replacement:prefill}]), /trùng/);
});

test("Phân biệt số thứ tự tự động, số gõ tay và tiền trong nội dung thay thế", async () => {
  const source = docx(item("First") + item("1.000.000 VND"), "decimal");
  const preview = await pdf(["1. First", "2. 1.000.000 VND"]);
  const change = proposal("1. First 2. 1.000.000 VND", "1. Updated\n2. 1.000.000 VND", 0, 1);
  const result = await paragraphs(await applyReviewedWordSuggestions(source, preview, [change]));
  assert.deepEqual(result.map(p => p.textContent), ["Updated", "1.000.000 VND"]);
  change.replacement = "New value 2. With fees";
  const merged = await paragraphs(await applyReviewedWordSuggestions(source, preview, [change]));
  assert.deepEqual(merged.map(p => p.textContent), ["New value 2. With fees"]);
  const repeated = docx(item("First") + item("2. Second"), "decimal");
  const updated = await applyReviewedWordSuggestions(repeated, await pdf(["1. First", "2. 2. Second"]),
    [proposal("First 2. 2. Second", "First\n2. 2. Updated", 0, 1)]);
  assert.deepEqual((await paragraphs(updated)).map(p => p.textContent), ["First", "2. Updated"]);
  const other = docx(item("First") + item("VND"));
  await assert.rejects(applyReviewedWordSuggestions(other, await pdf(["First", "1.000.000 VND"]),
    [proposal("First 1.000.000 VND", "Combined", 0, 1)]));
});

test("Số thứ tự ở hai bên vùng chọn không cản đối chiếu ngữ cảnh bị trùng", async () => {
  const original = docx(paragraph("Owner") + item("Note") + paragraph("Tenant") + item("Note"), "decimal");
  const preview = await pdf(["Owner", "1. Note", "Tenant", "2. Note"]);
  const result = await paragraphs(await applyReviewedWordSuggestions(original, preview, [proposal("Note", "Changed", 3)]));
  assert.deepEqual(result.map(p => p.textContent), ["Owner", "Note", "Tenant", "Changed"]);
});

test("Chỉ nhấn Enter tách được mục đánh số, giữ kiểu đoạn và chữ đậm, có thể gộp lại ở lượt sau", async () => {
  const original = docx(item("First point Second point.") + item("Next."), "decimal");
  const preview = await pdf(["1. First point Second point.", "2. Next."]);
  const edit = { ...proposal("First point Second point", "First point\r\nSecond point"), bookmark: "SDG" + "a".repeat(32) };
  const split = await applyReviewedWordSuggestions(original, preview, [edit]);
  const result = await paragraphs(split);
  assert.deepEqual(result.map(p => p.textContent), ["First point", "Second point.", "Next."]);
  for (const p of result) {
    assert.equal(p.getElementsByTagNameNS(word, "numId")[0].getAttributeNS(word, "val"), "7");
    assert.equal(p.getElementsByTagNameNS(word, "pStyle")[0].getAttributeNS(word, "val"), "ListParagraph");
    assert.ok(p.getElementsByTagNameNS(word, "b").length);
    assert.equal(p.getElementsByTagNameNS(word, "br").length, 0);
  }
  const start = result[0].getElementsByTagNameNS(word, "bookmarkStart")[0];
  const end = result[1].getElementsByTagNameNS(word, "bookmarkEnd")[0];
  assert.equal(start.getAttributeNS(word, "name"), edit.bookmark);
  assert.equal(end.getAttributeNS(word, "id"), start.getAttributeNS(word, "id"));
  const merged = await applyReviewedWordSuggestions(split, await pdf(["1. First point", "2. Second point.", "3. Next."]),
    [proposal("First point 2. Second point", "First point Second point", 0, 1)]);
  assert.deepEqual((await paragraphs(merged)).map(p => p.textContent), ["First point Second point.", "Next."]);
});

test("Thay từ giữa đoạn này tới giữa đoạn kia, giữ hai mép và các chỉnh sửa kế bên dù đổi thứ tự gửi", async () => {
  const original = docx("<w:p>" + run("From A before", "<w:rPr><w:b/></w:rPr>") + "</w:p><w:p>" +
    run("after B ends.", "<w:rPr><w:i/></w:rPr>") + "</w:p>");
  const preview = await pdf(["From A before", "after B ends."]);
  const edits = [proposal("A", "owner"), proposal("before after", "to", 0, 1), proposal("B", "tenant", 1)];
  for (const changes of [edits, [...edits].reverse()]) {
    const result = await paragraphs(await applyReviewedWordSuggestions(original, preview, changes));
    assert.deepEqual(result.map(p => p.textContent), ["From owner to tenant ends."]);
    const formatted = (tag: string) => Array.from(result[0].getElementsByTagNameNS(word, tag),
      mark => mark.parentElement?.parentElement?.textContent).join("");
    assert.match(formatted("b"), /From/);
    assert.match(formatted("i"), /ends/);
  }
  await assert.rejects(applyReviewedWordSuggestions(original, preview, [edits[1], proposal("after", "later", 1)]), /chồng/);
});

test("Chỉ gộp đúng cặp mục trùng có ngữ cảnh khớp và đúng tọa độ", async () => {
  const group = item("Start") + item("End");
  const original = docx(paragraph("Owner") + group + paragraph("Tenant") + group);
  const preview = await pdf(["Owner", "• Start", "• End", "Tenant", "• Start", "• End"]);
  const selected = proposal("Start • End", "Changed", 4, 5);
  const result = await paragraphs(await applyReviewedWordSuggestions(original, preview, [selected]));
  assert.deepEqual(result.map(p => p.textContent), ["Owner", "Start", "End", "Tenant", "Changed"]);
  await assert.rejects(applyReviewedWordSuggestions(original, preview, [
    proposal("Start • End", "Wrong place", 3, 4),
  ]), ContractWordSuggestionError);
});

test("Không gộp xuyên ô bảng, xóa đối tượng hoặc bỏ qua dấu đầu dòng không có căn cứ trong Word", async () => {
  const cells = "<w:tbl><w:tr><w:tc>" + paragraph("First") + "</w:tc><w:tc>" + paragraph("Last") + "</w:tc></w:tr></w:tbl>";
  const drawing = "<w:p>" + run("First") + "<w:r><w:drawing/></w:r></w:p>" + paragraph("Last");
  const preview = await pdf(["First", "Last"]);
  for (const structure of [cells, drawing]) {
    await assert.rejects(applyReviewedWordSuggestions(docx(structure), preview,
      [proposal("First Last", "Combined", 0, 1)]), ContractWordSuggestionError);
  }
  const plain = docx(paragraph("First") + paragraph("Last"));
  for (const line of ["• Last", "2. Last"]) {
    await assert.rejects(applyReviewedWordSuggestions(plain, await pdf(["First", line]),
      [proposal("First " + line, "Combined", 0, 1)]), ContractWordSuggestionError);
  }
});
