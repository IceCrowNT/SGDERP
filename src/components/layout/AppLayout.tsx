import { hasContractBusinessGrant } from "@/lib/role-catalog";
import { hasContractRecords } from "@/lib/contract-access";
import { getAccountBrowserSession } from "@/lib/auth";
import { SessionRenewal } from "./SessionRenewal";
import { AppShell } from "./AppShell";
import { TaskDraftProvider } from "@/components/tasks/TaskDraftProvider";

export async function AppLayout({ children }: { children: React.ReactNode }) {
  const browserSession = await getAccountBrowserSession();
  const user = browserSession?.user;
  // Người từng tham gia vẫn có lối vào sổ sau khi quyền xử lý đã hết.
  const session = user && !hasContractBusinessGrant(user)
    ? { ...user, hasContractRecords: await hasContractRecords(user) }
    : user ?? null;

  return (
    <AppShell session={session}>
      {browserSession && browserSession.renewIn !== null && <SessionRenewal delayMs={browserSession.renewIn} />}
      <TaskDraftProvider
        key={
          session
            ? `${session.companyId}:${session.userId}:${session.sessionVersion}:${session.taskActions?.join(",")}`
            : "signed-out"
        }
      >
        {children}
      </TaskDraftProvider>
    </AppShell>
  );
}
