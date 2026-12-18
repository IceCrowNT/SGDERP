import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, ClipboardList } from "lucide-react";
import { getSupportTasks } from "@/actions/support-task";
import { AnnualPlanTaskList } from "@/components/annual-plans/AnnualPlanTaskList";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { getSession } from "@/lib/auth";
import { canAnnualPlan } from "@/lib/role-catalog";
import { canTask } from "@/lib/support-task-permissions";
import { annualListHref, isAnnualWorkQuery } from "@/lib/annual-plan-navigation";
import { parseTaskQuery, taskListHref } from "@/lib/task-navigation";
import { type PageSearchParams } from "@/lib/shared/navigation";
import { TaskBoard, TaskListError } from "./TaskBoard";
import { TaskCreate } from "./TaskCreate";

export async function TaskWorkPage({ params, department = false }: { params: PageSearchParams; department?: boolean }) {
  const session = await getSession();
  const showPlans = canAnnualPlan(session?.annualPlanActions);
  const showTickets = session?.isActiveEmployee && canTask(session.taskActions);
  const viewingPlan = showPlans && (!showTickets || isAnnualWorkQuery(params));
  const path = department ? "/tasks/department" : "/tasks";
  const otherList = department ? "/tasks" : "/tasks/department";
  const filters = parseTaskQuery(params, department);
  const ticketHref = taskListHref(path, filters);
  const tickets = viewingPlan ? null : await getSupportTasks(filters);
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">{department ? "Việc phòng ban" : "Công việc của tôi"}</h1>
        <div className="flex flex-wrap items-center gap-2">
          {(viewingPlan || tickets?.success) && <Button asChild variant="ghost">
            <Link href={viewingPlan ? annualListHref(otherList) : otherList}>
              {department ? "Việc của tôi" : "Việc phòng ban"} <ArrowRight aria-hidden="true" />
            </Link>
          </Button>}
          {tickets?.success && canTask(tickets.actions, "CREATE") && <TaskCreate returnHref={ticketHref} />}
        </div>
      </header>
      {showPlans && showTickets && <nav aria-label="Nguồn công việc" className="flex w-fit max-w-full flex-wrap gap-1 rounded-lg bg-muted p-1 [&_a[aria-current=page]]:bg-background [&_a[aria-current=page]]:shadow-sm">
        <Button asChild variant="ghost">
          <Link href={ticketHref} aria-current={!viewingPlan ? "page" : undefined}><ClipboardList aria-hidden="true" />Phiếu giao việc</Link>
        </Button>
        <Button asChild variant="ghost">
          <Link href={annualListHref(path)} aria-current={viewingPlan ? "page" : undefined}><CalendarDays aria-hidden="true" />Kế hoạch năm</Link>
        </Button>
      </nav>}
      {tickets?.success && <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <TaskBoard key={ticketHref} initial={tickets} initialFilters={filters} department={department} canViewPlanWork={showPlans} />
      </Suspense>}
      {tickets && !tickets.success && <TaskListError {...tickets} />}
      {viewingPlan && <div id="viec-tu-ke-hoach" className="scroll-mt-20"><AnnualPlanTaskList mode={department ? "department" : "mine"} query={params} /></div>}
    </div>
  );
}
