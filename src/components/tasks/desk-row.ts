import type { DeskInbox } from "./desk-inbox";
import { formatDeadline } from "@/lib/contract-deadlines";
import { formatCalendarDate } from "@/lib/shared/date";
import { taskDetailHref } from "@/lib/task-navigation";
import { workflowDetailHref } from "@/lib/return-navigation";

const date = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short" });
const time = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" });
function deadlineLabel(value: number, now: number) {
  if (value < now) return `Quá hạn · ${date.format(value)}`;
  if (date.format(value) === date.format(now)) return `Hôm nay · ${time.format(value)}`;
  if (value - now <= 72 * 3_600_000) return `Sắp đến · ${date.format(value)}`;
  return date.format(value);
}
export function describeRow(row: DeskInbox["rows"][number], returnHref: string, now: number, showUpdated: boolean) {
  if (row.kind === "plan") {
    const item = row.item;
    // Hạn kế hoạch chỉ có ngày. Cả danh sách và lịch đều tính hết ngày ở Việt Nam.
    const deadline = !showUpdated && item.due ? Date.parse(item.due + "T23:59:59.999+07:00") : null;
    const late = deadline !== null && deadline < now;
    return {
      key: `plan-${item.id}`, title: item.title, source: `Kế hoạch năm · ${item.plan}`,
      href: `/plans/${item.planId}?item=${item.id}&returnTo=${encodeURIComponent(returnHref)}`,
      steps: [item.status === "HOAN_THANH" ? "Hoàn thành" : item.status === "DANG_THUC_HIEN" ? "Tôi đang thực hiện" : "Tôi cần thực hiện"],
      deadline, late, when: showUpdated ? (item.completedAt ? date.format(item.completedAt) : null) : item.due && `${late ? "Quá hạn · " : ""}${formatCalendarDate(item.due)}`,
    };
  }
  if (row.kind === "contract") {
    return {
      key: `contract-${row.id}`, title: row.title, source: `Hợp đồng · ${row.code}`, deadline: row.deadline,
      href: `/contracts/${row.id}?back=${encodeURIComponent(returnHref)}`, steps: row.steps, late: !showUpdated && row.deadline !== null && row.deadline < now,
      when: showUpdated ? date.format(row.updated) : row.deadline === null ? null : (row.deadline < now ? "Quá hạn · " : "Hạn ") + formatDeadline.format(row.deadline),
    };
  }
  if (row.kind === "payment") {
    return {
      key: `payment-${row.id}`, title: row.title, source: `Đề nghị thanh toán · ${row.code}`, deadline: row.deadline,
      href: `/accounting/requests/${row.id}?returnTo=${encodeURIComponent(returnHref)}`, steps: row.steps, late: false, when: showUpdated ? date.format(row.updated) : null,
    };
  }
  const ticket = row.kind === "task";
  return {
    key: `${row.kind}-${row.id}`, title: row.title, deadline: showUpdated ? null : row.deadline,
    source: ticket ? "Phiếu giao việc" : `Quy trình · ${row.code}`,
    href: ticket ? taskDetailHref(row.id, returnHref) : workflowDetailHref(row.id, returnHref),
    steps: row.steps, late: !showUpdated && row.deadline !== null && row.deadline < now,
    when: showUpdated ? date.format(row.updated) : row.deadline === null ? null : deadlineLabel(row.deadline, now),
  };
}
export const empty = {
  actionable: "Hiện chưa có việc đến lượt bạn.",
  approve: "Hiện chưa có hồ sơ đến lượt bạn duyệt.",
  following: "Chưa có phiếu hoặc hồ sơ bạn đã gửi đang chờ xử lý.",
  participated: "Chưa có việc bạn đã tham gia đang chờ người khác xử lý.",
  ended: "Chưa có việc nào đã kết thúc.",
  coordination: "Chưa có việc chờ phân công hoặc hồ sơ cần điều phối.",
  draft: "Bạn chưa có hồ sơ nháp.",
};
