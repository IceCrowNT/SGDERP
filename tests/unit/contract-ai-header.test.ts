import assert from "node:assert/strict";
import test from "node:test";
import { applyContractHeader, prepareContractHeader } from "../../src/lib/contract-ai-header";
import { CONTRACT_AI_GUIDES } from "../../src/lib/validations/ai-governance";

import { contractPartBody } from "../../src/lib/contract-ai-clauses";

const company = { ten_cong_ty: "Công ty Cổ phần Mẫu", ma_so_thue: "0123456789" };
const requireTaxes = [CONTRACT_AI_GUIDES.CONTRACT_EXTRACT[1]];
const empty = { title: null, type: null, number: null, partner: null, taxCode: null, ourName: null, ourTaxCode: null };
const pick = (id: string, value: string) => ({ id, value });
const water = [
  "HỢP ĐỒNG CUNG CẤP NƯỚC",
  "Số: ............/2026/HĐCCN",
  "Hợp đồng cung cấp nước này được ký ngày ... tháng ... năm 2026",
  "I. BÊN A (BÊN CUNG CẤP): CÔNG TY TNHH NƯỚC TRONG",
  "Mã số thuế : 0234567890-002",
  "II. BÊN B (BÊN SỬ DỤNG NƯỚC): CTCP MẪU",
  "Mã số thuế: 0123456789",
];
const plan = prepareContractHeader([water.join("\n")+"\nĐiều 1. Chung"], "pdf", company);
const answer = {
  title: pick("H1", water[0]), type: pick("H1", "CUNG CẤP NƯỚC"), number: null,
  partner: pick("H4", "CÔNG TY TNHH NƯỚC TRONG"), taxCode: pick("H5", "0234567890-002"),
  ourName: pick("H6", "CTCP MẪU"), ourTaxCode: pick("H7", company.ma_so_thue),
};

test("Phiên 1 cho AI đọc tiêu đề, câu dẫn lặp và các bên có đánh số, chỉ điền ô có nguồn", () => {
  const body = JSON.parse(contractPartBody("test", plan.lines, requireTaxes[0], plan.company));
  const { company: ours, lines } = JSON.parse(body.input);
  assert.deepEqual(ours, { name: company.ten_cong_ty, taxCode: company.ma_so_thue });
  assert.deepEqual(lines, plan.lines.map(({ id, text }) => ({ id, text })));
  assert.equal(lines[0].text, water[0]);
  assert.match(lines[2].text, /Hợp đồng cung cấp nước/u);
  assert.equal(lines[3].text, water[3]);
  assert.equal(lines[5].text, water[5]);
  assert.equal(body.store, false);
  assert.ok(body.instructions.includes(requireTaxes[0]));
  assert.equal(body.text.format.strict, true);
  assert.deepEqual(body.text.format.schema.required, [...Object.keys(empty), "identities", "findings", "values"]);
  assert.equal(body.text.format.schema.additionalProperties, false);
  const { fields, warnings } = applyContractHeader(plan, requireTaxes, answer);
  assert.deepEqual(warnings, []);
  assert.deepEqual(fields, {
    title: { value: water[0], location: "Trang 1", quote: water[0] },
    type: { value: answer.type.value, location: "Trang 1", quote: water[0] },
    partner: { value: answer.partner.value, location: "Trang 1", quote: water[3] },
    taxCode: { value: answer.taxCode.value, location: "Trang 1", quote: water[4] },
  });
  assert.deepEqual(applyContractHeader(plan, [], empty).fields, {});
});

test("Chưa nhận ra bên nào vẫn gửi nguyên văn phần mở đầu, hậu kiểm cụm nguồn", () => {
  const source = ["Hợp đồng cung cấp máy hàn", "Số: 031/2026/HĐ-MH", "Ngày ký: 11/11/2026",
    "Đại diện: Ông Nguyễn Văn Mẫu", "Điều 1. Giá trị hợp đồng", "Đơn giá 990.000.000 đồng"];
  const single = prepareContractHeader(source, "docx", company);
  const body = contractPartBody("test", single.lines, "LỆNH TỰ DO", single.company);
  assert.match(body, /máy hàn/u);
  assert.doesNotMatch(body, /990|LỆNH TỰ DO/u);
  assert.doesNotMatch(JSON.parse(body).input, /tokens|quote|location/u);
  const result = { ...empty, title: pick("H1", source[0]), type: pick("H1", "cung cấp máy hàn"), number: pick("H2", "031/2026/HĐ-MH") };
  const { fields } = applyContractHeader(single, [], result);
  assert.equal(fields.title?.value, source[0]);
  assert.equal(fields.type?.value, "cung cấp máy hàn");
  assert.deepEqual(fields.number, { value: "031/2026/HĐ-MH", quote: source[1], location: "Đoạn 2" });
  const invalid = applyContractHeader(single, [], { ...result,
    title: pick("H2", source[0]), type: pick("H1", "máy điện"), number: pick("H3", "123"),
  });
  assert.deepEqual(invalid.fields, {});
});

test("Không ghép hậu tố của số còn trống, không nhận giá trị bịa, sai dòng hay sai cấu trúc", () => {
  const suffix = "2026/HĐCCN";
  const { fields, warnings } = applyContractHeader(plan, [], { ...answer,
    number: pick("H2", suffix), type: pick("H1", "DỊCH VỤ"), partner: pick("H9", answer.partner.value),
  });
  assert.deepEqual(Object.keys(fields), ["title"]);
  assert.ok(warnings.length > 0);
  assert.throws(() => applyContractHeader(plan, [], { ...answer, approve: true }));
  assert.throws(() => applyContractHeader(plan, [], { ...answer, number: { value: "123" } }));
});

test("Phân biệt tên viết tắt, từ chối tự nhận công ty mình hoặc dùng sai MST, áp dụng quy tắc đủ hai MST", () => {
  const names = { ...answer, ourTaxCode: null, taxCode: null };
  assert.equal(applyContractHeader(plan, [], names).fields.partner?.value, answer.partner.value);
  assert.equal(applyContractHeader(plan, requireTaxes, { ...answer, ourTaxCode: null }).fields.partner, undefined);
  assert.equal(applyContractHeader(plan, requireTaxes, { ...answer, taxCode: null }).fields.partner, undefined);
  for (const override of [
    { partner: answer.ourName }, { taxCode: answer.ourTaxCode }, { ourTaxCode: answer.taxCode },
    { taxCode: pick("H5", "0234567890") }, { ourName: null, ourTaxCode: null },
  ]) {
    const { fields } = applyContractHeader(plan, [], { ...answer, ...override });
    assert.equal(fields.partner, undefined);
    assert.equal(fields.taxCode, undefined);
    assert.equal(fields.title?.value, water[0]);
  }
});

test("Không ghép chéo hai MST có thật, kể cả khi hồ sơ công ty mới có tên", () => {
  const noTax = prepareContractHeader([...water,"Điều 1."], "docx", { ...company, ma_so_thue: null });
  assert.equal(applyContractHeader(noTax, requireTaxes, answer).fields.taxCode?.value, answer.taxCode.value);
  const swapped = { ...answer, ourTaxCode: answer.taxCode, taxCode: answer.ourTaxCode };
  const { fields } = applyContractHeader(noTax, requireTaxes, swapped);
  assert.equal(fields.partner, undefined);
  assert.equal(fields.taxCode, undefined);
  assert.equal(fields.title?.value, water[0]);
});

test("Khôi phục số hợp đồng gồm nhiều mã ngăn bởi khoảng trắng, không nhận số giấy tờ", () => {
  const split = prepareContractHeader(["Số: 023 / 2026 / HĐ-MH", "CCCD", ": 010123456789", "Điều 1."], "docx", company);
  const number = split.lines[0].text.slice("Số: ".length);
  assert.match(contractPartBody("test", split.lines, "", split.company), /HĐ-MH/u);
  assert.equal(applyContractHeader(split, [], { ...empty, number: pick("H1", number) }).fields.number?.value, "023 / 2026 / HĐ-MH");
  assert.equal(applyContractHeader(split, [], { ...empty, number: pick("H2", "[N1]") }).fields.number, undefined);
});

test("Cá nhân là bên ký được AI chỉ ra bằng trích dẫn, không lấy giá trị ngoài nguồn", () => {
  const personal = prepareContractHeader(["Bên thuê: CTCP Mẫu", "Đại diện: Ông Nguyễn Văn Mẫu",
    "Bên cho thuê: Bà Trần Thị Ví Dụ", "Điều 1."], "docx", company);
  const result = { ...empty, ourName: pick("H1", "CTCP Mẫu"), partner: pick("H3", "Bà Trần Thị Ví Dụ") };
  assert.equal(applyContractHeader(personal, [], result).fields.partner?.value, "Bà Trần Thị Ví Dụ");
  assert.equal(applyContractHeader(personal, [], { ...result, partner: pick("H2", "Bà Trần Thị Ví Dụ") }).fields.partner, undefined);
});
