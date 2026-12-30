import { z } from "zod";
import { matchesSearchText } from "./search-text";

export type AnnualLeaveRow = {
  id: number;
  code: string;
  name: string;
  departmentId: number | null;
  department: string;
  position: string;
  startDate: string | null;
  months: (number | null)[];
  unpaid: number | null;
  allowance: number | null;
  used: number | null;
  remaining: number | null;
  version: string;
};

export type AnnualLeaveData = {
  year: number;
  currentYear: number;
  currentMonth: number;
  rows: AnnualLeaveRow[];
  departments: { id: number; name: string; parentId: number | null }[];
};

export function leavePeriod(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    year: "numeric", month: "numeric", timeZone: "Asia/Ho_Chi_Minh",
  }).formatToParts(now);
  return {
    currentYear: Number(parts.find(p => p.type === "year")?.value),
    currentMonth: Number(parts.find(p => p.type === "month")?.value),
  };
}

export function validLeaveYear(year: number, currentYear: number) {
  return Number.isInteger(year) && year >= 2025 && year <= currentYear + 1;
}

export const updateAnnualLeaveSchema = z.object({
  employeeId: z.number().int().positive().max(2147483647),
  year: z.number().int(),
  version: z.string().min(1).max(120),
  field: z.enum(["startDate", "month"]),
  month: z.number().int().min(1).max(12).optional(),
  value: z.string().trim().max(20).nullable(),
}).strict().superRefine(({ field, month, value, year }, ctx) => {
  const invalid = (message: string) => ctx.addIssue({ code: "custom", path: ["value"], message });
  if (!validLeaveYear(year, leavePeriod().currentYear)) return invalid("Năm không hợp lệ.");
  if (field === "startDate") {
    if (month !== undefined) return invalid("Tháng không hợp lệ.");
    if (value !== null && (!z.string().date().safeParse(value).success || value.startsWith("0000-")))
      invalid("Ngày vào làm không hợp lệ.");
    return;
  }
  if (month === undefined) return invalid("Tháng không hợp lệ.");
  if (value === null) return;
  if (!/^(?:\d+([.,][05]0*)?|[.,]50*)$/.test(value)) return invalid("Nhập số ngày từ 0 theo bước 0,5.");
  const limit = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (Number(value.replace(",", ".")) > limit) invalid("Kỳ này chỉ có " + limit + " ngày.");
});

export type AnnualLeaveUpdate = z.infer<typeof updateAnnualLeaveSchema>;

// Dự kiến cuối năm cho trường hợp làm việc liên tục ở mức cơ bản 12 ngày.
export function projectedAllowance(startDate: string | null, year: number) {
  if (!startDate) return null;
  const [startYear, month, day] = startDate.split("-").map(Number);
  if (startYear > year) return 0;
  // Tháng lẻ cần lịch làm việc để xác định có đủ điều kiện tính trọn tháng.
  if (startYear === year) return day === 1 ? 13 - month : null;
  return 12 + Math.floor((year - startYear) / 5);
}

export function leaveTotals(allowance: number | null, months: (number | null)[]) {
  const known = months.filter(value => value !== null);
  const used = known.length ? known.reduce((sum, days) => sum + days, 0) : null;
  if (allowance === null || used === null) return { used, remaining: null, unpaid: null };
  // Đã dùng gồm toàn bộ ngày nghỉ trong kỳ, kể cả phần vượt quỹ phép năm.
  return { used, remaining: Math.max(0, allowance - used), unpaid: Math.max(0, used - allowance) };
}

export function filterAnnualLeaveRows(
  data: AnnualLeaveData,
  { departmentId, q, missing }: { departmentId?: number; q?: string; missing?: boolean },
) {
  const branch = new Set<number>();
  if (departmentId !== undefined) {
    branch.add(departmentId);
    for (const id of branch) {
      for (const item of data.departments) if (item.parentId === id) branch.add(item.id);
    }
  }
  return data.rows.filter(row =>
    (!missing || !row.startDate)
    && (!branch.size || (row.departmentId !== null && branch.has(row.departmentId)))
    && (!q || matchesSearchText(row.name + " " + row.code, q))
  );
}
