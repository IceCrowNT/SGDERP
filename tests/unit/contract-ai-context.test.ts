import assert from "node:assert/strict";
import test from "node:test";
import { contractReader } from "../../src/lib/contract-ai-clauses";
import { DocumentIdentities } from "../../src/lib/ai-document-identities";
import { sourceLines, documentParts } from "../../src/lib/contract-ai-context";

const company = { ten_cong_ty: "Công ty CP Nội Bộ", ma_so_thue: "0123456789" };
const empty = { title: null, type: null, number: null, partner: null, taxCode: null, ourName: null, ourTaxCode: null,
  identities: [], values: [], findings: [] };
const pick = (id: string, value: string) => ({ id, value });

test("Đọc được tên có ngoặc, câu chứa địa chỉ hoặc chữ ký và các bên có MST ở dòng riêng", () => {
  const source = [
    "HỢP ĐỒNG NGUYÊN TẮC", "(V/v: MUA BÁN VĂN PHÒNG PHẨM)", "Bên A: Công ty CP Nội Bộ (gọi tắt là Bên A)",
    "MST: 0123456789", "Bên B: Công ty TNHH Ví Dụ ( gọi tắt là Bên B)", "MST: 0234567890",
    "Điều 1. Công ty TNHH Ví Dụ giao hàng theo địa chỉ bên A.", "Biên bản phải có chữ ký đại diện của hai bên.",
    "Điều 2. Phạt chậm trả 0,03%/ngày, tối đa 8%.", "ĐẠI DIỆN BÊN A", "ĐẠI DIỆN BÊN B", "Tên người ký"];
  const reader = contractReader(source, "docx", company, "");
  const first = reader.next("test")!;
  const header = JSON.parse(JSON.parse(first.body).input);
  assert.deepEqual(header.lines.map((l: { text: string }) => l.text), source.slice(0, 6));
  first.accept({ ...empty, title: pick("H1", source.slice(0, 2).join(" ")), ourName: pick("H3", company.ten_cong_ty),
    ourTaxCode: pick("H4", "0123456789"), partner: pick("H5", "Công ty TNHH Ví Dụ"), taxCode: pick("H6", "0234567890"),
    identities: [{ id: "H5", value: "Công ty TNHH Ví Dụ", code: "DOANH_NGHIEP_B" }] });
  assert.equal(reader.header().fields.title?.location, "Đoạn 1, Đoạn 2");
  assert.equal(reader.header().fields.taxCode?.value, "0234567890");
  const second = reader.next("test")!;
  const input = JSON.parse(second.body).input;
  assert.match(input, /\[DOANH_NGHIEP_B\] giao hàng theo địa chỉ bên A/u);
  assert.match(input, /chữ ký đại diện của hai bên/u);
  assert.doesNotMatch(input, /Ví Dụ|0123456789|Tên người ký|ĐẠI DIỆN BÊN A/);
  second.accept({ ...empty, values: [
    { id: "C3", token: "0,03%", kind: "fee", label: "Phạt chậm trả" },
    { id: "C3", token: "8%", kind: "fee", label: "Trần phạt" },
  ] });
  assert.equal(reader.next("test"), undefined);
  assert.deepEqual(reader.finish().reading.references?.map(r => [r.label, r.value, r.period]),
    [["Phạt chậm trả", "0,03%", "ngày"], ["Trần phạt", "8%", undefined]]);
});

test("Bảng mã giới hạn theo tệp, ưu tiên tên dài, Unicode, ký tự đặc biệt, không thay dây chuyền", () => {
  const mask = new DocumentIdentities();
  mask.remember("Ví Dụ", "DINH_DANH");
  mask.remember("Công ty (A) Ví Dụ", "DOANH_NGHIEP_A");
  mask.remember("NHAN_SU", "EMAIL");
  mask.remember("0908888888", "SDT");
  const lines = sourceLines(["CÔNG TY (A)".normalize("NFD"), "VÍ DỤ và Ví Dụ 0908888888 09088888881"], "docx");
  assert.deepEqual(mask.mask(lines).map(l => l.text), ["[DOANH_NGHIEP_A]", " và [DINH_DANH] [SDT] 09088888881"]);
  assert.deepEqual(new DocumentIdentities().mask(lines), lines);
  assert.throws(() => mask.learn(lines, [{ id: "H8", value: "không tồn tại", code: "SDT" }]));
});

test("Cảnh báo và trích dẫn đúng trang PDF, giữ đủ ô bảng Word, không bỏ câu có từ lạ", () => {
  const reader = contractReader(["Hợp đồng dịch vụ\nNgày sinh\n01/02/2000", "", "Điều 1. Dịch vụ đặc thù\nEmail gửi báo cáo."], "pdf", company, "");
  const first = reader.next("test")!;
  assert.match(first.body, /01\/02\/2000/);
  first.accept(empty);
  const second = reader.next("test")!;
  assert.match(second.body, /Email gửi báo cáo/);
  second.accept({ ...empty, findings: [{ id: "C2", code: "other", detail: "Kiểm tra hạn gửi." }] });
  const report = reader.finish();
  assert.match(report.warnings.join(" "), /lớp chữ/);
  assert.equal(report.findings[0].location, "Trang 3");
  assert.equal(report.reading.fields.signedOn, undefined);
  assert.deepEqual(documentParts(["Mã số thuế", ": 0123456789", "Điều 1. Nội dung"], "docx").flat().map(l => l.location),
    ["Đoạn 1", "Đoạn 2", "Đoạn 3"]);
});

test("AI gắn cùng mã cho tên xuống dòng và tên viết tắt trong một lượt", () => {
  const [header, next] = documentParts(["Bên B: Công ty TNHH\nThiết Bị (CTTB)\nĐiều 1. CTTB hay Công ty TNHH Thiết Bị giao hàng."], "pdf");
  const mask = new DocumentIdentities();
  mask.learn(header, [
    { id: "H1", value: "Công ty TNHH Thiết Bị", code: "DOANH_NGHIEP_B" },
    { id: "H2", value: "CTTB", code: "DOANH_NGHIEP_B" },
  ]);
  assert.equal(mask.mask(next)[0].text, "Điều 1. [DOANH_NGHIEP_B] hay [DOANH_NGHIEP_B] giao hàng.");
  assert.throws(() => mask.learn(header, [{ id: "H1", value: "CTTB", code: "MST_B" }]));
});

test("Khôi phục ngày đã thay mã theo đúng dòng mới, bỏ riêng gợi ý sai nguồn", () => {
  const reader = contractReader(["Ngày 31/12/2030", "Điều 1. Hiệu lực đến 31/12/2030."], "docx", company, "");
  reader.next("test")!.accept({ ...empty, identities: [{ id: "H1", value: "31/12/2030", code: "NGAY_1" }] });
  const next = reader.next("test")!;
  assert.doesNotMatch(next.body, /31\/12\/2030/u);
  next.accept({ ...empty, values: [
    { id: "C1", token: "[NGAY_1]", kind: "validTo", label: "Hết hạn" },
    { id: "C1", token: "[NGAY_2]", kind: "signedOn", label: "Ngày ký" },
    { id: "C1", token: "31/12/2030", kind: "validFrom", label: "Ngày bắt đầu" },
  ] });
  const result = reader.finish();
  assert.equal(result.reading.fields.validTo?.value, "2030-12-31");
  assert.equal(result.reading.fields.validTo?.location, "Đoạn 2");
  assert.deepEqual(Object.keys(result.reading.fields), ["validTo"]);
  assert.ok(result.warnings.length);
});
