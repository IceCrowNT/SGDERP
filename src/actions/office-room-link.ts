"use server";
import { selection, linkOfficeRoomRow } from "@/lib/office-room-link-mutation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getSession, hasPermission } from "@/lib/auth";
import { readBuildingMapping } from "@/lib/office-3d/building-mapping-server";
import { RoomLinkSchema, RoomLinkError, roomLinkOptions } from "@/lib/office-3d/room-link";

export async function getRoomLinkOptions(roomKey: string) {
  const session = await getSession();
  if (!session || !hasPermission(session,"LOCATIONS","MANAGE"))
    return {success:false as const,message:"Bạn không có quyền quản lý vị trí."};
  if (!RoomLinkSchema.shape.roomKey.safeParse(roomKey).success)
    return {success:false as const,message:"Phòng không hợp lệ."};
  try {
    const mapping = await readBuildingMapping(session.companyId,db);
    const rows = await db.vi_tri.findMany({where:{company_id:session.companyId},select:selection});
    return {success:true as const,...roomLinkOptions(mapping,rows,roomKey)};
  } catch(error) {
    return {success:false as const,message:error instanceof RoomLinkError ? error.message : "Chưa tải được danh sách vị trí. Hãy thử lại."};
  }
}

export async function linkOfficeRoom(input: unknown) {
  const session = await getSession();
  if (!session || !hasPermission(session,"LOCATIONS","MANAGE"))
    return {success:false as const,message:"Bạn không có quyền quản lý vị trí."};
  const parsed = RoomLinkSchema.safeParse(input);
  if (!parsed.success) return {success:false as const,message:"Chọn vị trí phòng cần liên kết.",fieldErrors:parsed.error.flatten().fieldErrors};
  const value = parsed.data;
  try {
    await db.$transaction(tx => linkOfficeRoomRow(tx, session, value));
    revalidatePath("/office-3d");
    revalidatePath("/office-3d/hcns");
    return {success:true as const};
  } catch(error) {
    return {success:false as const,message:error instanceof RoomLinkError ? error.message : "Chưa lưu được liên kết. Kiểm tra quyền và tải lại dữ liệu trước khi thử lại."};
  }
}
