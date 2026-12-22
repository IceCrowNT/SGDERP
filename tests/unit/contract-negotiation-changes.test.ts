import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ContractNegotiationChanges, InlineNegotiationChange } from "../../src/components/contracts/ContractNegotiationChanges";
import type { NegotiationChanges, NegotiationEdit } from "../../src/lib/contract";

const rects = [{x:0.1, y:0.2, width:0.3, height:0.02}];
const edit: NegotiationEdit = {
  id: "han", anchor: {page:1, quote:"15 ngày", rects}, replacement:"30 ngày", reason:"",
  after: [{page:3, quote:"30 ngày", rects}],
};

function renderList(change: NegotiationEdit, original = false) {
  return renderToStaticMarkup(createElement(ContractNegotiationChanges, {
    edits:[change], busy:false, activeId:change.id, original, onLocate:() => {},
  }));
}

test("Đối chiếu chỉ hiển thị nội dung và điều hướng theo trang mới", () => {
  const list = renderList(edit);
  const inline = renderToStaticMarkup(createElement(InlineNegotiationChange, {edit, onClose:() => {}}));
  for (const html of [list, inline]) {
    assert.match(html, /<del[^>]*>15 ngày<\/del>/);
    assert.match(html, /<ins[^>]*>30 ngày<\/ins>/);
    assert.doesNotMatch(html, /<form|<textarea|Ghi ý kiến|đề xuất|Sửa lại|Bỏ chỉnh sửa|Trả lời/i);
  }
  assert.match(list, /Trang 3/);
  assert.match(list, /Xem bản gốc/);
  assert.match(renderList(edit, true), /Về bản mới/);
  assert.match(inline, /Thu gọn thay đổi/);
  assert.equal(inline.match(/<button\b/g)?.length, 1);
});

test("Thiếu vị trí mới vẫn xem được hai nội dung và bản gốc, không gợi ý ghi ý kiến", () => {
  const list = renderList({...edit, after:undefined});
  assert.match(list, /Chưa xác định được vị trí/);
  assert.match(list, /15 ngày.*30 ngày.*Xem bản gốc/);
  assert.doesNotMatch(list, /Trang 1|góp ý|bôi đen/i);
});

function wordList(edits: NegotiationEdit[], status: NegotiationChanges["status"] = "ready", original = false) {
  return renderToStaticMarkup(createElement(ContractNegotiationChanges, {
    edits, source:"word", status, activeId:edits[0]?.id, busy:false, original, onLocate:() => {},
  }));
}

test("Tách kết quả Word giống nhau, chưa có kết quả và chỉ đọc được một phần", () => {
  assert.match(wordList([]), /Chưa thấy khác biệt trong phần văn bản đã đối chiếu/);
  assert.match(wordList([], "unavailable"), /Chưa có kết quả đối chiếu/);
  for (const edits of [[], [edit]]) {
    const html = wordList(edits, "partial");
    assert.match(html, /Chỉ đối chiếu được một phần văn bản/);
    assert.doesNotMatch(html, /Chưa thấy khác biệt/);
    if (edits.length) assert.match(html, /30 ngày/);
  }
});

test("Giữ thứ tự Word khi đoạn bị xóa nằm giữa hai thay đổi, không nhầm số trang cũ", () => {
  const removal = {...edit, id:"xoa", anchor:{page:7, rects, quote:"Bỏ mục này"}, replacement:"", after:undefined};
  const addition = {...edit, id:"them", anchor:{page:0, rects:[], quote:""}, replacement:"Mục mới"};
  const html = wordList([edit, removal, addition]);
  assert.match(html, /30 ngày.*Đã xóa · Bản gốc trang 7.*Bỏ mục này.*Thêm mới · Trang 3.*Mục mới/);
  assert.doesNotMatch(html, /trang 0|<del[^>]*><\/del>|<ins[^>]*><\/ins>|Sửa lại|Đề xuất sửa/i);
  assert.match(wordList([addition], "ready", true), /Bản gốc chưa có nội dung này/);
  assert.match(wordList([removal]), /Xem bản gốc/);
  const withBoundary = {...removal, after:edit.after};
  assert.match(wordList([withBoundary]), /Đã xóa · Trang 3/);
  const inline = renderToStaticMarkup(createElement(InlineNegotiationChange, {edit:withBoundary, onClose:() => {}}));
  assert.match(inline, /Trước.*Bỏ mục này.*Sau.*Đã xóa/);
});
