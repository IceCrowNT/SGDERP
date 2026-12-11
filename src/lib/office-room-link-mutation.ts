import type { z } from "zod";
import { Prisma } from "@prisma/client";
import type { SessionUser } from "./auth";
import { currentActor } from "./rbac-server";
import { readBuildingMapping } from "./office-3d/building-mapping-server";
import { RoomLinkSchema, RoomLinkError, roomLinkOptions } from "./office-3d/room-link";

export const selection = {
  id: true,
  company_id: true,
  parent_id: true,
  ten_vi_tri: true,
  loai_vi_tri: true,
  dang_su_dung: true,
  mo_ta: true,
} as const;

export async function linkOfficeRoomRow(
  tx: Prisma.TransactionClient,
  session: SessionUser,
  value: z.infer<typeof RoomLinkSchema>,
) {
  await tx.$queryRaw`SELECT id FROM chung.cong_ty WHERE id = ${session.companyId} FOR UPDATE`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(260126, ${session.companyId}::int)`;
  await currentActor(tx, session, "LOCATIONS");
  const mapping = await readBuildingMapping(session.companyId, tx);
  const rows = await tx.vi_tri.findMany({ where: { company_id: session.companyId }, select: selection });
  const choices = roomLinkOptions(mapping, rows, value.roomKey);
  const room = choices.rooms.find((r) => r.id === value.locationId);
  if (!room)
    throw new RoomLinkError(
      "Vị trí không còn hợp lệ: cần phòng đang dùng, đúng tầng và chưa liên kết. Hãy tải lại danh sách.",
    );
  const link = await tx.lien_ket_phong_3d.create({
    data: { company_id: session.companyId, khoa_phong: value.roomKey, vi_tri_id: room.id },
  });
  await tx.nhat_ky_hoat_dong.create({
    data: {
      company_id: session.companyId,
      account_id: session.userId,
      ten_dang_nhap: session.username,
      ho_ten: session.fullName,
      phan_he: "LOCATIONS",
      hanh_dong: "CREATE",
      doi_tuong_id: `lien_ket_phong_3d:${link.id}`,
      ten_doi_tuong: room.name,
      mo_ta: "Liên kết phòng trên mô hình 3D với vị trí",
      du_lieu_moi: { khoa_phong: value.roomKey, vi_tri_id: room.id },
    },
  });
}
