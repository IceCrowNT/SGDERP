"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { canManageDeadlines } from "@/lib/role-catalog";
import { currentActor } from "@/lib/rbac-server";
import { deadlineDaysSchema, deadlineSteps, type DeadlineSettings } from "@/lib/contract-deadlines";
import { readDeadlineSettings } from "@/lib/contract-deadlines-server";

const form = z.object({
  version: z.number().int().positive().nullable(),
  days: deadlineDaysSchema,
}).strict();

export async function getDeadlineSettings(): Promise<DeadlineSettings | null> {
  const user = await getSession();
  if (!user || !canManageDeadlines(user)) return null;
  return readDeadlineSettings(db, user.companyId);
}

type Result = { success: true; settings: DeadlineSettings } | { success: false; error: string };

export async function saveDeadlineSettings(input: DeadlineSettings): Promise<Result> {
  const user = await getSession();
  if (!user || !canManageDeadlines(user))
    return { success: false, error: "Bạn không có quyền cài đặt hạn xử lý hợp đồng." };
  const parsed = form.safeParse(input);
  if (!parsed.success) return { success: false, error: "Kiểm tra lại số ngày xử lý của từng bước." };
  const { version, days } = parsed.data;
  const company_id = user.companyId;
  let result: Result;
  try {
    result = await db.$transaction(async (tx): Promise<Result> => {
      // Tuần tự hóa cả lần lưu đầu tiên khi công ty chưa có dòng cấu hình.
      await tx.$queryRaw`SELECT id FROM chung.cong_ty WHERE id = ${company_id} FOR UPDATE`;
      await currentActor(tx, user, "CONTRACT", "MANAGE_DEADLINES");
      const previous = await readDeadlineSettings(tx, company_id);
      if (previous.version !== version)
        return { success: false, error: "Cài đặt đã thay đổi. Hãy đối chiếu với bản đã lưu trước khi lưu lại." };
      if (deadlineSteps.every(({ key }) => previous.days[key] === days[key]))
        return { success: true, settings: previous };
      const { id } = await tx.cau_hinh_han_hop_dong.create({
        data: { company_id, tai_khoan_tao_id: user.userId, so_ngay_tung_buoc: days },
        select: { id: true },
      });
      const settings = { version: id, days };
      await tx.nhat_ky_hoat_dong.create({
        data: {
          company_id, account_id: user.userId, ten_dang_nhap: user.username, ho_ten: user.fullName,
          phan_he: "CONTRACT", hanh_dong: "MANAGE_DEADLINES", doi_tuong_id: String(id),
          ten_doi_tuong: "Hạn xử lý hợp đồng", mo_ta: "Cập nhật thời hạn từng bước cho lượt hợp đồng mới",
          du_lieu_cu: previous, du_lieu_moi: settings,
        },
      });
      return { success: true, settings };
    });
  } catch {
    return { success: false, error: "Không thể lưu. Hãy kiểm tra quyền và tải lại cài đặt." };
  }
  if (result.success) revalidatePath("/settings/deadlines");
  return result;
}
