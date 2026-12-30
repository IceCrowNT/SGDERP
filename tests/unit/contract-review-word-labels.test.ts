import assert from "node:assert/strict";
import test from "node:test";
import { reviewWordEntries } from "../../src/components/contracts/contract-view";
import { contractVersionInfo, reviewOrigin } from "../../src/lib/contract-version";

const source = {original:"Hợp đồng xe.docx",version:1};
const first = reviewOrigin(undefined, []);
const pc = reviewOrigin("PHAP_CHE", []);

test("Bản gốc, bản cấp và bản sửa có tên theo nguồn, không phụ thuộc người tải", () => {
  const submitted = contractVersionInfo(source);
  assert.equal(submitted.wordName, source.original);
  assert.equal(submitted.pdfName,"Hợp đồng xe.pdf");
  const issued = contractVersionInfo({...source,review:first});
  assert.equal(issued.label,"Bản soạn thảo");
  assert.equal(issued.wordName,"Hợp đồng xe-V1-Soan-thao.docx");
  const handed = contractVersionInfo({...source,review:pc});
  assert.equal(handed.label,"Bản Pháp chế");
  assert.equal(handed.wordName,"Hợp đồng xe-V1-Phap-che.docx");
  assert.equal(handed.pdfName,"Hợp đồng xe-V1-Phap-che.pdf");
  assert.equal(contractVersionInfo({...source,review:{...pc,draft:true}}).displayLabel,"Bản Pháp chế · Nháp");
});

test("Sửa gộp theo người sửa gần nhất, tách phần sửa thêm của người tải", () => {
  const edits = [{turnId:2,role:"DUYET_KHDT"},{turnId:3,role:"DUYET_BQLDA"},{turnId:5,role:"PHAP_CHE"}];
  const review = reviewOrigin(undefined,edits,5);
  const info = contractVersionInfo({...source,review:{...review,ownRole:"PHAP_CHE"}});
  assert.equal(info.label,"Bản Ban QLDA · Có sửa của Pháp chế");
  assert.equal(info.wordName,"Hợp đồng xe-V1-Ban-qlda-Co-sua-Phap-che.docx");
  const merged = reviewOrigin("PHAP_CHE",[{turnId:7,role:"KE_TOAN_TRUONG"}]);
  assert.equal(contractVersionInfo({...source,review:merged}).label,"Bản Kế toán trưởng · Đã gộp chỉnh sửa");
  assert.equal(contractVersionInfo({...source,review:reviewOrigin("KE_TOAN_TRUONG",[])}).wordName,
    "Hợp đồng xe-V1-Ke-toan-truong.docx");
});

test("Thẩm định lại bắt đầu từ giai đoạn của bản nguồn và giữ số V", () => {
  const base = {...source,version:3,firstStep:"THAM_DINH_LAI",review:first};
  assert.equal(contractVersionInfo(base).wordName,"Hợp đồng xe-V3-Sau-thuong-thao.docx");
  assert.equal(contractVersionInfo({...base,firstStep:"THUONG_THAO"}).pdfName,"Hợp đồng xe-V3-Hoan-thanh-tham-dinh.pdf");
  assert.equal(contractVersionInfo({...base,firstStep:"TRINH_DUYET"}).label,"Bản soạn thảo lần 3");
});

test("Bộ chọn dùng nhãn máy chủ và chỉ hiện mỗi PDF một lần", () => {
  const file = (pdfId:number,label:string) => ({pdfId,label,sourceId:pdfId+100,name:"test.docx",size:10,mime:"application/pdf"});
  const previous = [{draft:file(3,"Bản Pháp chế"),issued:file(2,"Bản Ban QLDA")}];
  const current = {draftLabel:"Bản Kế toán trưởng · Nháp",draft:file(4,"Bản Kế toán trưởng"),issued:file(3,"Bản Pháp chế"),previous};
  assert.deepEqual(reviewWordEntries(current,1).map(x=>[x.pdfId,x.name]),[
    [4,"Bản Kế toán trưởng · Nháp"],[3,"Bản Pháp chế"],[2,"Bản Ban QLDA"]]);
  assert.equal(reviewWordEntries(previous[0],2).length,1);
});
