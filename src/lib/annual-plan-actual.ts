import type { AnnualActualPeriod, AnnualStatus } from "./annual-plan";
import { todayVietnam } from "./asset-depreciation";

export type AnnualProgressChange = {
  previous: AnnualStatus | null;
  status: AnnualStatus;
  at: Date;
};

/** Các lần đổi trạng thái theo thứ tự ghi nhận, chỉ trong phạm vi người xem. */
export function annualActualPeriods(
  changes: AnnualProgressChange[],
  currentStatus: AnnualStatus | null,
  completedAt: Date | null,
): AnnualActualPeriod[] {
  const periods: AnnualActualPeriod[] = [];
  let start: string | null = null;
  let lastCompletion: AnnualActualPeriod | null = null;
  for (const change of changes) {
    if (change.previous === change.status) continue;
    const day = todayVietnam(change.at);
    // Chỉ nối hai mốc nếu trạng thái trước cho thấy đây vẫn là cùng lượt thực hiện.
    if (change.previous !== "DANG_THUC_HIEN") start = null;
    lastCompletion = null;
    if (change.status === "DANG_THUC_HIEN") {
      start = day;
    } else {
      if (change.status === "HOAN_THANH") {
        lastCompletion = { start, end: day };
        periods.push(lastCompletion);
      } else if (start) {
        periods.push({ start, end: day });
      }
      start = null;
    }
  }
  if (currentStatus === "DANG_THUC_HIEN" && start) periods.push({ start, end: null });
  if (currentStatus === "HOAN_THANH" && completedAt) {
    const end = todayVietnam(completedAt);
    // Ngày báo xong vẫn có giá trị khi dữ liệu cũ thiếu nhật ký bắt đầu.
    if (lastCompletion) lastCompletion.end = end;
    else periods.push({ start, end });
  }
  return periods;
}
