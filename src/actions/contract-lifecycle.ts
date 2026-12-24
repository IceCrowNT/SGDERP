"use server";

import { randomUUID } from "node:crypto";
import type { hop_dong, Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { getSession } from "@/lib/auth";
import { isLifecycleCreator, lifecycleAction } from "@/lib/contract-access";
import { assertContractOfficeClosed, ContractFileError } from "@/lib/contract-files";
import { audit, key, outcome, setStep, type Actor } from "@/lib/contract-turns";
import type { ContractSaveResult } from "@/lib/contract";
import { db } from "@/lib/db";
import { currentAccountActor } from "@/lib/rbac-server";
import { contractActions } from "@/lib/role-catalog";
import { contractLifecycleSchema } from "@/lib/validations/contract";

const stale = "Hồ sơ hoặc quyền xử lý đã thay đổi. Hãy tải lại trang.";
type Request = z.infer<typeof contractLifecycleSchema>;

async function stopContract(tx: Prisma.TransactionClient, user: Actor, h: hop_dong, reason?: string) {
  // Sau khi đóng lượt, máy chủ soạn thảo không còn quyền ghi bản đang lưu về ERP.
  if (h.trang_thai === "THUONG_THAO" && h.tep_lam_viec_id)
    await assertContractOfficeClosed(h.id, h.tep_lam_viec_id);
  const version = await tx.phien_ban_hop_dong.findFirstOrThrow({
    where: { ...key(h), so_phien_ban: h.so_phien_ban_hien_tai }, select: { id: true },
  });
  const round = { ...key(h), dot_xu_ly: h.dot_xu_ly, phien_ban_id: version.id };
  const ended = new Date();
  const creator = isLifecycleCreator(user, h);
  // Đóng các nhánh còn chờ. Người chưa tham gia trong nhóm không được cấp quyền đọc lịch sử.
  await tx.luot_xu_ly_hop_dong.updateMany({
    where: { ...key(h), trang_thai: "CHO_NHOM", ket_thuc_luc: null },
    data: { trang_thai: "DONG_NHOM", ket_thuc_luc: ended, ly_do: "Hồ sơ đã dừng." },
  });
  const closed = await tx.luot_xu_ly_hop_dong.updateManyAndReturn({
    where: { ...key(h), trang_thai: "CHO_XU_LY", ket_thuc_luc: null },
    data: { trang_thai: "DA_HUY", ket_thuc_luc: ended, quyet_dinh: "KET_THUC_LUOT" },
    select: { tai_khoan_nhan_id: true, buoc: true, dot_xu_ly: true, phien_ban_id: true },
  });
  // Dừng hồ sơ không phải phiếu đồng ý thay cho người duyệt.
  await tx.luot_xu_ly_hop_dong.create({
    data: {
      ...round, buoc: "DA_DUNG", vai_tro: creator ? "NGUOI_LAP" : "QUAN_LY_HOP_DONG", tai_khoan_giao_id: user.userId,
      tai_khoan_nhan_id: user.userId, nhan_su_nhan_id: user.employeeId,
      ...outcome(user, "DUNG_HO_SO", randomUUID(), reason), ket_thuc_luc: ended, created_at: ended,
    },
  });
  await setStep(tx, h, round, h.so_phien_ban_hien_tai, "DA_DUNG", []);
  // Người giữ phiếu đích danh chỉ nhận một thông báo kết quả, không còn việc phải xử lý.
  const recipients = new Set(closed.filter(turn => turn.buoc === h.trang_thai && turn.dot_xu_ly === h.dot_xu_ly &&
    turn.phien_ban_id === version.id && turn.tai_khoan_nhan_id !== user.userId).map(turn => turn.tai_khoan_nhan_id));
  if (recipients.size) await tx.thong_bao_cong_viec.createMany({
    data: [...recipients].map(account => ({ ...key(h), tai_khoan_nhan_id: account, loai: "HOP_DONG" as const })),
  });
}

export async function changeContractLifecycle(input: Request): Promise<ContractSaveResult> {
  const session = await getSession();
  if (!session?.employeeId || !session.contractActions?.some(a => a === "CREATE" || a === "MANAGE"))
    return { success: false, error: stale };
  const parsed = contractLifecycleSchema.safeParse(input);
  if (!parsed.success) return {
    success: false, error: "Kiểm tra lại thao tác và lý do dừng.", fieldErrors: parsed.error.flatten().fieldErrors,
  };
  const { id, action, revision, reason } = parsed.data;
  try {
    await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM chung.tai_khoan WHERE id=${session.userId} AND company_id=${session.companyId} FOR NO KEY UPDATE`;
      await tx.$queryRaw`SELECT id FROM hop_dong.hop_dong WHERE id=${id} AND company_id=${session.companyId} FOR UPDATE`;
      const actor = await currentAccountActor(tx, session);
      if (!actor.employeeId || actor.employeeId !== session.employeeId) throw new ContractFileError(stale);
      const user = { ...session, ...actor, employeeId: actor.employeeId, contractActions: contractActions(actor.grants) };
      const h = await tx.hop_dong.findFirst({ where: { id, company_id: user.companyId, phien_ban_ghi: revision } });
      if (!h || lifecycleAction(user, h) !== action) throw new ContractFileError(stale);
      if (action === "stop") {
        await stopContract(tx, user, h, reason);
        await audit(tx, user, h, "DUNG_HO_SO", "Dừng hồ sơ trước ký nháy.", {
          from: h.trang_thai, round: h.dot_xu_ly, version: h.so_phien_ban_hien_tai,
        });
      } else {
        const shelve = action === "shelve";
        const status = shelve ? "DA_CAT" : "NHAP";
        await tx.hop_dong.update({
          where: { id, company_id: h.company_id, phien_ban_ghi: revision },
          data: { trang_thai: status, phien_ban_ghi: { increment: 1 } },
        });
        await audit(tx, user, h, shelve ? "CAT_BAN_NHAP" : "LAM_TIEP_BAN_NHAP",
          shelve ? "Cất bản nháp hợp đồng." : "Làm tiếp bản nháp hợp đồng.", { from: h.trang_thai, to: status });
      }
    }, { timeout: 15000 });
    revalidatePath("/contracts");
    revalidatePath(`/contracts/${id}`);
    revalidatePath("/");
    return { success: true, id, revision: revision + 1 };
  } catch (error) {
    return { success: false, error: error instanceof ContractFileError ? error.message : "Không thể cập nhật trạng thái hồ sơ. Hãy tải lại trang." };
  }
}
