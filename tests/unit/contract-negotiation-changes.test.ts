import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ContractChangeHistory, ContractNegotiationChanges, InlineNegotiationChange } from "../../src/components/contracts/ContractNegotiationChanges";
import { contractChangeGroups } from "../../src/components/contracts/contract-change-groups";
import type { ContractComment, NegotiationChanges, NegotiationEdit } from "../../src/lib/contract";

const rects = [{x:0.1, y:0.2, width:0.3, height:0.02}];
const edit: NegotiationEdit = {
  id: "han", anchor: {page:1, quote:"15 ngày", rects}, replacement:"30 ngày", reason:"",
  after: [{page:3, quote:"30 ngày", rects}],
};

function changeHistory(): Parameters<typeof contractChangeGroups>[0] {
  const first = "2026-12-20T01:00:00Z", second = "2026-12-21T01:00:00Z";
  const note:ContractComment = {
    id:1,author:"An",authorEmployeeId:3,role:"Pháp chế",turnId:7,round:1,version:1,pdfId:22,
    createdAt:first,updatedAt:"2026-12-22T01:00:00Z",parentId:null,body:"",anchor:edit.anchor,
    suggestion:{replacement:"45 ngày",role:"Pháp chế",status:"accepted",canUndo:false},
  };
  const draft = {sourceId:21,pdfId:22,name:"PC.docx",size:100,mime:"docx"};
  return {
    version:2,round:2,updatedAt:second,author:"Người lập",history:[],
    versions:[{...draft,id:1,version:1,summary:"",snapshot:{},sourceId:11,pdfId:12,author:"Lan",createdAt:first,
      legalWord:{history:{turnId:7,round:1,author:"An",createdAt:first},draft,
        changes:{source:"word",baseVersion:1,edits:[edit,{...edit,id:"khac"}]}}},
      {...draft,id:2,version:2,summary:"",snapshot:{},sourceId:31,pdfId:32,author:"Lan",createdAt:second,
        negotiationChanges:{baseVersion:1,edits:[edit]}}],
    comments:[note,{...note,id:2,turnId:8,round:2,version:2,pdfId:32,createdAt:"2026-12-21T02:00:00Z"},
      {...note,id:3,deleted:true},{...note,id:4,parentId:1},{...note,id:5,suggestion:undefined}],
  };
}

test("Cùng người khác lượt tách riêng, cùng lượt gộp Word và ERP, bỏ qua ý kiến thường, phản hồi và mục đã xóa", () => {
  const groups = contractChangeGroups(changeHistory());
  assert.deepEqual(groups.map(g => [g.key,g.origin?.version,g.notes.map(n => n.id)]),
    [["turn-8",undefined,[2]],["submitted-2",2,[]],["turn-7",1,[1]]]);
  const html = renderToStaticMarkup(createElement(ContractChangeHistory, {
    groups,current:groups[2].origin?.changes,busy:false,original:false,onLocate:()=>{},onNote:()=>{},
  }));
  assert.match(html,/Pháp chế · An.*Đợt 2.*Pháp chế · An.*Đợt 1/);
  assert.match(html,/Word · 2\s*\/\s*ERP · 1/);
  assert.match(html,/Đã áp dụng.*45 ngày/);
  assert.doesNotMatch(html,/Sửa lại|Trả lời|Ghi ý kiến|Xóa chỉnh sửa/);
});

test("Mở theo QR chỉ xem thay đổi đúng bản đã trình, không lẫn nháp Pháp chế cùng số bản", () => {
  const data = changeHistory();
  assert.deepEqual(contractChangeGroups(data,1),[]);
  assert.deepEqual(contractChangeGroups(data,2).map(group => group.key),["turn-8","submitted-2"]);
});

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

test("Thu khung vẫn giữ thẻ được chọn, chỉ một thẻ mở chi tiết", () => {
  const list = renderToStaticMarkup(createElement(ContractNegotiationChanges, {
    edits:[edit, {...edit, id:"khac"}], busy:false, activeId:edit.id, original:false,
    onLocate:() => {}, onCollapse:() => {},
  }));
  assert.match(list, /aria-pressed="true" aria-expanded="true"/);
  assert.match(list, /aria-pressed="false" aria-expanded="false"/);
  assert.match(renderList(edit), /aria-pressed="true" aria-expanded="false"/);
});

test("Thiếu vị trí mới vẫn xem được hai nội dung và bản gốc, không gợi ý ghi ý kiến", () => {
  const list = renderList({...edit, after:undefined});
  assert.match(list, /Chưa xác định được vị trí/);
  assert.match(list, /15 ngày.*30 ngày.*Xem bản gốc/);
  assert.doesNotMatch(list, /aria-expanded/);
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
