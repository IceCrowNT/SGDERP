import { redirect } from "next/navigation";
import { documentAreas } from "@/lib/document-library";
import { getSession } from "@/lib/auth";
import { AiAssistant } from "@/components/ai/AiAssistant";
import { aiConnectionView } from "@/lib/ai-connection";
import { canUseAiChat } from "@/lib/ai-pilot";
import { DashboardWorkspace } from "@/components/layout/DashboardWorkspace";

export const metadata = { title: "Bàn làm việc của tôi | SDG ERP" };
export default async function Dashboard() {
  const session = await getSession({ allowPasswordChange: true });
  if (!session) redirect("/login");
  if (session.mustChangePassword) redirect("/profile");
  const aiSettings = canUseAiChat(session) ? await aiConnectionView(session.companyId) : null;
  const profile = { userId: session.userId, fullName: session.fullName, departmentName: session.departmentName };
  return <div className="flex h-full min-h-0 min-w-0 flex-col gap-2">
    {aiSettings ? <AiAssistant profile={profile} canSaveToLibrary={documentAreas(session).some(area => area.write)}
      settings={{ hasKey: aiSettings.hasKey, model: aiSettings.model, enabled: aiSettings.enabled }} />
      : <DashboardWorkspace profile={profile} />}
  </div>;
}
