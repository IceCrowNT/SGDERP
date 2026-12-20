import assert from "node:assert/strict";
import test from "node:test";
import JSZip from "jszip";
import { PDFDocument, StandardFonts } from "pdf-lib";
import {
  applyContractWordSuggestions, applyReviewedWordSuggestions, ContractWordChoiceError, ContractWordSuggestionError,
} from "../../src/lib/contract-word-suggestion";
import { readWordPart, wordNamespaces } from "../../src/lib/shared/word-qr";
import { wordFixture, zipFixture } from "../helpers/ai-file-fixtures";

const { word } = wordNamespaces;
const main = "word/document.xml";
const run = (text: string, style = "") => '<w:r>' + style + '<w:t xml:space="preserve">' + text + '</w:t></w:r>';
const fixture = (body: string, extra: Record<string, string> = {}) => zipFixture({
  [main]: '<w:document xmlns:w="' + word + '"><w:body>' + body + '</w:body></w:document>',
  ...extra,
});
const change = (original: string, replacement: string) => ({ original, replacement });
const apply = (bytes: Buffer, original = "30 ngày", replacement = "45 ngày") =>
  applyContractWordSuggestions(bytes, [change(original, replacement)]);
const read = async (bytes: Buffer) => readWordPart(await JSZip.loadAsync(bytes), main);
const manual = (e: unknown) => e instanceof ContractWordSuggestionError && !(e instanceof ContractWordChoiceError);
async function choose(bytes: Buffer, changes: Parameters<typeof applyContractWordSuggestions>[1]) {
  try {
    await applyContractWordSuggestions(bytes, changes);
  } catch (error) {
    assert.ok(error instanceof ContractWordChoiceError, String(error));
    return error;
  }
  assert.fail("Phải yêu cầu xác nhận trước khi sửa Word.");
}

test("Thay trên bản sao, giữ định dạng của các đoạn chữ Word khi đề xuất gồm nhiều phần", async () => {
  const footer = '<w:ftr xmlns:w="' + word + '"><w:p>' + run("Trang 1") + '</w:p></w:ftr>';
  const extra = { "word/footer1.xml": footer, "word/media/logo.png": "logo" };
  const bytes = fixture("<w:p>" + run("Điều 4.3. Bên A ") + run("thông báo", "<w:rPr><w:i/></w:rPr>") +
    run(" trước\u00a0 ") + run("3", "<w:rPr><w:b/></w:rPr>") + run("0 ngày.") + "</w:p>", extra);
  const original = Buffer.from(bytes);
  const updated = await apply(bytes, "Bên A thông báo\ntrước 30 ngày", "Bên B thông báo trước 45 ngày");
  assert.deepEqual(bytes, original);
  const zip = await JSZip.loadAsync(updated);
  const doc = await readWordPart(zip, main);
  assert.equal(doc.documentElement?.textContent, "Điều 4.3. Bên B thông báo trước\u00a0 45 ngày.");
  assert.equal(doc.getElementsByTagNameNS(word, "i")[0].parentElement?.parentElement?.textContent, "thông báo");
  assert.equal(doc.getElementsByTagNameNS(word, "b")[0].parentElement?.parentElement?.textContent, "45");
  for (const [path, value] of Object.entries(extra)) assert.equal(await zip.file(path)?.async("string"), value);
});

test("Thay nhiều vùng trên cùng một run theo vị trí gốc, không tìm lại trong nội dung vừa chèn", async () => {
  const pending = [change("ba tuần", "mười ngày"), change("30 ngày", "ba tuần"), change("A", "Bên Giao")];
  for (const order of [pending, [...pending].reverse()]) {
    const updated = await applyContractWordSuggestions(wordFixture("A trước 30 ngày, B trước ba tuần."), order);
    assert.equal((await read(updated)).documentElement?.textContent, "Bên Giao trước ba tuần, B trước mười ngày.");
  }
});

test("Đối chiếu chữ Việt tách dấu và ký tự ngoài BMP, giữ nguyên phần chữ không sửa", async () => {
  const original = "🗓 Bên thuê báo trước 30 ngày";
  const nfd = original.normalize("NFD");
  const result = await apply(wordFixture(nfd), original, original.replace("30", "45"));
  assert.equal((await read(result)).documentElement?.textContent, nfd.replace("30", "45"));
  await assert.rejects(apply(wordFixture(original + " " + nfd), original, original.replace("30", "45")), /nhiều vị trí/);
});

test("Chỉ sửa trong ô, xuống dòng và tab thành cấu trúc Word, không chèn được thẻ XML", async () => {
  const body = "<w:tbl><w:tr><w:tc><w:p>" + run("Hạn 30 ngày.") + "</w:p></w:tc></w:tr></w:tbl>";
  const doc = await read(await apply(fixture(body), "30 ngày", "45 ngày\nB & C\t<w:object/>"));
  assert.equal(doc.documentElement?.textContent, "Hạn 45 ngàyB & C<w:object/>.");
  for (const key of ["br", "tab", "tc"]) assert.equal(doc.getElementsByTagNameNS(word, key).length, 1);
  assert.equal(doc.getElementsByTagNameNS(word, "object").length, 0);
});

test("Chọn một trong hai địa chỉ trùng theo ngữ cảnh, giữ nguyên chữ và định dạng ở lần xuất hiện còn lại", async () => {
  const address = "12 Nguyễn Trãi";
  const info = " Sinh ngày 01/01/1990, CCCD số 012345678901 cấp ngày 03/03/2022 tại Cục Cảnh sát quản lý hành chính về TTXH. Nơi cư trú ";
  const first = "Ông NGUYỄN VĂN A" + info + address.normalize("NFD");
  const second = "Bà LÊ THỊ B" + info;
  const bytes = fixture("<w:p>" + run(first, "<w:rPr><w:b/></w:rPr>") + "</w:p><w:p>" +
    run(second + "12  Nguyễn") + run(" Trãi.") + "</w:p>");
  const edit = change(address, "18 Lê Lợi");
  const { choices, changeIndex } = await choose(bytes, [edit]);
  assert.equal(changeIndex, 0);
  assert.deepEqual(choices.map(c => c.occurrence), [1, 2]);
  assert.match(choices[0].before, /Ông NGUYỄN VĂN A/);
  assert.match(choices[1].before, /Bà LÊ THỊ B/);
  assert.equal(choices[1].original, address);
  assert.equal(choices[1].replacement, "18 Lê Lợi");
  assert.equal(choices[1].after, ".");
  const offset = choices[1].offset;
  const doc = await read(await applyContractWordSuggestions(bytes, [{ ...edit, offset }]));
  assert.equal(doc.documentElement?.textContent, first + second + "18  Lê Lợi.");
  assert.equal(doc.getElementsByTagNameNS(word, "b")[0].parentElement?.parentElement?.textContent, first);
  await assert.rejects(applyContractWordSuggestions(bytes, [{ ...edit, offset: offset + 1 }]), manual);
});

test("Phải xác nhận đủ 12 chữ số khi thiếu 0 đầu, giữ đúng một tiền tố kể cả khi người lập đã nhập đủ số", async () => {
  const bytes = fixture("<w:p>" + run("CCCD ") + run("0", "<w:rPr><w:b/></w:rPr>") + run("12345678901.") + "</w:p>");
  for (const replacement of ["12345678902", "012345678902"]) {
    const edit = change("12345678901", replacement);
    const { choices } = await choose(bytes, [edit]);
    assert.equal(choices.length, 1);
    const { offset, original } = choices[0];
    assert.equal(original, "012345678901");
    assert.equal(choices[0].replacement, "012345678902");
    assert.equal(offset, " CCCD ".length);
    const doc = await read(await applyContractWordSuggestions(bytes, [{ ...edit, offset }]));
    assert.equal(doc.documentElement?.textContent, "CCCD 012345678902.");
    assert.equal(doc.getElementsByTagNameNS(word, "b")[0].parentElement?.parentElement?.textContent, "0");
    await assert.rejects(applyContractWordSuggestions(bytes, [{ ...edit, offset: offset + 1 }]), manual);
  }
});

test("Chặn thay một phần số khác, kể cả khi gửi vị trí tự chọn hoặc lẫn một lần trùng hợp lệ", async () => {
  const original = "12345678901", replacement = "12345678902";
  for (const text of ["9" + original, "10" + original, "0" + original + "2", "2.0" + original,
    "0" + original + ",4", "KH0" + original, "0" + original + "A", original + " và 5" + original]) {
    await assert.rejects(apply(wordFixture(text), original, replacement), manual);
    await assert.rejects(applyContractWordSuggestions(wordFixture(text), [{ original, replacement, offset: 1 }]), manual);
  }
  for (const value of ["0" + original, "9" + replacement, "12345", "0" + replacement + "2", replacement + "X"])
    await assert.rejects(apply(wordFixture("0" + original), original, value), manual);
  const split = fixture("<w:p>" + run("0") + "<w:bookmarkStart/>" + run(original) + "</w:p>");
  await assert.rejects(apply(split, original, replacement), manual);
});

test("Không tách số tiền ở dấu cách giữa các nhóm ba chữ số, phân biệt với hai ô bảng", async () => {
  const bytes = wordFixture("Giá 650\u00a0000 000 đồng");
  for (const part of ["650", "650 000", "000 000 đồng"]) {
    await assert.rejects(apply(bytes, part, "700"), /một phần của số/);
  }
  const changed = await read(await apply(bytes, "650 000 000", "700 000 000"));
  assert.equal(changed.documentElement?.textContent, "Giá 700\u00a0000 000 đồng");
  const cell = (n:string) => "<w:tc><w:p>" + run(n) + "</w:p></w:tc>";
  const table = fixture("<w:tbl><w:tr>" + cell("650") + cell("123") + "</w:tr></w:tbl>");
  const doc = await read(await apply(table,"650","700"));
  assert.equal(doc.documentElement?.textContent,"700123");
});

test("Ghép nhiều đề xuất theo vị trí trên bản trình, không tự chọn kể cả khi chỉ còn một vị trí chưa sửa", async () => {
  const bytes = wordFixture("A báo trước 30 ngày. B báo trước 30  ngày. CCCD 012345678901.");
  const first = change("30 ngày", "45 ngày"), second = change("30 ngày", "60 ngày");
  const identity = change("12345678901", "12345678902");
  const places = (await choose(bytes, [first])).choices;
  const b = { ...first, offset: places[1].offset };
  const query = await choose(bytes, [second, b, identity]);
  assert.equal(query.changeIndex, 0);
  assert.deepEqual(query.choices, [{ ...places[0], replacement: second.replacement }]);
  const a = { ...second, offset: query.choices[0].offset };
  const check = await choose(bytes, [a, b, identity]);
  assert.equal(check.changeIndex, 2);
  const number = { ...identity, offset: check.choices[0].offset };
  for (const group of [[a, b, number], [number, b, a]]) {
    const doc = await read(await applyContractWordSuggestions(bytes, group));
    assert.equal(doc.documentElement?.textContent, "A báo trước 60 ngày. B báo trước 45  ngày. CCCD 012345678902.");
  }
  await assert.rejects(applyContractWordSuggestions(bytes, [b, { ...a, offset: b.offset }]), /chồng/);
  await assert.rejects(applyContractWordSuggestions(bytes, [identity, change("CCCD 012345678901", "x")]), /chồng/);
  await assert.rejects(applyContractWordSuggestions(bytes, [first, change("không có", "x")]), manual);
});

test("Chặn trùng không phân biệt được, quá 12 vị trí, đầu và chân trang, chú thích hoặc đối tượng không sửa được", async () => {
  await assert.rejects(apply(wordFixture("aaaa"), "aaa", "xxx"), manual);
  await assert.rejects(apply(wordFixture(("trước ".repeat(40) + "30 ngày" + " sau".repeat(18)).repeat(2))), manual);
  await assert.rejects(apply(wordFixture(Array.from({ length: 13 }, (_, i) => i + " hạn 30 ngày.").join(" "))), manual);
  const mixed = fixture("<w:p>" + run("30 ngày và ") + "<w:hyperlink>" + run("30 ngày") + "</w:hyperlink></w:p>");
  await assert.rejects(apply(mixed), manual);
  await assert.rejects(applyContractWordSuggestions(mixed, [{ ...change("30 ngày", "45 ngày"), offset: 1 }]), manual);
  for (const part of ["header2", "footer1", "footnotes", "endnotes", "comments"]) {
    const paragraph = "<w:p>" + run("30") + run(" ngày") + "</w:p>";
    const bytes = fixture(paragraph, {
      ["word/" + part + ".xml"]: '<w:hdr xmlns:w="' + word + '">' + paragraph + "</w:hdr>",
    });
    await assert.rejects(apply(bytes), manual);
    await assert.rejects(applyContractWordSuggestions(bytes, [{ ...change("30 ngày", "45 ngày"), offset: 1 }]), manual);
  }
});

test("Từ chối cả lượt nếu có đề xuất chồng lấn hoặc khác bản gốc", async () => {
  const bytes = wordFixture("Bên A báo trước 30 ngày.");
  const first = change("Bên A báo trước 30 ngày", "Bên A báo trước 45 ngày");
  await assert.rejects(applyContractWordSuggestions(bytes, [first, change("30 ngày", "60 ngày")]), /chồng/);
  await assert.rejects(applyContractWordSuggestions(bytes, [first, change("45 ngày", "60 ngày")]), /Không tìm thấy/);
  assert.equal((await read(bytes)).documentElement?.textContent, "Bên A báo trước 30 ngày.");
});

test("Không thay chữ trong trường, hộp, vùng liên kết, khi theo dõi sửa đổi hoặc ngắt giữa đoạn", async () => {
  for (const tag of ["w:hyperlink", "w:sdt", "w:txbxContent", "w:ins", "w:del", "w:fldSimple"]) {
    const body = "<w:p><" + tag + ">" + run("30 ngày") + "</" + tag + "></w:p>";
    await assert.rejects(apply(fixture(body)), ContractWordSuggestionError);
  }
  for (const separator of ["</w:p><w:p>", "<w:r><w:tab/></w:r>", "<w:r><w:br/></w:r>", "<w:r><w:drawing/></w:r>"]) {
    const body = "<w:p>" + run("30 ") + separator + run("ngày") + "</w:p>";
    await assert.rejects(apply(fixture(body)), ContractWordSuggestionError);
  }
});

test("Từ chối dữ liệu không an toàn, đề xuất trống, trùng gốc hoặc thay một phần số", async () => {
  const bytes = wordFixture("30 ngày");
  for (const text of ["", "30    ngày", "30\nngày", "\x01", "\uD800", "\uFFFF"])
    await assert.rejects(apply(bytes, "30 ngày", text), ContractWordSuggestionError);
  await assert.rejects(apply(wordFixture("130 ngày")), ContractWordSuggestionError);
  await assert.rejects(apply(wordFixture("30.000 đồng"), "30", "45"), ContractWordSuggestionError);
  await assert.rejects(apply(Buffer.from("không phải tệp DOCX")), ContractWordSuggestionError);
  await assert.rejects(apply(fixture(run("30 ngày"), { "word/embeddings/part.xml": "<part/>" })), ContractWordSuggestionError);
});

async function reviewedPdf(...pages: string[][]) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const lines of pages) {
    const page = doc.addPage([600, 800]);
    lines.forEach((line, i) => page.drawText(line, { x: 60, y: 600 - i * 200, size: 14, font }));
  }
  return Buffer.from(await doc.save());
}

// Dải chọn bám sát dòng chữ phía trên đường cơ sở của phông trên trang PDF.
const proposal = (quote: string, replacement: string, page = 1, y = 0.234) => ({
  anchor: { page, quote, rects: [{ x: 0.08, y, width: 0.83, height: 0.018 }] }, replacement,
});

test("Xác nhận một lần cho các đoạn trùng trên cùng trang, khác trang và dãy thiếu số 0 đầu", async () => {
  const lines = ["Owner: 30 days.", "Customer: 30 days.", "Bank: 30 days.", "ID: 012345678901."];
  const bytes = wordFixture(lines.join(" "));
  const copy = Buffer.from(bytes);
  const pdf = await reviewedPdf(lines.slice(0, 2), lines.slice(2));
  const pdfCopy = Buffer.from(pdf);
  const changes = [
    proposal("30 days", "45 days", 2),
    proposal("12345678901", "12345678902", 2, 0.484),
    proposal("30 days", "60 days", 1, 0.484),
  ];
  const edited = await read(await applyReviewedWordSuggestions(bytes, pdf, changes));
  assert.equal(edited.documentElement?.textContent, "Owner: 30 days. Customer: 60 days. Bank: 45 days. ID: 012345678902.");
  assert.deepEqual(bytes, copy);
  assert.deepEqual(pdf, pdfCopy);
});

test("Đoạn trùng phải khớp cả lớp chữ PDF, vị trí và ngữ cảnh trong Word", async () => {
  const bytes = wordFixture("Owner: 30 days. Bank: 30 days.");
  const pdf = await reviewedPdf(["Owner: 30 days.", "Bank: 30 days."]);
  const second = proposal("30 days", "45 days", 1, 0.484);
  const both = proposal("30 days", "60 days");
  both.anchor.rects.push(...second.anchor.rects);
  for (const invalid of [both, proposal("30 days", "60 days", 1, 0.72), proposal("30 days", "60 days", 2)]) {
    await assert.rejects(applyReviewedWordSuggestions(bytes, pdf, [invalid]), manual);
  }
  const wrong = await reviewedPdf(["Person: 30 days.", "Company: 30 days."]);
  await assert.rejects(applyReviewedWordSuggestions(bytes, wrong, [second]), manual);
  await assert.rejects(applyReviewedWordSuggestions(bytes, pdf, [second, second]),
    (e: unknown) => e instanceof ContractWordSuggestionError && e.changeIndex === 1 && /chồng/.test(e.message));
  await assert.rejects(applyReviewedWordSuggestions(bytes, pdf, [proposal("Owner", "Tenant"), both]),
    (e: unknown) => e instanceof ContractWordSuggestionError && e.changeIndex === 1 && /vị trí/.test(e.message));
  await assert.rejects(applyReviewedWordSuggestions(wordFixture("ID: 012345678901."), await reviewedPdf(["ID: 12345678901."]),
    [proposal("12345678901", "12345678902")]), manual);
});
