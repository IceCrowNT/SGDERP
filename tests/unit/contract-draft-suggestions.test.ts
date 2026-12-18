import assert from "node:assert/strict";
import test from "node:test";
import { contractAutofill, differs } from "../../src/components/contracts/contract-draft-suggestions";
import type { ContractDraftInput } from "../../src/lib/contract";

const evidence = (value: string) => ({ value, location: "Trang 1", quote: value });
const now = {
  title: "Tên do tôi nhập", type: "Cung cấp", taxCode: "0100000001", partner: "Công ty A",
  amount: "17500000", currency: "VND", validFrom: "2026-12-01",
};
const incoming = {
  title: evidence("Tên trong văn bản"), partner: evidence("Công ty B"), taxCode: evidence("0200000002"),
  amount: evidence("4000"), currency: evidence("USD"), validFrom: evidence("2026-12-12"),
  number: evidence("12/2026"), signedOn: evidence("2026-12-01"),
};
const untouched = new Set<never>();

test("Đổi tệp chỉ bổ sung ô trống và giữ nguyên mọi ô đã có, kể cả do AI điền", () => {
  const current: Partial<ContractDraftInput> = Object.fromEntries(contractAutofill({}, untouched, {
    ...incoming, taxCode: evidence(now.taxCode), amount: evidence(now.amount), currency: evidence(now.currency),
  }));
  assert.deepEqual(contractAutofill(current, untouched, incoming), []);
  assert.deepEqual(contractAutofill(now, untouched, incoming), [["number", "12/2026"], ["signedOn", "2026-12-01"]]);
  assert.deepEqual(contractAutofill(now, untouched, {}), []);
  assert.deepEqual(contractAutofill(now, untouched, { taxCode: evidence("") }), []);
});

test("Đọc lại và kết quả phiên hai tôn trọng ô vừa sửa hoặc cố tình xóa", () => {
  const current = { ...now, taxCode: "", amount: "", signedOn: "" };
  assert.deepEqual(contractAutofill(current, new Set(["taxCode", "amount", "signedOn"]), incoming), [["number", "12/2026"]]);
  assert.deepEqual(contractAutofill({ number: "Số nhận từ tệp trước" }, untouched, { number: incoming.number }), []);
  assert.deepEqual(contractAutofill({}, new Set(["partner", "amount"]), {
    partner: incoming.partner, taxCode: incoming.taxCode, amount: incoming.amount, currency: incoming.currency,
  }), []);
});

test("Không tự ghép MST với bên khác hoặc ghép số tiền với đồng tiền khác", () => {
  const fields = { partner: incoming.partner, taxCode: incoming.taxCode, currency: incoming.currency, amount: incoming.amount };
  assert.deepEqual(contractAutofill({ partner: now.partner, currency: now.currency }, untouched, fields), []);
  assert.deepEqual(contractAutofill({ taxCode: now.taxCode, amount: now.amount }, untouched, fields), []);
  assert.deepEqual(contractAutofill({ taxCode: now.taxCode }, untouched, { partner: incoming.partner }), []);
  assert.deepEqual(contractAutofill({ partner: "Công ty B", currency: "USD" }, untouched, fields),
    [["taxCode", "0200000002"], ["amount", "4000"]]);
});

test("MST giữ số 0 đầu, giá trị hợp đồng so sánh chính xác cả khi khác số lẻ hiển thị", () => {
  assert.equal(differs("taxCode", "0100000001", "100000001"), true);
  assert.equal(differs("taxCode", "0100000001", "0100000001"), false);
  assert.equal(differs("amount", "123456789012345678.00", "123456789012345678"), false);
  assert.equal(differs("amount", "123456789012345678", "123456789012345679"), true);
  assert.equal(differs("amount", "123.10", "123.1"), false);
  assert.equal(differs("amount", "1230", "123"), true);
  assert.equal(differs("signedOn", "2026-01-01", undefined), false);
});
