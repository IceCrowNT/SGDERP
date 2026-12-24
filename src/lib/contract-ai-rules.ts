import { applyContractReview, extractContractText } from "./contract-ai-extract";
import { CONTRACT_AI_GUIDES, contractAiGuides } from "./validations/ai-governance";

// Cùng một danh mục cho hướng dẫn, mẫu thử và kết quả hiển thị tại ERP.
// Mã chủ đề được phép ra ngoài, còn câu quản trị viên nhập chỉ dùng để tra tại chỗ.
export const CONTRACT_CLAUSE_TOPICS = {
  price: {
    title: "Điều chỉnh giá",
    detail: "Đối chiếu bên được quyền thay đổi giá, mức tăng tối đa và thời gian báo trước.",
  },
  penalty: {
    title: "Phạt vi phạm",
    detail: "Kiểm tra trường hợp bị phạt, căn cứ tính, mức trần và thời gian tính phạt.",
  },
  renewal: {
    title: "Gia hạn hợp đồng",
    detail: "Kiểm tra cách gia hạn, thời gian gia hạn và hạn cuối thông báo nếu muốn dừng.",
  },
  deposit: {
    title: "Tiền đặt cọc",
    detail: "Đối chiếu điều kiện hoàn cọc, thời điểm hoàn và các khoản có thể bị khấu trừ.",
  },
  termination: {
    title: "Chấm dứt hợp đồng",
    detail: "Kiểm tra quyền chấm dứt trước hạn, thời gian báo trước và nghĩa vụ sau khi chấm dứt.",
  },
  term: {
    title: "Thời hạn hiệu lực",
    detail: "Đối chiếu ngày bắt đầu, thời điểm hết hiệu lực và điều kiện đi kèm.",
  },
  liability: {
    title: "Bồi thường thiệt hại",
    detail: "Kiểm tra phạm vi bồi thường, giới hạn trách nhiệm và cách chứng minh thiệt hại.",
  },
  amount: {
    title: "Tổng giá trị",
    detail: "Đối chiếu tổng giá trị với thuế, đơn giá, tiền cọc và các đợt thanh toán.",
  },
};

export type ContractClauseTopic = keyof typeof CONTRACT_CLAUSE_TOPICS;
export const CONTRACT_TOPIC_CODES = Object.keys(CONTRACT_CLAUSE_TOPICS) as [ContractClauseTopic, ...ContractClauseTopic[]];
const erpChecks = CONTRACT_AI_GUIDES.CONTRACT_EXTRACT;
const erpExamples = [
  "Để trống giá trị nếu chưa xác định được tổng tiền đã gồm thuế.",
  "Để trống đối tác nếu thiếu mã số thuế của một trong hai bên.",
  "Để trống cả hai ngày nếu thiếu ngày bắt đầu hoặc ngày kết thúc.",
];
const amountGuide = "Khi có nhiều khoản tiền, ưu tiên rà soát tổng giá trị.";
export const CONTRACT_RULE_TEMPLATES = [
  ...erpChecks,
  ...CONTRACT_TOPIC_CODES.map(code => code === "amount" ? amountGuide
    : "Ưu tiên rà soát " + CONTRACT_CLAUSE_TOPICS[code].title.toLowerCase() + "."),
  ...CONTRACT_AI_GUIDES.CONTRACT_COMPARE,
];

function readPriority(line: string) {
  if (line === amountGuide) return "amount";
  // Khớp cả câu. Không bỏ qua phần phủ định, ngoại lệ hay điều kiện thêm ở cuối dòng.
  const subject = line.normalize("NFC").toLowerCase().replace(/\s+/gu, " ")
    .match(/^(?:ưu tiên )?(?:rà soát|kiểm tra|cảnh báo) (?:điều khoản )?(.+?)\.?$/u)?.[1];
  if (!subject) return undefined;
  if (subject === "tiền cọc") return "deposit";
  if (subject === "tự động gia hạn" || subject === "gia hạn tự động") return "renewal";
  if (subject === "tăng giá") return "price";
  return CONTRACT_TOPIC_CODES.find(code => CONTRACT_CLAUSE_TOPICS[code].title.toLowerCase() === subject);
}

type ContractRule = {
  number: number;
  line: string;
  kind: "erp" | "ai" | "unsupported";
  example: string;
  priority?: ContractClauseTopic;
};

export function analyzeContractRules(instructions: string): ContractRule[] {
  const result: ContractRule[] = [];
  for (const [index, raw] of instructions.split(/\r\n?|\n/u).entries()) {
    const line = raw.trim();
    if (!line) continue;
    const source = { number: index + 1, line };
    const erp = erpChecks.indexOf(line);
    const priority = readPriority(line);
    if (erp >= 0) result.push({ ...source, kind: "erp", example: erpExamples[erp] });
    else if (priority) result.push({ ...source, kind: "ai", priority, example: CONTRACT_CLAUSE_TOPICS[priority].detail });
    else if (CONTRACT_AI_GUIDES.CONTRACT_COMPARE.includes(line)) result.push({ ...source, kind: "ai",
      example: "Khi đối chiếu bản ký, AI so sánh từng cặp vùng ảnh và ưu tiên kiểm tra nội dung này." });
    else {
      const example = /bảng giá/iu.test(line) ? "Chưa có nguồn bảng giá được phép đối chiếu."
        : "Dòng này chưa có cách xử lý. Hãy dùng một trong các mẫu được hỗ trợ.";
      result.push({ ...source, kind: "unsupported", example });
    }
  }
  return result;
}

export function contractClausePriorities(instructions: string, multipleAmounts: boolean) {
  const active = analyzeContractRules(instructions).filter(rule => multipleAmounts || rule.line !== amountGuide);
  return [...new Set(active.flatMap(rule => rule.priority ?? []))];
}

const sample = [
  "Hợp đồng thuê nhà", "Bên A: Công ty Mẫu", "Bên B: Công ty Minh Họa",
  "Giá trị hợp đồng: 24 triệu đồng", "Có hiệu lực từ ngày 01/01/2026",
  "Đặt cọc 2 triệu đồng. Phạt khi trả chậm. Hợp đồng tự động gia hạn.",
  "Bên A được điều chỉnh giá. Chấm dứt trước hạn phải bồi thường.",
];
export const CONTRACT_RULE_SAMPLE = sample.join("\n");

export function previewContractRules(instructions: string) {
  // Chạy cùng các hậu kiểm như lúc nhập hồ sơ. Phần ưu tiên chỉ minh họa trên mẫu có sẵn.
  const extraction = extractContractText(sample, "docx", { ten_cong_ty: "Công ty Mẫu", ma_so_thue: null });
  const guides = contractAiGuides("CONTRACT_EXTRACT", instructions);
  const { fields, warnings } = applyContractReview(extraction, guides, { review: [], useCandidate: false });
  const filled: string[] = [];
  if (fields.title) filled.push(fields.title.value);
  if (fields.partner) filled.push("Đối tác · " + fields.partner.value);
  if (fields.amount) filled.push("Giá trị · " + Number(fields.amount.value).toLocaleString("vi-VN") + " VND");
  if (fields.validFrom) filled.push("Hiệu lực từ " + fields.validFrom.value.split("-").reverse().join("/"));
  for (const code of contractClausePriorities(instructions, true)) {
    warnings.push("Ưu tiên · " + CONTRACT_CLAUSE_TOPICS[code].detail);
  }
  for (const guide of contractAiGuides("CONTRACT_COMPARE", instructions)) {
    warnings.push("Khi đối chiếu bản ký · " + guide);
  }
  return { filled, warnings };
}
