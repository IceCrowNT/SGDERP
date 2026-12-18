export type LocationRow = {
  id: number;
  ma_vi_tri: string;
  ten_vi_tri: string;
  loai_vi_tri: string;
  parent_id: number | null;
  mo_ta: string | null;
  dang_su_dung: boolean;
  version: string;
};

// Vị trí chỉ còn hiệu lực khi đi được đến gốc và mọi cấp đều đang sử dụng.
// Thiếu cấp cha hoặc gặp vòng lặp thì không cho chọn vị trí này.
export function isLocationBranchActive(
  id: number,
  rows: readonly Pick<LocationRow, "id" | "parent_id" | "dang_su_dung">[],
) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const seen = new Set<number>();
  let row = byId.get(id);
  while (row) {
    if (!row.dang_su_dung || seen.has(row.id)) return false;
    if (row.parent_id === null) return true;
    seen.add(row.id);
    row = byId.get(row.parent_id);
  }
  return false;
}

export function locationPath(
  id: number,
  rows: Pick<LocationRow, "id" | "parent_id" | "ten_vi_tri">[],
) {
  const map = new Map(rows.map((r) => [r.id, r]));
  const names: string[] = [],
    seen = new Set<number>();
  let node = map.get(id);
  while (node && !seen.has(node.id)) {
    seen.add(node.id);
    names.unshift(node.ten_vi_tri);
    node = node.parent_id === null ? undefined : map.get(node.parent_id);
  }
  return names.join(" / ");
}
export function descendantIds(
  id: number,
  rows: Pick<LocationRow, "id" | "parent_id">[],
) {
  const found = new Set<number>([id]);
  const queue = [id];
  while (queue.length) {
    const parent = queue.shift();
    for (const row of rows)
      if (row.parent_id === parent && !found.has(row.id)) {
        found.add(row.id);
        queue.push(row.id);
      }
  }
  return found;
}
