import Link from "next/link";
import { ArrowRight, ChartBar, Columns3, List, UsersRound, Inbox, ListTodo, ClipboardCheck, Flag, type LucideIcon } from "lucide-react";
import type { getSupportTasks } from "@/actions/support-task";
import { TaskStatusBadge } from "./TaskStatusOverview";
import { Button } from "@/components/ui/button";
import { DEPARTMENT_LANES } from "@/lib/support-task";
import { taskListHref, type TaskFilters } from "@/lib/task-navigation";

type Results = Extract<Awaited<ReturnType<typeof getSupportTasks>>, { success: true }>;
const path = "/tasks/department";

export function DepartmentViewNav({ filters, canSeeWorkload }: { filters: TaskFilters; canSeeWorkload: boolean }) {
  const views: { key: TaskFilters["view"]; label: string; icon: LucideIcon }[] = [
    { key: "list", label: "Danh sách", icon: List },
    { key: "board", label: "Bảng trạng thái", icon: Columns3 },
  ];
  if (canSeeWorkload) views.push({ key: "workload", label: "Theo nhân viên", icon: ChartBar });
  return <nav aria-label="Cách xem việc phòng ban" className="flex flex-wrap gap-1">
    {views.map(({ key, label, icon: Icon }) => (
      <Button key={key} asChild variant={filters.view === key ? "secondary" : "ghost"}>
        <Link scroll={false} aria-current={filters.view === key ? "page" : undefined}
          href={taskListHref(path, key === filters.view ? filters : { ...filters, view: key, lane: undefined, assignee: undefined, page: 1 })}>
          <Icon aria-hidden="true" />{label}
        </Link>
      </Button>
    ))}
  </nav>;
}

const laneColors = {
  queue: "text-status-receive-ink", receive: "text-status-receive-ink",
  work: "text-status-progress-ink", review: "text-status-pending-ink", closed: "text-status-neutral-ink",
};
const laneIcons = { queue: UsersRound, receive: Inbox, work: ListTodo, review: ClipboardCheck, closed: Flag };

export function DepartmentKanban({ columns, filters }: { columns: Results["board"]; filters: TaskFilters }) {
  return <section aria-label="Bảng trạng thái" className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
    {columns.map(({ lane, count, cards }) => {
      const Icon = laneIcons[lane];
      return (
      <section key={lane} aria-label={DEPARTMENT_LANES[lane]} className="min-w-0 rounded-lg border bg-muted/35 p-2">
        <h2 className="flex min-h-10 items-center justify-between gap-2 px-1 text-sm font-semibold">
          <span className="flex items-center gap-1.5"><Icon aria-hidden="true" className={"size-4 shrink-0 " + laneColors[lane]} />{DEPARTMENT_LANES[lane]}</span>{" "}<span className="rounded-full bg-background px-2 tabular-nums">{count}<span className="sr-only"> việc</span></span>
        </h2>
        {cards.length === 0 && <p className="px-1 pb-2 text-sm text-muted-foreground">Chưa có việc</p>}
        <ul className="space-y-2">
          {cards.map(task => {
            const owner = lane === "review" ? task.nguoi_nghiem_thu : task.nguoi_thuc_hien ?? task.nguoi_duoc_yeu_cau;
            return <li key={task.id}>
              <Link href={taskListHref(path, filters, task.id)} scroll={false}
                className="block space-y-1 rounded-md border bg-card p-3 text-sm hover:border-primary focus-visible:outline-2 focus-visible:outline-ring">
                <span className="block break-words font-medium">{task.tieu_de}</span>
                {(lane === "closed" || task.trang_thai === "CAN_BO_SUNG") &&
                  <TaskStatusBadge status={task.trang_thai} />}
                <span className="block break-words text-xs text-muted-foreground">{owner?.ho_ten ?? task.phong_ho_tro.ten_phong_ban}</span>
                {task.han_hoan_thanh && <span className="block text-xs text-muted-foreground">Hạn {new Date(task.han_hoan_thanh).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</span>}
              </Link>
            </li>;
          })}
        </ul>
        {count > cards.length && <Button asChild variant="ghost" className="mt-1">
          <Link href={taskListHref(path, { ...filters, view: "list", lane, page: 1 })}>
            Xem đủ {count} việc<ArrowRight aria-hidden="true" />
          </Link>
        </Button>}
      </section>
    ); })}
  </section>;
}

export function DepartmentWorkload({ people, filters }: { people: Results["workload"]; filters: TaskFilters }) {
  const doingOnly = filters.lane === "work";
  return <section aria-label="Số việc theo nhân viên" className="max-w-4xl rounded-xl border bg-card p-4">
    <h2 className="font-semibold">{doingOnly ? "Việc đang làm theo nhân viên" : "Việc nhân viên đang giữ"}</h2>
    <p className="mt-1 text-sm text-muted-foreground">{doingOnly
      ? "Tính việc đang thực hiện và cần bổ sung trong các phòng bạn phụ trách."
      : "Tính việc chờ nhận, đang thực hiện và cần bổ sung trong các phòng bạn phụ trách."}</p>
    {people.length === 0 && <p className="mt-4 text-sm">Chưa có nhân viên giữ việc theo bộ lọc này.</p>}
    <DepartmentWorkloadBars people={people} filters={filters} />
  </section>;
}

export function DepartmentWorkloadBars({ people, filters }: { people: Results["workload"]; filters: TaskFilters }) {
  const maximum = people[0]?.total ?? 1;
  return <ul className="mt-3 divide-y">
      {people.map(person => {
        const list = { ...filters, view: "list" as const, assignee: person.id, page: 1 };
        return <li key={person.id} className="flex flex-wrap items-center gap-x-4">
          <Link href={taskListHref(path, list)} className="min-h-10 min-w-36 flex-1 space-y-1 rounded-md p-2 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
            <span className="flex justify-between gap-3 text-sm"><span className="break-words font-medium">{person.name}</span><span className="shrink-0">{person.total} việc</span></span>
            <span aria-hidden="true" className="block h-2 overflow-hidden rounded-full bg-muted">
              <span className="flex h-full overflow-hidden rounded-full bg-chart-progress" style={{ width: (100 * person.total / maximum) + "%" }}>
                <span className="bg-chart-danger" style={{ width: (100 * person.late / person.total) + "%" }} />
              </span>
            </span>
          </Link>
          {person.late > 0 ? <Button asChild variant="ghost" tone="danger" className="min-h-10">
            <Link aria-label={person.name + " · " + person.late + " việc quá hạn"} href={taskListHref(path, { ...list, overdue: true })}>{person.late} quá hạn</Link>
          </Button> : <span className="px-3 text-xs text-muted-foreground">0 quá hạn</span>}
        </li>;
      })}
    </ul>;
}
