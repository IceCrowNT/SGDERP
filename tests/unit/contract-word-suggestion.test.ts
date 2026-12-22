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
    lines.forEach((line, i) => page.drawText(line, {
      x: 60, y: 600 - i * 200, size: Math.min(14, 485 / font.widthOfTextAtSize(line, 1)), font,
    }));
  }
  return Buffer.from(await doc.save());
}

// Dải chọn bám sát dòng chữ phía trên đường cơ sở của phông trên trang PDF.
const proposal = (quote: string, replacement: string, page = 1, y = 0.234) => ({
  anchor: { page, quote, rects: [{ x: 0.08, y, width: 0.83, height: 0.018 }] }, replacement,
});

const marked = (quote: string, replacement: string, n: number) =>
  ({ ...proposal(quote, replacement), bookmark: "SDG" + String(n).padStart(32, "0") });

function bookmarkText(doc: Awaited<ReturnType<typeof read>>, name: string) {
  const start = Array.from(doc.getElementsByTagNameNS(word, "bookmarkStart"))
    .find(node => node.getAttributeNS(word, "name") === name);
  assert.ok(start);
  assert.equal(start.parentElement?.localName, "p");
  const id = start.getAttributeNS(word, "id");
  let text = "";
  let inside = false;
  for (const paragraph of Array.from(doc.getElementsByTagNameNS(word, "p"))) {
    if (inside) text += "\n";
    for (const node of Array.from(paragraph.children)) {
      if (node === start) inside = true;
      else if (inside) {
        if (node.localName === "bookmarkEnd" && node.getAttributeNS(word, "id") === id) return text;
        text += node.textContent;
      }
    }
  }
  assert.fail("Thiếu mốc đóng cho " + name);
}

test("Đặt mốc bao đúng chữ thay trong cùng run, giữ định dạng và sửa tiếp được cả câu qua các mốc", async () => {
  const line = "Pay 30 days or 45 days later.";
  const original = fixture("<w:p>" + run(line, "<w:rPr><w:b/></w:rPr>") + "</w:p>");
  const first = marked("30 days", "60 working days", 1), last = marked("45 days", "a week", 2);
  const updated = await applyReviewedWordSuggestions(original, await reviewedPdf([line]), [first, last]);
  const doc = await read(updated);
  const after = "Pay 60 working days or a week later.";
  assert.equal(doc.documentElement?.textContent, after);
  assert.equal(bookmarkText(doc, first.bookmark), "60 working days");
  assert.equal(bookmarkText(doc, last.bookmark), "a week");
  assert.equal(doc.getElementsByTagNameNS(word, "b").length, 5);
  const edited = await applyReviewedWordSuggestions(updated, await reviewedPdf([after]), [proposal(after, "Pay now.")]);
  assert.equal((await read(edited)).documentElement?.textContent, "Pay now.");
});

test("Mốc qua nhiều run và nhiều w:t giữ nguyên chữ quanh vùng, phần in nghiêng, tab và xuống dòng", async () => {
  const bytes = fixture("<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Start. </w:t><w:t>See </w:t></w:r>" +
    run("Annex", "<w:rPr><w:i/></w:rPr>") + "<w:r><w:t> 01.</w:t><w:t> End.</w:t></w:r></w:p></w:tc></w:tr></w:tbl>");
  const edit = marked("See Annex 01", "Read Annex 10\nMore\ttext", 3);
  const doc = await read(await applyReviewedWordSuggestions(bytes, await reviewedPdf(["Start. See Annex 01. End."]), [edit]));
  assert.equal(doc.documentElement?.textContent, "Start. Read Annex 10Moretext. End.");
  assert.equal(bookmarkText(doc, edit.bookmark), "Read Annex 10\nMoretext");
  assert.equal(doc.getElementsByTagNameNS(word, "i")[0].parentElement?.parentElement?.textContent, "Annex");
  for (const key of ["tab", "tc"]) assert.equal(doc.getElementsByTagNameNS(word, key).length, 1);
  assert.equal(doc.getElementsByTagNameNS(word, "br").length, 0);
  assert.equal(doc.getElementsByTagNameNS(word, "p").length, 2);
});

test("Mục không gắn mốc đứng sau trên cùng run vẫn chỉ được ghi một lần", async () => {
  const line = "See Annex 01 and Annex 02.";
  const first = marked("Annex 01", "Annex 11", 1);
  const edits = [first, proposal("Annex 02", "Annex 12\ncontinued")];
  const doc = await read(await applyReviewedWordSuggestions(wordFixture(line), await reviewedPdf([line]), edits));
  assert.equal(doc.documentElement?.textContent, "See Annex 11 and Annex 12continued.");
  assert.deepEqual(Array.from(doc.getElementsByTagNameNS(word, "p"), p => p.textContent),
    ["See Annex 11 and Annex 12", "continued."]);
  assert.equal(bookmarkText(doc, first.bookmark), "Annex 11");
});

test("Dùng ID riêng, giữ dấu trang người soạn và từ chối trùng tên hoặc mốc sai", async () => {
  const line = "See Annex 01.";
  const bytes = fixture('<w:p><w:bookmarkStart w:id="1" w:name="Source"/>' +
    run("See ") + '<w:bookmarkEnd w:id="1"/>' + run("Annex 01.") + "</w:p>");
  const pdf = await reviewedPdf([line]);
  const edit = marked("Annex 01", "Annex 10", 4);
  const next = await applyReviewedWordSuggestions(bytes, pdf, [edit]);
  const doc = await read(next);
  assert.equal(bookmarkText(doc, "Source"), "See ");
  assert.equal(bookmarkText(doc, edit.bookmark), "Annex 10");
  assert.deepEqual(Array.from(doc.getElementsByTagNameNS(word, "bookmarkStart"), n => n.getAttributeNS(word, "id")), ["1", "2"]);
  await assert.rejects(applyReviewedWordSuggestions(bytes, pdf, [proposal("See Annex", "Read")]), manual);
  await assert.rejects(applyReviewedWordSuggestions(bytes, pdf, [{ ...edit, bookmark: "error" }]), /dấu trang/);
  await assert.rejects(applyReviewedWordSuggestions(bytes, pdf, [edit, marked("See", "Read", 4)]), /dấu trang/);
  await assert.rejects(applyReviewedWordSuggestions(next, await reviewedPdf(["See Annex 10."]),
    [marked("Annex 10", "Annex 20", 4)]), /dấu trang/);
});

test("Mốc chỉ bao cả số 0 đầu khi người dùng đã nhập đủ dãy", async () => {
  const bytes = fixture("<w:p>" + run("ID: 0") + run("12345678901.") + "</w:p>");
  const pdf = await reviewedPdf(["ID: 012345678901."]);
  for (const replacement of ["12345678902", "012345678902"]) {
    const edit = marked("12345678901", replacement, 5);
    const doc = await read(await applyReviewedWordSuggestions(bytes, pdf, [edit]));
    assert.equal(bookmarkText(doc, edit.bookmark), replacement);
    assert.equal(doc.documentElement?.textContent, "ID: 012345678902.");
  }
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

test("Kiểm tra tọa độ kể cả với một vị trí duy nhất và không thay một phần số", async () => {
  const bytes = wordFixture("Code 01. Total 101.");
  const pdf = await reviewedPdf(["Code 01.", "Total 101."]);
  await assert.rejects(applyReviewedWordSuggestions(bytes, pdf, [proposal("Code", "Item", 1, 0.484)]), /Chưa xác định/);
  await assert.rejects(applyReviewedWordSuggestions(bytes, pdf, [proposal("01", "10", 1, 0.484)]), manual);
  const updated = await read(await applyReviewedWordSuggestions(bytes, pdf, [proposal("01", "10")]));
  assert.equal(updated.documentElement?.textContent, "Code 10. Total 101.");
});

test("Dấu danh sách tự động hai phía, hai vị trí trùng cùng dòng và tiêu đề viết hoa", async () => {
  const list = (text: string) => '<w:p><w:pPr><w:numPr><w:numId w:val="7"/></w:numPr></w:pPr>' + run(text) + "</w:p>";
  const bytes = fixture("<w:p>" + run("See Annex 01.") + "</w:p>" + list("a) Annex 01;") + list("b) Next") +
    "<w:p>" + run("ANNEX 01") + "</w:p>");
  const pdf = await reviewedPdf(["See Annex 01.", "• a) Annex 01;", "• b) Next"], ["ANNEX 01"]);
  const updated = await read(await applyReviewedWordSuggestions(bytes, pdf, [
    proposal("ANNEX 01", "ANNEX 10", 2), proposal("Annex 01", "Annex 10", 1, 0.484),
  ]));
  assert.equal(updated.documentElement?.textContent, "See Annex 01.a) Annex 10;b) NextANNEX 10");
  assert.equal(updated.getElementsByTagNameNS(word, "numPr").length, 2);
  // Không tự ý bỏ ký tự khác biệt nếu đoạn Word không có thuộc tính danh sách.
  await assert.rejects(applyReviewedWordSuggestions(wordFixture("See Annex 01. a) Annex 01; b) Next"), pdf,
    [proposal("Annex 01", "Annex 10", 1, 0.484)]), /Chưa xác định/);

  const repeated = await reviewedPdf(["Annex 01 or Annex 01."]);
  const second = proposal("Annex 01", "Annex 10");
  second.anchor.rects[0].x = 0.22;
  const sameLine = await read(await applyReviewedWordSuggestions(wordFixture("Annex 01 or Annex 01."), repeated, [second]));
  assert.equal(sameLine.documentElement?.textContent, "Annex 01 or Annex 10.");
});

test("Mở rộng ngữ cảnh xa hơn 188 ký tự, vẫn chặn khi hai đoạn giống hệt", async () => {
  const tail = "identical text ".repeat(21);
  const a = "Clause A " + tail + "Annex 01.";
  const b = "Clause B " + tail + "Annex 01.";
  const pdf = await reviewedPdf([a], [b]);
  const edit = proposal("Annex 01", "Annex 10", 2);
  const updated = await read(await applyReviewedWordSuggestions(wordFixture(a + " " + b), pdf, [edit]));
  assert.equal(updated.documentElement?.textContent, a + " " + b.replace("01", "10"));
  await assert.rejects(applyReviewedWordSuggestions(wordFixture(b + " " + b), pdf, [edit]), /Chưa xác định/);
});

test("Định vị một cụm xuất hiện hơn 12 lần, giữ nguyên các đoạn còn lại", async () => {
  const clauses = Array.from({ length: 15 }, (_, i) => "Clause " + (i + 1) + ": Annex 01.");
  const pdf = await reviewedPdf(...clauses.map(line => [line]));
  const bytes = wordFixture(clauses.join(" "));
  const edited = await read(await applyReviewedWordSuggestions(bytes, pdf, [proposal("Annex 01", "Annex 10", 14)]));
  assert.equal(edited.documentElement?.textContent, clauses.join(" ").replace("14: Annex 01", "14: Annex 10"));
});
