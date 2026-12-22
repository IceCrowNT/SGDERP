import assert from "node:assert/strict";
import test from "node:test";
import { overlapsSelection, pageQuotes } from "../../src/components/contracts/contract-quote-matches";

const item = (str: string, hasEOL = false) => ({str, hasEOL});

test("Gợi ý đúng cụm qua mảnh chữ, xuống dòng và dấu tiếng Việt tách rời", () => {
  const first = "Theo Phu\u0323";
  const last = " 01; • b) Bảo đảm";
  const matches = pageQuotes([item(first, true), item("lục"), item(last)], "Phụ lục 01");
  assert.deepEqual(matches, [{
    before:"Theo ", text:"Phụ lục 01", after:"; • b) Bảo đảm",
    first:{item:0, start:5, end:6}, last:{item:2, start:2, end:3},
  }]);
});

test("Giữ hoa thường ở từng kết quả, không lấy một phần số hoặc mất dấu tiếng Việt", () => {
  const items = [item("Phụ lục 01, PHỤ LỤC 01, Phụ lục 010, Phu luc 01")];
  assert.deepEqual(pageQuotes(items, "Phụ lục 01").map(m => m.text), ["Phụ lục 01", "PHỤ LỤC 01"]);
  assert.deepEqual(pageQuotes([item("1001, 01, 010")], "01").map(m => m.first.start), [6]);
  assert.deepEqual(pageQuotes(items, "  "), []);
});

test("Vị trí đang sửa được loại bằng trang và tọa độ, giữ các lần xuất hiện khác", () => {
  const mark = {x:0.25,y:0.25,width:0.1,height:0.02};
  const anchor = {page:4, rects:[mark]};
  assert.ok(overlapsSelection({page:4, rects:[{...mark,x:0.251,y:0.251}]}, anchor));
  assert.ok(!overlapsSelection({page:4, rects:[{...mark,x:0.42}]}, anchor));
  assert.ok(!overlapsSelection({page:8, rects:[mark]}, anchor));
});

test("Đo đến dấu cuối kể cả khi PDF tách riêng dấu và coi ký tự đặc biệt là chữ", () => {
  const matches = pageQuotes([item("Phu"), item("\u0323")], "Phụ");
  assert.deepEqual(matches[0].last, {item:1,start:0,end:1});
  assert.equal(pageQuotes([item("Điều (a), Điều a")], "Điều (a)").length, 1);
  assert.equal(pageQuotes([item("7.2 a, 702 a")], "7.2").length, 1);
});
