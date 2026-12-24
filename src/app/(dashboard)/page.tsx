import { redirect } from "next/navigation";
import { documentAreas } from "@/lib/document-library";
import { getSession } from "@/lib/auth";
import { canAnnualPlan } from "@/lib/role-catalog";
import { getAnnualWorkList } from "@/actions/annual-plan";
import { deskInbox } from "@/components/tasks/desk-inbox";
import { getDashboardInbox } from "@/lib/dashboard-inbox";
import { DashboardTaskSummary } from "@/components/tasks/DashboardTaskSummary";
import { AiAssistant } from "@/components/ai/AiAssistant";
import { aiConnectionView } from "@/lib/ai-connection";
import { canUseAiChat } from "@/lib/ai-pilot";
import { DashboardWorkspace } from "@/components/layout/DashboardWorkspace";

export const metadata = { title: "Bàn làm việc của tôi | SDG ERP" };
export default async function Dashboard({ searchParams }: { searchParams: Promise<{ view?: string; page?: string }> }) {
  const session = await getSession({ allowPasswordChange: true });
  if (!session) redirect("/login");
  if (session.mustChangePassword) redirect("/profile");
  const { view, page } = await searchParams;
  const readPlanPage = (page: number) => getAnnualWorkList("mine", { state: "open", page });
  const [inbox, annual, aiSettings] = await Promise.all([
    getDashboardInbox(session, view, page),
    session.isActiveEmployee && canAnnualPlan(session.annualPlanActions, "UPDATE") ? readPlanPage(1) : null,
    canUseAiChat(session) ? aiConnectionView(session.companyId) : null,
  ]);
  const workContent = <DashboardTaskSummary inbox={await deskInbox(inbox, annual, page, readPlanPage)} />;
  const profile = { userId: session.userId, fullName: session.fullName, departmentName: session.departmentName };
  return <div className="flex h-full min-h-0 min-w-0 flex-col gap-2">
    {aiSettings ? <AiAssistant profile={profile} canSaveToLibrary={documentAreas(session).some(area => area.write)}
      settings={{ hasKey: aiSettings.hasKey, model: aiSettings.model, enabled: aiSettings.enabled }} workflow={workContent} />
      : <DashboardWorkspace profile={profile}>{workContent}</DashboardWorkspace>}
  </div>;
}
