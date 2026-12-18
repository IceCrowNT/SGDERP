"use server";

import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { getSession, type SessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { parseAttachment } from "@/lib/shared/document-parser";
import { runDocumentWorker } from "@/lib/shared/document-runtime";
import { AI_LIMITS } from "@/lib/ai-config";
import { readAiConnection } from "@/lib/ai-connection";
import { AiError, auditData, callAiProvider, modelText, reserveAiRequest } from "@/lib/ai-model-call";
import { AiConnectionError } from "@/lib/validations/ai-settings";
import { contractAiGuides } from "@/lib/validations/ai-governance";
import {
  applyContractClauses, contractClauseBody, prepareContractClauses, type ContractClauseReport,
} from "@/lib/contract-ai-clauses";
import {
  applyContractHeader, contractHeaderBody, prepareContractHeader,
} from "@/lib/contract-ai-header";
import {
  applyContractReview, extractContractText,
  type ContractReading,
} from "@/lib/contract-ai-extract";
import {
  assertContractOfficeClosed, checkContractTemplate, contractCreator, ContractFileError, contractWordType,
  editableContract, newContractSource, readContractBytes, validateNewContractFile,
} from "@/lib/contract-files";

const id = z.number().int().positive().max(2147483647);
const readInput = z.object({
  id, revision: id, fileId: id,
  // Trên hồ sơ đã lưu, chỉ nút rà soát mới phát sinh thêm lượt gọi có phí.
  aiRequestId: z.string().uuid().optional(),
}).strict();

type Review = { reading: ContractReading; reviewed: boolean; notice?: string; clauses?: Promise<ClauseResult> };
type ReadResult = Review & { success: true; aiAvailable: boolean } |
  { success: false; error: string };
type ClauseResult = { success: true; report: ContractClauseReport } | { success: false; error: string };
type NewReadResult = Review & { success: true; sha256: string } |
  { success: false; error: string };

async function contractText(bytes: Buffer, pdf: boolean) {
  if (pdf) return (await runDocumentWorker("extract_pdf_text", {}, [{ bytes }])).textPages ?? [];
  const { data } = await parseAttachment(bytes, "hop-dong.docx");
  return data.kind === "docx" ? data.paragraphs : [];
}

const companyInfo = (companyId: number) => db.cong_ty.findUniqueOrThrow({
  where: { id: companyId }, select: { ten_cong_ty: true, ma_so_thue: true },
});
const extractSettings = (companyId: number) => db.cau_hinh_tac_vu_ai.findUnique({
  where: { company_id_ma_tac_vu: { company_id: companyId, ma_tac_vu: "CONTRACT_EXTRACT" } },
  select: { huong_dan: true, ket_noi: { select: { dang_su_dung: true } } },
});

type CheckSource = (tx: Prisma.TransactionClient) => Promise<void>;

// Một lần chọn tệp là một yêu cầu của người lập. Mỗi lần gọi nhà cung cấp
// có một bước tính phí riêng, kiểm tra lại kết nối, hạn mức và quyền đọc.
async function beginReading(session: SessionUser, requestId: string, checkSource: CheckSource) {
  const { companyId } = session;
  const job = "CONTRACT_EXTRACT" as const;
  const connection = await readAiConnection(companyId, job);
  await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM chung.cong_ty WHERE id=${companyId} FOR UPDATE`;
    await checkSource(tx);
    await reserveAiRequest(tx, session, requestId);
  });
  return { session, requestId, job, connection, checkSource };
}
type ReadingRun = Awaited<ReturnType<typeof beginReading>>;

async function finishReading({ session, requestId, job }: ReadingRun, mode: "first" | "review") {
  await db.nhat_ky_hoat_dong.create({ data: auditData(session, requestId, "AI_DONE", { job, mode }) }).catch(() => undefined);
}

async function ask<T>(run: ReadingRun, step: 1 | 2, body: string, verify: (data: unknown) => T) {
  if (Buffer.byteLength(body) > AI_LIMITS.request.contextBytes) throw new AiError("Nội dung vượt giới hạn của lượt đọc AI.");
  const response = await callAiProvider({ ...run, step, body });
  if (response.status !== "completed") throw new AiError("AI chưa hoàn tất. Giữ nguyên thông tin đang nhập.");
  if ((await readAiConnection(run.session.companyId, run.job)).stamp !== run.connection.stamp)
    throw new AiError("Cấu hình AI đã thay đổi. Hãy đọc lại theo cấu hình mới.");
  await run.checkSource(db);
  try {
    return verify(JSON.parse(modelText(response)));
  } catch {
    throw new AiError("Chưa kiểm chứng được kết quả AI. Giữ nguyên thông tin đang nhập.");
  }
}

async function readClauses(run: ReadingRun, fragments: string[], format: "pdf" | "docx", mode: "first" | "review"): Promise<ClauseResult> {
  try {
    const { model, instructions, conflict } = run.connection;
    if (conflict) return { success: false, error: "Cần quản trị viên chọn cấu hình chung cho Trợ lý Hợp đồng trước khi rà soát điều khoản." };
    // Tạo dữ liệu riêng từ cùng nguồn, không nối hội thoại hoặc đưa tên/MST và
    // kết quả nhận diện của lần gọi đầu vào yêu cầu rà soát điều khoản.
    const plan = prepareContractClauses(fragments, format, instructions);
    const report = await ask(run, 2, contractClauseBody(model, plan), data => applyContractClauses(plan, data));
    return { success: true, report };
  } catch (err) {
    return { success: false, error: err instanceof AiError || err instanceof AiConnectionError || err instanceof ContractFileError
      ? err.message : "Chưa rà soát được điều khoản. Bạn vẫn có thể đối chiếu văn bản và nhập tay." };
  } finally {
    await finishReading(run, mode);
  }
}

type Company = Awaited<ReturnType<typeof companyInfo>>;

function localReading(fragments: string[], format: "pdf" | "docx", company: Company, instructions?: string | null) {
  const guides = contractAiGuides("CONTRACT_EXTRACT", instructions);
  return applyContractReview(extractContractText(fragments, format, company), guides, { review: [], useCandidate: false });
}

// Hai phiên cùng đọc nguồn ban đầu. Phiên 2 tiếp tục khi phiên 1 không có
// kết quả, nhưng phải dừng nếu tệp, quyền hoặc cấu hình không còn hợp lệ.
async function readWithAI(run: ReadingRun, fragments: string[], format: "pdf" | "docx",
  company: Company, mode: "first" | "review"): Promise<Review> {
  let reading: ContractReading = { fields: {}, warnings: [] };
  let notice: string | undefined;
  try {
    const { model, guides } = run.connection;
    const plan = prepareContractHeader(fragments, format, company);
    reading = await ask(run, 1, contractHeaderBody(model, plan, guides),
      data => applyContractHeader(plan, guides, data));
  } catch (err) {
    try {
      if (err instanceof ContractFileError || err instanceof AiConnectionError) throw err;
      await run.checkSource(db);
      if ((await readAiConnection(run.session.companyId, run.job)).stamp !== run.connection.stamp)
        throw new AiError("Cấu hình AI đã thay đổi. Hãy đọc lại theo cấu hình mới.");
      notice = err instanceof AiError ? err.message : "Chưa đọc được thông tin chung. Bạn có thể nhập tay.";
    } catch (cause) {
      await finishReading(run, mode);
      throw cause;
    }
  }
  // React chuyển thông tin chung về trước, không phải lưu tạm hoặc tải tệp lần hai.
  return { reading, reviewed: !notice, notice, clauses: readClauses(run, fragments, format, mode) };
}

export async function readNewContractDraft(form: FormData): Promise<NewReadResult> {
  const session = await getSession();
  if (!session?.contractActions?.includes("CREATE"))
    return { success: false, error: "Bạn cần quyền Lập hợp đồng." };
  try {
    const { name, bytes, sha256, template, aiRequestId } = await newContractSource(session, form, "read");
    const checkSource: CheckSource = async tx => {
      const actor = await contractCreator(tx, session);
      if (template) await checkContractTemplate(tx, actor, template, sha256);
    };
    const { pdf } = await validateNewContractFile(name, bytes);
    // Tệp hợp lệ nhưng thiếu lớp chữ vẫn có thể lưu kèm thông tin tự nhập.
    const fragments = await contractText(bytes, pdf).catch(() => null);
    if (!fragments?.some(text => text.trim())) {
      await checkSource(db);
      return { success: true, sha256, reviewed: false, reading: { fields: {}, warnings: [] },
        notice: "Không đọc được lớp chữ trong tệp. Hãy nhập thông tin bằng tay hoặc chọn bản khác." };
    }
    const format = pdf ? "pdf" : "docx";
    const company = await companyInfo(session.companyId);
    if (!aiRequestId) throw new ContractFileError("Thiếu mã yêu cầu đọc tệp.");
    let run: ReadingRun;
    try {
      run = await beginReading(session, aiRequestId, checkSource);
    } catch (err) {
      if (!(err instanceof AiError || err instanceof AiConnectionError)) throw err;
      const routing = await extractSettings(session.companyId);
      await checkSource(db);
      return { success: true, sha256, reviewed: false, notice: err.message,
        reading: localReading(fragments, format, company, routing?.huong_dan) };
    }
    return { success: true, sha256, ...await readWithAI(run, fragments, format, company, "first") };
  } catch (err) {
    return { success: false, error: err instanceof ContractFileError || err instanceof AiError || err instanceof AiConnectionError
      ? err.message : "Không thể mở tệp. Hãy kiểm tra quyền lập hợp đồng và quyền đọc tài liệu." };
  }
}

export async function readContractDraft(input: unknown): Promise<ReadResult> {
  const session = await getSession();
  if (!session?.contractActions?.includes("CREATE"))
    return { success: false, error: "Chỉ người lập còn quyền sửa nháp mới được đọc tệp để điền thông tin." };
  const parsed = readInput.safeParse(input);
  if (!parsed.success) return { success: false, error: "Hãy mở lại đúng bản nháp hợp đồng." };

  const { id, revision, fileId, aiRequestId } = parsed.data;
  const companyId = session.companyId;
  const checkSource: CheckSource = async tx => {
    const { row } = await editableContract(tx, session, id);
    if (row.phien_ban_ghi !== revision || row.tep_lam_viec_id !== fileId)
      throw new ContractFileError("Tệp hoặc hồ sơ đã thay đổi. Mở lại bản nháp trước khi đọc.");
    await assertContractOfficeClosed(id, fileId);
  };
  try {
    await checkSource(db);
    const [company, file, routing] = await Promise.all([
      companyInfo(companyId),
      db.tep_hop_dong.findFirstOrThrow({
        where: { id: fileId, company_id: companyId, hop_dong_id: id,
          loai_tep: { in: ["NGUON", "LAM_VIEC"] }, loai_mime: { in: [contractWordType, "application/pdf"] } },
        select: { khoa_luu_tru: true, kich_thuoc: true, sha256: true, loai_mime: true },
      }),
      extractSettings(companyId),
    ]);
    const pdf = file.loai_mime === "application/pdf";
    const fragments = await contractText(await readContractBytes(file), pdf);
    if (!fragments.some(text => text.trim()))
      return { success: false, error: "Không tìm thấy lớp chữ. Nhập tay hoặc tải bản có văn bản đọc được." };

    const format = pdf ? "pdf" : "docx";
    const aiAvailable = Boolean(routing?.ket_noi?.dang_su_dung);
    if (!aiRequestId) {
      const reading = localReading(fragments, format, company, routing?.huong_dan);
      await checkSource(db);
      return { success: true, reading, aiAvailable, reviewed: false };
    }
    const run = await beginReading(session, aiRequestId, checkSource);
    return { success: true, aiAvailable, ...await readWithAI(run, fragments, format, company, "review") };
  } catch (e) {
    return { success: false, error: e instanceof AiError || e instanceof AiConnectionError || e instanceof ContractFileError
      ? e.message : "Chưa đọc được tệp. Kiểm tra quyền sửa và nội dung tệp hoặc tiếp tục nhập tay." };
  }
}
