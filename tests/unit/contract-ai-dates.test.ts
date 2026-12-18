import assert from "node:assert/strict";
import { test } from "node:test";
import { applyContractClauses, contractClauseBody, prepareContractClauses } from "../../src/lib/contract-ai-clauses";
import { contractHeaderBody, prepareContractHeader } from "../../src/lib/contract-ai-header";

const company = { ten_cong_ty: "Công ty Nội bộ", ma_so_thue: "0123456789" };
type Plan = ReturnType<typeof prepareContractClauses>;

// Mô phỏng đúng mã nguồn mà AI chọn. Thứ tự cấp mã có thể thay đổi khi
// văn bản có thêm các đoạn chứa số, nên chọn theo trang/đoạn và thứ tự ngày.
function read(plan: Plan, choices: [number, string, number?][]) {
  const values = choices.map(([index, kind, ordinal = 1]) => {
    const lines = plan.clauses.filter(line => line.location.split(" ")[1] === String(index));
    if (kind === "effectiveAtSigning") {
      assert.equal(lines.length, 1);
      return { id: lines[0].id, token: "", kind };
    }
    const dates = lines.flatMap(line => Object.keys(line.tokens)
      .filter(token => token.startsWith("[D")).map(token => ({ token, id: line.id })));
    const date = dates[ordinal - 1];
    assert.ok(date, kind + " cần có nguồn ở trang hoặc đoạn " + index);
    return { ...date, kind };
  });
  return applyContractClauses(plan, { values, findings: [] }).reading;
}
const word = (lines: string[]) => prepareContractClauses(lines, "docx", "");

test("Ngày mở đầu, thời hạn thuê và điều kiện hiệu lực chỉ là nguồn tham khảo tại ERP", () => {
  const lines = [
    "HỢP ĐỒNG THUÊ NHÀ", "Hôm nay, ngày 3 tháng 09 năm 2026, tại địa chỉ riêng, chúng tôi gồm:",
    "Điều 3. Thời hạn thuê và bàn giao nhà",
    "3.1. Thời hạn thuê: 05 (năm) năm, kể từ ngày 01/10/2026 đến hết ngày 30/09/2031",
    "3.2. Bên thuê nhận nhà ngày 02/10/2026.",
    "14.1. Hợp đồng có hiệu lực kể từ ngày ký. Các bên chịu trách nhiệm thi hành.",
    "Ngày nộp tiền: 15/10/2026", "Hôm nay, ngày ……/……/20……, chúng tôi bàn giao tài sản.",
  ];
  const plan = word(lines);
  const { fields, references } = read(plan, [[2, "opening"], [4, "leaseStart"], [4, "leaseEnd", 2], [6, "effectiveAtSigning"]]);
  assert.deepEqual(fields, {});
  assert.deepEqual(references?.map(r => [r.label, r.value, r.location]), [
    ["Ngày mở đầu", "03/09/2026", "Đoạn 2"],
    ["Thời hạn thuê", "01/10/2026 – 30/09/2031", "Đoạn 4"],
    ["Hiệu lực", "Kể từ ngày ký", "Đoạn 6"],
  ]);
  assert.match(references?.[0].quote ?? "", /Hôm nay, ngày 3 tháng 09 năm 2026/);
  assert.equal(references?.[1].quote, lines[3]);
  assert.match(references?.[2].quote ?? "", /hiệu lực kể từ ngày ký/);
  const first = contractHeaderBody("test", prepareContractHeader(lines, "docx", company), []);
  const second = contractClauseBody("test", plan);
  assert.doesNotMatch(first, /Thời hạn thuê|hiệu lực kể từ ngày ký/iu);
  assert.match(second, /hiệu lực kể từ ngày ký/iu);
  for (const payload of [first, second]) {
    assert.doesNotMatch(JSON.parse(payload).input, /2026|2031|địa chỉ riêng|Đoạn/iu);
  }
});

test("Ngày ở dòng địa danh và ngày lập dự thảo chỉ là mốc tham khảo", () => {
  for (const opening of ["Hải Phòng, ngày 05 tháng 12 năm 2028", "Ngày 05/12/2028", "Hợp đồng được lập ngày 5-12-2028"]) {
    const { fields, references } = read(word([opening]), [[1, "opening"]]);
    assert.equal(references?.[0].value, "05/12/2028");
    assert.equal(fields.signedOn, undefined);
    assert.equal(fields.validFrom, undefined);
  }
});

test("Đọc ngày ký ghi rõ, thời hạn riêng và ngày kết thúc, kể cả khi ký ở đoạn sau", () => {
  const plan = word([
    "Hôm nay, ngày 02/02/2028, các bên dự thảo hợp đồng.",
    "Thời gian thuê nhà từ ngày 1.3.2028 đến 28.02.2029.",
    "Điều 12: Hợp đồng này có hiệu lực kể từ ngày ký kết cho đến hết ngày 15-3-2029.",
    "Hợp đồng này được lập và ký kết vào ngày 29 tháng 2 năm 2028.",
  ]);
  const { fields } = read(plan, [[1, "opening"], [2, "leaseStart"], [2, "leaseEnd", 2],
    [3, "effectiveAtSigning"], [3, "validTo"], [4, "signedOn"]]);
  assert.equal(fields.signedOn?.value, "2028-02-29");
  assert.equal(fields.signedOn?.location, "Đoạn 4");
  assert.equal(fields.validFrom?.value, "2028-02-29");
  assert.equal(fields.validFrom?.location, "Đoạn 3");
  assert.equal(fields.validTo?.value, "2029-03-15");
});

test("Khi AI không chọn ngày ký, chỉ bỏ hiệu lực phụ thuộc ngày ký và giữ ngày hết hiệu lực ghi rõ", () => {
  const plan = word(["Ngày ký: 01/10/2028", "Hợp đồng có hiệu lực từ ngày ký đến hết ngày 30/09/2029."]);
  assert.equal(read(plan, [[1, "signedOn"], [2, "effectiveAtSigning"]]).fields.validFrom?.value, "2028-10-01");
  const { fields } = read(plan, [[2, "effectiveAtSigning"], [2, "validTo"]]);
  assert.equal(fields.signedOn, undefined);
  assert.equal(fields.validFrom, undefined);
  assert.equal(fields.validTo?.value, "2029-09-30");
  const independent = word(["Ngày ký: 01/10/2028", "Có hiệu lực từ 01/10/2028 đến 30/09/2029"]);
  assert.equal(read(independent, [[2, "validFrom"], [2, "validTo", 2]]).fields.validFrom?.value, "2028-10-01");
});

test("Ngày ở ô cạnh nhãn trong bảng Word và các khoảng ngày PDF xuống dòng trên cùng trang", () => {
  const table = word(["Ngày ký hợp đồng", ": 04 / 9 / 2028", "Ngày có hiệu lực:", "07.09.2028", "Ngày hết hiệu lực", "31-12-2028"]);
  const { fields } = read(table, [[2, "signedOn"], [4, "validFrom"], [6, "validTo"]]);
  assert.equal(fields.signedOn?.value, "2028-09-04");
  assert.equal(fields.signedOn?.location, "Đoạn 2");
  assert.equal(fields.validFrom?.value, "2028-09-07");
  assert.equal(fields.validTo?.value, "2028-12-31");
  const plan = prepareContractClauses(["Ngày ký:", [
    "15/09/2028", "3.1. Thời hạn thuê: 03 năm, kể từ ngày 1/10/2028", "đến hết ngày 30/09/2031",
    "Điều 4. Thời hạn hợp đồng: 3 năm, kể từ ngày", "1 tháng 10 năm 2028 đến hết ngày 30/09/2031.",
  ].join("\n")], "pdf", "");
  const pdf = read(plan, [[2, "leaseStart", 2], [2, "leaseEnd", 3], [2, "validFrom", 4], [2, "validTo", 5]]);
  assert.equal(pdf.fields.signedOn, undefined);
  assert.equal(pdf.fields.validFrom?.value, "2028-10-01");
  assert.equal(pdf.fields.validTo?.value, "2031-09-30");
  assert.equal(pdf.fields.validTo?.location, "Trang 2");
  assert.equal(pdf.references?.[0].value, "01/10/2028 – 30/09/2031");
  assert.equal(pdf.references?.[0].location, "Trang 2");
});

test("Đọc điều khoản ở đoạn dài, không suy ra ngày hết hạn từ số tháng", () => {
  const longClause = "Các bên cùng thực hiện đầy đủ nghĩa vụ. ".repeat(15) +
    "Hợp đồng này có hiệu lực từ ngày 10/03/2027 trong thời hạn 12 tháng. " + "Điều khoản khác. ".repeat(30);
  const { fields } = read(word([longClause]), [[1, "validFrom"]]);
  assert.equal(fields.validFrom?.value, "2027-03-10");
  assert.ok(fields.validFrom && fields.validFrom.quote.length <= 900);
  assert.match(fields.validFrom?.quote ?? "", /10\/03\/2027/);
  assert.equal(fields.validTo, undefined);
});

test("Không dùng ngày giấy tờ cá nhân, ngày thiếu, sai lịch, đảo thứ tự hoặc mâu thuẫn", () => {
  const plan = word([
    "Hôm nay, ngày 31 tháng 04 năm 2026", "Ngày sinh: 10/12/1996", "CCCD cấp ngày 12/03/2024",
    "Nơi cấp: Cơ quan ví dụ", "Ngày hết hạn: 12/03/2035", "Căn cứ văn bản ký ngày 18/12/2024",
    "Ngày ký: 29/02/2027", "Thời hạn thuê từ 12/02/2029 đến 12/02/2028",
    "Hợp đồng này có hiệu lực từ ngày ký.", "Ngày hẹn thanh toán: 17/08/2028",
  ]);
  assert.ok(plan.clauses.every(line => !/Ngày sinh|CCCD/u.test(line.quote)));
  const invalid = read(plan, [[1, "opening"], [7, "signedOn"], [8, "leaseStart"], [8, "leaseEnd", 2], [9, "effectiveAtSigning"]]);
  assert.deepEqual(invalid.fields, {});
  assert.deepEqual(invalid.references?.map(r => r.label), ["Hiệu lực"]);
  assert.match(invalid.warnings.join(" "), /ngày ký/);
  const dates = word(["Ký ngày: 1/2/2028", "Ngày ký: 3/2/2028", "Có hiệu lực từ ngày ký."]);
  const conflict = read(dates, [[1, "signedOn"], [2, "signedOn"], [3, "effectiveAtSigning"]]);
  assert.deepEqual(conflict.fields, {});
  assert.match(conflict.warnings.join(" "), /khác nhau/);
});

test("Chỉ điền ngày hợp đồng AI đã chọn, bỏ qua ngày trên giấy tờ khác", () => {
  const paperwork = [
    "Giấy chứng nhận đăng ký doanh nghiệp", "Ngày cấp", "10.10.2020", "Ngày hết hạn", "10.10.2030",
    "Hộ chiếu", "Cấp ngày 12/03/2023", "Có hiệu lực từ 12/03/2023", "Ngày hết hạn: 12/03/2033",
    "Giấy ủy quyền cấp ngày 01/02/2024", "Ngày hết hiệu lực: 01/03/2024",
  ];
  assert.deepEqual(read(word(paperwork), []).fields, {});
  const plan = word([...paperwork, "Điều 8. Hợp đồng có hiệu lực từ ngày 05/10/2026 đến ngày 05/10/2027."]);
  const { fields } = read(plan, [[12, "validFrom"], [12, "validTo", 2]]);
  assert.equal(fields.signedOn, undefined);
  assert.equal(fields.validFrom?.value, "2026-10-05");
  assert.equal(fields.validTo?.value, "2027-10-05");
});
