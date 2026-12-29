import assert from "node:assert/strict";
import test from "node:test";
import {reviewWordEntries} from "../../src/components/contracts/contract-view";
import type { LegalWordView } from "../../src/lib/contract";

function file(pdfId:number) {
  return {sourceId:pdfId+100, pdfId, name:"test.docx", size:100, mime:"application/pdf"};
}
function word(role:string, turnId:number, before:number, after:number, round=1):LegalWordView {
  return {role, history:{turnId,round,author:"Người thử",createdAt:""}, issued:file(before), draft:file(after)};
}
function turn(id:number, role:string, outcomeCode="DONG_Y", round=1, version=1, stepCode="THAM_DINH_PHAP_CHE") {
  return {id, role, outcomeCode, round, version, stepCode};
}
const pc=word("Pháp chế",5,2,3);
const ktt=word("Kế toán trưởng",7,3,4);
const tpkt=word("Trưởng phòng Kế toán",8,4,5);
const history=[turn(7,"Kế toán trưởng"),turn(5,"Pháp chế"),turn(4,"Pháp chế","GIAO_LAI"),
  turn(3,"Ban QLDA","DONG_Y",1,1,"CHO_DUYET_BQLDA"),turn(2,"Trưởng phòng KHĐT")];
const entries=(copy: LegalWordView, turns=history)=>reviewWordEntries(copy,turns,1,1,"Bản soạn thảo");

test("Lấy bước đã duyệt thực tế, bỏ qua giao lại, không gán nhầm bản đã gộp sửa",()=>{
  assert.equal(entries(pc)[1].name,"Bản Ban QLDA");
  assert.equal(entries(pc,[turn(3,"Trưởng phòng","TU_DUYET")])[1].name,"Bản Trưởng phòng");
  assert.equal(entries({...pc,issuedWithOwnEdits:true})[1].name,"Bản Ban QLDA · Có sửa của Pháp chế");
  assert.equal(entries(ktt)[1].name,"Bản Pháp chế");
  assert.equal(entries(tpkt)[1].name,"Bản Kế toán trưởng");
});

test("Cùng PDF chỉ xuất hiện một lần, vẫn giữ bản có sửa thêm và nhãn nháp",()=>{
  const rows=entries({...tpkt,turnId:8,ownDraft:true,previous:[pc,ktt]});
  assert.deepEqual(rows.map(x=>[x.pdfId,x.name]),[
    [5,"Bản Trưởng phòng Kế toán · Nháp"],[4,"Bản Kế toán trưởng"],[3,"Bản Pháp chế"],[2,"Bản Ban QLDA"]]);
  assert.equal(entries({...pc,issued:file(1)}).length,1);
  assert.equal(entries({...ktt,issued:file(9),previous:[pc]})[1].name,"Bản Pháp chế · Đã gộp chỉnh sửa");
});

test("Thẩm định lại riêng Kế toán không kế thừa tên Pháp chế đợt hay phiên bản cũ",()=>{
  const copy={...word("Kế toán trưởng",12,9,10,2),issuedWithOwnEdits:true};
  const rows=reviewWordEntries(copy,[turn(11,"Pháp chế","DONG_Y",2,1),
    turn(10,"Pháp chế","DONG_Y",1,2),turn(9,"Người lập","GUI_THAM_DINH_LAI",2,2)],2,8,"Bản sau thương thảo");
  assert.equal(rows[1].name,"Bản sau thương thảo · Có sửa của Kế toán trưởng");
  assert.equal(entries({...pc,history:undefined})[1].name,"Bản trước khi Pháp chế sửa");
});
