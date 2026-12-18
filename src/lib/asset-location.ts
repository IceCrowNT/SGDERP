import type { ASSET_CONDITIONS } from "./asset-labels";
import { isLocationBranchActive, type LocationRow } from "./location-tree";

export type LocationAsset = {
  id: number;
  code: string;
  name: string;
  category: string;
  categoryCode: string;
  condition: keyof typeof ASSET_CONDITIONS;
  locationId: number | null;
  version: string;
};
export type AssetLocation = Pick<LocationRow, "id" | "parent_id" | "ten_vi_tri" | "dang_su_dung">;

// Có thể đặt tài sản ở mọi loại vị trí còn hiệu lực, kể cả điểm đặt thiết bị.
export function isAvailableAssetLocation(id: number, rows: AssetLocation[]) {
  return isLocationBranchActive(id, rows);
}
