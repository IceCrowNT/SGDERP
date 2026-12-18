import type { Metadata } from "next";
import Link from "next/link";
import { AlarmClock, ArrowRight, CalendarDays, ClipboardCheck, Inbox, ListTodo, UserRoundPlus } from "lucide-react";
import { getAnnualWorkList } from "@/actions/annual-plan";
import { getTaskOverview } from "@/actions/support-task";
import { ReadError } from "@/components/ui/read-error";
import { DepartmentWorkloadBars } from "@/components/tasks/DepartmentTaskViews";
import { TaskListError } from "@/components/tasks/TaskBoard";
import { TaskCreate } from "@/components/tasks/TaskCreate";
import { statusColors } from "@/components/ui/badge";
import { TaskStatusBadge } from "@/components/tasks/TaskStatusOverview";
import { getSession } from "@/lib/auth";
import { canAnnualPlan } from "@/lib/role-catalog";
import { canTask } from "@/lib/support-task-permissions";
import { annualListHref } from "@/lib/annual-plan-navigation";
import { parseTaskQuery, taskDetailHref, taskListHref } from "@/lib/task-navigation";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Tổng quan công việc | SDG ERP" };

const overviewPath = "/tasks/overview";
const workByEmployee = parseTaskQuery({ lane: "work" }, true);
const deadlineFormat = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});

const personalCards = [
  { key: "receive", permission: "EXECUTE", label: "Chờ tôi nhận", icon: Inbox, href: "/tasks?tab=actionable&status=CHO_NHAN" },
  { key: "review", permission: "ACCEPT", label: "Chờ tôi nghiệm thu", icon: ClipboardCheck, href: "/tasks?tab=actionable&status=CHO_NGHIEM_THU" },
  { key: "overdue", permission: "EXECUTE", label: "Việc tôi đang làm quá hạn", icon: AlarmClock, href: "/tasks?tab=doing&overdue=1" },
] as const;

export default async function TaskOverviewPage() {
  const session = await getSession();
  const showPlans = canAnnualPlan(session?.annualPlanActions);
  const showTickets = session?.isActiveEmployee && canTask(session.taskActions);
  const [tickets, plan] = await Promise.all([
    showTickets || !showPlans ? getTaskOverview() : null,
    showPlans ? getAnnualWorkList("mine", { state: "open" }) : null,
  ]);

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <ListTodo aria-hidden="true" className="size-6 shrink-0 text-primary" />
          Tổng quan công việc
        </h1>
        {tickets?.success && canTask(tickets.actions, "CREATE") && <TaskCreate returnHref={overviewPath} />}
      </header>
      {plan && <section aria-labelledby="annual-work-heading" className="space-y-2">
        <h2 id="annual-work-heading" className="text-lg font-semibold">Việc từ kế hoạch năm</h2>
        {plan.success ? <Link href={annualListHref("/tasks")} className="group flex min-h-16 items-center gap-3 rounded-xl border bg-card px-4 py-3 hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-ring">
          <CalendarDays aria-hidden="true" className="size-5 shrink-0 text-(--action-info)" />
          <span className="min-w-0 flex-1 text-sm font-medium">Việc giao cho tôi chưa hoàn thành</span>
          <strong className="tabular-nums">{plan.data.total.toLocaleString("vi-VN")}</strong>
          <ArrowRight aria-hidden="true" className="size-4 text-muted-foreground group-hover:text-foreground" />
        </Link> : <ReadError message={plan.message} />}
      </section>}
      {tickets && (tickets.success ? <SupportOverview data={tickets} /> : <TaskListError {...tickets} />)}
    </section>
  );
}

function SupportOverview({ data }: { data: Extract<Awaited<ReturnType<typeof getTaskOverview>>, { success: true }> }) {
  const cards = personalCards.filter(card => canTask(data.actions, card.permission));
  const { department } = data;
  return (
    <section aria-labelledby="support-overview-heading" className="space-y-3">
      <h2 id="support-overview-heading" className="text-lg font-semibold">Phiếu giao việc</h2>
      {cards.length > 0 && (
        <nav aria-label="Công việc đến lượt tôi" className="grid gap-2 sm:auto-cols-fr sm:grid-flow-col sm:gap-3">
          {cards.map(({ key, href, label, icon: Icon }) => {
            const count = data.counts[key];
            return (
              <Link key={key} href={href} aria-label={`${label} · ${count} việc`}
                className="group flex min-w-0 items-center gap-3 rounded-xl border bg-card p-4 transition-colors hover:border-accent/50 hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-ring">
                <span className={cn("rounded-lg bg-muted p-2 text-(--action-info)", (key === "receive" || key === "review") && statusColors.pending, key === "overdue" && count > 0 && "bg-destructive/10 text-(--action-danger)")}>
                  <Icon aria-hidden="true" className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-2xl font-semibold leading-tight tabular-nums">{count.toLocaleString("vi-VN")}</span>
                  <span className="block text-sm text-muted-foreground">{label}</span>
                </span>
                <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" />
              </Link>
            );
          })}
        </nav>
      )}

      <div className={cn("grid items-start gap-4", department && "xl:grid-cols-[minmax(0,3fr)_minmax(18rem,2fr)]")}>
        <section aria-labelledby="attention-heading" className="min-w-0 rounded-xl border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-x-3 px-4 py-3">
            <h2 id="attention-heading" className="text-lg font-semibold">Việc cần chú ý</h2>
            <Link href="/tasks" className="inline-flex min-h-10 items-center gap-1.5 rounded-md px-1 text-sm font-medium text-(--action-info) hover:underline focus-visible:outline-2 focus-visible:outline-ring">
              Công việc của tôi <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
          {data.attention.length > 0 ? (
            <>
              <div aria-hidden="true" className="hidden grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(7rem,auto)] gap-3 border-y bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground sm:grid">
                <span>Công việc</span><span>Đến lượt</span><span>Hạn hoàn thành</span>
              </div>
              <ul className="divide-y">
                {data.attention.map(task => (
                  <li key={task.id}>
                    <Link href={taskDetailHref(task.id, overviewPath)}
                      className="grid min-w-0 gap-y-1.5 px-4 py-3 hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-ring sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(7rem,auto)] sm:items-center sm:gap-3">
                      <span className="min-w-0">
                        <span className="block break-words font-medium">{task.title}</span>
                        <span className="mt-1 block"><TaskStatusBadge status={task.status} /></span>
                      </span>
                      <span className="break-words text-sm"><span className="text-muted-foreground sm:sr-only">Đến lượt · </span>{task.owner ?? "Chưa xác định"}</span>
                      <span className={cn("text-xs text-muted-foreground", task.late && "font-medium text-(--action-danger)")}>
                        {task.late && <span className="flex items-center gap-1"><AlarmClock aria-hidden="true" className="size-3.5" />Quá hạn</span>}
                        {task.deadline ? <time dateTime={task.deadline.toISOString()}>{deadlineFormat.format(task.deadline)}</time> : "Chưa đặt hạn"}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="border-t p-4 text-sm text-muted-foreground">
              {cards.length ? "Hiện chưa có việc đến lượt bạn xử lý." : "Bạn có thể theo dõi các việc liên quan trong Công việc của tôi."}
            </p>
          )}
        </section>

        {department && (
          <section aria-labelledby="managed-heading" className="min-w-0 space-y-4 rounded-xl border bg-card p-4">
            <h2 id="managed-heading" className="text-lg font-semibold">Phòng tôi phụ trách</h2>
            <Link href="/tasks/department?lane=queue&managed=1"
              className="flex min-h-12 items-center gap-2 rounded-lg border bg-muted/35 px-3 py-2 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
              <UserRoundPlus aria-hidden="true" className="size-5 text-status-pending-ink" />
              <span className="flex-1 text-sm font-medium">Chờ phân công</span>
              <strong className="tabular-nums">{department.unassigned.toLocaleString("vi-VN")}<span className="sr-only"> việc</span></strong>
              <ArrowRight aria-hidden="true" className="size-4 text-muted-foreground" />
            </Link>
            <div>
              <h3 className="font-semibold">Việc đang làm theo nhân viên</h3>
              {department.workload.length ? (
                <DepartmentWorkloadBars people={department.workload.slice(0, 5)} filters={workByEmployee} />
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">Chưa có nhân viên đang thực hiện hoặc bổ sung việc.</p>
              )}
              {department.workload.length > 5 && (
                <Link href={taskListHref("/tasks/department", { ...workByEmployee, view: "workload" })}
                  className="mt-1 inline-flex min-h-10 items-center gap-1.5 rounded-md text-sm font-medium text-(--action-info) hover:underline focus-visible:outline-2 focus-visible:outline-ring">
                  Xem đủ {department.workload.length} nhân viên <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
              )}
            </div>
          </section>
        )}
      </div>
    </section>
  );
}
