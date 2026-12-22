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
