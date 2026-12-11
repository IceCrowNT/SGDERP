"use server";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { ChatMetadataSchema } from "@/lib/ai-chat";
import { assertChatSources } from "@/lib/ai-chat-server";
import { bulkRowSchema } from "@/lib/ai-asset-preview";
import { AssetPatch } from "@/lib/ai-asset-extension";
import { assertAccess } from "@/lib/ai-asset-extension-server";
import { currentAccountActor } from "@/lib/rbac-server";
import { AssetError, assetSelection, serializeAsset, saveAssetCategoryRow, saveAssetRow } from "@/lib/asset-mutations";
import { InventoryError, saveInventoryCategoryRow } from "@/lib/inventory-category-mutations";
import { LocationError, deleteLocationRow } from "@/lib/location-delete";
import { linkOfficeRoomRow } from "@/lib/office-room-link-mutation";
import { PlacementError, saveOfficePlacementRow } from "@/lib/office-placement-mutation";
import { PlacementSchema } from "@/lib/office-3d/placement";
import { RoomLinkError, RoomLinkSchema } from "@/lib/office-3d/room-link";
import { assetFormValues } from "@/components/assets/asset-form-values";
import { SaveAssetSchema, SaveAssetCategorySchema } from "@/lib/validations/asset";
import { InventoryCategorySchema } from "@/lib/validations/inventory";
import { DeleteLocationSchema } from "@/lib/validations/location";
const confirmInput = z
  .object({
    conversationId: z.number().int().positive(),
    requestId: z.string().uuid(),
    ids: z.array(z.number().int().positive()).min(1).max(100).optional(),
  })
  .strict();
const actionTools: Record<string, string> = {
  bulk: "prepare_bulk_asset_update",
  assetCategory: "prepare_asset_category",
  inventoryCategory: "prepare_inventory_category",
  link: "prepare_office_room_link",
  placement: "prepare_office_placement",
  deleteLocation: "prepare_location_delete",
};
export async function confirmAiAssetChange(input: unknown) {
  const session = await getSession(),
    parsed = confirmInput.safeParse(input);
  if (!session || !parsed.success) return { success: false as const, message: "Đề xuất không hợp lệ." };
  const { conversationId, requestId, ids } = parsed.data;
  try {
    const result = await db.$transaction(
      async (tx) => {
        // The native writers take the same company lock. The receipt commits with every selected update.
        await tx.$queryRaw`SELECT id FROM chung.cong_ty WHERE id=${session.companyId} FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM ai.hoi_thoai_ai WHERE id=${conversationId} AND account_id=${session.userId} AND company_id=${session.companyId} FOR UPDATE`;
        const actor = await currentAccountActor(tx, session);
        const current = { ...session, permissions: actor.permissions };
        const msg = await tx.tin_nhan_ai.findFirst({
          where: {
            hoi_thoai_id: conversationId,
            company_id: session.companyId,
            ma_yeu_cau: requestId,
            vai_tro: "TRO_LY",
            trang_thai: "HOAN_TAT",
            hoi_thoai: { account_id: session.userId, trang_thai: "DANG_MO" },
          },
        });
        if (!msg) throw new AssetError("Mở lại cuộc chat đang có đề xuất này.");
        const meta = ChatMetadataSchema.parse(msg.du_lieu_kem_theo);
        if (meta.extensionCard?.domain !== "assets") throw new AssetError("Không tìm thấy đề xuất.");
        const data = meta.extensionCard.data,
          action = z.string().parse(data.action);
        const trace = [...meta.ngu_canh].reverse().find((t) => t.tool === actionTools[action]);
        if (!trace) throw new AssetError("Thiếu nguồn đề xuất.");
        await assertAccess(tx, current, trace);
        const sources = await tx.tin_nhan_ai.findMany({
          where: { hoi_thoai_id: conversationId, company_id: current.companyId },
          select: { vai_tro: true, trang_thai: true, du_lieu_kem_theo: true },
        });
        await assertChatSources(tx, current, sources);
        if (meta.extensionResult) return meta.extensionResult;
        let id: number | undefined;
        let message: string;
        switch (action) {
          case "bulk": {
            const rows = z.array(bulkRowSchema).parse(data.rows),
              patch = AssetPatch.parse(data.changes);
            const selected = new Set(ids);
            if (!ids?.length || ids.length !== selected.size || ids.some((key) => !rows.some((r) => r.id === key)))
              throw new AssetError("Chọn các dòng trong đề xuất trước khi xác nhận.");
            const stale: string[] = [];
            const updates = [];
            const assets = await tx.tai_san.findMany({
              where: { id: { in: ids }, company_id: session.companyId }, select: assetSelection,
            });
            const byId = new Map(assets.map((asset) => [asset.id, asset]));
            for (const row of rows.filter((row) => selected.has(row.id))) {
              const asset = byId.get(row.id);
              if (!asset || asset.updated_at.toISOString() !== row.version) stale.push(row.name);
              else updates.push(SaveAssetSchema.parse({ ...assetFormValues(serializeAsset(asset)), ...patch }));
            }
            if (stale.length)
              throw new AssetError(`Hồ sơ đã thay đổi: ${stale.join(", ")}. Yêu cầu bảng mới để xem lại.`);
            for (const values of updates) await saveAssetRow(tx, current, values);
            message = `Đã cập nhật ${updates.length} tài sản.`;
            break;
          }
          case "assetCategory":
            id = (await saveAssetCategoryRow(tx, current, SaveAssetCategorySchema.parse(data.values))).id;
            message = "Đã lưu loại tài sản.";
            break;
          case "inventoryCategory":
            id = (await saveInventoryCategoryRow(tx, current, InventoryCategorySchema.parse(data.values))).id;
            message = "Đã lưu loại vật tư.";
            break;
          case "link":
            await linkOfficeRoomRow(tx, current, RoomLinkSchema.parse(data.values));
            message = "Đã liên kết phòng trên mặt bằng.";
            break;
          case "placement":
            id = (await saveOfficePlacementRow(tx, current, PlacementSchema.parse(data.values))).locationId;
            message = "Đã lưu bố trí trong phòng.";
            break;
          case "deleteLocation": {
            const values = DeleteLocationSchema.parse(data.values);
            await deleteLocationRow(tx, current, values);
            id = values.id;
            message = "Đã xóa vị trí.";
            break;
          }
          default:
            throw new AssetError("Loại đề xuất không hợp lệ.");
        }
        const receipt = { ...(id && { id }), ...(action === "bulk" && { selectedIds: ids }), message };
        await tx.tin_nhan_ai.update({
          where: { id: msg.id },
          data: { du_lieu_kem_theo: { ...meta, extensionResult: receipt } },
        });
        return receipt;
      },
      { timeout: 30000 },
    );
    for (const path of ["/", "/assets", "/locations", "/inventory", "/asset-management", "/office-3d", "/departments"])
      revalidatePath(path);
    return { success: true as const, result };
  } catch (e) {
    const known =
      e instanceof AssetError ||
      e instanceof InventoryError ||
      e instanceof LocationError ||
      e instanceof RoomLinkError ||
      e instanceof PlacementError;
    return {
      success: false as const,
      message: known
        ? e.message
        : e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002"
          ? "Mã này đã được sử dụng. Hãy chọn mã khác."
          : "Không thể xác nhận. Kiểm tra quyền và mở lại đề xuất.",
    };
  }
}
