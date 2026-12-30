import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession, hasPermission } from "@/lib/auth";
import { leavePeriod, validLeaveYear } from "@/lib/annual-leave";
import { getAnnualLeave } from "@/lib/annual-leave-server";
import { AnnualLeaveManager } from "@/components/employees/AnnualLeaveManager";
import { EmptyPanel } from "@/components/ui/feature-overview";

export const metadata: Metadata = { title: "Quản lý nghỉ phép | SDG ERP" };

export default async function AnnualLeavePage({ searchParams }: {
  searchParams: Promise<{ year?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!hasPermission(session, "HR_LEAVE", "MANAGE"))
    return <EmptyPanel title="Không thể truy cập sổ phép" description="Bạn cần quyền Quản lý nghỉ phép." />;
  const { currentYear } = leavePeriod();
  const year = Number((await searchParams).year ?? currentYear);
  if (!validLeaveYear(year, currentYear)) redirect("/hr/leave");
  return <AnnualLeaveManager key={year} data={await getAnnualLeave(session, year)} />;
}
