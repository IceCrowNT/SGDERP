import Link from "next/link";
import { Bell, Bot, Settings, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SessionUser } from "@/lib/auth";
import { systemAccess } from "@/lib/system-access";

export function SettingsFrame({ children, session, active }: {
  children: React.ReactNode;
  session: SessionUser;
  active: "ai" | "deadlines";
}) {
  const access = systemAccess(session);
  const Icon = access.deadlines ? Settings : Bot;
  const tabClass = "inline-flex min-h-10 items-center gap-2 border-b-2 border-transparent text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-ring aria-[current=page]:border-primary aria-[current=page]:text-nav-selected";
  return <div className="space-y-6">
    <Link href="/system" className="text-sm text-muted-foreground hover:underline">Quản trị hệ thống</Link>
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex items-center gap-3"><div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Icon className="size-6" aria-hidden="true" /></div>
        <h1 className="text-2xl font-bold tracking-tight">{access.deadlines ? "Cài đặt" : "Quản trị AI"}</h1>
      </div>
      {access.roles && <Button asChild variant="outline" className="min-h-10"><Link href="/roles"><ShieldCheck className="size-4" />Phân quyền vai trò</Link></Button>}
    </header>
    {access.deadlines && <nav aria-label="Cài đặt hệ thống" className="flex flex-wrap gap-x-5 border-b">
      <Link className={tabClass} href="/settings/deadlines" aria-current={active === "deadlines" ? "page" : undefined}>
        <Bell className="size-4" aria-hidden />Thông báo
      </Link>
      {access.settings && <Link className={tabClass} href="/settings/ai" aria-current={active === "ai" ? "page" : undefined}>
        <Bot className="size-4" aria-hidden />Quản trị AI
      </Link>}
    </nav>}
    <div className="min-w-0">{children}</div>
  </div>;
}

export function SettingsAccessDenied() {
  return <div className="mx-auto max-w-xl space-y-4 p-6 md:p-10">
    <ShieldCheck className="size-10 text-muted-foreground" aria-hidden="true" />
    <h1 className="text-xl font-semibold">Chưa có quyền truy cập cài đặt</h1>
    <p className="text-sm text-muted-foreground">Liên hệ người quản lý phân quyền để được cấp quyền phù hợp.</p>
    <Button asChild variant="outline"><Link href="/">Về trang tổng quan</Link></Button>
  </div>;
}
