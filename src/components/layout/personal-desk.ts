import type { PersonalDesk } from "@/actions/personal-desk";
import type { StepProgress } from "@/lib/shared/step-progress";
import { describeRow } from "@/components/tasks/desk-row";
import type { DashboardTab } from "@/lib/return-navigation";
import { todayVietnam } from "@/lib/shared/date";

export type DeskProfile = { userId: number; fullName: string; departmentName?: string | null };
export type PersonalTab = Extract<DashboardTab, "work" | "calendar">;
export type DeskView = PersonalDesk["view"] | "all";
const vietnamHour = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "numeric", hourCycle: "h23" });

export function greetingAt(now: number) {
  // Một số trình duyệt trả thêm chữ “giờ” khi định dạng tiếng Việt.
  const hour = Number(vietnamHour.formatToParts(now).find(part => part.type === "hour")?.value);
  return hour < 12 ? "Chào buổi sáng" : hour < 18 ? "Chào buổi chiều" : "Chào buổi tối";
}

export type DeskKind = PersonalDesk["rows"][number]["kind"];
export const sources = {
  task: "Công việc", workflow: "Quy trình", payment: "Đề nghị thanh toán",
  contract: "Hợp đồng", plan: "Kế hoạch năm",
} satisfies Record<DeskKind, string>;

export const actions = {
  approve: "Duyệt", execute: "Thực hiện", receive: "Nhận việc",
  accept: "Nghiệm thu", supplement: "Bổ sung", other: "Xử lý hợp đồng",
};

// Nhãn dùng sắc chữ đậm cùng tông với lát biểu đồ để dễ đọc trên nền nhạt.
export const actionTones = {
  approve: { role: "pending", mark: "text-chart-pending" },
  execute: { role: "progress", mark: "text-chart-progress" },
  receive: { role: "receive", mark: "text-chart-receive" },
  accept: { role: "complete", mark: "text-chart-complete" },
  supplement: { role: "warning", mark: "text-chart-warning" },
  other: { role: "contract", mark: "text-chart-contract" },
} as const satisfies Record<keyof typeof actions, { role: string; mark: string }>;

export type DeskItem = ReturnType<typeof describeRow> & {
  participation?: string; participatedAt?: number;
  progress?: StepProgress; view: PersonalDesk["view"]; kind: DeskKind; id: number; updated: number | null; approval: boolean; action: keyof typeof actions;
};

export function deskItems(data: PersonalDesk, back: string): DeskItem[] {
  const updated = data.view === "ended" || data.view === "completed" || data.view === "draft";
  const items = data.rows.map((row): DeskItem => {
    const description = { ...describeRow(row, back, data.now, updated), progress: row.progress, view: data.view };
    if (row.kind === "plan") {
      return { ...description, kind: row.kind, id: row.item.id, updated: row.item.completedAt ?? null, approval: false, action: "execute" };
    }
    // Một quy trình có thể có nhiều bước cùng lúc nhưng chỉ chiếm một dòng trong biểu đồ.
    const action = row.approval ? "approve" : row.kind === "payment" ? "supplement"
      : row.kind === "contract" ? "other" : row.taskType ?? "execute";
    return { ...description, participation: row.participation, participatedAt: row.participatedAt, kind: row.kind, id: row.id, updated: row.updated, approval: !!row.approval, action };
  });
  if (data.view === "actionable") {
    // Đưa cả hạn kế hoạch vào nhóm ưu tiên, giữ thứ tự Hộp việc đối với các mục còn lại.
    const priority = (row: DeskItem) => row.deadline !== null && row.deadline <= data.now + 72 * 3600000
      ? row.deadline : Number.MAX_SAFE_INTEGER;
    items.sort((a, b) => priority(a) - priority(b));
  }
  return items;
}

// Hai thẻ có thể cùng chứa một hồ sơ mình tạo và đang phải xử lý. Hai thẻ hạn chỉ lọc việc cần làm.
export function totalDeskItems(data: PersonalDesk) {
  const count = (key: PersonalDesk["view"]) => data.filters.find(f => f.key === key)?.count ?? 0;
  const overlap = data.rows.filter(r => r.kind !== "plan" && r.alsoCreated).length;
  return data.rows.length + count("following") - overlap + count("participated") + count("ended");
}

// Một phiếu mình gửi có thể cũng đến lượt mình nghiệm thu. Ưu tiên dòng cần xử lý.
export function allDeskItems(actionable: DeskItem[], following: DeskItem[], ended: DeskItem[], participated: DeskItem[] = []) {
  const unique = new Map<string, DeskItem>();
  for (const group of [actionable, following, participated, ended]) {
    for (const row of group) {
      if (!unique.has(row.key)) unique.set(row.key, row.view === "ended" ? { ...row, deadline: null } : row);
    }
  }
  return [...unique.values()];
}

export function urgentItems(rows: DeskItem[], now: number) {
  const day = todayVietnam(new Date(now));
  return {
    late: rows.filter(r => r.late),
    today: rows.filter(r => !r.late && r.deadline !== null && todayVietnam(new Date(r.deadline)) === day),
  };
}

export function groupBySource(rows: DeskItem[]) {
  const groups = new Map<DeskKind, DeskItem[]>();
  for (const item of rows) {
    const group = groups.get(item.kind);
    if (group) group.push(item);
    else groups.set(item.kind, [item]);
  }
  return [...groups.entries()];
}

export type DeskMode = "list" | "source" | "deadline" | "action";

export function deadlineGroup(row: DeskItem, now: number) {
  if (row.view === "ended" || row.view === "completed") return "Đã kết thúc";
  if (row.deadline === null) return "Chưa có hạn";
  if (row.late) return "Quá hạn";
  return todayVietnam(new Date(row.deadline)) === todayVietnam(new Date(now)) ? "Đến hạn hôm nay" : "Sắp tới";
}

// Gom trước khi phân trang để tổng từng nhóm luôn tính cả các dòng ở trang tiếp theo.
export function groupedDeskRows(items: DeskItem[], mode: DeskMode, now: number, order: "asc" | "desc" | null) {
  const sorted = order || mode === "deadline" ? [...items].sort((a, b) => {
    if (a.deadline === null) return b.deadline === null ? 0 : 1;
    if (b.deadline === null) return -1;
    return order === "desc" ? b.deadline - a.deadline : a.deadline - b.deadline;
  }) : items;
  const groups = new Map<string, DeskItem[]>();
  for (const row of sorted) {
    const title = mode === "source" ? sources[row.kind] : mode === "deadline" ? deadlineGroup(row, now)
      : mode === "action" ? actions[row.action] : "";
    const group = groups.get(title);
    if (group) group.push(row);
    else groups.set(title, [row]);
  }
  return Array.from(groups, ([title, rows]) => rows.map(row => ({ row, title, count: rows.length }))).flat();
}
