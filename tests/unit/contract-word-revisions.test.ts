import assert from "node:assert/strict";
import test from "node:test";
import JSZip from "jszip";
import {
  acceptLegalWord, assertCleanLegalWord, hasLegalWordTrackedChanges, prepareIssuedLegalWord, processLegalWordUpload,
} from "../../src/lib/contract-legal-word";
import { compareContractWord } from "../../src/lib/contract-word-compare";
import { validateNewContractFile } from "../../src/lib/contract-files";
import { readWordPart, wordNamespaces } from "../../src/lib/shared/word-qr";
import { wordFixture } from "../helpers/ai-file-fixtures";

const { word } = wordNamespaces;
const main = "word/document.xml";
const settings = "word/settings.xml";
const run = (s: string) => `<w:r><w:t xml:space="preserve">${s}</w:t></w:r>`;
const p = (s: string) => `<w:p>${s}</w:p>`;
const ins = (s: string) => `<w:ins w:id="1" w:author="PC">${s}</w:ins>`;
const del = (s: string) => `<w:del w:id="2" w:author="PC"><w:r><w:delText>${s}</w:delText></w:r></w:del>`;
const part = (type: string, content: string) => `<w:${type} xmlns:w="${word}">${content}</w:${type}>`;

async function fixture(body: string, extra: Record<string, string> = {}) {
  const zip = await JSZip.loadAsync(wordFixture());
  zip.file(main, part("document", `<w:body>${body}</w:body>`));
  for (const [path, data] of Object.entries(extra)) zip.file(path, data);
  return zip.generateAsync({ type: "nodebuffer" });
}

async function cleaned(input: Buffer) {
  const original = Buffer.from(input);
  const output = await acceptLegalWord(input);
  assert.deepEqual(original, input);
  await assertCleanLegalWord(output);
  assert.deepEqual(await acceptLegalWord(output), output);
  return JSZip.loadAsync(output);
}

test("Cấp Word lần đầu thêm thiết lập vào đúng gói DOCX, không thay đổi nội dung đã trình", async () => {
  const source = wordFixture();
  const issued = await prepareIssuedLegalWord(source);
  const zip = await JSZip.loadAsync(issued);
  assert.deepEqual(await zip.file(main)!.async("string"), await (await JSZip.loadAsync(source)).file(main)!.async("string"));
  assert.match(await zip.file("[Content_Types].xml")!.async("string"), /PartName="\/word\/settings.xml"/);
  assert.match(await zip.file("word/_rels/document.xml.rels")!.async("string"), /Target="settings.xml"/);
  assert.match(await zip.file(settings)!.async("string"), /<w:trackRevisions\s*\/>/);
  assert.deepEqual(await prepareIssuedLegalWord(issued), issued);
  assert.deepEqual(await acceptLegalWord(source), source);
  const out = await cleaned(issued);
  assert.doesNotMatch(await out.file(settings)!.async("string"), /trackRevisions/);
});

test("Nộp bản sửa thường, chỉ bật theo dõi hoặc chỉ bình luận đều không tính là có dấu sửa", async () => {
  const plain = await fixture(p(run("Nội dung đã sửa trực tiếp")));
  const comment = await fixture(p(run("Mẫu") + '<w:r><w:commentReference w:id="0"/></w:r>'), {
    "word/comments.xml": part("comments", '<w:comment w:id="0">' + p(run("Trao đổi")) + "</w:comment>"),
  });
  for (const input of [plain, await prepareIssuedLegalWord(plain), await prepareIssuedLegalWord(comment)]) {
    const { bytes, hasTrackedChanges } = await processLegalWordUpload(input);
    assert.equal(hasTrackedChanges, false);
    assert.equal(await hasLegalWordTrackedChanges(input), false);
    if (input === plain) assert.equal(bytes, plain);
    else assert.doesNotMatch(await (await JSZip.loadAsync(bytes)).file(settings)!.async("string"), /trackRevisions/);
  }
});

test("Phát hiện dấu sửa nội dung, định dạng và đầu trang kể cả khi đã tắt theo dõi", async () => {
  const format = '<w:rPr><w:b/><w:rPrChange w:id="4"><w:rPr/></w:rPrChange></w:rPr>';
  for (const input of [
    await prepareIssuedLegalWord(await fixture(p(del("Cũ") + ins(run("Mới"))))),
    await fixture(p(`<w:r>${format}<w:t>Chữ đậm</w:t></w:r>`), {
      [settings]: part("settings", '<w:trackRevisions w:val="0"/>'),
    }),
    await fixture(p(run("Mẫu")), { "word/header1.xml": part("hdr", p(ins(run("Đầu trang")))) }),
  ]) {
    const { bytes, hasTrackedChanges } = await processLegalWordUpload(input);
    assert.equal(hasTrackedChanges, true);
    assert.equal(await hasLegalWordTrackedChanges(input), true);
    assert.equal(await hasLegalWordTrackedChanges(bytes), false);
    assert.equal((await processLegalWordUpload(bytes)).hasTrackedChanges, false);
  }
});

test("Bật lại theo dõi đang tắt và giữ nguyên các thiết lập khác", async () => {
  for (const flag of ["", '<w:trackRevisions w:val="0"/>']) {
    const issued = await prepareIssuedLegalWord(await fixture(p(run("Mẫu")), {
      [settings]: part("settings", '<w:zoom w:percent="125"/><w:revisionView/>' + flag + "<w:compat/>"),
    }));
    const doc = await readWordPart(await JSZip.loadAsync(issued), settings);
    assert.deepEqual(Array.from(doc.documentElement!.children, n => n.localName),
      ["zoom", "revisionView", "trackRevisions", "compat"]);
    assert.equal(doc.getElementsByTagNameNS(word,"trackRevisions")[0].hasAttributeNS(word,"val"), false);
  }
});

test("Giữ sửa thường lẫn sửa lồng nhau, lấy định dạng mới, không nhập bình luận vào thay đổi", async () => {
  const comment = part("comments", '<w:comment w:id="0">' + p(run("Trao đổi riêng")) + "</w:comment>");
  const props = '<w:rPr><w:b/><w:rPrChange w:id="4"><w:rPr><w:i/></w:rPr></w:rPrChange></w:rPr>';
  const source = await fixture(p(run("Hạn mới ") + del("30") + ins(del("20") +
    `<w:r>${props}<w:t>15</w:t></w:r>`) + run(" ngày.") + '<w:r><w:commentReference w:id="0"/></w:r>') +
    '<w:sectPr><w:pgSz w:w="11000"/><w:sectPrChange><w:sectPr><w:pgSz w:w="12000"/></w:sectPr></w:sectPrChange></w:sectPr>', {
    "word/comments.xml": comment, "word/media/picture.png": "ảnh gốc",
  });
  const zip = await cleaned(source);
  const xml = await zip.file(main)!.async("string");
  assert.match(xml, /<w:b\/>/);
  assert.match(xml, /11000/);
  assert.doesNotMatch(xml, /<w:i\/>|12000|>20<|30<\/w:delText>|Trao đổi riêng/);
  assert.match(xml, /commentReference/);
  assert.equal(await zip.file("word/comments.xml")!.async("string"), comment);
  assert.equal(await zip.file("word/media/picture.png")!.async("string"), "ảnh gốc");
  const changes = await compareContractWord(wordFixture("Hạn mới 30 ngày."), await acceptLegalWord(source));
  assert.deepEqual(changes.map(e => [e.before.quote, e.after.quote]), [["30", "15"]]);
});

test("Nối chuỗi dấu đoạn đã xóa, nhận đoạn di chuyển đúng một lần và giữ dấu trang", async () => {
  const erased = "<w:pPr><w:rPr><w:del/></w:rPr></w:pPr>";
  const input = await fixture(
    p(erased + run("Tên ")) + p(erased + del("cũ")) +
    '<w:bookmarkStart w:name="dieu1" w:id="8"/>' + p(run("mới") + '<w:bookmarkEnd w:id="8"/>') +
    '<w:moveFromRangeStart w:id="3"/>' +
    p("<w:pPr><w:rPr><w:moveFrom/></w:rPr></w:pPr><w:moveFrom>" + run("Giao hàng") + "</w:moveFrom>") +
    '<w:moveFromRangeEnd w:id="3"/>' + p(run("Đặt hàng")) +
    '<w:moveToRangeStart w:id="4"/>' + p("<w:pPr><w:rPr><w:moveTo/></w:rPr></w:pPr><w:moveTo>" +
    run("Giao hàng") + "</w:moveTo>") + '<w:moveToRangeEnd w:id="4"/>');
  const doc = await readWordPart(await cleaned(input), main);
  assert.deepEqual(Array.from(doc.getElementsByTagNameNS(word, "p"), el => el.textContent), ["Tên mới", "Đặt hàng", "Giao hàng"]);
  assert.equal(doc.getElementsByTagNameNS(word, "bookmarkStart").length, 1);
});

test("Xóa đúng hàng, ô và bảng đã bỏ, giữ hàng chèn và kiểu gộp ô hiện tại", async () => {
  const cell = (s: string, props = "") => `<w:tc><w:tcPr>${props}</w:tcPr>${p(run(s))}</w:tc>`;
  const row = (cells: string, props = "") => `<w:tr><w:trPr>${props}</w:trPr>${cells}</w:tr>`;
  const remove = row(cell("Hàng cũ"), "<w:del/>");
  const table = "<w:tbl><w:tblGrid><w:gridCol/><w:tblGridChange><w:tblGrid/></w:tblGridChange></w:tblGrid>" +
    remove + row(cell("Mới", '<w:cellMerge w:vMerge="rest"/>') + cell("Ô xóa", "<w:cellDel/>"),
      "<w:ins/><w:trPrChange><w:trPr><w:del/></w:trPr></w:trPrChange>") +
    row(cell("Tiếp", '<w:cellIns/><w:cellMerge w:vMerge="cont"/>')) + "</w:tbl>";
  const doc = await readWordPart(await cleaned(await fixture(table + "<w:tbl>" + remove + "</w:tbl>")), main);
  assert.equal(doc.getElementsByTagNameNS(word, "tbl").length, 1);
  assert.deepEqual(Array.from(doc.getElementsByTagNameNS(word, "tr"), r => r.textContent), ["Mới", "Tiếp"]);
  assert.deepEqual(Array.from(doc.getElementsByTagNameNS(word, "vMerge"), c => c.getAttributeNS(word,"val")), ["restart","continue"]);
});

test("Xử lý cả đầu trang, chân trang và chú thích, kể cả khi dùng tiền tố XML khác", async () => {
  const extra = Object.fromEntries(["header1", "footer2", "footnotes", "endnotes"].map(name =>
    ["word/" + name + ".xml", part(name, p(del("Trước") + ins(run("Sau")))).replaceAll("w:", "x:").replace("xmlns:w", "xmlns:x")]));
  const input = await fixture(p(run("Hợp đồng")), extra);
  await assert.rejects(assertCleanLegalWord(input), /Track Changes/);
  const zip = await cleaned(input);
  for (const path of Object.keys(extra)) assert.equal((await readWordPart(zip, path)).documentElement!.textContent, "Sau");
});

test("Trường email tách thành nhiều run vẫn đối chiếu được, không cho phép trường khác", async () => {
  const emailField = (address: string) => p(ins('<w:r><w:fldChar w:fldCharType="begin"/></w:r>' +
    '<w:r><w:instrText> HYPERLINK "mail</w:instrText></w:r>' +
    `<w:r><w:instrText>to:${address}" </w:instrText></w:r>` +
    '<w:r><w:fldChar w:fldCharType="separate"/></w:r>' + run("pc@example.org") +
    '<w:r><w:fldChar w:fldCharType="end"/></w:r>'));
  const good = await acceptLegalWord(await fixture(emailField("pc@example.org")));
  await validateNewContractFile("HĐ.docx", good);
  assert.match(await (await JSZip.loadAsync(good)).file(main)!.async("string"), /w:instrText/);
  assert.deepEqual(await compareContractWord(wordFixture("pc@example.org"), good), []);
  const bad = await acceptLegalWord(await fixture(emailField("other@example.org")));
  await assert.rejects(validateNewContractFile("HĐ.docx", bad));
});

test("Xóa địa chỉ email có theo dõi chỉ dọn liên kết hết tham chiếu", async () => {
  const { rel, packageRel } = wordNamespaces;
  const path = "word/_rels/document.xml.rels";
  const email = "pc@example.org";
  const link = (s: string) => `<w:hyperlink xmlns:r="${rel}" r:id="rId5">${s}</w:hyperlink>`;
  const file = (s: string, target = "mailto:" + email) => fixture(p(run("Liên hệ ") + s), {
    [path]: `<Relationships xmlns="${packageRel}"><Relationship Id="rId5" Type="${rel}/hyperlink"
      TargetMode="External" Target="${target}"/></Relationships>`,
  });
  const deleted = link(del(email));
  for (const s of [deleted, "<w:del>" + link(run(email)) + "</w:del>", deleted + link(run(email))]) {
    const input = await file(s);
    const zip = await cleaned(input);
    const remaining = s.startsWith(deleted) && s !== deleted ? 1 : 0;
    assert.equal((await readWordPart(zip, main)).getElementsByTagNameNS(word, "hyperlink").length, remaining);
    assert.equal((await readWordPart(zip, path)).getElementsByTagNameNS(packageRel, "Relationship").length, remaining);
    await validateNewContractFile("HĐ.docx", await acceptLegalWord(input));
  }
  for (const input of [await file(deleted, "https://example.org"), await file(deleted + link(run("other@example.org")))]) {
    await assert.rejects(validateNewContractFile("HĐ.docx", await acceptLegalWord(input)));
  }
});

test("Từ chối dấu xóa rời hoặc xung đột không xác định được, giữ nguyên tệp đầu vào", async () => {
  for (const body of ['<w:r><w:delText>Không thể xác định</w:delText></w:r>',
    '<w14:conflictDel xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"/>']) {
    const input = await fixture(p(body));
    const original = Buffer.from(input);
    await assert.rejects(acceptLegalWord(input), /Accept All Changes/);
    assert.deepEqual(input, original);
  }
  await assert.rejects(acceptLegalWord(await fixture(p(run("x")), {"word/vbaProject.bin":"macro"})));
});
