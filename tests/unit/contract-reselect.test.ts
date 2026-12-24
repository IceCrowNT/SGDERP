import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ContractSuggestionDiff } from "../../src/components/contracts/ContractInlineSuggestion";
import { changeMarksByPage, multiLineSelection, reselectedSuggestion } from "../../src/components/contracts/contract-view";
import type { ContractComment } from "../../src/lib/contract";
import { contractCommentSchema, contractSuggestionText, negotiationChangesSchema, negotiationDraftSchema } from "../../src/lib/validations/contract";
import { DOCUMENT_LIMITS } from "../../src/lib/shared/document-limits";

const rect = {x:0.14, y:0.55, width:0.20, height:0.025};
const anchor = {page:1, quote:"Đông Hải Phòng", rects:[rect]};

test("Tô đồng thời mọi thay đổi trên từng trang mới, kể cả nhiều dòng và vạch xóa", () => {
  const first = {page:3, rects:[rect, {...rect, y:0.59}]};
  const second = {page:4, rects:[{...rect, y:0.12}]};
  const deletion = {page:3, rects:[{...rect, y:0.3, width:0.002}]};
  const edit = {anchor, reason:"", replacement:"Đoạn mới"};
  const pages = changeMarksByPage([
    {...edit, id:"sua", after:[first, second]},
    {...edit, id:"xoa", replacement:"", after:[deletion]},
    {...edit, id:"them", anchor:{...anchor, quote:""}, after:[{page:4, rects:[rect]}]},
  ]);
  assert.deepEqual(pages.get(3), [
    {id:"sua", rects:first.rects, removed:false},
    {id:"xoa", rects:deletion.rects, removed:true},
  ]);
  assert.deepEqual(pages.get(4), [
    {id:"sua", rects:second.rects, removed:false},
    {id:"them", rects:[rect], removed:false},
  ]);
  assert.equal(pages.has(anchor.page), false);
});

test("Thiếu vị trí mới thì không tô theo tọa độ bản gốc hoặc giữ dấu của bản trước", () => {
  const edit = {id:"cu", anchor, reason:"", replacement:"Nội dung thay thế"};
  assert.equal(changeMarksByPage([edit, {...edit, id:"rong", after:[{page:1, rects:[]}]}]).size, 0);
  assert.equal(changeMarksByPage(undefined).size, 0);
});

const suggestion = {replacement:"Nam Hải Phòng", role:"Trưởng phòng", canEdit:true, canUndo:false, status:"open"} as const;
const note: ContractComment = {
  id:1, version:1, authorEmployeeId:1, author:"Người duyệt", parentId:null, body:"Đổi tên", anchor, suggestion,
  createdAt:"2026-12-21T01:30:00.000Z", updatedAt:"2026-12-21T01:31:00.000Z",
};

test("Bôi lại cùng câu sau khi đổi zoom, giữ đúng ghi chú và tọa độ gốc", () => {
  const selected = {...anchor, quote:"Đông  Hải\nPhòng", rects:[
    {...rect, x:0.141, width:0.09}, {...rect, x:0.231, width:0.11},
  ]};
  assert.equal(reselectedSuggestion([note], selected), note);
  assert.equal(reselectedSuggestion([{...note, anchor:selected}], anchor)?.anchor, selected);
});

test("Không tự sửa khi khác trang, khác dòng, chỉ bôi một phần hoặc hai đoạn chỉ chồng nhau", () => {
  for (const selected of [
    {...anchor, page:2}, {...anchor, quote:"Hải Phòng"}, {...anchor, quote:undefined},
    {...anchor, rects:[{...rect, y:0.65}]}, {...anchor, rects:[{...rect, x:0.24}]},
    {...anchor, rects:[{...rect, width:0.10}]}, {...anchor, rects:[rect, {...rect, y:0.59}]},
  ]) assert.equal(reselectedSuggestion([note], selected), undefined);
});

test("Chỉ chọn lại đúng một chỉnh sửa được phép cập nhật", () => {
  const other = {...note, id:2, suggestion:{...suggestion, canEdit:false}};
  assert.equal(reselectedSuggestion([other, note], anchor), note);
  assert.equal(reselectedSuggestion([other, {...note, suggestion:undefined}], anchor), undefined);
  assert.equal(reselectedSuggestion([{...note, updatedAt:undefined}], anchor), undefined);
  assert.equal(reselectedSuggestion([note, {...note, id:3}], anchor), undefined);
});

test("Chỉ đối chiếu Word khi vùng bôi có nhiều dòng PDF, kể cả khi bôi qua thẻ ý kiến", () => {
  assert.equal(multiLineSelection(anchor), false);
  assert.equal(multiLineSelection({...anchor, rects:[rect, {...rect, x:0.35, y:0.548}]}), false);
  assert.equal(multiLineSelection({...anchor, rects:[rect, {...rect, y:0.58}]}), true);
  assert.equal(multiLineSelection({...anchor, quote:"Đông Hải\nPhòng"}), true);
});

test("Dòng tự ngắt trên PDF không tạo đoạn Word, Enter giữ nguyên cả khi chỉ tách chữ đã chọn", () => {
  const original = { ...anchor, quote: "Đông Hải\r\n  Phòng" };
  const replacement = "Đông Hải\nPhòng";
  assert.equal(contractSuggestionText(original.quote), anchor.quote);
  assert.equal(contractSuggestionText(replacement, true), replacement);
  assert.equal(contractSuggestionText(replacement, false), anchor.quote);
  const values = { id: 1, revision: 1, version: 1, anchor, suggestion: { replacement, reason: "" } };
  assert.equal(contractCommentSchema.parse(values).suggestion?.replacement, replacement);
  for (const same of [anchor.quote, "Đông  Hải\tPhòng", "Đông Hải Phòng\n"]) {
    assert.equal(contractCommentSchema.safeParse({ ...values, suggestion: { replacement:same, reason:"" } }).success, false);
  }
  const draft = negotiationDraftSchema.parse({
    id: 1, revision: 1, version: 1, anchor, action: "save", requestId: "ab4799a7-d41a-431f-8b55-d7b31071ddeb",
    replacement, reason: "",
  });
  assert.ok(draft.action === "save");
  assert.equal(draft.replacement, replacement);
});

test("Giữ cả hai chiều gộp và tách đoạn Word khi chữ giống nhau, chặn trùng cả cách ngắt", () => {
  const split = "Bên A đã ký.\nBên B đã ký.";
  const merged = "Bên A đã ký. Bên B đã ký.";
  for (const [quote, replacement] of [[split, merged], [merged, split]]) {
    const request = {id:1, revision:1, version:1, anchor:{...anchor, quote}};
    const suggestion = {replacement, reason:""};
    const edit = contractCommentSchema.parse({...request, suggestion});
    assert.equal(edit.anchor?.quote, quote);
    assert.equal(edit.suggestion?.replacement, replacement);
    assert.equal(contractCommentSchema.safeParse({...request,
      suggestion:{replacement:quote.replace("\n", " \r\n  "), reason:""}}).success, false);
    const draft = negotiationDraftSchema.parse({...request, ...suggestion, action:"save", requestId:"ab4799a7-d41a-431f-8b55-d7b31071ddeb"});
    assert.ok(draft.action === "save");
    assert.equal(draft.anchor.quote, quote);
    assert.equal(draft.replacement, replacement);
  }
});

test("So sánh hiển thị đúng đoạn gộp, tách và ngắt đoạn giữ nguyên", () => {
  const diff = (quote: string, replacement: string, wordSource = true) =>
    renderToStaticMarkup(createElement(ContractSuggestionDiff, {quote, replacement, wordSource}));
  const split = "Bên A\nBên B", merged = "Bên A Bên B";
  assert.match(diff(merged, split), /Tách đoạn.*<br/);
  assert.match(diff(split, merged), /<del.*Gộp đoạn/);
  assert.doesNotMatch(diff(split, merged), /<br/);
  const preserved = diff(split, "Bên A\nBên C");
  assert.match(preserved, /<br/);
  assert.doesNotMatch(preserved, /Gộp đoạn|Tách đoạn/);
  assert.doesNotMatch(diff(split, merged, false), /Gộp đoạn|Tách đoạn|<br/);
});

test("Chỉ phần đánh dấu do máy chủ tính được dài hơn nội dung nhập vì có thêm số thứ tự", () => {
  const metadata = { baseVersion:1, baseVersionId:2, baseSourceId:3, basePdfId:4, requestHash:"f".repeat(64) };
  const edit = { id:"ab4799a7-d41a-431f-8b55-d7b31071ddeb", anchor, replacement:"A".repeat(3000), reason:"" };
  const after = [{ ...anchor, quote: "1. " + edit.replacement }];
  assert.ok(negotiationChangesSchema.safeParse({ ...metadata, edits:[{...edit, after}] }).success);
  assert.equal(negotiationChangesSchema.safeParse({ ...metadata, edits:[{...edit, replacement:after[0].quote}] }).success, false);
  assert.equal(negotiationChangesSchema.safeParse({ ...metadata, edits:[{...edit, anchor:after[0]}] }).success, false);
  after[0].quote = "A".repeat(DOCUMENT_LIMITS.pdf.pageChars + 1);
  assert.equal(negotiationChangesSchema.safeParse({ ...metadata, edits:[{...edit, after}] }).success, false);
});
