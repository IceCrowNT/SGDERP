import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { AiError } from "./ai-model-call";
import { hasPermission, type SessionUser } from "./auth";
import type { ChatTrace } from "./ai-chat";
import type { ExtensionCard, ExtensionContext, ExtensionResponse } from "./ai-extension";
import {
  canUse,
  PaymentCardData,
  PaymentDecision,
  PaymentList,
  PaymentLookup,
  PaymentNew,
  PaymentRecord,
  PaymentSopEdit,
} from "./ai-payment";
import { readAttachmentBytes } from "./ai-attachment-storage";
import { extractPaymentInvoices } from "./payment-invoice-extraction";
import { editablePayment, paymentStatusLabels, type PaymentRequestStatus } from "./payment-request";
import { pendingPaymentReview, readablePaymentRequest } from "./payment-request-access";

export const paymentSourceError =
  "Phiếu, chứng từ hoặc SOP đã thay đổi quyền truy cập. Hãy kiểm tra lại trong ERP.";
const pageSize = 15;

export async function paymentChatFiles(
  tx: Prisma.TransactionClient,
  session: SessionUser,
  conversationId: number,
  ids: number[],
) {
  const files = await tx.tep_dinh_kem_ai.findMany({
    where: {
      id: { in: ids },
      account_id: session.userId,
      company_id: session.companyId,
      hoi_thoai_id: conversationId,
      tin_nhan_id: { not: null },
    },
    select: { id: true, ten_tep: true, dung_luong: true, khoa_luu_tru: true, ma_tai_len: true },
  });
  if (files.length !== ids.length) throw new AiError("Chọn tệp đã gửi trong cuộc chat của bạn.");
  if (
    files.some(
      (file) => !/\.(pdf|xlsx|docx|jpe?g|png)$/i.test(file.ten_tep) || file.dung_luong > 10 * 1024 * 1024,
    )
  )
    throw new AiError("Chọn chứng từ PDF, Word, Excel, PNG hoặc JPEG tối đa 10 MiB mỗi tệp.");
  if (files.reduce((n, file) => n + file.dung_luong, 0) > 40 * 1024 * 1024)
    throw new AiError("Tổng chứng từ trong một lượt đọc tối đa 40 MiB.");
  const byId = new Map(files.map((file) => [file.id, file]));
  return ids.map((id) => byId.get(id)!);
}

export async function paymentSourceBytes(file: { khoa_luu_tru: string; ten_tep: string }) {
  const bytes = await readAttachmentBytes(file.khoa_luu_tru).catch(() => {
    throw new AiError("Không đọc được tệp đã chọn. Hãy đính kèm lại chứng từ.");
  });
  return new File([new Uint8Array(bytes)], file.ten_tep);
}

export async function execute(
  name: string,
  input: unknown,
  ctx: ExtensionContext,
): Promise<ExtensionResponse> {
  const { session, job } = ctx;
  if (!canUse(session, job, name))
    throw new AiError("Tài khoản hoặc tác vụ hiện tại chưa được dùng công cụ này.");
  const trace: ChatTrace = { tool: name, filters: {}, references: [] };
  const track = (kind: "payment" | "sop", ids: number[]) => {
    trace.extensionRefs = ids.map((id) => ({ kind, id }));
  };
  function card(title: string, data: PaymentCardData): ExtensionCard {
    return { domain: "payment", title: title.slice(0, 255), data };
  }
  if (name === "search_payment_requests") {
    const v = PaymentList.parse(input);
    const scope =
      v.scope === "mine"
        ? { tai_khoan_lap_id: session.userId }
        : v.scope === "inbox"
          ? {
              OR: [
                pendingPaymentReview(session),
                ...(hasPermission(session, "ACCOUNTING_REQUEST") ? [{ trang_thai: "CHO_KIEM_TRA" }] : []),
              ],
            }
          : {};
    const rows = await db.de_nghi_ke_toan.findMany({
      where: {
        AND: [
          readablePaymentRequest(session),
          scope,
          { OR: ["ma", "noi_dung"].map((key) => ({ [key]: { contains: v.search, mode: "insensitive" } })) },
        ],
      },
      select: { id: true, ma: true, trang_thai: true, so_tien_de_nghi: true, ten_nguoi_lap: true },
      orderBy: [{ updated_at: "desc" }, { id: "desc" }],
      skip: (v.page - 1) * pageSize,
      take: pageSize + 1,
    });
    const items = rows
      .slice(0, pageSize)
      .map((r) => ({
        id: r.id,
        code: r.ma,
        status: paymentStatusLabels[r.trang_thai as PaymentRequestStatus],
        amount: r.so_tien_de_nghi?.toString() ?? null,
        author: r.ten_nguoi_lap,
      }));
    track(
      "payment",
      items.map((r) => r.id),
    );
    return { trace, output: { items, more: rows.length > pageSize } };
  }
  if (name === "prepare_payment_draft") {
    const v = PaymentNew.parse(input);
    const fileIds = v.fileIds ?? ctx.attachmentIds;
    const files = await paymentChatFiles(db, session, ctx.conversationId, fileIds);
    const extraction = files.length
      ? await extractPaymentInvoices(session, null, await Promise.all(files.map(paymentSourceBytes)))
      : null;
    if (fileIds.length) trace.references.push({ kind: "files", ids: fileIds });
    const data = PaymentCardData.parse({
      mode: "draft",
      fileIds,
      files: files.map((f) => f.ten_tep),
      description: v.description ?? "",
      amount: v.amount ?? 0,
      reading: extraction?.data ?? null,
      notice: extraction?.error?.slice(0, 600) ?? "",
    });
    return {
      trace,
      card: card("Lập đề nghị thanh toán", data),
      output: {
        status: "awaiting_confirmation",
        files: files.length,
        lineCount: extraction?.data?.lines.length ?? 0,
        readSuccessfully: Boolean(extraction?.data),
        instruction: "Người lập kiểm tra số tiền rồi chọn Lưu nháp. Phiếu đã lưu mở ngay cạnh chat để đối chiếu bảng kê, bổ sung chứng từ và xác nhận gửi trưởng phòng.",
      },
    };
  }
  if (name === "get_payment_request" || name === "prepare_payment_decision") {
    const decision = name === "prepare_payment_decision" ? PaymentDecision.parse(input) : null;
    const v = decision ?? PaymentRecord.parse(input);
    const row = await db.de_nghi_ke_toan.findFirst({
      where: { id: v.id, ...readablePaymentRequest(session) },
      select: {
        id: true,
        ma: true,
        phien_ban_ghi: true,
        trang_thai: true,
        tai_khoan_lap_id: true,
        so_tien_de_nghi: true,
        noi_dung: true,
      },
    });
    if (!row) throw new AiError(paymentSourceError);
    track("payment", [row.id]);
    const output = {
      code: row.ma,
      status: paymentStatusLabels[row.trang_thai as PaymentRequestStatus],
      description: row.noi_dung,
      amount: row.so_tien_de_nghi?.toString() ?? null,
    };
    if (decision) {
      if (
        decision.decision === "SUBMIT"
          ? row.tai_khoan_lap_id !== session.userId || !editablePayment(row.trang_thai)
          : !(await db.de_nghi_ke_toan.count({ where: { id: row.id, ...pendingPaymentReview(session) } }))
      )
        throw new AiError("Phiếu không thuộc bước bạn có thể xác nhận.");
      return {
        trace,
        output: { ...output, confirmation: "Chờ người dùng xác nhận trên phiếu." },
        card: card(row.ma, { mode: "decision", ...decision, version: row.phien_ban_ghi }),
      };
    }
    return { trace, output, card: card(row.ma, { mode: "detail", id: row.id }) };
  }
  if (name === "search_accounting_sops") {
    const v = PaymentLookup.parse(input);
    const rows = await db.sop_ke_toan.findMany({
      where: {
        company_id: session.companyId,
        trang_thai: "DA_PHAT_HANH",
        OR: ["ma", "ten", "nhom"].map((key) => ({ [key]: { contains: v.search, mode: "insensitive" } })),
      },
      select: { id: true, ma: true, ten: true, phien_ban: true, loai_nghiep_vu: true },
      orderBy: { ma: "asc" },
      skip: (v.page - 1) * pageSize,
      take: pageSize + 1,
    });
    const items = rows.slice(0, pageSize);
    track(
      "sop",
      items.map((r) => r.id),
    );
    return { trace, output: { items, more: rows.length > pageSize } };
  }
  const edit = name === "prepare_accounting_sop_edit" ? PaymentSopEdit.parse(input) : null;
  const v = edit ?? PaymentRecord.parse(input);
  const row = await db.sop_ke_toan.findFirst({
    where: { id: v.id, company_id: session.companyId },
    select: {
      id: true,
      ma: true,
      ten: true,
      nhom: true,
      phien_ban: true,
      trang_thai: true,
      updated_at: true,
      chung_tu_can_nop: true,
      kiem_tra: true,
      luu_y: true,
    },
  });
  if (!row) throw new AiError(paymentSourceError);
  track("sop", [row.id]);
  if (edit && row.trang_thai === "NGUNG_SU_DUNG") throw new AiError("Mở phiên bản đang sử dụng để sửa SOP.");
  const data: PaymentCardData = edit
    ? { mode: "editSop", ...edit, updatedAt: row.updated_at.toISOString() }
    : { mode: "sop", id: row.id };
  return {
    trace,
    card: card(row.ma + " · " + row.ten, data),
    output: {
      id: row.id,
      code: row.ma,
      name: row.ten,
      version: row.phien_ban,
      status: row.trang_thai,
      documents: row.chung_tu_can_nop,
      checks: row.kiem_tra,
      notes: row.luu_y,
      ...(edit && { confirmation: "Chờ rà soát và phát hành." }),
    },
  };
}

export async function assertAccess(tx: Prisma.TransactionClient, session: SessionUser, trace: ChatTrace) {
  if (!canUse(session, "GENERAL", trace.tool)) throw new AiError(paymentSourceError);
  const refs = trace.extensionRefs ?? [];
  const ids = refs.filter((r) => r.kind === "payment").map((r) => r.id);
  if (
    ids.length &&
    (await tx.de_nghi_ke_toan.count({ where: { ...readablePaymentRequest(session), id: { in: ids } } })) !==
      new Set(ids).size
  )
    throw new AiError(paymentSourceError);
  const sops = refs.filter((r) => r.kind === "sop").map((r) => r.id);
  if (
    sops.length &&
    (await tx.sop_ke_toan.count({ where: { id: { in: sops }, company_id: session.companyId } })) !==
      new Set(sops).size
  )
    throw new AiError(paymentSourceError);
}
