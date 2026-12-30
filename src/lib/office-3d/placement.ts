import { z } from "zod";
import { BUILDING_ROOMS, HCNS_BUILDING_KEY, isManageableSpace } from "./building-layout";
import { HCNS_PARTITION_Z } from "./hcns-layout";

export const PlacementSchema = z.object({
  roomKey: z.string().min(1).max(80),
  roomId: z.number().int().positive(),
  name: z.string().trim().min(1, "Nhập tên vị trí.").max(255),
  kind: z.enum(["BAN", "DIEM"]),
  model: z.enum(["MAC_DINH", "QUAY_LE_TAN", "BAN_TONG_GIAM_DOC"]).optional(),
  chair: z.enum(["XAM", "HONG"]).nullish(),
  locationId: z.number().int().positive().optional(),
  x: z.number().finite().min(-100).max(100),
  z: z.number().finite().min(-100).max(100),
  width: z.number().finite().min(.1).max(10).optional(),
  depth: z.number().finite().min(.1).max(10).optional(),
  angle: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
  id: z.number().int().positive().optional(),
  version: z.string().datetime().optional(),
  locationVersion: z.string().datetime().optional(),
}).strict().refine(v => !v.model || v.model === "MAC_DINH" || v.kind === "BAN", {message:"Mẫu bàn chỉ dùng cho bàn làm việc.",path:["model"]})
.refine(v => !v.locationId || Boolean(v.locationVersion), {message:"Tải lại vị trí trước khi đặt model.",path:["locationId"]}).refine(v => !v.chair || (v.kind === "BAN" && (!v.model || v.model === "MAC_DINH")),
  { message: "Chỉ chọn ghế cho bàn tiêu chuẩn.", path: ["chair"] })
.refine(v => !v.id || (v.version && v.locationVersion), "Cần tải lại thông tin trước khi sửa.");
export type PlacementInput = z.infer<typeof PlacementSchema>;
export type PlacementModel = NonNullable<PlacementInput["model"]>;
export type ChairModel = NonNullable<PlacementInput["chair"]>;
export const deskNames: Record<PlacementModel, string> = {
  MAC_DINH: "Tiêu chuẩn", QUAY_LE_TAN: "Quầy lễ tân", BAN_TONG_GIAM_DOC: "Bàn Tổng giám đốc",
};
export const chairNames: Record<ChairModel, string> = { XAM: "Ghế xám", HONG: "Ghế hồng" };
export type PlacementShape = Pick<PlacementInput, "kind" | "x" | "z" | "angle" | "width" | "depth" | "model" | "chair">;
export type PlacementDraft = Omit<PlacementInput, "x" | "z"> & { point: { x: number; z: number } | null };
export const objectKey = (id: number) => `object-${id}`;
export const isObjectKey = (key: string | null): key is string => Boolean(key && /^object-[1-9]\d*$/.test(key));
export function placementSize(value: PlacementShape["kind"] | Pick<PlacementShape,"kind"|"width"|"depth"|"model">): readonly [number,number] {
  const v = typeof value === "string" ? {kind:value} : value;
  return [v.width ?? (v.model === "QUAY_LE_TAN" ? 2.6 : v.model === "BAN_TONG_GIAM_DOC" ? 2.4 : v.kind === "BAN" ? 1.6 : .7), v.depth ?? (v.model === "QUAY_LE_TAN" ? 1.1 : v.model === "BAN_TONG_GIAM_DOC" ? 1.2 : v.kind === "BAN" ? .8 : .7)];
}
type Rect = { x: number; z: number; width: number; depth: number };
function rectangle(v: PlacementShape): Rect {
  const [width, depth] = placementSize(v);
  return { x: v.x, z: v.z, width: v.angle % 180 ? depth : width, depth: v.angle % 180 ? width : depth };
}
function inside(x: number, z: number, polygon: readonly (readonly number[])[]) {
  let yes = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [a, b] = polygon[i], [c, d] = polygon[j];
    if ((b > z) !== (d > z) && x < (c - a) * (z - b) / (d - b) + a) yes = !yes;
  }
  return yes;
}
function overlaps(a: Rect, b: Rect) {
  return Math.abs(a.x - b.x) < (a.width + b.width) / 2 + 0.01 && Math.abs(a.z - b.z) < (a.depth + b.depth) / 2 + 0.01;
}
// Check the entire footprint, including concave corners, with a small wall clearance.
export function placementError(roomKey: string, value: PlacementShape, others: PlacementShape[] = []): string | null {
  const room = BUILDING_ROOMS.find(r => r.key === roomKey);
  if (!room || !isManageableSpace(room)) return "Chỉ thêm vị trí trong phòng đã có mặt bằng.";
  if (![value.x, value.z].every(Number.isFinite)) return "Chọn điểm đặt trên mặt bằng.";
  const rect = rectangle(value);
  const left = rect.x - rect.width / 2 - 0.12, right = rect.x + rect.width / 2 + 0.12;
  const top = rect.z - rect.depth / 2 - 0.12, bottom = rect.z + rect.depth / 2 + 0.12;
  const polygon = room.outline;
  if (![[left, top], [left, bottom], [right, top], [right, bottom]].every(([x,z]) => inside(x,z,polygon)) ||
    polygon.some(([x,z]) => x > left && x < right && z > top && z < bottom))
    return "Đặt vật thể gọn bên trong phòng, cách tường một khoảng nhỏ.";
  if (roomKey === HCNS_BUILDING_KEY) {
    if (top < HCNS_PARTITION_Z + 0.15 && bottom > HCNS_PARTITION_Z - 0.15)
      return "Giữ trống vách ngăn và lối đi giữa hai khu vực HCNS.";
  }
  if (others.some(v => overlaps(rect, rectangle(v)))) return "Vị trí này trùng với vật thể đã thêm. Hãy chọn chỗ khác.";
  return null;
}

// Nhãn và hình người dùng cùng tọa độ. Một ghế chỉ có một người ngồi,
// người còn lại đứng bên cạnh nếu nhiều nhân sự dùng chung vị trí.
export function occupantPosition(desk: Pick<PlacementShape, "kind" | "depth" | "chair">, index: number, count: number) {
  const seated = Boolean(desk.chair) && index === 0;
  const x = desk.chair ? [0, -.57, .57][index] : (index - (count - 1) / 2) * .48;
  const z = desk.kind === "BAN" ? (desk.depth ?? .8) / 2 + (seated ? .305 : .2) : .6;
  return { x, z, seated };
}
