import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { AI_LIMITS } from "./ai-config";
import { readAiConnection } from "./ai-connection";
import { AiError, auditData, callAiProvider, modelText, reserveAiRequest } from "./ai-model-call";
import type { SessionUser } from "./auth";
import { ContractReviewError } from "./contract-approval";
import { comparePages } from "./contract-compare-pages";
import { readComparisonPages, type ContractPrint, type ReadPage } from "./contract-compare-read";
import { ContractCompareError, type ContractComparison } from "./contract-compare-types";
import { db } from "./db";
import { contractAiGuides } from "./validations/ai-governance";
import { AiConnectionError } from "./validations/ai-settings";

export { ContractCompareError };
type Input = {
  user: SessionUser;
  prints: ContractPrint[];
  scan: Buffer;
  contractId?: number;
  versionId?: number;
  requestId: string;
  checkSource: (tx: Prisma.TransactionClient) => Promise<void>;
};

// Ánh xạ lại từng cặp trang. Hai dòng giống nhau có cùng số thứ tự trong
// cặp này. Không truyền mã băm, ID thật, tọa độ, tên, chữ, con số hay ảnh.
export function comparisonBody(model: string, instructions: string, report: ContractComparison,
  { originals, scans }: Awaited<ReturnType<typeof readComparisonPages>>) {
  const pairs = report.pages.map((page, index) => {
    const left = originals.find(p => p.id === page.printId && p.page === page.printPage);
    const right = scans.find(p => p.page === page.scanPage);
    const labels = new Map<string, number>();
    const lines = (p?: ReadPage) => p?.lines.map(l => {
      const line = l.text;
      if (!labels.has(line)) labels.set(line, labels.size + 1);
      return labels.get(line);
    }) ?? [];
    return {
      index: index + 1, print: lines(left), scan: lines(right),
      ocr: !!(left?.ocr || right?.ocr),
      signals: [...new Set(page.issues.map(i => i.kind))],
    };
  });
  const guides = contractAiGuides("CONTRACT_COMPARE", instructions);
  return JSON.stringify({
    model, store: false, max_output_tokens: AI_LIMITS.request.maxOutputTokens,
    instructions: [
      "Đối chiếu từng cặp trang theo thứ tự mã dòng print và scan. Mã trùng nhau trong một cặp là cùng nội dung. Mã giữa các cặp độc lập.",
      "Tìm dòng thêm, thiếu, thay đổi hoặc đảo thứ tự. Tham khảo tín hiệu ERP và ưu tiên trong guides.",
      "amount là tiền, date là ngày hoặc thời hạn, text là chữ. missing, extra, order, wrong, rotation là vấn đề về bộ trang.",
      "unreadable là thiếu dữ liệu đọc, uncertain cần kiểm tra trực tiếp. Khi ocr bật, có thể có lỗi nhận dạng. signature là nét màu cần kiểm tra riêng.",
      "Trả về priority gồm index các cặp cần Văn thư ưu tiên kiểm tra. Mỗi index tối đa một lần. Không có thì trả mảng rỗng.",
      "Không suy đoán nội dung, xác thực chữ ký hoặc quyết định lưu.",
    ].join("\n"),
    input: JSON.stringify({ pairs, guides }),
    text: { format: { type: "json_schema", name: "contract_compare", strict: true,
      schema: { type: "object", additionalProperties: false, required: ["priority"],
        properties: { priority: { type: "array", items: { type: "integer" } } } } } },
  });
}

export function applyComparisonPriority(report: ContractComparison, data: unknown) {
  const indices = z.array(z.number().int().positive().max(report.pages.length)).max(report.pages.length);
  const result = z.object({ priority: indices }).strict().safeParse(data);
  if (!result.success || new Set(result.data.priority).size !== result.data.priority.length)
    throw new ContractCompareError("Kết quả AI không khớp với các trang đã đối chiếu.");
  const selected = new Set(result.data.priority);
  return { ...report, pages: report.pages.map((p, i) => ({ ...p, priority: selected.has(i + 1) })) };
}

export async function compareContractPdfs(input: Input): Promise<ContractComparison> {
  const { user: session, prints, scan, contractId, versionId, requestId, checkSource } = input;
  const job = "CONTRACT_COMPARE";
  const deadline = Date.now() + AI_LIMITS.request.turnTimeoutMs;
  try {
    const connection = await readAiConnection(session.companyId, job);
    if (connection.conflict) throw new ContractCompareError("Cần chọn cấu hình chung cho Trợ lý Hợp đồng trước khi đối chiếu.");
    await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM chung.cong_ty WHERE id=${session.companyId} FOR UPDATE`;
      await checkSource(tx);
      await reserveAiRequest(tx, session, requestId);
    });
    try {
      const pages = await readComparisonPages(prints, scan, deadline);
      const report = comparePages(pages.originals, pages.scans, contractId, versionId);
      const body = comparisonBody(connection.model, connection.instructions, report, pages);
      if (Buffer.byteLength(body) > AI_LIMITS.request.contextBytes)
        throw new ContractCompareError("Bộ trang vượt giới hạn đối chiếu của Trợ lý Hợp đồng.");
      if (Date.now() >= deadline) throw new ContractCompareError("Quá thời gian đọc bộ PDF để đối chiếu.");
      const response = await callAiProvider({ session, requestId, step: 1, job, connection, body, checkSource, deadline });
      if (response.status !== "completed" || Date.now() >= deadline)
        throw new ContractCompareError("AI chưa hoàn thành đối chiếu đúng hạn. Vui lòng thử lại.");
      if ((await readAiConnection(session.companyId, job)).stamp !== connection.stamp)
        throw new ContractCompareError("Cấu hình AI đã thay đổi. Hãy đối chiếu lại.");
      await checkSource(db);
      let result: unknown;
      try { result = JSON.parse(modelText(response)); }
      catch { throw new ContractCompareError("Chưa kiểm chứng được kết quả đối chiếu từ AI."); }
      return applyComparisonPriority(report, result);
    } finally {
      await db.nhat_ky_hoat_dong.create({ data: auditData(session, requestId, "AI_DONE", { job }) });
    }
  } catch (e) {
    if (e instanceof ContractCompareError || e instanceof ContractReviewError) throw e;
    if (e instanceof AiError || e instanceof AiConnectionError) throw new ContractCompareError(e.message);
    throw new ContractCompareError("Chưa đối chiếu được. Kiểm tra tệp, quyền xử lý và trạng thái hồ sơ.");
  }
}
