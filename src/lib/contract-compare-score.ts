import type { ContractComparisonIssue } from "./contract-compare-types";

// Điểm xếp thứ tự đọc, độc lập với độ tin cậy và điều kiện lưu trữ.
const uncertainReasons = {
  overprint: [89, "Có dấu hiệu mực đè hoặc sửa tay. Kiểm tra nét chữ trên bản giấy."],
  obscured: [80, "Một phần nội dung bị che. Đối chiếu phần bị khuất với bản giấy."],
  blurred: [70, "Nét chữ chưa rõ để kết luận có thay đổi."],
  lowQuality: [55, "Chất lượng ảnh thấp, cần kiểm tra trực tiếp vùng này."],
  similar: [45, "Các ký tự có hình dạng dễ nhầm lẫn khi đọc bản quét."],
  accent: [35, "Có thể bộ đọc nhận nhầm dấu tiếng Việt."],
  noise: [25, "Có thể ảnh quét bị nhiễu ở vị trí này."],
  formatting: [10, "Có thể khác biệt chỉ do cách trình bày."],
} as const;

type Rank = readonly [number, string];
function rank({ kind, clause, before, after, evidence }: ContractComparisonIssue): Rank {
  switch (kind) {
    case "signature": return [0, "Kiểm tra chữ ký và con dấu trên bản giấy."];
    case "missing": return [100, "Không tìm thấy trang tương ứng trong bản quét."];
    case "extra": return [100, "Bản quét có thêm trang so với bộ trình ký."];
    case "order": return [100, "Thứ tự trang khác với bộ trình ký."];
    case "wrong": return [100, "Cần kiểm tra lại bộ hợp đồng và phiên bản trình ký."];
    case "rotation": return [85, "Trang bị xoay, cần kiểm tra lại hướng quét."];
    case "unreadable": return [89, "Không đọc được trang để đối chiếu nội dung."];
    case "uncertain":
      if (clause === "Mã QR hợp đồng") return [60, "Không đọc được mã QR. Kiểm tra lại bản in."];
      if (evidence && evidence !== "clear") return uncertainReasons[evidence];
      if (clause.includes("Cần kiểm tra dấu thanh")) return uncertainReasons.accent;
      return [70, "Chưa đủ thông tin để xác định có thay đổi. Kiểm tra lại vùng này."];
    case "amount": return [100, "Số tiền trên hai bản khác nhau."];
    case "date": return [100, "Ngày tháng trên hai bản khác nhau."];
    case "text": {
      const a = before.normalize("NFC").trim(), b = after.normalize("NFC").trim();
      if (!a || !b) return [100, a ? "Bản quét thiếu nội dung." : "Bản quét có thêm nội dung."];
      if (a.match(/\d+/g)?.join("|") !== b.match(/\d+/g)?.join("|"))
        return [100, "Có thay đổi chữ số giữa hai bản."];
      let start = 0, end = 0;
      const length = Math.min(a.length, b.length);
      while (start < length && a[start] === b[start]) start++;
      while (end < length - start && a.at(-1-end) === b.at(-1-end)) end++;
      if (start + end === length && a.length !== b.length)
        return [100, a.length > b.length ? "Bản quét thiếu nội dung." : "Bản quét có thêm nội dung."];
      if (a.length === b.length && length - start - end === 1)
        return [90, "Hai bản khác nhau một ký tự hoặc dấu tiếng Việt."];
      return [95, "Câu chữ trên bản quét khác với bản ký nháy."];
    }
  }
}

export function scoreComparisonIssue(issue: ContractComparisonIssue) {
  const [score, reason] = rank(issue);
  const group = score >= 90 ? "change" : score >= 50 ? "unclear" : score > 0 ? "recognition" : "signature";
  // Chỉ đọc phần trăm từ mẫu nhãn cũ của bộ so ảnh, tránh lấy số liệu hợp đồng.
  const legacy = /^(?:Nội dung|Cần xem lại vùng ảnh|Ảnh chưa rõ|Cần kiểm tra dấu thanh) · AI (100|\d{1,2})%$/u.exec(issue.clause);
  return {
    score, reason, group,
    clause: legacy ? "" : issue.clause.replace(/^OCR dự phòng · /u, ""),
    confidence: issue.confidence ?? (legacy ? Number(legacy[1]) : null),
  } as const;
}
