import assert from "node:assert/strict";
import test from "node:test";
import { PDFDocument, PDFName, PDFString, StandardFonts } from "pdf-lib";
import type { NegotiationEdit } from "../../src/lib/contract";
import { locateComparedWord, locateNegotiationEdits, recoverNegotiationEdits } from "../../src/lib/contract-negotiation-anchors";
import { negotiationChanges, negotiationChangesSchema, negotiationDraftSchema, wordComparisonSchema } from "../../src/lib/validations/contract";

const bookmark = "SDG" + "a".repeat(32);
const edit: NegotiationEdit = {
  id: "ab4799a7-d41a-431f-8b55-d7b31071ddeb", replacement: "Phu luc 10", reason: "",
  anchor: { page: 1, quote: "Phu luc 01", rects: [{ x: 0.08, y: 0.23, width: 0.8, height: 0.025 }] },
};

test("Đối chiếu Word định vị lại theo ngữ cảnh, bỏ qua dấu trang cũ và không đoán khi trùng", async () => {
  const pages = await fixture([["Ben A thanh toan 45 ngay."], ["Ben B thanh toan 45 ngay.", "Phu luc 01"],
    ["kem theo hop dong nay."]]);
  const [second, ambiguous, spanning, removed, missing] = await locateComparedWord(pages, [
    {prefix:"Ben B thanh toan ", quote:"45", suffix:" ngay."},
    {prefix:"thanh toan ", quote:"45", suffix:" ngay."},
    {prefix:"", quote:"Phu luc 01 kem theo", suffix:" hop dong nay."},
    {prefix:"Ben B thanh toan ", quote:"", suffix:"45 ngay. Phu luc 01"},
    {prefix:"", quote:"khong ton tai", suffix:""},
  ], true);
  assert.equal(second?.[0].page, 2);
  assert.equal(second?.[0].quote, "45");
  assert.equal(ambiguous, undefined);
  assert.deepEqual(spanning?.map(p => [p.page,p.quote]), [[2,"Phu luc 01"],[3,"kem theo"]]);
  assert.equal(removed?.[0].page, 2);
  assert.ok(removed && removed[0].rects[0].width < 0.003);
  assert.equal(missing, undefined);
});

test("Đối chiếu tự động không nhận dưới dạng đề xuất sửa và không cấp lại ID nội bộ cho giao diện", () => {
  const result = {source:"word", status:"ready", baseVersion:3, baseVersionId:7, baseSourceId:12, basePdfId:13,
    edits:[{ ...edit, anchor:{page:0, quote:"", rects:[]} }, {...edit, replacement:""}]};
  assert.equal(wordComparisonSchema.safeParse(result).success, true);
  assert.equal(negotiationChangesSchema.safeParse(result).success, false);
  assert.deepEqual(negotiationChanges(result), {source:"word", status:"ready", baseVersion:3, edits:result.edits});
  assert.equal(negotiationDraftSchema.safeParse({ ...result.edits[0], action:"save", version:3, revision:1,
    id:1, requestId:edit.id }).success, false);
});

async function fixture(pages: string[][], marker?: { page:number; x:number; y:number }) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const [i, lines] of pages.entries()) {
    const page = doc.addPage([600, 800]);
    page.drawText("Hop dong", { x: 60, y: 765, size: 12, font });
    page.drawText("Trang " + (i+1), { x: 60, y: 45, size: 12, font });
    lines.forEach((line, j) => page.drawText(line, { x: 60, y: 600 - 18 * j, size: 12, font }));
  }
  if (marker) {
    const dest = doc.context.obj([doc.getPage(marker.page - 1).ref, "XYZ", marker.x, marker.y, 0]);
    doc.catalog.set(PDFName.of("Names"), doc.context.obj({ Dests: { Names: [PDFString.of(bookmark), dest] } }));
  }
  return Buffer.from(await doc.save());
}

test("Đọc đúng dòng trùng theo mốc ở trang sau, chỉ tin tọa độ máy chủ tính", async () => {
  const after = await fixture([["Phu luc 10"], ["Phu luc 10", "Phu luc 10"]], {page:2, x:60, y:594});
  const [item] = await locateNegotiationEdits(after, [{...edit, bookmark}]);
  assert.equal(item.anchor.page, 1);
  assert.equal(item.after?.[0].page, 2);
  assert.ok(item.after![0].rects[0].y > 0.25);
  const metadata = { baseVersion: 1, baseVersionId: 2, baseSourceId: 3, basePdfId: 4, requestHash: "f".repeat(64) };
  for (const saved of [item, edit]) assert.ok(negotiationChangesSchema.safeParse({...metadata,edits:[saved]}).success);
  const input = { action: "save", version: 1, revision: 2, id: 1, requestId: edit.id,
    anchor: edit.anchor, replacement: edit.replacement, reason: "" };
  assert.ok(negotiationDraftSchema.safeParse(input).success);
  for (const field of ["bookmark", "after", "context"] as const)
    assert.equal(negotiationDraftSchema.safeParse({ ...input, [field]:item[field] }).success, false);
});

test("Tách vùng qua trang, bỏ đầu trang lặp và số trang, dừng nếu thân bài bị chen chữ", async () => {
  const first = ["Phu luc 10"], second = ["thay cho phu luc cu"];
  const marker = {page:1, x:60, y:612};
  const request = [{...edit, bookmark, replacement:first[0] + " " + second[0]}];
  const [item] = await locateNegotiationEdits(await fixture([first,second], marker), request);
  assert.deepEqual(item.after?.map(a=>[a.page,a.quote]), [[1, first[0]], [2, second[0]]]);
  await assert.rejects(locateNegotiationEdits(await fixture([first,["noi dung khac",...second]], marker), request));
});

test("Dấu đầu dòng tự động thuộc lớp chữ PDF, giữ nguyên phần gõ tay và dấu câu sau mốc", async () => {
  const parts = [{ text: "Can cu A", list: true }, { text: "2. Can cu B", list: true }];
  const request = [{ ...edit, bookmark, replacement: parts.map(p => p.text).join("\n") }];
  const paragraphs = new Map([[bookmark, parts]]);
  for (const marker of ["•", "2."]) {
    const rendered = marker + " 2. Can cu B";
    const pdf = await fixture([["Can cu A", rendered + ". Muc tiep"]], { page: 1, x: 60, y: 612 });
    const [item] = await locateNegotiationEdits(pdf, request, paragraphs);
    assert.equal(item.after?.[0].quote, "Can cu A " + rendered);
    assert.equal(item.after?.[0].rects.length, 2);
    assert.equal(item.context?.suffix, ". Muc tiep");
    assert.equal(item.replacement, request[0].replacement);
  }
});

test("Nhận đúng dấu tự động đầu trang tiếp theo khi danh sách có đoạn tự xuống dòng", async () => {
  const parts = [{ text: "Can cu phap ly", list: true }, { text: "De xuat", list: true }];
  const request = [{ ...edit, bookmark, replacement: "Can cu phap ly\nDe xuat" }];
  const pdf = await fixture([["Can cu", "phap ly"], ["2. De xuat"]], { page: 1, x: 60, y: 612 });
  const [item] = await locateNegotiationEdits(pdf, request, new Map([[bookmark, parts]]));
  assert.deepEqual(item.after?.map(a => [a.page, a.quote]), [[1, "Can cu phap ly"], [2, "2. De xuat"]]);
});

test("Lưu đủ lớp chữ PDF khi số thứ tự tự động làm trích dẫn dài hơn nội dung nhập", async () => {
  const parts = Array.from({ length: 30 }, (_, i) => ({ text: ("Muc " + i + " ").padEnd(99, "i"), list: true }));
  const replacement = parts.map(p => p.text).join("\n");
  const lines = parts.map((p, i) => (i ? (i + 1) + ". " : "") + p.text);
  const pdf = await fixture([lines], { page: 1, x: 60, y: 612 });
  const [item] = await locateNegotiationEdits(pdf, [{ ...edit, bookmark, replacement }], new Map([[bookmark, parts]]));
  assert.equal(replacement.length, 2999);
  assert.equal(item.after?.[0].quote, lines.join(" "));
  assert.ok(lines.join(" ").length > 3000);
  assert.ok(negotiationChangesSchema.shape.edits.safeParse([item]).success);
});

test("Từ chối số ngoài ranh giới danh sách hoặc chữ chen vào giữa hai đoạn", async () => {
  const parts = [{ text: "Can cu", list: true }, { text: "De xuat", list: true }];
  const request = [{ ...edit, bookmark, replacement: "Can cu\nDe xuat" }];
  const dest = { page: 1, x: 60, y: 612 };
  for (const lines of [["Can cu 2. De xuat"], ["Can cu", "2. Them De xuat"], ["Can", "• cu", "2. De xuat"]]) {
    const pdf = await fixture([lines], dest);
    await assert.rejects(locateNegotiationEdits(pdf, request, new Map([[bookmark, parts]])));
  }
  const plain = parts.map(p => ({ ...p, list: false }));
  const pdf = await fixture([["Can cu", "2. De xuat"]], dest);
  await assert.rejects(locateNegotiationEdits(pdf, request, new Map([[bookmark, plain]])));
});

test("Thiếu mốc hoặc mốc sai không chuyển sang câu tương tự ở nơi khác", async () => {
  const pages = [["Noi dung cu", edit.replacement]];
  for (const marker of [undefined, {page:1,x:60,y:612}])
    await assert.rejects(locateNegotiationEdits(await fixture(pages, marker), [{...edit,bookmark}]));
});

test("Hồ sơ cũ chỉ khôi phục khi đủ ngữ cảnh và duy nhất trên cả bản sau", async () => {
  const before = await fixture([["7.2 Ban giao theo Phu luc 01 khi nhan nha."]]);
  const target = ["7.2 Ban giao theo Phu luc 10 khi nhan nha."];
  const other = ["7.3 Thanh toan theo Phu luc 10 khi nhan nha."];
  const [verified] = await recoverNegotiationEdits(before, await fixture([other,target]), [edit]);
  assert.equal(verified.after?.[0].page, 2);
  for (const pages of [[target,target], [other]]) {
    const [ambiguous] = await recoverNegotiationEdits(before, await fixture(pages), [edit]);
    assert.equal(ambiguous.after, undefined);
  }
  assert.equal(edit.after, undefined);
});
