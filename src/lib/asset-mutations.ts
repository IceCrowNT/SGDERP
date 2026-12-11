import type { z } from "zod";
import { Prisma } from "@prisma/client";
import type { SessionUser } from "./auth";
import { currentActor } from "./rbac-server";
import type { SaveAssetSchema, SaveAssetCategorySchema } from "./validations/asset";

export class AssetError extends Error {}

export const categorySelection = {
  id: true,
  ma_loai: true,
  ten_loai: true,
  mo_ta: true,
  dang_su_dung: true,
  khau_hao_mac_dinh_thang: true,
  updated_at: true,
} as const;
export const assetSelection = {
  id: true,
  ma_tai_san: true,
  ten_tai_san: true,
  loai_tai_san_id: true,
  phong_quan_ly_id: true,
  nguoi_su_dung_id: true,
  vi_tri_id: true,
  tinh_trang: true,
  hinh_thuc_su_dung: true,
  so_serial: true,
  hang_model: true,
  ghi_chu: true,
  created_at: true,
  updated_at: true,
  ngay_mua: true,
  gia_mua: true,
  thoi_gian_khau_hao_thang: true,
  han_bao_hanh: true,
  loai_tai_san: { select: { id: true, ma_loai: true, ten_loai: true, dang_su_dung: true } },
  phong_quan_ly: { select: { id: true, ma_phong_ban: true, ten_phong_ban: true } },
  nguoi_su_dung: { select: { id: true, ma_nhan_su: true, ho_ten: true, tinh_trang_lam_viec: true } },
  vi_tri: { select: { id: true, ma_vi_tri: true, ten_vi_tri: true } },
} as const;
export function serializeAsset(row: Prisma.tai_sanGetPayload<{ select: typeof assetSelection }>) {
  return { ...row, gia_mua: row.gia_mua?.toFixed(0) ?? null };
}

export async function lock(tx: Prisma.TransactionClient, session: SessionUser) {
  await tx.$queryRaw`SELECT id FROM chung.cong_ty WHERE id = ${session.companyId} FOR UPDATE`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(260126, ${session.companyId}::int)`;
  await currentActor(tx, session, "ASSETS");
}
export function assertVersion(before: { updated_at: Date } | null, id?: number, version?: string) {
  if (id && !before) throw new AssetError("Không tìm thấy hồ sơ trong công ty.");
  if (before && before.updated_at.toISOString() !== version)
    throw new AssetError("Hồ sơ đã thay đổi. Tải lại trước khi lưu.");
}
export async function audit(
  tx: Prisma.TransactionClient,
  session: SessionUser,
  kind: "tai_san" | "loai_tai_san",
  id: number,
  name: string,
  before: unknown,
  after: unknown,
) {
  await tx.nhat_ky_hoat_dong.create({
    data: {
      company_id: session.companyId,
      account_id: session.userId,
      ten_dang_nhap: session.username,
      ho_ten: session.fullName,
      phan_he: "ASSETS",
      doi_tuong_id: `${kind}:${id}`,
      ten_doi_tuong: name,
      hanh_dong: before ? "UPDATE" : "CREATE",
      mo_ta: `${before ? "Cập nhật" : "Tạo"} ${kind === "tai_san" ? "tài sản" : "loại tài sản"}: ${name}`,
      du_lieu_cu: before ? JSON.parse(JSON.stringify(before)) : Prisma.DbNull,
      du_lieu_moi: JSON.parse(JSON.stringify(after)),
    },
  });
}

export async function saveAssetRow(
  tx: Prisma.TransactionClient,
  session: SessionUser,
  v: z.infer<typeof SaveAssetSchema>,
) {
  await lock(tx, session);
  const before = v.id
    ? await tx.tai_san.findFirst({ where: { id: v.id, company_id: session.companyId }, select: assetSelection })
    : null;
  assertVersion(before, v.id, v.version);
  const purchaseDate =
    v.purchaseDate === undefined ? before?.ngay_mua : v.purchaseDate ? new Date(`${v.purchaseDate}T00:00:00Z`) : null;
  const warrantyUntil =
    v.warrantyUntil === undefined
      ? before?.han_bao_hanh
      : v.warrantyUntil
        ? new Date(`${v.warrantyUntil}T00:00:00Z`)
        : null;
  if (purchaseDate && warrantyUntil && warrantyUntil < purchaseDate)
    throw new AssetError("Hạn bảo hành không được trước ngày mua.");
  if (
    before?.loai_tai_san_id !== v.categoryId &&
    !(await tx.loai_tai_san.count({ where: { id: v.categoryId, company_id: session.companyId, dang_su_dung: true } }))
  )
    throw new AssetError("Chọn loại tài sản còn sử dụng trong công ty.");
  if (
    v.employeeId !== null &&
    before?.nguoi_su_dung_id !== v.employeeId &&
    !(await tx.nhan_su.count({
      where: { id: v.employeeId, company_id: session.companyId, tinh_trang_lam_viec: "ACTIVE" },
    }))
  )
    throw new AssetError("Chỉ giao mới cho nhân sự đang làm việc trong công ty.");
  if (
    v.departmentId !== null &&
    !(await tx.phong_ban.count({ where: { id: v.departmentId, company_id: session.companyId } }))
  )
    throw new AssetError("Phòng quản lý không hợp lệ.");
  if (v.locationId !== null && before?.vi_tri_id !== v.locationId) {
    let current: number | null = v.locationId;
    const seen = new Set<number>();
    while (current !== null) {
      if (seen.has(current)) throw new AssetError("Vị trí không hợp lệ.");
      seen.add(current);
      const row: { parent_id: number | null } | null = await tx.vi_tri.findFirst({
        where: { id: current, company_id: session.companyId, dang_su_dung: true },
        select: { parent_id: true },
      });
      if (!row) throw new AssetError("Vị trí hoặc cấp trên không còn sử dụng.");
      current = row.parent_id;
    }
  }
  const data = {
    ten_tai_san: v.name,
    loai_tai_san_id: v.categoryId,
    phong_quan_ly_id: v.departmentId,
    nguoi_su_dung_id: v.employeeId,
    vi_tri_id: v.locationId,
    tinh_trang: v.condition,
    hinh_thuc_su_dung: v.usage,
    so_serial: v.serial,
    hang_model: v.model,
    ghi_chu: v.notes,
    ngay_mua: purchaseDate,
    han_bao_hanh: warrantyUntil,
    gia_mua: v.purchasePrice,
    thoi_gian_khau_hao_thang: v.depreciationMonths,
    updated_at: new Date(Math.max(Date.now(), (before?.updated_at.getTime() ?? 0) + 1)),
  };
  const after = before
    ? await tx.tai_san.update({ where: { id: before.id }, data, select: assetSelection })
    : await tx.tai_san.create({ data: { ...data, company_id: session.companyId }, select: assetSelection });
  await audit(tx, session, "tai_san", after.id, after.ten_tai_san, before, after);
  return serializeAsset(after);
}

export async function saveAssetCategoryRow(
  tx: Prisma.TransactionClient,
  session: SessionUser,
  v: z.infer<typeof SaveAssetCategorySchema>,
) {
  await lock(tx, session);
  const before = v.id
    ? await tx.loai_tai_san.findFirst({ where: { id: v.id, company_id: session.companyId }, select: categorySelection })
    : null;
  assertVersion(before, v.id, v.version);
  if (before && before.ma_loai !== v.code) throw new AssetError("Mã loại không thể thay đổi.");
  const data = {
    ten_loai: v.name,
    mo_ta: v.description,
    dang_su_dung: v.active,
    khau_hao_mac_dinh_thang: v.defaultDepreciationMonths,
    updated_at: new Date(Math.max(Date.now(), (before?.updated_at.getTime() ?? 0) + 1)),
  };
  const after = before
    ? await tx.loai_tai_san.update({ where: { id: before.id }, data, select: categorySelection })
    : await tx.loai_tai_san.create({
        data: { ...data, company_id: session.companyId, ma_loai: v.code },
        select: categorySelection,
      });
  await audit(tx, session, "loai_tai_san", after.id, after.ten_loai, before, after);
  return after;
}
