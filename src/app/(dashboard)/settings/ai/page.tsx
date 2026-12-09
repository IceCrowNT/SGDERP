import { redirect } from "next/navigation";
import { getSession, hasPermission } from "@/lib/auth";
import { getAiConnections } from "@/actions/ai-settings";
import { SettingsAccessDenied, SettingsFrame } from "@/components/settings/SettingsFrame";
import { AiGovernance } from "@/components/ai/AiGovernance";
import { getAiGovernance } from "@/actions/ai-governance";

export const metadata = { title: "Quản trị AI | SDG ERP" };

export default async function AiSettingsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const result = await getAiGovernance();
  if (!result.success) return <SettingsAccessDenied />;
  const connections = result.permissions.manage ? await getAiConnections() : null;
  return <SettingsFrame canViewRoles={hasPermission(session, "ROLES")}>
      <AiGovernance initial={result} initialConnections={connections?.success ? connections : null} />
  </SettingsFrame>;
}
