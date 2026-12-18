import { TaskWorkPage } from "@/components/tasks/TaskWorkPage";
import type { PageSearchParams } from "@/lib/shared/navigation";

export const metadata = { title: "Việc phòng ban | SDG ERP" };

export default async function Page({ searchParams }: { searchParams: Promise<PageSearchParams> }) {
  return <TaskWorkPage params={await searchParams} department />;
}
