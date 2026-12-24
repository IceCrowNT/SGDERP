import { redirect } from "next/navigation";
import { getDeadlineSettings } from "@/actions/contract-deadlines";
import { ContractDeadlineSettings } from "@/components/settings/ContractDeadlineSettings";
import { SettingsAccessDenied, SettingsFrame } from "@/components/settings/SettingsFrame";
import { getSession } from "@/lib/auth";
import { canManageDeadlines } from "@/lib/role-catalog";
import { todayVietnam } from "@/lib/shared/date";

export const metadata = { title: "Cài đặt thông báo | SDG ERP" };

export default async function DeadlineSettingsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canManageDeadlines(session)) return <SettingsAccessDenied />;
  const initial = await getDeadlineSettings();
  if (!initial) return <SettingsAccessDenied />;
  const now = new Date();
  const time = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(now);
  return <SettingsFrame session={session} active="deadlines">
    <ContractDeadlineSettings initial={initial} initialHandoff={`${todayVietnam(now)}T${time}`} />
  </SettingsFrame>;
}
