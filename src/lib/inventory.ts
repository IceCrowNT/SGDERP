import type { InventoryTransactionInput } from "@/lib/validations/inventory";
export const INVENTORY_LABELS: Record<InventoryTransactionInput["operation"], string> = {
  TON_DAU: "Ghi tồn đầu", NHAP: "Nhập hàng", CAP_PHAT: "Cấp phát", THU_HOI: "Thu hồi", CHUYEN_NOI_GIU: "Chuyển nơi giữ",
  DIEU_CHINH_TANG: "Điều chỉnh tăng", DIEU_CHINH_GIAM: "Điều chỉnh giảm", GIAM_DANG_CAP: "Ghi giảm đang cấp", DAO_GIAO_DICH: "Đảo giao dịch",
};
export { createRequestId as createInventoryRequestId } from "./request-id";

// Nơi giữ vật tư có thể là điểm đặt thiết bị, nhưng phải cụ thể hơn tầng hoặc tòa nhà.
export function isInventoryLocationType(type: string) {
  return ["PHONG", "KHU_VUC", "CHO_NGOI", "DIEM_DAT_THIET_BI"].includes(type);
}

export function inventoryDbMessage(error: unknown): string | null {
  // Only expose our bounded business messages, never SQL/context/connection strings.
  const raw = error instanceof Error ? error.message : "";
  const match = raw.match(/Vật tư: ([^\n\r"']{1,250}\.)/u);
  return match?.[1] ?? null;
}

export function inventorySources<T extends { id: number; active: boolean }>(
  stock: { locationId: number | null; quantity: number }[],
  locations: T[],
  operation: InventoryTransactionInput["operation"],
) {
  const quantities = new Map(stock.map(row => [row.locationId, row.quantity]));
  return locations.filter(location => (quantities.get(location.id) ?? 0) > 0 && (operation !== "CAP_PHAT" || location.active));
}
