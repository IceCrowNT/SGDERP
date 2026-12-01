import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getDashboardInbox } from "@/lib/dashboard-inbox";
import { DashboardTaskSummary } from "@/components/tasks/DashboardTaskSummary";
import { AiAssistant } from "@/components/ai/AiAssistant";
import { aiConnectionView } from "@/lib/ai-connection";
import { canUseAiChat } from "@/lib/ai-pilot";
import { cn } from "@/lib/utils";

export const metadata = { title: "Bàn làm việc của tôi | SDG ERP" };
export default async function Dashboard({ searchParams }: { searchParams: Promise<{ view?: string; page?: string }> }) {
  const session = await getSession({ allowPasswordChange: true });
  if (!session) redirect("/login");
  if (session.mustChangePassword) redirect("/profile");
  const { view, page } = await searchParams;
  const [inbox, aiSettings] = await Promise.all([
    getDashboardInbox(session, view, page),
    canUseAiChat(session) ? aiConnectionView(session.companyId) : null,
  ]);
  const workContent = <DashboardTaskSummary inbox={inbox} />;
  return <div className={cn("flex min-w-0 flex-col gap-2", aiSettings && "h-full min-h-0")}>
    {!aiSettings && <header className="flex shrink-0 items-center justify-between gap-3"><h1 className="text-xl font-semibold">Bàn làm việc</h1><Link href="/profile" className="inline-flex min-h-10 items-center text-sm text-muted-foreground underline-offset-4 hover:underline">Hồ sơ của tôi</Link></header>}
    {aiSettings ? <AiAssistant settings={{ hasKey: aiSettings.hasKey, model: aiSettings.model, enabled: aiSettings.enabled }} workflow={workContent} /> : workContent}
  </div>;
}
