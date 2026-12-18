import assert from "node:assert/strict";
import test from "node:test";
import { applyContractReview, extractContractText } from "../../src/lib/contract-ai-extract";
import { CONTRACT_AI_GUIDES } from "../../src/lib/validations/ai-governance";

const company = { ten_cong_ty: "Công ty Nội bộ", ma_so_thue: null };
const read = (lines: string[], format: "docx" | "pdf" = "docx") => extractContractText(lines, format, company);

test("Hiển thị cả giá thuê tháng và năm có nguồn, giữ trống tổng tiền kể cả khi có thời hạn thuê", () => {
  const price = "Giá thuê: 18.000.000 đồng/tháng";
  const annual = "Tiền thuê mỗi năm là 216.000.000 đồng";
  const result = read([
    "3.1. Thời hạn thuê 05 năm kể từ ngày 12/10/2026 đến hết ngày 11/10/2031",
    "4.1. " + price + " (Bằng chữ: Mười tám triệu đồng một tháng).",
    "Giá thuê: 18 triệu đồng mỗi tháng.",
    "5.1. Kỳ thanh toán theo năm. " + annual + ". " + "Các bên xem xét điều chỉnh. ".repeat(20),
    "Đặt cọc: 36 triệu đồng", "Đợt 1 thanh toán: 54 triệu đồng",
  ]);
  assert.equal(result.reading.fields.amount, undefined);
  assert.equal(result.signals.amountSource, "unknown");
  assert.equal(result.alternative, undefined);
  const reviewed = applyContractReview(result, [], { review: ["amount", "term"], useCandidate: true });
  assert.deepEqual(reviewed.references?.filter(item => item.period), [
    { label: "Giá thuê", value: "18000000", currency: "VND", period: "tháng", quote: price, location: "Đoạn 2" },
    { label: "Giá thuê", value: "216000000", currency: "VND", period: "năm", quote: annual, location: "Đoạn 4" },
  ]);
});

test("Đọc đơn vị kỳ đứng trước hoặc sau giá, kể cả viết tắt, phân cách và số thập phân", () => {
  for (const [line, expected, currency] of [
    ["Tiền thuê nhà hàng tháng là 1.200,50 USD", "1200.5", "USD"],
    ["Đơn giá: 12,5 tr trên 1 tháng", "12500000", "VND"],
    ["25tr/tháng", "25000000", "VND"],
    ["Giá thuê 650.000.000 tr trên 1 tháng", "650.000.000 tr", ""],
    ["Giá thuê: 25.000.000/tháng", "25.000.000", ""],
    ["Giá trị hợp đồng: 18.000.000 đồng trên 01 tháng", "18000000", "VND"],
    ["Giá trị hợp đồng: 18.000.000 đ theo tháng", "18000000", "VND"],
    ["Tổng chi phí: 20 triệu đồng mỗi tháng", "20000000", "VND"],
    ["Giá thuê một tháng: 800 EUR", "800", "EUR"],
  ]) {
    const result = read([line]);
    const [item] = result.reading.references ?? [];
    assert.equal(item?.period, "tháng", line);
    assert.equal(item.value, expected);
    assert.equal(item.currency, currency);
    assert.equal(item.quote, line);
    assert.equal(result.reading.fields.amount, undefined);
    assert.equal(result.alternative, undefined);
  }
});

test("PDF ngắt dòng và bảng Word tách ô không được biến giá tháng thành tổng", () => {
  for (const content of [
    "Giá trị hợp đồng: 24 triệu đồng\n/tháng",
    "Giá trị hợp đồng: 24 triệu đồng/\ntháng",
    "Giá trị hợp đồng: 24 triệu đồng trên\n1 tháng",
    "Giá trị hợp đồng:\n24 triệu đồng/tháng",
  ]) {
    for (const result of [read([content], "pdf"), read(content.split("\n"))]) {
      assert.equal(result.reading.fields.amount, undefined, content);
      assert.equal(result.reading.references?.length, 1, content);
      assert.equal(result.reading.references?.[0].value, "24000000", content);
    }
  }
});

test("Giữ tổng ghi rõ bên cạnh đơn giá. Khi cần kiểm tra thuế, chỉ hiện nguồn tham khảo", () => {
  const result = read(["Giá trị hợp đồng: 240 triệu đồng. Tiền thuê: 20 triệu đồng/tháng."]);
  assert.equal(result.reading.fields.amount?.value, "240000000");
  assert.equal(result.reading.fields.currency?.value, "VND");
  const reviewed = applyContractReview(result, [CONTRACT_AI_GUIDES.CONTRACT_EXTRACT[0]], { review: [], useCandidate: false });
  assert.equal(reviewed.fields.amount, undefined);
  assert.deepEqual(reviewed.references?.map(r => r.value), ["20000000", "240000000"]);
  assert.equal(result.reading.references?.length, 1);
});

test("Bỏ qua cọc, phạt, tiền theo m², giá sai và thời hạn thông báo", () => {
  const result = read([
    "Giá thuê: 500.000 đồng/m²/tháng", "Đơn giá thuê: 15 USD/tháng/m²",
    "Phạt vi phạm: 30 triệu đồng/tháng", "Đặt cọc: 50 triệu đồng, tương đương hai tháng tiền thuê.",
    "Tạm ứng 30 triệu đồng mỗi tháng", "Tiền thuê 0 VNĐ/tháng", "Giá thuê: 1,000.000 VND/tháng",
    "Giá thuê 20 triệu đồng, báo trước 01 tháng", "Tổng chi phí: 350.000 đồng/m2",
  ]);
  assert.deepEqual(result.reading.references, []);
  assert.equal(result.reading.fields.amount, undefined);
  assert.equal(result.alternative, undefined);
});
