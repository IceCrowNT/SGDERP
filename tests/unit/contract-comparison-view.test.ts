import assert from "node:assert/strict";
import test from "node:test";
import { pageReviewItems } from "../../src/components/contracts/contract-view";
import type { ContractComparisonIssue } from "../../src/lib/contract-compare-types";

const rect = { x:0.15, y:0.35, width:0.6, height:0.03 };
const amount: ContractComparisonIssue = {
  kind:"amount", clause:"Điều 3", before:"", after:"Thanh toán 25.000.000 VND", printRect:null, scanRect:rect,
};

test("Cùng một dòng có nhiều loại sai khác chỉ hiện một lần và giữ đủ cảnh báo", () => {
  const items = pageReviewItems([amount, {...amount,kind:"text"}, {...amount,kind:"uncertain"}]);
  assert.equal(items.length, 1);
  assert.equal(items[0].label, "Số tiền, nội dung, chưa đọc chắc chắn");
  assert.equal(items[0].after, amount.after);
  assert.equal(items[0].scanRect, rect);
});

test("Cùng chữ ở vị trí khác hoặc không có tọa độ vẫn được kiểm tra riêng", () => {
  const noRect = {...amount, scanRect:null};
  const items = pageReviewItems([amount, {...amount,scanRect:{...rect,y:0.6}}, noRect, noRect]);
  assert.equal(items.length, 4);
});

test("Mọi thay đổi rõ đều đỏ, kể cả một dấu. Cùng vị trí giữ cảnh báo ưu tiên cao nhất", () => {
  const text = {...amount, kind:"text" as const, before:"Bà Mình", after:"Bà Minh"};
  const review = (issue: ContractComparisonIssue) => pageReviewItems([issue])[0];
  assert.equal(review(text).score, 90);
  assert.equal(review({...text, before:"Hạn thanh toán", after:"Kỳ thanh toán"}).score, 95);
  for (const kind of ["missing","extra","order","wrong","date","amount"] as const) {
    assert.equal(review({...amount,kind}).score, 100);
  }
  for (const after of ["Bản 8", "Bản thứ 2", ""]) {
    assert.equal(review({...text,before:"Bản 2",after}).score, 100);
  }
  const items = pageReviewItems([{...amount,kind:"uncertain",evidence:"blurred"}, amount]);
  assert.equal(items.length, 1);
  assert.equal(items[0].group, "change");
  assert.equal(items[0].title, "Số tiền");
});

test("Độ tin cậy không phải điểm ưu tiên. Không gán phần trăm giả cho QR, chữ ký, OCR và báo cáo cũ", () => {
  const issue = {...amount,kind:"uncertain" as const};
  for (const [evidence,score] of [["overprint",89],["obscured",80],["blurred",70],["lowQuality",55],
    ["similar",45],["accent",35],["noise",25],["formatting",10]] as const) {
    const [item] = pageReviewItems([{...issue,evidence,confidence:0}]);
    assert.equal(item.score, score);
    assert.equal(item.group, score >= 50 ? "unclear" : "recognition");
    assert.equal(item.confidence, 0);
  }
  const items = pageReviewItems([{...issue,clause:"Mã QR hợp đồng"}, {...issue,kind:"signature"},
    {...issue,clause:"OCR dự phòng · Điều 2"}, {...issue,clause:"Cần xem lại vùng ảnh · AI 75%"},
    {...issue,clause:"Điều 5 · AI 85%"}]);
  assert.deepEqual(items.map(i => i.confidence), [null,null,null,75,null]);
  assert.equal(items[0].score, 60);
  assert.equal(items[1].score, 0);
  assert.equal(items[2].clause, "Điều 2");
  assert.equal(items[3].clause, "");
});
