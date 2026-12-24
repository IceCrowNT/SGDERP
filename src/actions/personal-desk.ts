"use server";

import { z } from "zod";
import { getAnnualDeskWork } from "@/actions/annual-plan";
import type { AnnualWorkRow } from "@/lib/annual-plan";
import { getSession } from "@/lib/auth";
import { dashboardViews, getDashboardInbox, type DashboardInbox } from "@/lib/dashboard-inbox";
import { canAnnualPlan } from "@/lib/role-catalog";

export type PersonalDesk = Omit<DashboardInbox, "rows"> & {
  rows: Array<DashboardInbox["rows"][number] | { kind: "plan"; item: AnnualWorkRow }>;
  annualTotal: number;
  annualError?: string;
};
export type PersonalDeskResult = { success: true; data: PersonalDesk } | { success: false; message: string };

const viewSchema = z.enum(dashboardViews);

export async function getPersonalDesk(view: string): Promise<PersonalDeskResult> {
  const session = await getSession();
  if (!session) return { success: false, message: "Vui lòng đăng nhập lại." };
  const parsed = viewSchema.safeParse(view);
  if (!parsed.success) return { success: false, message: "Góc nhìn không hợp lệ." };

  try {
    // Chỉ đọc danh sách của góc nhìn đang mở. Lịch và biểu đồ cần cả các mục sau trang đầu.
    const inbox = await getDashboardInbox(session, parsed.data, undefined, "all");
    const data: PersonalDesk = { ...inbox, annualTotal: 0 };
    if (session.isActiveEmployee && canAnnualPlan(session.annualPlanActions, "UPDATE")) {
      const annual = await getAnnualDeskWork(inbox.view === "actionable");
      data.available = true;
      if (!annual.success) {
        // Nếu kế hoạch gặp lỗi, người dùng vẫn mở được các hồ sơ còn lại.
        data.annualError = annual.message;
      } else {
        data.annualTotal = annual.data.total;
        data.filters = inbox.filters.map(f => f.key === "actionable" ? { ...f, count: f.count + data.annualTotal } : f);
        for (const item of annual.data.rows) data.rows.push({ kind: "plan", item });
        data.total = data.rows.length;
      }
    }
    return { success: true, data };
  } catch (error) {
    console.error("[personal-desk]", error instanceof Error ? error.name : "unknown");
    return { success: false, message: "Chưa tải được Bàn làm việc. Vui lòng thử lại." };
  }
}
