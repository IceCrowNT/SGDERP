import { redirect } from "next/navigation";
import { SettingsAccessDenied } from "@/components/settings/SettingsFrame";
import { getSession } from "@/lib/auth";
import { systemAccess } from "@/lib/system-access";

export default async function SettingsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const access = systemAccess(session);
  if (access.settings) redirect("/settings/ai");
  if (access.deadlines) redirect("/settings/deadlines");
  return <SettingsAccessDenied />;
}
