import type { Metadata } from "next";
import { getAnnualPlans } from "@/actions/annual-plan";
import { AnnualPlanOverview } from "@/components/annual-plans/AnnualPlanOverview";
import { AnnualReadError } from "@/components/annual-plans/AnnualPlanDisplay";

export const metadata: Metadata = { title: "Kế hoạch năm | SDG ERP" };

export default async function PlansPage({ searchParams }: {
  searchParams: Promise<{ year?: string | string[] }>;
}) {
  const { year: raw } = await searchParams;
  const year = typeof raw === "string" && /^\d{4}$/.test(raw) && +raw >= 1900 && +raw <= 2200
    ? +raw : Number(new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date()));
  const result = await getAnnualPlans(year);
  if (!result.success) return <AnnualReadError message={result.message} />;
  return <AnnualPlanOverview key={year} year={year} data={result.data} />;
}
