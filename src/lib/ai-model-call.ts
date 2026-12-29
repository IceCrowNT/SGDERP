import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "./db";
import type { SessionUser } from "./auth";
import { currentAccountActor } from "./rbac-server";
import { canUseAiChat } from "./ai-pilot";
import { AI_LIMITS } from "./ai-config";
import { readAiConnection } from "./ai-connection";
import { AiPricesSchema, aiMonth, aiMonthBounds, type ManagedAiJob } from "./validations/ai-governance";
import { aiCost } from "./ai-cost";
import { aiProviderError } from "./ai-chat-feedback";

export class AiError extends Error {
  constructor(message: string, readonly code = "AI_REQUEST_ERROR") { super(message); }
}

export function auditData(session: SessionUser, requestId: string, action: string, data: Prisma.InputJsonObject = {}) {
  return {
    company_id: session.companyId, account_id: session.userId, ten_dang_nhap: session.username,
    ho_ten: session.fullName, phan_he: "AI", hanh_dong: action, doi_tuong_id: `ai:${requestId}`,
    mo_ta: "Trợ lý AI: metadata vận hành", du_lieu_moi: data,
  };
}

const responseSchema = z.object({
  id: z.string().optional(), status: z.string(),
  incomplete_details: z.object({ reason: z.string() }).nullable().optional(),
  output: z.array(z.object({ type: z.string() }).passthrough()),
  usage: z.object({ input_tokens: z.number().int().min(0).max(2147483647), output_tokens: z.number().int().min(0).max(2147483647),
    input_tokens_details: z.object({ cached_tokens: z.number().int().nonnegative().optional() }).optional() })
    .refine(v => (v.input_tokens_details?.cached_tokens ?? 0) <= v.input_tokens).nullable().optional(),
});
export function modelText(result: z.infer<typeof responseSchema>) {
  return result.output.filter(item => item.type === "message").flatMap(item => {
    const content = z.array(z.object({ type: z.string(), text: z.string().optional(), refusal: z.string().optional() })).safeParse(item.content);
    return content.success ? content.data.map(c => c.type === "output_text" ? c.text ?? "" : c.refusal ?? "") : [];
  }).join("\n");
}
// Kiểm tra và ghi nhận trong transaction đã khóa công ty để chat và các màn hình nghiệp vụ dùng chung hạn mức lượt.
export async function reserveAiRequest(tx: Prisma.TransactionClient, session: SessionUser, requestId: string) {
  const where = { company_id: session.companyId, account_id: session.userId, phan_he: "AI" };
  if (await tx.nhat_ky_hoat_dong.count({ where: { ...where, doi_tuong_id: `ai:${requestId}`, hanh_dong: "AI_REQUEST" } }))
    throw new AiError("Yêu cầu này đã được nhận. Không tự gọi lại để tránh tính phí lặp; nếu chưa có phản hồi, hãy gửi yêu cầu mới.");
  const now = Date.now();
  const recent = await tx.nhat_ky_hoat_dong.findMany({ where: { ...where, created_at: { gte: new Date(now - Math.max(AI_LIMITS.request.shortWindowMs, AI_LIMITS.request.leaseMs)) }, hanh_dong: { in: ["AI_REQUEST", "AI_DONE"] } }, select: { hanh_dong: true, doi_tuong_id: true, created_at: true } });
  const starts = recent.filter(r => r.hanh_dong === "AI_REQUEST");
  if (starts.filter(r => r.created_at.getTime() > now - AI_LIMITS.request.shortWindowMs).length >= AI_LIMITS.request.shortWindowRequests)
    throw new AiError(`Bạn đã gửi đủ ${AI_LIMITS.request.shortWindowRequests} yêu cầu trong ${AI_LIMITS.request.shortWindowMs / 60000} phút gần nhất. Hãy chờ một lúc rồi gửi tiếp.`);
  if (starts.some(r => r.created_at.getTime() > now - AI_LIMITS.request.leaseMs && !recent.some(end => end.hanh_dong === "AI_DONE" && end.doi_tuong_id === r.doi_tuong_id)))
    throw new AiError("Một yêu cầu AI đang xử lý. Hãy chờ hoàn tất trước khi gửi tiếp.");
  await tx.nhat_ky_hoat_dong.create({ data: auditData(session, requestId, "AI_REQUEST") });
}

async function startCall(session: SessionUser, requestId: string, step: number, job: ManagedAiJob, connection: Awaited<ReturnType<typeof readAiConnection>>, checkSource?: (tx: Prisma.TransactionClient) => Promise<void>) {
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM chung.cong_ty WHERE id = ${session.companyId} FOR UPDATE`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(260126, ${session.companyId}::int)`;
    const current = await currentAccountActor(tx, session);
    if (!canUseAiChat({ ...session, permissions: current.permissions })) throw new AiError("Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.");
    if (checkSource) await checkSource(tx);
    const live = await readAiConnection(session.companyId, job, tx);
    if (live.stamp !== connection.stamp) throw new AiError("Cài đặt AI đã thay đổi. Hãy gửi lại yêu cầu để dùng cấu hình mới.");
    if (!live.connectionId || !live.keyVersion) throw new AiError("Lưu kết nối từ máy chủ vào Quản trị AI trước khi sử dụng sổ usage.");
    const account = await tx.tai_khoan.findUniqueOrThrow({ where: { id: session.userId }, select: { han_muc_ai_thang: true } });
    // Hạn mức chỉ tính chi phí đã đối soát. Đơn giá model dùng để ước tính trong báo cáo.
    const period = { company_id: session.companyId, created_at: aiMonthBounds(aiMonth()), trang_thai: "DOI_SOAT" };
    const [user, source] = await Promise.all([
      account.han_muc_ai_thang && tx.nhat_ky_goi_ai.aggregate({ where: { ...period, account_id: session.userId }, _sum: { chi_phi_uoc_tinh: true } }),
      live.limit && tx.nhat_ky_goi_ai.aggregate({ where: { ...period, ket_noi_ai_id: live.connectionId }, _sum: { chi_phi_uoc_tinh: true } }),
    ]);
    if (account.han_muc_ai_thang?.lte(user?._sum.chi_phi_uoc_tinh ?? 0)) throw new AiError("Hạn mức AI tháng này của bạn đã hết. Vui lòng liên hệ quản trị viên để được điều chỉnh.");
    if (live.limit?.lte(source?._sum.chi_phi_uoc_tinh ?? 0)) throw new AiError("Ngân sách tháng của kết nối AI đã hết. Vui lòng liên hệ quản trị viên.");
    const row = await tx.nhat_ky_goi_ai.create({ data: { company_id: session.companyId, account_id: session.userId, ket_noi_ai_id: live.connectionId,
      ma_yeu_cau: requestId, buoc: step, ma_tac_vu: job, model: live.model, phien_ban_khoa: live.keyVersion, cau_hinh_gia: live.prices ?? Prisma.DbNull } });
    await tx.nhat_ky_hoat_dong.create({ data: auditData(session, requestId, "AI_API_START", { step, model: live.model, job, connectionId: live.connectionId, keyVersion: live.keyVersion, callId: row.id }) });
    return row.id;
  });
}
async function settleCall(session: SessionUser, id: number, usage: z.infer<typeof responseSchema>["usage"], status: "HOAN_TAT" | "CHUA_RO" | "LOI", responseId?: string, httpStatus?: number) {
  // Vẫn ghi chi phí nếu quyền người dùng thay đổi trong khi đang chờ nhà cung cấp.
  await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM chung.cong_ty WHERE id = ${session.companyId} FOR UPDATE`;
    const row = await tx.nhat_ky_goi_ai.findFirstOrThrow({ where: { id, company_id: session.companyId, account_id: session.userId } });
    if (row.trang_thai !== "DANG_GOI") return;
    const prices = AiPricesSchema.safeParse(row.cau_hinh_gia).data, cached = usage?.input_tokens_details?.cached_tokens ?? 0;
    const estimate = prices && usage ? aiCost(prices, usage.input_tokens, cached, usage.output_tokens) : null;
    await tx.nhat_ky_goi_ai.update({ where: { id }, data: {
      trang_thai: usage ? estimate !== null ? "HOAN_TAT" : "CHUA_GIA" : status === "HOAN_TAT" ? "CHUA_RO" : status, hoan_tat_at: new Date(), http_status: httpStatus,
      ma_phan_hoi: responseId && /^[A-Za-z0-9_-]{1,200}$/.test(responseId) ? responseId : null,
      ...(usage ? { token_dau_vao: usage.input_tokens, token_cache: cached, token_dau_ra: usage.output_tokens,
        chi_phi_uoc_tinh: estimate, du_phong: estimate !== null ? 0 : null } : {}),
    } });
  });
}

export async function callAiProvider(options: {
  session: SessionUser;
  requestId: string;
  step: number;
  job: ManagedAiJob;
  connection: Awaited<ReturnType<typeof readAiConnection>>;
  body: string;
  deadline?: number;
  checkSource?: (tx: Prisma.TransactionClient) => Promise<void>;
}) {
  const { session, requestId, step, job, connection, body } = options;
  const model = connection.model;
  let pendingCall: number | null = await startCall(session, requestId, step, job, connection, options.checkSource);
  try {
    let response: Response | undefined, responseBody: unknown;
    const callStarted = Date.now();
    const timeoutMs = Math.max(1, Math.min(AI_LIMITS.request.responseTimeoutMs, (options.deadline ?? Infinity) - callStarted));
    const signal = AbortSignal.timeout(timeoutMs);
    try {
      response = await fetch("https://api.openai.com/v1/responses", {
        method: "POST", headers: { Authorization: `Bearer ${connection.apiKey}`, "Content-Type": "application/json" },
        cache: "no-store", redirect: "error", signal,
        body,
      });
      // Hạn chờ áp dụng cả lúc đọc phần thân phản hồi.
      if (response.ok) responseBody = await response.json();
    } catch (error) {
      const reason = signal.aborted || (error instanceof Error && error.name === "TimeoutError") ? "timeout"
        : error instanceof SyntaxError ? "invalid_json" : "network";
      await db.nhat_ky_hoat_dong.create({ data: auditData(session, requestId, "AI_API_ERROR", {
        step, model, status: "unknown", reason, elapsedMs: Date.now() - callStarted, timeoutMs, ...(response ? { httpStatus: response.status } : {}),
      }) });
      throw new AiError(reason === "timeout"
        ? "AI chưa trả lời xong trong thời gian chờ. Bạn có thể gửi lại hoặc chia yêu cầu thành từng phần. Lượt trước có thể đã phát sinh phí."
        : reason === "invalid_json" ? "Dịch vụ AI trả về dữ liệu không đọc được. Bạn có thể thử lại; lượt trước có thể đã phát sinh phí."
        : "Không nhận được phản hồi đầy đủ từ AI do lỗi kết nối. Bạn có thể thử lại; lượt trước có thể đã phát sinh phí.",
        reason === "invalid_json" ? undefined : "AI_UNAVAILABLE");
    }
    if (!response.ok) {
      // Nhà cung cấp có thể chỉ trả mã HTTP.
      const providerError = await response.json().catch(() => null);
      await settleCall(session, pendingCall, null, "LOI", undefined, response.status); pendingCall = null;
      // Chỉ lưu mã tra soát và mã lỗi kỹ thuật, tránh ghi nội dung chứng từ hoặc thông báo gốc.
      const providerRequestId = response.headers.get("x-request-id");
      const providerCode = providerError?.error?.code;
      await db.nhat_ky_hoat_dong.create({ data: auditData(session, requestId, "AI_API_ERROR", {
        step, model, httpStatus: response.status, status: "unknown",
        ...(providerRequestId && /^req_[a-zA-Z0-9_-]{1,100}$/.test(providerRequestId) && { providerRequestId }),
        ...(typeof providerCode === "string" && ["invalid_image", "invalid_base64_image", "invalid_image_format", "image_parse_error",
          "image_too_large", "missing_required_parameter", "invalid_value", "invalid_request_error",
          "unsupported_parameter", "context_length_exceeded"].includes(providerCode) && { providerCode }),
      }) });
      throw new AiError(aiProviderError(response.status, providerError),
        [408, 500, 502, 503, 504].includes(response.status) ? "AI_UNAVAILABLE" : undefined);
    }
    const raw = responseSchema.safeParse(responseBody);
    if (!raw.success) throw new AiError("Phản hồi AI không hợp lệ; chưa xác nhận được kết quả cuối cùng.");
    const result = raw.data;
    await settleCall(session, pendingCall, result.usage, "HOAN_TAT", result.id, response.status); pendingCall = null;
    await db.nhat_ky_hoat_dong.create({ data: auditData(session, requestId, "AI_API_USAGE", {
      step, model, responseId: result.id ?? null, status: result.status,
      inputTokens: result.usage?.input_tokens ?? null, outputTokens: result.usage?.output_tokens ?? null,
      cachedInputTokens: result.usage?.input_tokens_details?.cached_tokens ?? null,
    }) });
    return result;
  } catch (error) {
    if (pendingCall !== null) await settleCall(session, pendingCall, null, "CHUA_RO").catch(() => undefined);
    throw error;
  }
}
