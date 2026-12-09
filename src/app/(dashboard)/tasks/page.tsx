import { TaskWorkPage } from "@/components/tasks/TaskWorkPage";
import type { TaskSearchParams } from "@/lib/task-navigation";

export const metadata = { title: "Công việc của tôi | SDG ERP" };

export default async function Page({ searchParams }: { searchParams: Promise<TaskSearchParams> }) {
  return <TaskWorkPage params={await searchParams} />;
}
