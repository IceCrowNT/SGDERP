"use server";

import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { todayVietnam } from "@/lib/shared/date";
import { getSession, hasPermission, type SessionUser } from "@/lib/auth";
import { currentAccountActor } from "@/lib/rbac-server";
import { paymentSopScope, availablePaymentProposals, pendingPaymentReview, readablePaymentRequest, submittedPaymentScope } from "@/lib/payment-request-access";
import { supplierBanks } from "@/lib/accounting-supplier";
import { notifyPaymentStage } from "@/lib/payment-request-notification";
import { storePaymentFile, unlinkPaymentFile } from "@/lib/payment-request-storage";
import { validateUploadedFile } from "@/lib/shared/file-upload";
import type { PaymentChatSource } from "@/lib/ai-payment";
import { loadPaymentCard, copyPaymentEvidence, cleanupPaymentEvidence, PaymentCardError } from "@/lib/ai-payment-confirmation";
import { AttachmentError } from "@/lib/shared/attachment";
import { AiError } from "@/lib/ai-model-call";
import {
  transferMinimum, transferRequiredMessage, paymentDueDate, paymentPrioritySchema, editablePayment, submissionIssue, approvalSteps, paymentId, paymentRequestInputSchema, type PaymentMethod, type PaymentRequestDetail,
  type PaymentRequestFormContext, type PaymentRequestResult, type PaymentRequestSummary,
  type PaymentSopOption,
} from "@/lib/payment-request";

type Client = Prisma.TransactionClient;
class RequestError extends Error {}
const basePath = "/accounting/requests";
const unavailable = "Không tìm thấy hồ sơ của bạn.";
const changed = "Hồ sơ đã được cập nhật. Tải lại trước khi tiếp tục.";
const signedOut = "Vui lòng đăng nhập lại để tiếp tục.";
const createDenied = "Bạn chưa được cấp quyền tạo ĐNTT.";

const sopSelect = {
  id: true, ma: true, ten: true, phien_ban: true, chung_tu_can_nop: true, luu_y: true,
} satisfies Prisma.sop_ke_toanSelect;
function sopOption(row: Prisma.sop_ke_toanGetPayload<{select: typeof sopSelect}>): PaymentSopOption {
  return {
    id: row.id, code: row.ma, name: row.ten, version: row.phien_ban, notes: row.luu_y,
    documents: Array.isArray(row.chung_tu_can_nop) ? row.chung_tu_can_nop.filter((v): v is string => typeof v === "string") : [],
  };
}

const summarySelect = {
  id: true, ma: true, trang_thai: true, noi_dung: true, ten_ben_thu_huong: true, ten_nguoi_lap: true,
  do_uu_tien: true, han_thanh_toan: true, so_tien_de_nghi: true, created_at: true, updated_at: true, danh_sach_dong: { select: { so_tien_ke_khai: true } },
} satisfies Prisma.de_nghi_ke_toanSelect;
function summary(row: Prisma.de_nghi_ke_toanGetPayload<{select: typeof summarySelect}>): PaymentRequestSummary {
  return {
    priority: paymentPrioritySchema.parse(row.do_uu_tien),
    dueDate: row.trang_thai === "DA_DUYET" ? row.han_thanh_toan?.toISOString().slice(0, 10) ?? "" : "",
    id: row.id, code: row.ma, status: row.trang_thai as PaymentRequestSummary["status"],
    description: row.noi_dung, beneficiary: row.ten_ben_thu_huong ?? "", authorName: row.ten_nguoi_lap,
    total: row.so_tien_de_nghi?.toNumber() ?? row.danh_sach_dong.reduce((sum, line) => sum + line.so_tien_ke_khai.toNumber(), 0),
    createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString(),
  };
}

async function list(where: Prisma.de_nghi_ke_toanWhereInput) {
  const rows = await db.de_nghi_ke_toan.findMany({
    where: { AND: [where, paymentSopScope] }, select: summarySelect,
    orderBy: [{ updated_at: "desc" }, { id: "desc" }],
  });
  return rows.map(summary);
}

export async function listMyPaymentRequests(): Promise<PaymentRequestSummary[]> {
  const session = await getSession();
  if (!session) return [];
  return list({ company_id: session.companyId, tai_khoan_lap_id: session.userId });
}

export async function listReceivedPaymentRequests(): Promise<PaymentRequestSummary[]> {
  const session = await getSession();
  if (!session) return [];
  return list({ company_id: session.companyId, OR: [pendingPaymentReview(session),
    ...(hasPermission(session,"ACCOUNTING_REQUEST") ? [{trang_thai:"CHO_KIEM_TRA"}] : [])] });
}

export async function listSubmittedPaymentRequests(): Promise<PaymentRequestSummary[]> {
  const session = await getSession();
  if (!session || !hasPermission(session, "PAYMENT_VIEW_ALL")) return [];
  return list({ company_id: session.companyId, ...submittedPaymentScope });
}

export async function getPaymentRequestFormContext(requestId?: number): Promise<PaymentRequestFormContext> {
  const session = await getSession();
  if (!session) throw new RequestError(signedOut);
  // Người lập vẫn có thể hoàn thiện hồ sơ của mình sau khi bị thu hồi quyền tạo mới.
  if (!hasPermission(session, "PAYMENT_CREATE", "MANAGE")) {
    if (!paymentId.safeParse(requestId).success) throw new RequestError(createDenied);
    const owned = await db.de_nghi_ke_toan.findFirst({
      where: { id: requestId, company_id: session.companyId, tai_khoan_lap_id: session.userId,
        trang_thai: { in: ["NHAP", "BO_SUNG"] }, AND: [paymentSopScope] },
      select: { id: true },
    });
    if (!owned) throw new RequestError(unavailable);
  }
  const sops = await db.sop_ke_toan.findMany({
    where: { company_id: session.companyId, loai_nghiep_vu: "THANH_TOAN", trang_thai: "DA_PHAT_HANH" },
    select: sopSelect, orderBy: { ma: "asc" },
  });
  return {
    authorName: session.fullName, departmentName: session.departmentName ?? "", sops: sops.map(sopOption),
    suppliers: (await db.nha_cung_cap.findMany({where:{company_id:session.companyId, dang_su_dung:true},
      select:{id:true, ten:true, ma_so_thue:true, so_tk_1:true, ngan_hang_1:true, so_tk_2:true, ngan_hang_2:true, so_tk_3:true, ngan_hang_3:true},
      orderBy:[{ten:"asc"},{id:"asc"}],
    })).map(r=>({id:r.id, name:r.ten, taxCode:r.ma_so_thue ?? "", banks:supplierBanks(r).filter(p=>p.account)})),
    proposals: await db.ho_so_quy_trinh.findMany({where: availablePaymentProposals(session),
      select: {id:true, ma:true, tieu_de:true}, orderBy:{created_at:"desc"}}),
  };
}

export async function getPaymentRequest(id: number): Promise<PaymentRequestDetail | null> {
  const session = await getSession();
  if (!session || !paymentId.safeParse(id).success) return null;
  const row = await db.de_nghi_ke_toan.findFirst({
    where: { id, ...readablePaymentRequest(session) },
    include: {
      sop: { select: sopSelect }, phieu_de_xuat: { select: {id:true,ma:true,tieu_de:true} },
      lich_su_duyet: {orderBy: {id:"asc"}},
      danh_sach_dong: { orderBy: { thu_tu: "asc" } },
      danh_sach_tep: {
        select: { id: true, ten_tep_goc: true, kich_thuoc: true, loai_mime: true },
        orderBy: { id: "asc" },
      },
    },
  });
  if (!row) return null;
  return {
    ...summary(row), supplierId: row.nha_cung_cap_id, proposal: row.phieu_de_xuat,
    canReview: Boolean(await db.de_nghi_ke_toan.findFirst({where:{id,...pendingPaymentReview(session)},select:{id:true}})),
    decisions: row.lich_su_duyet.map(d=>({step:d.buoc, decision:d.quyet_dinh, name:d.ho_ten, employeeId:d.nhan_su_id, at:d.created_at.toISOString(), round:d.lan_trinh, reason:d.ly_do})),
    version: row.phien_ban_ghi, sop: row.sop ? sopOption(row.sop) : null,
    isOwner: row.tai_khoan_lap_id === session.userId, companyName: row.ten_cong_ty,
    departmentName: row.ten_phong_ban ?? "", requestedDate: row.ngay_de_nghi.toISOString().slice(0, 10),
    project: row.du_an ?? "",
    method: (row.phuong_thuc_de_nghi ?? "") as PaymentMethod,
    bankAccount: row.so_tk_thu_huong ?? "", bankName: row.ngan_hang_thu_huong ?? "",
    submittedAt: row.gui_luc?.toISOString() ?? null, submissionCount: row.lan_trinh,
    lines: row.danh_sach_dong.map(line => ({
      quantity:line.so_luong ?? "", unitPrice:line.don_gia ?? "", description: line.noi_dung, documentNumber: line.so_chung_tu ?? "",
      documentDate: line.ngay_chung_tu?.toISOString().slice(0, 10) ?? "", amount: line.so_tien_ke_khai.toNumber(),
    })),
    files: row.danh_sach_tep.map(file => ({
      id: file.id, name: file.ten_tep_goc, size: file.kich_thuoc, mime: file.loai_mime,
    })),
  };
}

const stateSelect = {
  id: true, ma: true, sop_id: true, trang_thai: true, phien_ban_ghi: true,
} satisfies Prisma.de_nghi_ke_toanSelect;
type RequestState = Prisma.de_nghi_ke_toanGetPayload<{select: typeof stateSelect}>;

async function lockOwned(tx: Client, session: SessionUser, id: number) {
  await tx.$queryRaw`SELECT id FROM ke_toan.de_nghi_ke_toan
    WHERE id = ${id} AND company_id = ${session.companyId} AND tai_khoan_lap_id = ${session.userId} FOR UPDATE`;
  const record = await tx.de_nghi_ke_toan.findFirst({ where: {
    id, company_id: session.companyId, tai_khoan_lap_id: session.userId, AND: [paymentSopScope],
  }, select: stateSelect });
  if (!record) throw new RequestError(unavailable);
  return record;
}

function assertDraft(record: RequestState, version: number) {
  if (!editablePayment(record.trang_thai)) throw new RequestError("Hồ sơ đã gửi kế toán.");
  if (record.phien_ban_ghi !== version) throw new RequestError(changed);
}

function assertSavedDraftCard(card: Awaited<ReturnType<typeof loadPaymentCard>>, id: number) {
  if (card.data.mode !== "draft" || card.result?.id !== id)
    throw new RequestError("Phiếu không khớp với bản nháp đã lưu từ thẻ này.");
}

async function audit(tx: Client, s: SessionUser, record: RequestState, action: string, message: string) {
  await tx.nhat_ky_hoat_dong.create({ data: {
    company_id: s.companyId, account_id: s.userId, ten_dang_nhap: s.username, ho_ten: s.fullName,
    phan_he: "ACCOUNTING_REQUEST", hanh_dong: action, doi_tuong_id: String(record.id),
    ten_doi_tuong: record.ma, mo_ta: message,
  } });
}

function filledFields(error: z.ZodError): PaymentRequestResult {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) (fieldErrors[issue.path.join(".")] ??= []).push(issue.message);
  return { success: false, message: error.issues[0]?.message ?? "Kiểm tra thông tin đề nghị.", fieldErrors };
}

function fail(error: unknown): PaymentRequestResult {
  return { success: false, message: error instanceof RequestError || error instanceof PaymentCardError || error instanceof AttachmentError || error instanceof AiError
    ? error.message : "Chưa lưu được thay đổi. Vui lòng tải lại hồ sơ và thử lại." };
}

function saved(record: Pick<RequestState, "id" | "phien_ban_ghi">): PaymentRequestResult {
  revalidatePath(basePath);
  revalidatePath(basePath + "/" + record.id);
  return { success: true, id: record.id, version: record.phien_ban_ghi };
}

export async function savePaymentRequest(input: unknown, chat?: PaymentChatSource): Promise<PaymentRequestResult> {
  const s = await getSession();
  if (!s) return { success: false, message: signedOut };
  const parsed = paymentRequestInputSchema.safeParse(input);
  if (!parsed.success) return filledFields(parsed.error);
  const v = parsed.data;
  if (v.intent === "submit") return {success:false, message:"Mở bản xem trước để xác nhận và gửi đúng phiên bản đã rà soát."};
  const staged: string[] = [];
  try {
    const record = await db.$transaction(async tx => {
      const card = chat ? await loadPaymentCard(tx,s,chat,true) : undefined;
      if (card) {
        if (v.id) {
          assertSavedDraftCard(card, v.id);
        } else {
          if (card.data.mode !== "draft" || v.token !== chat!.requestId)
            throw new RequestError("Thẻ này không dùng để lưu bản nháp mới.");
          if (card.result?.id) return {id:card.result.id,phien_ban_ghi:1};
        }
      }
      const actor = await currentAccountActor(tx, s);
      if (!v.id && actor.permissions.PAYMENT_CREATE !== "MANAGE") throw new RequestError(createDenied);
      // Cùng người bấm tạo hai lần sẽ nhận lại đúng mã đề nghị đã cấp.
      if (!v.id) await tx.$queryRaw`SELECT id FROM chung.tai_khoan WHERE id = ${s.userId} AND company_id = ${s.companyId} FOR NO KEY UPDATE`;
      const owner = { company_id: s.companyId, tai_khoan_lap_id: s.userId };
      const fields = {
        nha_cung_cap_id: v.supplierId ?? null, phieu_de_xuat_id: v.proposalId ?? null, so_tien_de_nghi: v.amount ?? 0,
        sop_id: v.sopId ?? null, noi_dung: v.description, ten_ben_thu_huong: v.beneficiary || s.fullName,
        phuong_thuc_de_nghi: v.method || "TIEN_MAT", du_an: v.project || null,
        so_tk_thu_huong: v.method === "CHUYEN_KHOAN" ? v.bankAccount || null : null,
        ngan_hang_thu_huong: v.method === "CHUYEN_KHOAN" ? v.bankName || null : null,
        do_uu_tien: v.priority ?? (v.id ? undefined : "THONG_THUONG"),
      };
      const prior = v.id
        ? await lockOwned(tx, s, v.id)
        : await tx.de_nghi_ke_toan.findFirst({ where: { ...owner, ma_yeu_cau: v.token }, select: stateSelect });
      if (v.proposalId && !await tx.ho_so_quy_trinh.findFirst({where:{...availablePaymentProposals(s), AND:[{id:v.proposalId}]},select:{id:true}}))
        throw new RequestError("Quy trình chưa hoàn thiện hoặc nằm ngoài quyền xem.");
      if (prior && !v.id) {
        if (card) throw new RequestError("Mã xác nhận đã được dùng cho phiếu khác. Hãy mở một bản nháp mới.");
        if (prior.trang_thai !== "NHAP" || prior.phien_ban_ghi !== 1) throw new RequestError(changed);
        const previous = await tx.de_nghi_ke_toan.findFirst({
          where: { id: prior.id, ...owner, ...fields },
          select: { danh_sach_dong: { orderBy: { thu_tu: "asc" }, select: {
            so_luong:true, don_gia:true, noi_dung: true, so_chung_tu: true, ngay_chung_tu: true, so_tien_ke_khai: true,
          } } },
        });
        if (!previous || previous.danh_sach_dong.length !== v.lines.length || previous.danh_sach_dong.some((line, i) => {
          const other = v.lines[i];
          return (line.so_luong ?? "") !== (other.quantity ?? "") || (line.don_gia ?? "") !== (other.unitPrice ?? "") || line.noi_dung !== other.description || (line.so_chung_tu ?? "") !== other.documentNumber ||
            (line.ngay_chung_tu?.toISOString().slice(0, 10) ?? "") !== other.documentDate ||
            line.so_tien_ke_khai.toNumber() !== other.amount;
        })) throw new RequestError(changed);
        return prior;
      }
      if (prior) assertDraft(prior, v.version!);
      if (v.sopId != null && prior?.sop_id !== v.sopId && !await tx.sop_ke_toan.findFirst({
        where: { id: v.sopId, company_id: s.companyId, trang_thai: "DA_PHAT_HANH", loai_nghiep_vu: "THANH_TOAN" },
        select: { id: true },
      })) throw new RequestError("Chọn SOP thanh toán đã phát hành của công ty.");
      if (v.supplierId) {
        const supplier = await tx.nha_cung_cap.findFirst({where:{id:v.supplierId, company_id:s.companyId, dang_su_dung:true}});
        if (!supplier || supplier.ten !== v.beneficiary)
          throw new RequestError("Thông tin nhà cung cấp đã thay đổi. Hãy chọn lại từ danh mục.");
        if (v.method === "CHUYEN_KHOAN" && (v.bankAccount || v.bankName) &&
            !supplierBanks(supplier).some(p=>p.account === v.bankAccount && p.bank === v.bankName))
          throw new RequestError("Chọn đúng tài khoản và ngân hàng trong danh mục nhà cung cấp.");
      }
      const company = await tx.cong_ty.findUniqueOrThrow({ where: { id: s.companyId }, select: { ten_cong_ty: true } });
      const data = {
        ...fields,
        ten_nguoi_lap: s.fullName, ten_cong_ty: company.ten_cong_ty,
        department_id: actor.departmentId, ten_phong_ban: s.departmentName ?? null,
      };
      const result = prior
        ? await tx.de_nghi_ke_toan.update({ where: { id: prior.id }, data: { ...data, phien_ban_ghi: { increment: 1 } }, select: stateSelect })
        : await tx.de_nghi_ke_toan.create({ data: {
          ...data, ...owner, ma_yeu_cau: v.token,
          ngay_de_nghi: new Date(todayVietnam() + "T00:00:00Z"),
        }, select: stateSelect });
      if (prior) await tx.dong_chi_phi_de_nghi.deleteMany({ where: { de_nghi_id: result.id, company_id: s.companyId } });
      if (v.lines.length) await tx.dong_chi_phi_de_nghi.createMany({ data: v.lines.map((line, i) => ({
        company_id: s.companyId, de_nghi_id: result.id, thu_tu: i + 1, noi_dung: line.description,
        so_luong: line.quantity || null, don_gia: line.unitPrice || null, so_chung_tu: line.documentNumber || null, ngay_chung_tu: line.documentDate ? new Date(line.documentDate) : null,
        so_tien_ke_khai: line.amount,
      })) });
      if (!v.id && card?.data.mode === "draft" && chat) {
        await copyPaymentEvidence(tx,s,chat.conversationId,card.data.fileIds,result.id,staged);
        await card.record(result.id,"Đã lưu nháp " + result.ma + ".");
      }
      await audit(tx, s, result, prior ? "UPDATE" : "CREATE", "Lưu nháp đề nghị thanh toán.");
      return result;
    }, chat ? {timeout:30000} : undefined);
    return saved(record);
  } catch (error) {
    await cleanupPaymentEvidence(staged);
    return fail(error);
  }
}

const uploadSchema = z.object({
  requestId: z.coerce.number().pipe(paymentId), version: z.coerce.number().pipe(paymentId), token: z.string().uuid(),
});

export async function uploadPaymentRequestFile(form: FormData, chat?: PaymentChatSource): Promise<PaymentRequestResult> {
  const s = await getSession();
  if (!s) return { success: false, message: signedOut };
  if (!(form instanceof FormData)) return { success: false, message: "Dữ liệu chứng từ không hợp lệ." };
  const parsed = uploadSchema.safeParse({ requestId: form.get("requestId"), version: form.get("version"), token: form.get("token") });
  const file = form.get("file");
  if (!parsed.success || !file || typeof file === "string") return { success: false, message: "Chọn tệp cho đúng bản nháp." };
  const v = parsed.data;
  let key: string | undefined;
  try {
    const owner = { id: v.requestId, company_id: s.companyId, tai_khoan_lap_id: s.userId, trang_thai: {in:["NHAP","BO_SUNG"]} };
    if (!await db.de_nghi_ke_toan.findFirst({ where: owner, select: { id: true } })) throw new RequestError(unavailable);
    const checked = await validateUploadedFile(file, { allowExcelPrintSettings: true });
    const record = await db.$transaction(async tx => {
      if (chat) assertSavedDraftCard(await loadPaymentCard(tx, s, chat, true), v.requestId);
      await currentAccountActor(tx, s);
      const row = await lockOwned(tx, s, v.requestId);
      if (!editablePayment(row.trang_thai)) throw new RequestError("Hồ sơ đã gửi kế toán.");
      const previous = await tx.tep_de_nghi_ke_toan.findFirst({ where: {
        company_id: s.companyId, de_nghi_id: row.id, ma_yeu_cau: v.token,
      }, select: { ten_tep_goc: true, sha256: true } });
      if (previous) {
        if (previous.sha256 !== checked.sha || previous.ten_tep_goc !== checked.name) throw new RequestError("Lần tải này đã được dùng cho chứng từ khác.");
        if (row.phien_ban_ghi !== v.version + 1) throw new RequestError(changed);
        return row;
      }
      assertDraft(row, v.version);
      key = await storePaymentFile(checked.bytes);
      await tx.tep_de_nghi_ke_toan.create({ data: {
        company_id: s.companyId, de_nghi_id: row.id, tai_khoan_tao_id: s.userId,
        ma_yeu_cau: v.token, khoa_luu_tru: key, ten_tep_goc: checked.name,
        kich_thuoc: checked.bytes.length, loai_mime: checked.mime, sha256: checked.sha,
      } });
      await audit(tx, s, row, "UPDATE", "Bổ sung chứng từ vào đề nghị thanh toán.");
      return tx.de_nghi_ke_toan.update({ where: { id: row.id }, data: { phien_ban_ghi: { increment: 1 } }, select: stateSelect });
    });
    return saved(record);
  } catch (error) {
    // Mất kết nối lúc commit vẫn có thể đã lưu thành công. Chỉ dọn tệp khi DB xác nhận không còn tham chiếu.
    if (key) {
      const persisted = await db.tep_de_nghi_ke_toan.findUnique({ where: { khoa_luu_tru: key }, select: { id: true } }).catch(() => undefined);
      if (persisted === null) await unlinkPaymentFile(key).catch(() => {});
    }
    return fail(error);
  }
}

const removeSchema = z.object({ requestId: paymentId, fileId: paymentId, version: paymentId }).strict();
export async function removePaymentRequestFile(input: unknown, chat?: PaymentChatSource): Promise<PaymentRequestResult> {
  const s = await getSession();
  if (!s) return { success: false, message: signedOut };
  const parsed = removeSchema.safeParse(input);
  if (!parsed.success) return { success: false, message: "Dữ liệu chứng từ không hợp lệ." };
  const v = parsed.data;
  try {
    const { record, key } = await db.$transaction(async tx => {
      if (chat) assertSavedDraftCard(await loadPaymentCard(tx, s, chat, true), v.requestId);
      await currentAccountActor(tx, s);
      const row = await lockOwned(tx, s, v.requestId);
      assertDraft(row, v.version);
      const file = await tx.tep_de_nghi_ke_toan.findFirst({ where: { id: v.fileId, de_nghi_id: row.id, company_id: s.companyId } });
      if (!file) throw new RequestError("Không tìm thấy chứng từ trong hồ sơ.");
      await tx.tep_de_nghi_ke_toan.delete({ where: { id: file.id } });
      await audit(tx, s, row, "UPDATE", "Gỡ chứng từ khỏi bản nháp đề nghị thanh toán.");
      const record = await tx.de_nghi_ke_toan.update({ where: { id: row.id }, data: { phien_ban_ghi: { increment: 1 } }, select: stateSelect });
      return { record, key: file.khoa_luu_tru };
    });
    await unlinkPaymentFile(key).catch(() => {});
    return saved(record);
  } catch (error) { return fail(error); }
}

const decisionSchema = z.object({id:paymentId, version:paymentId,
  decision:z.enum(["SUBMIT","APPROVE","RETURN"]), reason:z.string().trim().max(2000).default("")}).strict();

export async function decidePaymentRequest(input: unknown, chat?: PaymentChatSource): Promise<PaymentRequestResult> {
  const session = await getSession();
  const parsed = decisionSchema.safeParse(input);
  if (!session || !parsed.success) return {success:false,message:session ? "Thông tin xác nhận không hợp lệ." : signedOut};
  const {id, version, decision, reason} = parsed.data;
  try {
    const result = await db.$transaction(async tx => {
      const card = chat ? await loadPaymentCard(tx,session,chat,true) : undefined;
      if (card) {
        if (card.data.mode === "draft" && decision === "SUBMIT") {
          assertSavedDraftCard(card, id);
        } else {
          if (card.data.mode !== "decision" || card.data.id !== id || card.data.version !== version || card.data.decision !== decision)
            throw new RequestError("Hành động hoặc phiên bản phiếu khác với nội dung đã rà soát.");
          if (card.result?.id) return {id:card.result.id,phien_ban_ghi:version+1};
        }
      }
      const actor = await currentAccountActor(tx,session);
      const live = {...session,employeeId:actor.employeeId,permissions:actor.permissions};
      if (!actor.employeeId) throw new RequestError("Tài khoản cần gắn nhân sự để xác nhận phiếu.");
      await tx.$queryRaw`SELECT id FROM ke_toan.de_nghi_ke_toan WHERE id=${id} AND company_id=${session.companyId} FOR UPDATE`;
      const row = await tx.de_nghi_ke_toan.findFirst({where:{id,...(decision === "SUBMIT"
        ? {company_id:session.companyId,tai_khoan_lap_id:session.userId}
        : pendingPaymentReview(live)),AND:[paymentSopScope]},
        include:{phong_ban:{select:{nguoi_phu_trach_id:true}},danh_sach_dong:true}});
      if (!row) throw new RequestError("Hồ sơ không thuộc bước được giao cho bạn.");
      if (row.phien_ban_ghi !== version) throw new RequestError(changed);
      const total = row.so_tien_de_nghi?.toNumber() ?? row.danh_sach_dong.reduce((sum, line) => sum + line.so_tien_ke_khai.toNumber(), 0);
      if (decision === "APPROVE" && total >= transferMinimum && row.phuong_thuc_de_nghi !== "CHUYEN_KHOAN")
        throw new RequestError(transferRequiredMessage + " Hãy trả lại phiếu để người lập bổ sung.");
      const submitting = decision === "SUBMIT";
      const round = row.lan_trinh + (submitting ? 1 : 0);
      let next: "BO_SUNG" | "DA_DUYET" | typeof approvalSteps[number];
      if (submitting) {
        assertDraft(row,version);
        const issue = submissionIssue(row.so_tien_de_nghi?.toNumber(), row.danh_sach_dong.map(l=>({
          description:l.noi_dung,amount:l.so_tien_ke_khai.toNumber()
        })), row.phuong_thuc_de_nghi,row.so_tk_thu_huong,row.ngan_hang_thu_huong);
        if (issue) throw new RequestError(issue);
        if (row.phieu_de_xuat_id && !await tx.ho_so_quy_trinh.findFirst({where:{AND:[availablePaymentProposals(live),{id:row.phieu_de_xuat_id}]},select:{id:true}}))
          throw new RequestError("Phiếu đề xuất liên kết không còn khả dụng.");
        next = "TRUONG_PHONG";
      } else {
        const index = approvalSteps.findIndex(s=>s===row.trang_thai);
        if (index<0) throw new RequestError("Hồ sơ không ở bước duyệt.");
        if (decision==="RETURN" && !reason) throw new RequestError("Nhập lý do trả bổ sung.");
        next = decision==="RETURN" ? "BO_SUNG" : approvalSteps.at(index + 1) ?? "DA_DUYET";
      }
      const warning = await notifyPaymentStage(tx,session.companyId,row,next);
      if (warning) throw new RequestError(warning);
      const decisionRow = await tx.luot_duyet_de_nghi.create({select:{created_at:true},data:{company_id:session.companyId,de_nghi_id:id,tai_khoan_id:session.userId,
        nhan_su_id:actor.employeeId,ho_ten:session.fullName,lan_trinh:round,buoc:submitting?"NGUOI_LAP":row.trang_thai,
        quyet_dinh:decision,ly_do:decision==="RETURN"?reason:""}});
      const updated = await tx.de_nghi_ke_toan.update({where:{id},data:{trang_thai:next,
        ...(next === "DA_DUYET" && {han_thanh_toan: paymentDueDate(decisionRow.created_at, paymentPrioritySchema.parse(row.do_uu_tien))}),
        phien_ban_ghi:{increment:1},
        ...(submitting && {lan_trinh:round, gui_luc:new Date()})},select:stateSelect});
      await audit(tx,session,updated,decision,"Xử lý ĐNTT – "+next);
      if (card?.data.mode === "decision") await card.record(id,decision === "RETURN" ? "Đã trả phiếu để bổ sung." : decision === "SUBMIT" ? "Đã trình trưởng phòng." : "Đã duyệt phiếu.");
      return updated;
    });
    revalidatePath("/");
    return saved(result);
  } catch(e) {return fail(e);}
}
