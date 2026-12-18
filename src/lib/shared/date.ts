type CalendarDate = Date | string | null | undefined;

const vietnamCalendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit",
});

// Dùng cho thời điểm xảy ra sự kiện. Đầu ngày ở Việt Nam vẫn có thể là hôm qua theo UTC.
export function todayVietnam(now = new Date()): string {
  return vietnamCalendar.format(now);
}

// Ngày lịch trong cột DATE đã được Prisma trả về ở 0 giờ UTC. Giữ nguyên ngày khi điền biểu mẫu.
export function dateInput(value: CalendarDate): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value?.slice(0, 10) ?? "";
}

export function isValidCalendarDate(value: string, minYear = 1): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number(value.slice(0, 4)) < minYear) return false;
  // Date có thể tự chuyển ngày 31/4 sang tháng sau, nên phải đối chiếu với ngày đã nhập.
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && dateInput(date) === value;
}

export function formatCalendarDate(value: CalendarDate, empty = ""): string {
  const date = dateInput(value);
  return date ? date.split("-").reverse().join("/") : empty;
}
