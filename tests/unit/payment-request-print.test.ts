import assert from "node:assert/strict";
import { test } from "node:test";
import { vietnameseDongWords } from "../../src/lib/vietnamese-money";

test("phiếu ĐNTT đọc đúng số đồng và giữ các nhóm hàng trăm ở giữa", () => {
  for (const [amount, words] of [
    [0, "Không đồng"], [15, "Mười lăm đồng"], [21, "Hai mươi mốt đồng"], [105, "Một trăm linh năm đồng"],
    [1_000_005, "Một triệu không trăm linh năm đồng"], [10_005_050, "Mười triệu không trăm linh năm nghìn không trăm năm mươi đồng"],
    [2_000_000_000_000, "Hai nghìn tỷ đồng"],
  ] as const) assert.equal(vietnameseDongWords(amount), words);
  assert.throws(() => vietnameseDongWords(Number.MAX_SAFE_INTEGER + 1), RangeError);
});
