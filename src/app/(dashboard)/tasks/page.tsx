import { TaskWorkPage } from "@/components/tasks/TaskWorkPage";
import type { PageSearchParams } from "@/lib/shared/navigation";

export const metadata = { title: "Công việc của tôi | SDG ERP" };

export default async function Page({ searchParams }: { searchParams: Promise<PageSearchParams> }) {
  return <TaskWorkPage params={await searchParams} />;
}
