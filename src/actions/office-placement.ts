"use server";
import { PlacementError, saveOfficePlacementRow } from "@/lib/office-placement-mutation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getSession, hasPermission } from "@/lib/auth";
import { PlacementSchema,  } from "@/lib/office-3d/placement";

export async function saveOfficePlacement(input: unknown) {
  const session = await getSession();
  if (!session || !hasPermission(session, "LOCATIONS", "MANAGE"))
    return { success: false as const, message: "Bạn không có quyền quản lý vị trí." };
  const parsed = PlacementSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, message: "Kiểm tra các trường được đánh dấu.", fieldErrors: parsed.error.flatten().fieldErrors };
  const v = parsed.data;
  try {
    const result = await db.$transaction(tx => saveOfficePlacementRow(tx, session, v));
    for (const route of ["/system","/locations","/office-3d","/office-3d/hcns"]) revalidatePath(route);
    return { success:true as const, ...result };
  } catch (error) {
    return { success:false as const, message:error instanceof PlacementError ? error.message : "Chưa lưu được vị trí. Hãy cập nhật dữ liệu, kiểm tra quyền và thử lại." };
  }
}
