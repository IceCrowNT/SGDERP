import assert from "node:assert/strict";
import test from "node:test";
import { compareContractWord, type ContractWordChange } from "../../src/lib/contract-word-compare";
import { DOCUMENT_LIMITS } from "../../src/lib/shared/document-limits";
import { wordNamespaces } from "../../src/lib/shared/word-qr";
import { wordFixture, zipFixture } from "../helpers/ai-file-fixtures";

const doc = (body: string) => zipFixture({
  "word/document.xml": `<w:document xmlns:w="${wordNamespaces.word}"><w:body>${body}</w:body></w:document>`,
});
const run = (s: string) => `<w:r><w:t xml:space="preserve">${s}</w:t></w:r>`;
const p = (s: string) => `<w:p>${run(s)}</w:p>`;
const row = (...cells: string[]) => `<w:tr>${cells.map(s => `<w:tc>${p(s)}</w:tc>`).join("")}</w:tr>`;
const table = (...rows: string[]) => `<w:tbl>${rows.join("")}</w:tbl>`;
const quotes = (changes: ContractWordChange[]) => changes.map(c => [c.before.quote, c.after.quote]);

test("HĐ-04 · bỏ qua cách chia run, kiểu chữ, dấu tổ hợp, khoảng trắng và dàn trang", async () => {
  const before = wordFixture("Cộng hòa Việt Nam. Thanh toán 1.250.000 đồng.");
  const after = doc(`<w:p><w:bookmarkStart w:name="SDG"/>${run("Cộ".normalize("NFD"))}
    <w:r><w:rPr><w:b/></w:rPr><w:t>ng hòa</w:t><w:tab/></w:r>${run("Việt  Nam.")}</w:p>
    <w:p/><w:p><w:pPr><w:pageBreakBefore/></w:pPr>${run("Thanh\u00a0toán ")}${run("1.2")}${run("50.000 đồng.")}</w:p>`);
  assert.deepEqual(await compareContractWord(before, after), []);
});

test("định vị đúng số tiền, ngày và hai chỗ sửa tách biệt trong một đoạn", async () => {
  const left = wordFixture("Trả 1.250.000 đồng cho bên A trước ngày 10/10/2026.");
  const right = wordFixture("Trả 1.350.000 đồng cho bên A trước ngày 18/10/2026.");
  const original = Buffer.from(left);
  const edits = await compareContractWord(left, right);
  assert.deepEqual(quotes(edits), [["1.250.000", "1.350.000"], ["10/10/2026", "18/10/2026"]]);
  assert.equal(edits[0].before.prefix, "Trả ");
  assert.equal(edits[1].after.suffix, ".");
  assert.equal(edits[1].after.prefix, "Trả 1.350.000 đồng cho bên A trước ngày ");
  assert.deepEqual(left, original);
});

test("đoạn trùng, thêm và xóa giữ ngữ cảnh riêng của mỗi bản khi các trang sau bị đẩy", async () => {
  const clause = p("Phụ lục 01");
  const left = doc(p("Mở đầu") + clause + p("Căn cứ") + clause + p("Ký tên") + p("Bỏ dòng cuối"));
  const inserted = "Nội dung mới ".repeat(100).trim();
  const right = doc(p("Mở đầu") + p(inserted) + clause + p("Căn cứ") + p("Phụ lục 10") + p("Ký tên"));
  const changes = await compareContractWord(left, right);
  assert.deepEqual(quotes(changes), [["", inserted], ["01", "10"], ["Bỏ dòng cuối", ""]]);
  assert.equal(changes[0].before.suffix.startsWith("Phụ lục 01 "), true);
  assert.equal(changes[1].before.prefix, "Mở đầu Phụ lục 01 Căn cứ Phụ lục ");
  assert.ok(changes[1].after.prefix.endsWith("Phụ lục 01 Căn cứ Phụ lục "));
  assert.ok(changes[1].after.position! > changes[1].before.position!);
  assert.ok(changes[2].after.prefix.endsWith("Ký tên"));
});

test("thêm, xóa hàng và đổi hai ô cùng hàng, tránh báo lại mọi hàng phía dưới", async () => {
  const one = row("Vật tư", "10", "500.000");
  const two = row("Nhân công", "5", "300.000");
  const three = row("Giao hàng", "1", "80.000");
  const left = doc(table(one, two, three, row("Khác", "", "10.000")));
  const right = doc(table(one, row("Đóng gói", "2", "40.000"), row("Nhân công", "6", "350.000"), three));
  const changes = await compareContractWord(left, right);
  assert.deepEqual(quotes(changes), [["", "Đóng gói 2 40.000"], ["5", "6"], ["300.000", "350.000"], ["Khác 10.000", ""]]);
  assert.ok(changes[1].after.prefix.endsWith("Nhân công "));
  assert.ok(changes[2].before.suffix.startsWith(" Giao hàng"));
});

test("đổi ô trống và ô lặp trong cùng hàng vẫn nhận ra, bỏ qua số cột trống do căn lề", async () => {
  const left = doc(table(row("A", "100", "", "100"), row("B", "", "100")));
  const right = doc(table(row("A", "", "100", "200"), row("B", "100")));
  assert.deepEqual(quotes(await compareContractWord(left, right)), [["100", ""], ["", "100"], ["100", "200"]]);
});

test("lấy nội dung cuối của Track Changes, không ghép chữ đã xóa hoặc vị trí cũ của đoạn", async () => {
  const before = wordFixture("Bên A cọc 20%.");
  const after = doc(`<w:p>${run("Bên ")}<w:moveFrom>${run("B")}</w:moveFrom><w:moveTo>${run("A")}</w:moveTo>
    ${run(" cọc ")}<w:del><w:r><w:delText>20</w:delText></w:r></w:del><w:ins>${run("25")}</w:ins>${run("%.")}
    </w:p><w:tbl><w:tr><w:trPr><w:del/></w:trPr><w:tc>${p("Bỏ")}</w:tc></w:tr></w:tbl>`);
  assert.deepEqual(quotes(await compareContractWord(before, after)), [["20", "25"]]);
});

test("không trả danh sách rỗng cho tệp không thể đọc hoặc quá dài", async () => {
  const base = wordFixture();
  for (const invalid of [Buffer.from("DOCX"), zipFixture({ "word/document.xml":"<xml/>" }),
    zipFixture({ "word/document.xml":'<!DOCTYPE foo><foo/>' }), wordFixture("A".repeat(DOCUMENT_LIMITS.files.wordChars + 1))]) {
    await assert.rejects(compareContractWord(base, invalid));
  }
  await assert.rejects(compareContractWord(doc("<w:p/>"), doc("<w:p/>")));
});

test("vùng dài không tạo ma trận không giới hạn, vẫn chỉ rõ hai chỗ sửa xa nhau", async () => {
  const text = "giữ nguyên ".repeat(1500);
  const left = wordFixture("Tạm ứng " + text + "xong.");
  const right = wordFixture("Thanh toán " + text + "đủ.");
  assert.deepEqual(quotes(await compareContractWord(left, right)), [["Tạm ứng", "Thanh toán"], ["xong", "đủ"]]);
});

test("gộp theo nhóm khi thêm trên 1.000 đoạn, giữ cả thay đổi cuối và thứ tự nội dung", async () => {
  const extra = Array.from({ length: 1001 }, (_, i) => "Mục " + i);
  const left = doc(p("Trước") + p("Sau"));
  const right = doc(p("Trước") + extra.map(p).join("") + p("Sau"));
  const edits = await compareContractWord(left, right);
  assert.ok(edits.length <= 1000);
  assert.ok(edits.every(e => !e.before.quote));
  assert.equal(edits.map(e => e.after.quote).join(" "), extra.join(" "));
});

test("HĐ-26 · email tự liên kết giữ nguyên nội dung và bản tải, liên kết khác vẫn qua kiểm tra Office", async () => {
  const { contractWordPreview } = await import("../../src/lib/contract-word-preview");
  const { readWordPart } = await import("../../src/lib/shared/word-qr");
  const { default: JSZip } = await import("jszip");
  const {word,rel,packageRel} = wordNamespaces;
  const email = "phapche@example.org";
  const mail = (target:string, extra = "") => zipFixture({
    "word/document.xml": `<w:document xmlns:w="${word}" xmlns:r="${rel}"><w:body>
      <w:p><w:hyperlink r:id="rId5">${run(email)}</w:hyperlink></w:p></w:body></w:document>`,
    "word/_rels/document.xml.rels": `<Relationships xmlns="${packageRel}">
      <Relationship Id="rId5" Type="${rel}/hyperlink" TargetMode="External" Target="${target}"/>${extra}</Relationships>`,
  });
  const input = mail("mailto:" + email);
  const original = Buffer.from(input);
  const preview = await JSZip.loadAsync(await contractWordPreview(input));
  const text = await readWordPart(preview, "word/document.xml");
  assert.equal(text.getElementsByTagNameNS(word,"hyperlink").length, 0);
  assert.equal(text.getElementsByTagNameNS(word,"t")[0].textContent,email);
  assert.equal((await readWordPart(preview, "word/_rels/document.xml.rels")).getElementsByTagNameNS(packageRel,"Relationship").length,0);
  assert.deepEqual(input,original);
  assert.deepEqual(await compareContractWord(input,doc(p(email))),[]);
  for (const other of [
    mail("https://example.org"),mail("mailto:other@example.org"),mail("mailto:" + email + "?body=text"),
    mail("mailto:" + email,`<Relationship Id="rId6" Type="${rel}/image" TargetMode="External" Target="https://example.org/anh.jpg"/>`),
  ]) await assert.rejects(compareContractWord(input,other),/liên kết ngoài/);
});
