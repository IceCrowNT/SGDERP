import type { CompareProgressSink } from "./contract-compare-progress";
import type { Prisma } from "@prisma/client";
import { AI_LIMITS } from "./ai-config";
import { readAiConnection } from "./ai-connection";
import { AiError, auditData, callAiProvider, modelText, reserveAiRequest } from "./ai-model-call";
import type { SessionUser } from "./auth";
import { ContractReviewError } from "./contract-approval";
import { comparePages } from "./contract-compare-pages";
import { readComparisonPages, type ContractPrint } from "./contract-compare-read";
import { ContractCompareError, type ContractComparison } from "./contract-compare-types";
import { db } from "./db";
import { compareRegions, comparisonBody } from "./contract-compare-vision";
import { AiConnectionError } from "./validations/ai-settings";

export { ContractCompareError };
type Input = {
  user: SessionUser;
  prints: ContractPrint[];
  scan: Buffer;
  contractId?: number;
  versionId?: number;
  requestId: string;
  progress?: CompareProgressSink;
  checkSource: (tx: Prisma.TransactionClient) => Promise<void>;
};

export async function compareContractPdfs(input: Input): Promise<ContractComparison> {
  const deadline = Date.now() + AI_LIMITS.request.turnTimeoutMs;
  try {
    try {
      return await compareOnline(input, deadline);
    } catch (error) {
      if (!(error instanceof AiError && error.code === "AI_UNAVAILABLE")) throw error;
    }
    // Mất kết nối giữa lượt cũng phải đọc lại cả bộ, không ghép báo cáo dở của AI với OCR.
    await input.checkSource(db);
    const { originals, scans } = await readComparisonPages(input.prints, input.scan, deadline, false, input.progress);
    input.progress?.({ stage: "match", prints: originals.length, scans: scans.length });
    const report = comparePages(originals, scans, input.contractId, input.versionId);
    await input.checkSource(db);
    return { ...report, method: "ocr" };
  } catch (e) {
    if (e instanceof ContractCompareError || e instanceof ContractReviewError) throw e;
    if (e instanceof AiError || e instanceof AiConnectionError) throw new ContractCompareError(e.message);
    throw new ContractCompareError("Chưa đối chiếu được. Kiểm tra tệp, quyền xử lý và trạng thái hồ sơ.");
  }
}

async function compareOnline(input: Input, deadline: number): Promise<ContractComparison> {
  const { user: session, prints, scan, contractId, versionId, requestId, checkSource } = input;
  const job = "CONTRACT_COMPARE";
  const connection = await readAiConnection(session.companyId, job).catch(error => {
    if (error instanceof AiConnectionError) throw new AiError(error.message, "AI_UNAVAILABLE");
    throw error;
  });
  if (connection.conflict) throw new ContractCompareError("Cần chọn cấu hình chung cho Trợ lý Hợp đồng trước khi đối chiếu.");
  const company = await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM chung.cong_ty WHERE id=${session.companyId} FOR UPDATE`;
    await checkSource(tx);
    const identity = await tx.cong_ty.findUniqueOrThrow({where:{id:session.companyId},
      select:{ten_cong_ty:true,ma_so_thue:true}});
    await reserveAiRequest(tx, session, requestId);
    return identity;
  });
  try {
    const { originals, scans } = await readComparisonPages(prints, scan, deadline, true, input.progress);
    input.progress?.({ stage: "match", prints: originals.length, scans: scans.length });
    const report = comparePages(originals, scans, contractId, versionId, false);
    const result = await compareRegions(report, originals, scans, async (group, step) => {
      const body = await comparisonBody(connection.model, connection.instructions, group);
      if (Date.now() >= deadline) throw new ContractCompareError("Quá thời gian đọc bộ PDF để đối chiếu.");
      const response = await callAiProvider({ session, requestId, step, job, connection, body, checkSource, deadline });
      if (response.status !== "completed" || Date.now() >= deadline)
        throw new ContractCompareError("AI chưa hoàn thành đối chiếu đúng hạn. Vui lòng thử lại.");
      return modelText(response);
    }, input.progress,company);
    if ((await readAiConnection(session.companyId, job)).stamp !== connection.stamp)
      throw new ContractCompareError("Cấu hình AI đã thay đổi. Hãy đối chiếu lại.");
    await checkSource(db);
    return { ...result, method: report.blocked ? "structure" : "ai" };
  } finally {
    await db.nhat_ky_hoat_dong.create({ data: auditData(session, requestId, "AI_DONE", { job }) });
  }
}
