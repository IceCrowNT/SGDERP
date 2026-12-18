import { dateInput, isValidCalendarDate, todayVietnam } from "./shared/date";

export function assetDepreciation(purchase: Date | string | null, months: number | null, price?: string | null, asOf = todayVietnam()) {
  const startDate = dateInput(purchase);
  if (!isValidCalendarDate(startDate, 1000) || !months || !Number.isInteger(months) || months < 1 || months > 1200 || !isValidCalendarDate(asOf, 1000)) return null;
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(start);
  end.setUTCDate(1); end.setUTCMonth(end.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  end.setUTCDate(Math.min(start.getUTCDate(), lastDay));
  const totalDays = Math.round((end.getTime() - start.getTime()) / 86400000);
  const daysLeft = Math.min(totalDays, Math.max(0, Math.round((end.getTime() - new Date(`${asOf}T00:00:00Z`).getTime()) / 86400000)));
  const remainingPercent = Math.round(daysLeft / totalDays * 100);
  const remainingValue = price && /^\d+$/.test(price)
    ? ((BigInt(price) * BigInt(daysLeft) + BigInt(Math.floor(totalDays / 2))) / BigInt(totalDays)).toString() : null;
  return { remainingPercent, remainingValue, endDate: `${end.getUTCFullYear()}-${String(end.getUTCMonth() + 1).padStart(2, "0")}-${String(end.getUTCDate()).padStart(2, "0")}`, completed: daysLeft === 0,
    tone: remainingPercent > 50 ? "green" as const : remainingPercent > 20 ? "yellow" as const : "red" as const };
}
