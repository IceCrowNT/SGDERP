import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getAnnualPlan } from "@/actions/annual-plan";
import { todayVietnam } from "@/lib/shared/date";
import { AnnualPlanWorkspace } from "@/components/annual-plans/AnnualPlanWorkspace";
import { ReadError } from "@/components/ui/read-error";

export const metadata: Metadata = { title: "Chi tiết kế hoạch năm | SDG ERP" };

export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id) || !Number.isSafeInteger(Number(id)) || Number(id) <= 0) notFound();
  const result = await getAnnualPlan(Number(id));
  if (!result.success) return <ReadError message={result.message} />;
  return <AnnualPlanWorkspace key={id} plan={result.data} initialToday={todayVietnam()} />;
}
