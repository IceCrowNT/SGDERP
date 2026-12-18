import { isLocationBranchActive, type LocationRow } from "./location-tree";

export type WorkLocation = Pick<LocationRow, "id" | "parent_id" | "ten_vi_tri" | "loai_vi_tri" | "dang_su_dung">;
export type LocationEmployee = {
  id: number;
  name: string;
  department: string | null;
  status: string;
  locationId: number | null;
  version: string;
};

export class WorkLocationError extends Error {
  constructor(
    message: string,
    public readonly code: "STALE" | "CONFIRM_MOVE" | "INVALID",
  ) {
    super(message);
  }
}

// Hai nơi gán nhân sự cùng kiểm tra điều kiện chuyển chỗ trước khi lưu.
export function assertWorkLocationChange(input: {
  currentId: number | null;
  targetId: number | null;
  currentVersion: string;
  expectedVersion?: string;
  status: string;
  confirmMove?: boolean;
}) {
  if (input.currentVersion !== input.expectedVersion)
    throw new WorkLocationError(
      "Hồ sơ đã thay đổi. Hãy chọn lại nhân sự để xác nhận vị trí mới nhất.",
      "STALE",
    );
  if (input.currentId === input.targetId) return;
  if (input.targetId !== null && input.status !== "ACTIVE")
    throw new WorkLocationError("Chỉ gán vị trí mới cho nhân sự đang làm việc.", "INVALID");
  if (input.currentId !== null && input.targetId !== null && !input.confirmMove)
    throw new WorkLocationError("Nhân sự đã có vị trí. Vui lòng xác nhận chuyển vị trí.", "CONFIRM_MOVE");
}
export function isAvailableWorkLocation(id: number, rows: WorkLocation[]) {
  const current = rows.find((row) => row.id === id);
  if (!current || !["PHONG", "KHU_VUC", "CHO_NGOI"].includes(current.loai_vi_tri)) return false;
  return isLocationBranchActive(id, rows);
}
