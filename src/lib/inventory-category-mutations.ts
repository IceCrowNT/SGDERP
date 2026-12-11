import type { z } from "zod";
import { Prisma } from "@prisma/client";
import type { SessionUser } from "./auth";
import { currentActor } from "./rbac-server";
import type { InventoryCategorySchema } from "./validations/inventory";

export class InventoryError extends Error {}

export const categorySelect = {
  id: true,
  ma_loai: true,
  ten_loai: true,
  hang_muc: true,
  mo_ta: true,
  dang_su_dung: true,
  updated_at: true,
} as const;

export async function lock(tx: Prisma.TransactionClient, session: SessionUser, itemId?: number) {
  await tx.$queryRaw`SELECT id FROM chung.cong_ty WHERE id=${session.companyId} FOR UPDATE`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(260126,${session.companyId}::int)`;
  await currentActor(tx, session, "INVENTORY");
  if (itemId)
    await tx.$queryRaw`SELECT id FROM vat_tu.mat_hang_vat_tu WHERE id=${itemId} AND company_id=${session.companyId} FOR UPDATE`;
}
export function assertVersion(before: { updated_at: Date } | null, id?: number, version?: string) {
  if (id && !before) throw new InventoryError("Không tìm thấy thông tin trong công ty.");
  if (before && before.updated_at.toISOString() !== version)
    throw new InventoryError("Thông tin đã thay đổi. Đóng và mở lại để xem bản mới trước khi sửa.");
}
export async function audit(
  tx: Prisma.TransactionClient,
  s: SessionUser,
  kind: string,
  id: number,
  name: string,
  before: unknown,
  after: unknown,
) {
  await tx.nhat_ky_hoat_dong.create({
    data: {
      company_id: s.companyId,
      account_id: s.userId,
      ten_dang_nhap: s.username,
      ho_ten: s.fullName,
      phan_he: "INVENTORY",
      doi_tuong_id: `${kind}:${id}`,
      ten_doi_tuong: name,
      hanh_dong: before ? "UPDATE" : "CREATE",
      mo_ta: `${before ? "Cập nhật" : "Ghi nhận"}: ${name}`,
      du_lieu_cu: before ? JSON.parse(JSON.stringify(before)) : Prisma.DbNull,
      du_lieu_moi: JSON.parse(JSON.stringify(after)),
    },
  });
}

export async function saveInventoryCategoryRow(
  tx: Prisma.TransactionClient,
  s: SessionUser,
  v: z.infer<typeof InventoryCategorySchema>,
) {
  await lock(tx, s);
  const before = v.id
    ? await tx.loai_vat_tu.findFirst({ where: { id: v.id, company_id: s.companyId }, select: categorySelect })
    : null;
  assertVersion(before, v.id, v.version);
  const data = {
    ma_loai: v.code,
    ten_loai: v.name,
    hang_muc: v.kind,
    mo_ta: v.description || null,
    dang_su_dung: v.active,
    updated_at: new Date(Math.max(Date.now(), (before?.updated_at.getTime() ?? 0) + 1)),
  };
  const row = before
    ? await tx.loai_vat_tu.update({ where: { id: before.id }, data, select: categorySelect })
    : await tx.loai_vat_tu.create({ data: { ...data, company_id: s.companyId }, select: categorySelect });
  await audit(tx, s, "loai_vat_tu", row.id, row.ten_loai, before, row);
  return row;
}
