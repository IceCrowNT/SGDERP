"use server";

import { Prisma, type sop_ke_toan } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { isDeepStrictEqual } from "node:util";
import { db } from "@/lib/db";
import { getSession, hasPermission, type SessionUser } from "@/lib/auth";
import { currentActor } from "@/lib/rbac-server";
import { loadPaymentCard, PaymentCardError } from "@/lib/ai-payment-confirmation";
import type { PaymentChatSource } from "@/lib/ai-payment";
import { listOmegaTemplates } from "@/lib/accounting-omega-storage";
import { findOmegaTemplate } from "@/lib/accounting-omega-templates";
import {
  saveSopSchema, mergeSopReference,
  type SopInput, type SopRow, type SopStep,
} from "@/lib/accounting-sop";

const path = "/accounting/sops";
const moduleName = "ACCOUNTING_SOP";
class SopError extends Error {
  constructor(message: string, readonly field?: string) { super(message); }
}
type Client = Prisma.TransactionClient;
type WriteResult = { success: true; id: number } | { success: false; message: string; fieldErrors?: Record<string, string[]> };

function row(s: sop_ke_toan): SopRow {
  return {
    id: s.id, code: s.ma, name: s.ten, group: s.nhom, type: s.loai_nghiep_vu as SopRow["type"],
    version: s.phien_ban, status: s.trang_thai as SopRow["status"], updatedAt: s.updated_at.toISOString(),
    documents: s.chung_tu_can_nop as string[], checks: s.kiem_tra, notes: s.luu_y,
    steps: s.cac_buoc_xu_ly as unknown as SopStep[], allowPartial: s.cho_phep_hoan_tung_phan,
    settlementId: s.sop_hoan_ung_id, refundId: s.sop_thu_hoi_id, supplementId: s.sop_chi_bo_sung_id,
    reference: s.tham_chieu_nguon as Record<string, string>,
  };
}

function content(v: SopInput, reference: Record<string, string>) {
  return {
    ma: v.code, ten: v.name, nhom: v.group, loai_nghiep_vu: v.type,
    chung_tu_can_nop: v.documents, kiem_tra: v.checks, luu_y: v.notes, cac_buoc_xu_ly: v.steps, tham_chieu_nguon: reference,
    cho_phep_hoan_tung_phan: v.allowPartial,
    sop_hoan_ung_id: v.settlementId, sop_thu_hoi_id: v.refundId, sop_chi_bo_sung_id: v.supplementId,
  };
}

function activeAccountWhere(companyId: number): Prisma.tai_khoanWhereInput {
  return {
    company_id: companyId, cho_phep_dang_nhap: true,
    OR: [{ employee_id: null }, { nhan_su: { tinh_trang_lam_viec: { not: "LEFT" } } }],
  };
}

export async function getAccountingSopCatalog() {
  const session = await getSession();
  if (!session || !hasPermission(session, moduleName)) return { success: false as const, message: "Bạn cần quyền xem SOP kế toán." };
  const canManage = hasPermission(session, moduleName, "MANAGE");
  const [records, omegaTemplates] = await Promise.all([
    db.sop_ke_toan.findMany({
      where: { company_id: session.companyId }, orderBy: [{ ma: "asc" }, { phien_ban: "desc" }],
    }),
    listOmegaTemplates(session.companyId),
  ]);
  // Người chỉ xem cần tên của những tài khoản đã được chỉ định trong các mẫu.
  const assignedIds = [...new Set(records.flatMap(s => row(s).steps.flatMap(step => step.accountId ? [step.accountId] : [])))];
  const accounts = await db.tai_khoan.findMany({
    where: { company_id: session.companyId, OR: [
      ...(canManage ? [activeAccountWhere(session.companyId)] : []), { id: { in: assignedIds } },
    ] },
    select: { id: true, ten_hien_thi: true, nhan_su: { select: { ho_ten: true } } },
    orderBy: { ten_hien_thi: "asc" },
  });
  return { success: true as const, rows: records.map(row), omegaTemplates, canManage, accounts: accounts.map(a => ({ id: a.id, name: a.nhan_su?.ho_ten ?? a.ten_hien_thi })) };
}

async function validateReferences(tx: Client, companyId: number, v: SopInput) {
  const ids = [...new Set(v.steps.flatMap(s => s.accountId ? [s.accountId] : []))];
  if (ids.length && await tx.tai_khoan.count({ where: { ...activeAccountWhere(companyId), id: { in: ids } } }) !== ids.length)
    throw new SopError("Có người được giao chưa có tài khoản hoạt động trong công ty.");
  const targets = [
    [v.settlementId, "HOAN_UNG"], [v.refundId, "THU_HOI"], [v.supplementId, "CHI_BO_SUNG"],
  ] as const;
  for (const [id, type] of targets) {
    if (!id) continue;
    if (!await tx.sop_ke_toan.findFirst({ where: { id, company_id: companyId, loai_nghiep_vu: type, trang_thai: "DA_PHAT_HANH" }, select: { id: true } }))
      throw new SopError("Chọn SOP liên kết đúng loại, đã phát hành và còn sử dụng trong công ty.");
  }
}

async function currentVersion(tx: Client, companyId: number, id: number, expected: string) {
  const record = await tx.sop_ke_toan.findFirst({ where: { id, company_id: companyId } });
  if (!record) throw new SopError("Không tìm thấy SOP trong công ty.");
  if (record.updated_at.toISOString() !== expected) throw new SopError("SOP đã thay đổi. Mở lại bản mới trước khi tiếp tục.");
  return record;
}

async function audit(tx: Client, s: SessionUser, record: sop_ke_toan, action: string, message: string, before?: sop_ke_toan) {
  await tx.nhat_ky_hoat_dong.create({ data: {
    company_id: s.companyId, account_id: s.userId, ten_dang_nhap: s.username, ho_ten: s.fullName,
    phan_he: moduleName, hanh_dong: action, doi_tuong_id: String(record.id), ten_doi_tuong: record.ten,
    mo_ta: message, du_lieu_moi: row(record), ...(before ? { du_lieu_cu: row(before) } : {}),
  } });
}

async function write(work: (tx: Client, session: SessionUser) => Promise<number>): Promise<WriteResult> {
  const session = await getSession();
  if (!session || !hasPermission(session, moduleName, "MANAGE")) return { success: false, message: "Bạn cần quyền quản lý SOP kế toán." };
  try {
    const id = await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM chung.cong_ty WHERE id = ${session.companyId} FOR UPDATE`;
      await currentActor(tx, session, moduleName);
      return work(tx, session);
    });
    revalidatePath(path);
    return { success: true, id };
  } catch (error) {
    if (error instanceof PaymentCardError) return {success:false,message:error.message};
    if (error instanceof SopError) return {
      success: false, message: error.message,
      ...(error.field && { fieldErrors: { [error.field]: [error.message] } }),
    };
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
      return { success: false, message: "Mã hoặc phiên bản SOP này đã tồn tại." };
    return { success: false, message: "Chưa lưu được SOP. Kiểm tra quyền và tải lại danh mục." };
  }
}

export async function saveAccountingSop(input: unknown, chat?: PaymentChatSource): Promise<WriteResult> {
  const parsed = saveSopSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] === "reference" ? issue.path.join(".") : String(issue.path[0] ?? "root");
      (fieldErrors[key] ??= []).push(issue.message);
    }
    return { success: false, message: "Kiểm tra các trường của SOP.", fieldErrors };
  }
  const v = parsed.data;
  return write(async (tx, session) => {
    const card = chat ? await loadPaymentCard(tx,session,chat,true) : undefined;
    if (card && (card.data.mode !== "editSop" || v.id !== card.data.id || v.updatedAt !== card.data.updatedAt))
      throw new SopError("Phiên bản SOP khác với bản đã rà soát trong chat.");
    if (card?.result?.id) return card.result.id;
    const companyId = session.companyId;
    let draft: sop_ke_toan | null = null;
    let active: sop_ke_toan | null = null;
    let reference: Record<string, string> = {};
    if (v.id && v.updatedAt) {
      const before = await currentVersion(tx, companyId, v.id, v.updatedAt);
      if (before.ma !== v.code || before.trang_thai === "NGUNG_SU_DUNG")
        throw new SopError("Mở phiên bản hiện hành của đúng mã nghiệp vụ để chỉnh sửa.");
      reference = row(before).reference;
      if (before.trang_thai === "NHAP") {
        draft = before;
        active = await tx.sop_ke_toan.findFirst({ where: { company_id: companyId, ma: v.code, trang_thai: "DA_PHAT_HANH" } });
      } else active = before;
    } else if (await tx.sop_ke_toan.findFirst({ where: { company_id: companyId, ma: v.code }, select: { id: true } })) {
      throw new SopError("Mã nghiệp vụ đã có trong danh mục. Mở mẫu hiện có để chỉnh sửa.");
    }
    await validateReferences(tx, companyId, v);
    const changes = { ...v.reference };
    const omega = changes["File Import"];
    if (omega) {
      const previous = reference["File Import"];
      const selected = findOmegaTemplate(omega);
      // Hồ sơ cũ có thể lưu tên sheet hoặc mã riêng; giữ nguyên khi người dùng chỉ sửa trường khác.
      if (omega === previous?.trim() || (selected && selected === findOmegaTemplate(previous))) {
        delete changes["File Import"];
      } else if (selected) {
        changes["File Import"] = selected.code;
      } else {
        throw new SopError("Chọn một trong bốn mẫu Omega.", "reference.File Import");
      }
    }
    const data = content(v, mergeSopReference(reference, changes));
    const saved = await publish(tx, session, data, active, draft);
    if (card) await card.record(saved.id,"Đã lưu SOP " + saved.ma + " · phiên bản " + saved.phien_ban + ".");
    return saved.id;
  });
}

async function publish(tx: Client, session: SessionUser, data: ReturnType<typeof content>, active: sop_ke_toan | null, draft: sop_ke_toan | null) {
  const company_id = session.companyId;
  const latest = draft ?? active;
  // Nếu còn bản nháp của luồng cũ, mở chính bản đó để giữ phần người khác đang soạn.
  if (latest && await tx.sop_ke_toan.findFirst({ where: { company_id, ma: data.ma, phien_ban: { gt: latest.phien_ban } }, select: { id: true } }))
    throw new SopError(`Mẫu ${data.ma} có phiên bản mới hơn. Hãy lưu phiên bản mới nhất trước.`);
  if (active && !draft && isDeepStrictEqual(content(row(active), row(active).reference), data)) return active;

  const parents = active ? await tx.sop_ke_toan.findMany({ where: {
    company_id, trang_thai: "DA_PHAT_HANH",
    OR: [{ sop_hoan_ung_id: active.id }, { sop_thu_hoi_id: active.id }, { sop_chi_bo_sung_id: active.id }],
  } }) : [];
  if (active) {
    if (parents.length && active.loai_nghiep_vu !== data.loai_nghiep_vu)
      throw new SopError(`Mẫu ${parents[0].ma} đang liên kết với ${active.ma}. Đổi liên kết trước khi đổi loại nghiệp vụ.`);
    const retired = await tx.sop_ke_toan.update({ where: { id: active.id }, data: { trang_thai: "NGUNG_SU_DUNG" } });
    await audit(tx, session, retired, "STATUS_CHANGE", "Thay thế bằng phiên bản SOP mới", active);
  }
  const published = { ...data, trang_thai: "DA_PHAT_HANH" };
  const saved = draft
    ? await tx.sop_ke_toan.update({ where: { id: draft.id }, data: published })
    : await tx.sop_ke_toan.create({ data: { ...published, company_id, phien_ban: active ? active.phien_ban + 1 : 1 } });
  await audit(tx, session, saved, draft ? "UPDATE" : "CREATE", "Lưu và phát hành SOP kế toán", draft ?? active ?? undefined);

  // Mỗi FK chốt một phiên bản. Chỉ phát hành lại các mẫu đang dùng theo thứ tự thu/chi → hoàn ứng → tạm ứng.
  for (const parent of parents) {
    const source = row(parent);
    if (source.refundId === active?.id) source.refundId = saved.id;
    if (source.supplementId === active?.id) source.supplementId = saved.id;
    if (source.settlementId === active?.id) source.settlementId = saved.id;
    await publish(tx, session, content(source, source.reference), parent, null);
  }
  return saved;
}
