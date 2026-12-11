import { z } from "zod";
import { hasPermission, type SessionUser } from "./auth";
import type { AiJob } from "./validations/ai-governance";
import { assetFinanceFields } from "./validations/asset";
import { ASSET_CONDITIONS, ASSET_USAGES } from "./asset-labels";

const id = z.number().int().positive().max(2147483647);
export const AssetPatch = z
  .object({
    ...assetFinanceFields,
    notes: z.string().trim().max(4000).nullable().optional(),
    condition: z.enum(["CHUA_XAC_NHAN", "BINH_THUONG", "HONG", "DANG_SUA", "NGUNG_SU_DUNG"]).optional(),
    usage: z.enum(["CHUA_XAC_DINH", "CA_NHAN", "DUNG_CHUNG", "CHUA_PHAN_BO"]).optional(),
    locationId: id.nullable().optional(),
    departmentId: id.nullable().optional(),
    employeeId: id.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Chọn ít nhất một trường cần đổi.");
export const BulkAssetInput = z.object({ ids: z.array(id).min(1).max(100), changes: AssetPatch }).strict();
export const assetFieldLabels = {
  purchaseDate: "Ngày mua",
  purchasePrice: "Giá mua (đồng)",
  warrantyUntil: "Hạn bảo hành",
  depreciationMonths: "Khấu hao (tháng)",
  condition: "Tình trạng",
  usage: "Hình thức sử dụng",
  locationId: "Vị trí",
  departmentId: "Phòng quản lý",
  employeeId: "Người sử dụng",
  notes: "Ghi chú",
};
const integer = { type: "integer", minimum: 1 },
  str = { type: "string" };
const nullableId = { type: ["integer", "null"], minimum: 1 };
function tool(name: string, description: string, properties: Record<string, unknown>, required: string[]) {
  return {
    type: "function" as const,
    name,
    description,
    strict: false,
    parameters: { type: "object", properties, required, additionalProperties: false },
  };
}
export const tools = [
  tool(
    "inspect_assets",
    "Đọc cùng lúc các trường được yêu cầu của tối đa 100 tài sản theo các ID đã tra. Dùng khi người dùng hỏi cả nhóm có đủ thông tin chưa.",
    {
      ids: { type: "array", items: integer, minItems: 1, maxItems: 100 },
      fields: { type: "array", items: { type: "string", enum: Object.keys(assetFieldLabels) }, minItems: 1 },
    },
    ["ids", "fields"],
  ),
  tool(
    "prepare_bulk_asset_update",
    "Sửa nhiều hồ sơ tài sản theo cùng thay đổi. Tra mã bằng search_assets trước. Chỉ gửi các trường cần đổi; null để bỏ giá trị. Người dùng chọn các dòng và xác nhận bảng trước–sau.",
    {
      ids: { type: "array", items: integer, maxItems: 100 },
      changes: {
        type: "object",
        additionalProperties: false,
        properties: {
          purchaseDate: { type: ["string", "null"] },
          purchasePrice: { type: ["string", "null"] },
          warrantyUntil: { type: ["string", "null"] },
          depreciationMonths: nullableId,
          notes: { type: ["string", "null"] },
          condition: { type: "string", enum: Object.keys(ASSET_CONDITIONS) },
          usage: { type: "string", enum: Object.keys(ASSET_USAGES) },
          locationId: nullableId,
          departmentId: nullableId,
          employeeId: nullableId,
        },
      },
    },
    ["ids", "changes"],
  ),
  ...(["asset", "inventory"] as const).map((kind) =>
    tool(
      `prepare_${kind}_category`,
      `Tạo hoặc cập nhật loại ${kind === "asset" ? "tài sản" : "vật tư"}. Chỉ gửi các trường cần sửa. Trước khi tạo cần tên, mã và với vật tư cần kind.`,
      {
        id: integer,
        name: str,
        code: str,
        description: str,
        active: { type: "boolean" },
        ...(kind === "asset"
          ? { defaultDepreciationMonths: nullableId }
          : { kind: { type: "string", enum: ["TIEU_HAO", "PHU_KIEN"] } }),
      },
      [],
    ),
  ),
  tool("get_asset_history", "Xem lịch sử cập nhật một tài sản.", { id: integer }, ["id"]),
  tool("get_location_history", "Xem lịch sử một vị trí.", { id: integer }, ["id"]),
  tool(
    "prepare_location_delete",
    "Kiểm tra các ràng buộc và người bị bỏ gán trước khi xóa một vị trí.",
    { id: integer },
    ["id"],
  ),
  tool(
    "lookup_office_rooms",
    "Tìm phòng trên mặt bằng 3D, vị trí liên kết, vật thể và vị trí khả dụng. Gửi roomKey để đọc chi tiết trước khi lập đề xuất.",
    { roomKey: str },
    [],
  ),
  tool(
    "prepare_office_room_link",
    "Lập đề xuất liên kết phòng trên mặt bằng với vị trí còn dùng.",
    { roomKey: str, locationId: integer },
    ["roomKey", "locationId"],
  ),
  tool(
    "prepare_office_placement",
    "Đặt bàn hoặc điểm thiết bị, hoặc thay đổi bố trí vật thể trong phòng 3D. Tọa độ theo mét trong phòng.",
    {
      roomKey: str,
      id: integer,
      locationId: integer,
      name: str,
      kind: { type: "string", enum: ["BAN", "DIEM"] },
      model: { type: "string", enum: ["MAC_DINH", "QUAY_LE_TAN", "BAN_TONG_GIAM_DOC"] },
      x: { type: "number" },
      z: { type: "number" },
      angle: { type: "integer", enum: [0, 90, 180, 270] },
    },
    ["roomKey", "name", "kind", "x", "z", "angle"],
  ),
];
export function canUse(s: SessionUser, job: AiJob, name: string) {
  if (!tools.some((t) => t.name === name)) return false;
  const write = name.startsWith("prepare_");
  const area = name.includes("inventory") ? "INVENTORY" : name.includes("asset") ? "ASSETS" : "LOCATIONS";
  return (!write || job !== "LOOKUP") && hasPermission(s, area, write ? "MANAGE" : "VIEW");
}
