import assert from "node:assert/strict";
import test from "node:test";
import { prepareContractHeader, contractHeaderBody, applyContractHeader } from "../../src/lib/contract-ai-header";
import { prepareContractClauses, contractClauseBody, applyContractClauses } from "../../src/lib/contract-ai-clauses";
import { extractContractText } from "../../src/lib/contract-ai-extract";

const company = { ten_cong_ty: "Công ty CP Nội Bộ", ma_so_thue: "0123456789" };

test("Khi bộ đọc tại chỗ trống, hai phiên vẫn có nguồn và giải mã đúng các khoản trên từng trang", () => {
  const pages = [
    ["HỢP ĐỒNG CUNG CẤP NƯỚC", "Số: ........../2026/HĐCCN",
      "Hợp đồng cung cấp nước này được ký kết ngày tháng năm 2026, giữa các bên sau đây:",
      "I. BÊN A (BÊN CUNG CẤP) : CÔNG TY CỔ PHẦN NỘI BỘ",
      "Đại diện: Ông Nguyễn Văn Mẫu", "Tài khoản số: 123123123 tại Ngân hàng Thử Nghiệm", "Mã số thuế : 0123456789",
      "II. BÊN B (BÊN SỬ DỤNG NƯỚC): CÔNG TY TNHH XANH NGỌC",
      "Địa chỉ: 123 Phố Thí Điểm", "Mã số thuế: 0234567890-001", "ĐIỀU 1. ĐỐI TƯỢNG"].join("\n"),
    "Tại thời điểm ký kết, giá nước sạch là: 16.400 VNĐ/m\n3\n(Bằng chữ: mười sáu nghìn bốn trăm đồng).",
    "Mức tối thiểu hàng tháng là 500.000 VNĐ.\nPhí dịch vụ bằng 3% (ba phần trăm) tiền sử dụng nước.",
    "Hợp đồng có hiệu lực kể từ ngày ký.",
  ];
  assert.deepEqual(extractContractText(pages, "pdf", company).reading.fields, {});
  const header = prepareContractHeader(pages, "pdf", company);
  const body = contractHeaderBody("test", header, []);
  assert.doesNotMatch(body, /Nguyễn|Thí Điểm|123123123|2026|sạch là|16\.400|500\.000|3%/u);
  const { lines }: { lines: { id: string; text: string }[] } = JSON.parse(JSON.parse(body).input);
  const pick = (value: string) => ({ id: lines.find(l => l.text.includes(value))!.id, value });
  const first = applyContractHeader(header, [], {
    title: pick("HỢP ĐỒNG CUNG CẤP NƯỚC"), type: pick("CUNG CẤP NƯỚC"), number: null,
    ourName: pick("CÔNG TY CỔ PHẦN NỘI BỘ"), ourTaxCode: pick("0123456789"),
    partner: pick("CÔNG TY TNHH XANH NGỌC"), taxCode: pick("0234567890-001"),
  });
  assert.deepEqual(Object.keys(first.fields), ["title", "type", "partner", "taxCode"]);
  assert.equal(first.fields.taxCode?.value, "0234567890-001");
  const terms = prepareContractClauses(pages, "pdf", "");
  const masked = contractClauseBody("test", terms);
  assert.doesNotMatch(masked, /Nguyễn|Ngọc|Nội Bộ|0123456789|0234567890|16\.400|500\.000|mười sáu|3%|ba phần trăm|2026/iu);
  const { clauses }: { clauses: { text: string; id: string }[] } = JSON.parse(JSON.parse(masked).input);
  const choose = (phrase: string, kind: string) => {
    const line = clauses.find(item => item.text.includes(phrase))!;
    return { id: line.id, token: line.text.match(/\[[MR]\d+\]/u)?.[0] ?? "", kind };
  };
  const { reading } = applyContractClauses(terms, { findings: [], values: [
    choose("/m³", "unitPrice"), choose("tối thiểu", "minimum"), choose("dịch vụ", "fee"),
    choose("kể từ ngày ký", "effectiveAtSigning"),
  ] });
  assert.deepEqual(reading.fields, {});
  assert.deepEqual(reading.references?.map(r => [r.label, r.value, r.location]), [
    ["Đơn giá", "16400", "Trang 2"], ["Mức tối thiểu", "500000", "Trang 3"],
    ["Tỷ lệ phí", "3%", "Trang 3"], ["Hiệu lực", "Kể từ ngày ký", "Trang 4"],
  ]);
});

test("Ô riêng trong bảng Word, địa chỉ ở lời mở đầu và số giấy tờ không thành căn cứ cho ngày ký", () => {
  const data = ["HỢP ĐỒNG THUÊ NHÀ", "Hôm nay, ngày 03/02/2026, tại Số 90 Gia Tự, phường Giả Lập, chúng tôi gồm:",
    "Bên cho thuê", "Sinh ngày", ": 10/11/1974", "Nơi cư trú", ": Số 90 Gia Tự, phường Giả Lập",
    "Căn cước/CCCD số", ": 123456789012 cấp ngày 10/01/2021", "Số tài khoản", ": 25555555555555",
    "1. Ông Nguyễn Văn Một", "2. Bà Trần Thị Hai",
    "Ông Nguyễn Văn Một và bà Trần Thị Hai là đồng chủ sở hữu nhà. Hai người cùng chịu nghĩa vụ với bên thuê.",
    "Bên thuê", "Tên tổ chức", ": Công ty CP Nội Bộ", "Mã số thuế", ": 0123456789",
    "Điều 1. Bên A giao nhà cho bên B.", "Bên B hoàn trả thiết bị vào cuối kỳ."];
  const header = prepareContractHeader(data, "docx", company);
  const terms = prepareContractClauses(data, "docx", "");
  const first = contractHeaderBody("test", header, []), second = contractClauseBody("test", terms);
  assert.match(first, /\[P\d+\] và \[P\d+\] là đồng chủ sở hữu/u);
  assert.match(first, /MST: 0123456789/u);
  assert.doesNotMatch(first + second, /Gia Tự|Giả Lập|Trần Thị|Nguyễn Văn|123456789012|25555555555555|2026|1974|2021/iu);
  assert.doesNotMatch(second, /Nội Bộ|0123456789/iu);
  assert.match(second, /hoàn trả thiết bị vào cuối kỳ/u);
  const dates = terms.clauses.flatMap(line => Object.entries(line.tokens).filter(([key]) => key.startsWith("[D")));
  assert.deepEqual(dates.map(([, date]) => date), ["ngày 03/02/2026"]);
});

test("Phiên sau che tên gọi tắt kể cả khi đổi cách viết hoa trong điều khoản", () => {
  const source = ["Bên A: Công ty cổ phần cung ứng Thanh Lam", "Bên B: Công ty TNHH Kỳ Vọng",
    "Điều 1. Thực hiện dịch vụ", "thanh lam phải bàn giao thiết bị cho kỳ vọng trước khi chạy thử."];
  const input = JSON.parse(contractClauseBody("test", prepareContractClauses(source, "docx", ""))).input;
  assert.doesNotMatch(input, /thanh lam|kỳ vọng/iu);
  assert.match(input, /phải bàn giao thiết bị cho \[ẨN\] trước khi chạy thử/u);
});
