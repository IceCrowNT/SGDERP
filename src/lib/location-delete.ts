import type { z } from "zod";
import { Prisma } from "@prisma/client";
import { hasPermission, type SessionUser } from "./auth";
import { currentActor } from "./rbac-server";
import { createHash } from "node:crypto";
import { locationPath } from "./location-tree";
import type { DeleteLocationSchema } from "./validations/location";

export class LocationError extends Error {}

export const selection = {
  id: true,
  ma_vi_tri: true,
  ten_vi_tri: true,
  loai_vi_tri: true,
  parent_id: true,
  mo_ta: true,
  dang_su_dung: true,
  updated_at: true,
} as const;

export function assignmentVersion(people: { id: number; updated_at: Date }[]) {
  return createHash("sha256")
    .update(
      JSON.stringify(people.map((p) => [p.id, p.updated_at.toISOString()]).sort((a, b) => Number(a[0]) - Number(b[0]))),
    )
    .digest("hex");
}

export async function deleteLocationRow(
  tx: Prisma.TransactionClient,
  session: SessionUser,
  value: z.infer<typeof DeleteLocationSchema>,
) {
  await tx.$queryRaw`SELECT id FROM chung.cong_ty WHERE id = ${session.companyId} FOR UPDATE`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(260126, ${session.companyId}::int)`;
  await currentActor(tx, session, "LOCATIONS");
  await tx.$queryRaw`SELECT id FROM chung.vi_tri WHERE id = ${value.id} AND company_id = ${session.companyId} FOR UPDATE`;
  const before = await tx.vi_tri.findFirst({
    where: { id: value.id, company_id: session.companyId },
    select: selection,
  });
  if (!before) throw new LocationError("Vị trí không tồn tại.");
  if (
    await tx.giao_dich_vat_tu.count({
      where: { company_id: session.companyId, OR: [{ vi_tri_nhap_id: before.id }, { vi_tri_xuat_id: before.id }] },
    })
  )
    throw new LocationError("Vị trí có lịch sử vật tư, không thể xóa. Có thể ngừng dùng sau khi chuyển hết tồn.");
  if (await tx.tai_san.count({ where: { company_id: session.companyId, vi_tri_id: before.id } }))
    throw new LocationError("Vị trí còn tài sản. Hãy chuyển hoặc gỡ vị trí trong hồ sơ tài sản trước.");
  if (before.updated_at.toISOString() !== value.version)
    throw new LocationError("Vị trí đã thay đổi. Tải lại trang trước khi xóa.");
  if (
    await tx.vi_tri.count({
      where: { company_id: session.companyId, parent_id: before.id },
    })
  )
    throw new LocationError("Vị trí còn vị trí con. Hãy chuyển hoặc xóa vị trí con trước.");
  const people = await tx.nhan_su.findMany({
    where: { company_id: session.companyId, vi_tri_lam_viec_id: before.id },
    select: { id: true, ho_ten: true, updated_at: true },
  });
  if (people.length) {
    if (!hasPermission(session, "HR", "MANAGE"))
      throw new LocationError("Cần thêm quyền quản lý nhân sự để xóa vị trí này.");
    await currentActor(tx, session, "HR");
  }
  if ((people.length || value.assignmentVersion) && value.assignmentVersion !== assignmentVersion(people))
    throw new LocationError("Danh sách nhân sự đã thay đổi. Xem lại thông tin trước khi xác nhận xóa.");
  if (people.length) {
    const locations = await tx.vi_tri.findMany({
      where: { company_id: session.companyId },
      select: { id: true, parent_id: true, ten_vi_tri: true },
    });
    const oldPath = locationPath(before.id, locations);
    await tx.nhan_su.updateMany({
      where: { company_id: session.companyId, vi_tri_lam_viec_id: before.id },
      data: { vi_tri_lam_viec_id: null },
    });
    await tx.nhat_ky_hoat_dong.createMany({
      data: people.map((person) => ({
        company_id: session.companyId,
        account_id: session.userId,
        ten_dang_nhap: session.username,
        ho_ten: session.fullName,
        phan_he: "HR",
        hanh_dong: "UPDATE",
        doi_tuong_id: String(person.id),
        ten_doi_tuong: person.ho_ten,
        mo_ta: `Đưa về chưa xác định vị trí do xóa ${oldPath}.`,
        du_lieu_cu: { vi_tri_lam_viec_id: before.id, vi_tri: oldPath },
        du_lieu_moi: { vi_tri_lam_viec_id: null, vi_tri: "Chưa xác định vị trí" },
      })),
    });
  }
  await tx.vi_tri.delete({ where: { id: before.id } });
  await tx.nhat_ky_hoat_dong.create({
    data: {
      company_id: session.companyId,
      account_id: session.userId,
      ten_dang_nhap: session.username,
      ho_ten: session.fullName,
      phan_he: "LOCATIONS",
      doi_tuong_id: `vi_tri:${before.id}`,
      ten_doi_tuong: before.ten_vi_tri,
      hanh_dong: "DELETE",
      mo_ta: `Xóa vị trí ${before.ten_vi_tri} (${before.ma_vi_tri})`,
      du_lieu_cu: {
        ...before,
        updated_at: before.updated_at.toISOString(),
      },
    },
  });
}
