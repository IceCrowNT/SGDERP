import { getAnnualWorkList } from "@/actions/annual-plan";
import { annualListHref, readAnnualFilters, type TaskSearchParams } from "@/lib/task-navigation";
import { AnnualReadError } from "./AnnualPlanDisplay";
import { AnnualWorkListView } from "./AnnualWorkListView";

export async function AnnualPlanTaskList({ mode, query = {} }: { mode: "mine" | "department"; query?: TaskSearchParams }) {
  const filters = readAnnualFilters(query);
  const result = await getAnnualWorkList(mode, filters);
  if (!result.success) return <section className="space-y-2"><h2 className="text-lg font-semibold">Việc từ kế hoạch</h2><AnnualReadError message={result.message} /></section>;
  const path = mode === "mine" ? "/tasks" : "/tasks/department";
  const listHref = annualListHref(path, filters);
  return <AnnualWorkListView key={listHref} mode={mode} data={result.data} filters={filters} listHref={listHref} />;
}
