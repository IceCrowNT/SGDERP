import assert from "node:assert/strict";
import test from "node:test";
import type { ReadPage } from "../../src/lib/contract-compare-read";
import { groupSegments, segmentPage } from "../../src/lib/contract-compare-segments";

function page(n: number, lines: string[], offset = 0): ReadPage {
  return { page: n, qr: null, ink: null, ocr: false, rotated: false, landscape: false,
    lines: lines.map((text, i) => ({ text, confidence: 95,
      rect: { x: 0.1, y: 0.04 + i * 0.08 + offset, width: 0.7, height: 0.02 } })) };
}

test("Hai bên có vùng riêng, tính ranh giới độc lập trên ảnh và bản số", () => {
  const lines = ["Tại Công ty TNHH Mẫu", "1. Bên mua (Bên A): Công ty TNHH Mẫu", "MST: 0123456789",
    "2. Bên bán (Bên B): Công ty TNHH Khác", "Tài khoản: 123456789", "Điều 1: Nội dung"];
  const parts = segmentPage(page(1, lines), page(1, lines, 0.03));
  assert.deepEqual(parts.map(p => [p.kind, p.original.from, p.original.until]),
    [["party", 0, 3], ["party", 3, 5], ["clauses", 5, 6]]);
  for (const key of ["original", "scan"] as const) {
    assert.equal(parts[0][key].top, 0);
    assert.equal(parts.at(-1)![key].bottom, 1);
    parts.slice(1).forEach((p, i) => assert.equal(p[key].top, parts[i][key].bottom));
  }
  assert.notEqual(parts[0].original.bottom, parts[0].scan.bottom);
});

test("Cách ly tên chỉ có trên bản quét, tên viết hoa, tên đã biết và dữ liệu liên hệ", () => {
  const lines = ["Điều 2", "Giao cho Bên B", "TRẦN VĂN AN", "Bà Y Nhi", "Đơn vị Ánh Dương",
    "Liên hệ 0123456789", "Email a@example.org", "Thanh toán cho Bên A"];
  const scan = [...lines];
  scan[1] = "Giao cho Tạ Minh Anh";
  const parts = segmentPage(page(5, lines), page(5, scan), ["ánh dương"]);
  assert.deepEqual(parts.map(p => p.kind), ["clauses", "identity", "identity", "identity", "identity", "identity", "clauses"]);
  const groups = groupSegments(parts);
  assert.deepEqual(groups[0].map(p => p.original.from), [0, 7]);
  assert.ok(groups.slice(1).every(g => g.length === 1));
});

test("Tách khối ký khi OCR có thêm dòng ở phần ký", () => {
  const lines = ["Hiệu lực", "ĐẠI DIỆN BÊN A", "Người lập ký nháy"];
  const parts = segmentPage(page(4, lines), page(4, [...lines, "Nguyễn Văn An"]));
  assert.equal(parts[1].kind, "signature");
  assert.equal(parts[1].original.until, 3);
  assert.equal(parts[1].scan.until, 4);
});

test("Không gửi nhầm cặp có lệch dòng, trang khác hoặc ranh giới cắt qua chữ", () => {
  const p = page(5, ["Điều khoản", "Bà Minh"]);
  assert.throws(() => segmentPage(p, page(5, ["Điều khoản"])));
  assert.throws(() => segmentPage(p, { ...p, page: 4 }));
  assert.throws(() => segmentPage(p, { ...p, rotated: true }));
  p.lines[0].rect.height = 0.2;
  assert.throws(() => segmentPage(p, p));
});

test("Gom 100 trang điều khoản theo lô và giữ đủ thứ tự", () => {
  const rows = Array.from({ length: 100 }, (_, i) => page(i + 1, ["Bên A thanh toán cho Bên B."]));
  const groups = groupSegments(rows.flatMap(p => segmentPage(p, p)));
  assert.equal(groups.length, 9);
  assert.deepEqual(groups.flat().map(p => p.page), rows.map(p => p.page));
});
