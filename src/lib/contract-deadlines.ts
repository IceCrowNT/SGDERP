import { z } from "zod";

const approval = "Duyệt nội bộ";
const review = "Thẩm định lần đầu";
const reassess = "Thẩm định lại";

// Một vai trò có thể tham gia nhiều bước với thời lượng khác nhau.
export const deadlineSteps = [
  { key: "CHO_TRUONG_BO_PHAN", group: approval, label: "Trưởng bộ phận", days: 1 },
  { key: "CHO_TRUONG_PHONG", group: approval, label: "Trưởng phòng", days: 1 },
  { key: "CHO_DUYET_KHDT", group: approval, label: "Trưởng phòng KHĐT", days: 1 },
  { key: "CHO_DUYET_BQLDA", group: approval, label: "Ban Quản lý dự án", days: 1 },
  { key: "THAM_DINH_PHAP_CHE", group: review, label: "Pháp chế", days: 2 },
  { key: "KE_TOAN_TRUONG", group: review, label: "Kế toán trưởng", days: 2 },
  { key: "TRUONG_PHONG_KE_TOAN", group: review, label: "Trưởng phòng Kế toán", days: 2 },
  { key: "LAI_PHAP_CHE", group: reassess, label: "Pháp chế", days: 2 },
  { key: "LAI_KE_TOAN_TRUONG", group: reassess, label: "Kế toán trưởng", days: 2 },
  { key: "LAI_TRUONG_PHONG_KE_TOAN", group: reassess, label: "Trưởng phòng Kế toán", days: 2 },
  { key: "DUYET_DONG_THOI", group: "Duyệt đồng thời", label: "Hạn chung cho bốn vai trò", days: 1 },
  { key: "CHO_LUU_TRU", group: "Lưu trữ", label: "Kiểm tra bản quét", days: 2 },
] as const;

export type DeadlineKey = (typeof deadlineSteps)[number]["key"];
export type DeadlineDays = Record<DeadlineKey, number>;
export type DeadlineSettings = { version: number | null; days: DeadlineDays };

const duration = z.number({ required_error: "Nhập số ngày.", invalid_type_error: "Nhập số ngày." })
  .int("Nhập số ngày nguyên.").min(1, "Cần ít nhất 1 ngày.").max(32767, "Tối đa 32.767 ngày.");
export const deadlineDaysSchema = z.object(Object.fromEntries(
  deadlineSteps.map(({ key }) => [key, duration]),
) as Record<DeadlineKey, typeof duration>).strict();
export const defaultDeadlineDays = deadlineDaysSchema.parse(
  Object.fromEntries(deadlineSteps.map(({key, days}) => [key, days])),
);

export function deadlineKey(step: string, role: string) {
  // Hạn kiểm tra mở khi nhập tệp, không mở lúc giao người khác quét.
  if (step === "CHO_LUU_TRU" && role !== "VAN_THU") return;
  const code = step === "THAM_DINH_LAI" ? "LAI_" + role : step;
  return deadlineSteps.find(item => item.key === code)?.key;
}

export function usesFullSaturday(key: DeadlineKey, departmentInBoard: boolean) {
  if (key === "CHO_DUYET_BQLDA") return true;
  return (key === "CHO_TRUONG_BO_PHAN" || key === "CHO_TRUONG_PHONG" || key === "DUYET_DONG_THOI")
    && departmentInBoard;
}

const day = 86_400_000;
const vietnamOffset = 7 * 3_600_000;

export function contractDueAt(start: Date, days: number, fullSaturday: boolean) {
  duration.parse(days);
  // Giữ giờ bàn giao tại Việt Nam. Đếm ngày cùng giờ, bỏ qua tuần trọn để cả hạn dài cũng chỉ cần tối đa 7 lượt.
  const local = new Date(start.getTime() + vietnamOffset);
  const minute = local.getUTCHours() * 60 + local.getUTCMinutes();
  const saturday = fullSaturday || (minute >= 450 && minute <= 690);
  const perWeek = saturday ? 6 : 5;
  const weeks = Math.floor((days - 1) / perWeek);
  let offset = weeks * 7;
  let left = days - weeks * perWeek;
  while (left > 0) {
    const weekday = (local.getUTCDay() + ++offset) % 7;
    if (weekday !== 0 && (saturday || weekday !== 6)) left--;
  }
  return new Date(start.getTime() + offset * day);
}

export function contractReminderAt(start: Date, days: number, fullSaturday: boolean) {
  // Cùng lịch lúc bàn giao, kể cả khi một ngày làm việc lùi qua cuối tuần.
  if (days > 1) return contractDueAt(start, days - 1, fullSaturday);
  const due = contractDueAt(start, days, fullSaturday);
  const morning = new Date(+due + vietnamOffset);
  morning.setUTCHours(7, 30, 0, 0);
  const reminder = new Date(+morning - vietnamOffset);
  return start < reminder && reminder < due ? reminder : null;
}

export function previewDeadline(key: DeadlineKey, days: number, localDateTime: string, fullSaturday: boolean) {
  if (!duration.safeParse(days).success || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(localDateTime)) return null;
  const local = new Date(localDateTime + ":00Z");
  if (!Number.isFinite(+local) || local.toISOString().slice(0,16) !== localDateTime) return null;
  return contractDueAt(new Date(+local - vietnamOffset), days, usesFullSaturday(key, fullSaturday));
}

export const formatDeadline = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric",
});
