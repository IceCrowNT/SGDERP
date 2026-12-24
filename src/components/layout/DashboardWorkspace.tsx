"use client";

import { lazy, Suspense, useSyncExternalStore, type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Bot, CalendarDays, Inbox, LayoutDashboard, ListTodo, Sparkles } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { isDashboardTab, type DashboardTab } from "@/lib/return-navigation";
import type { DeskChat, DeskProfile, DeskView } from "./personal-desk";

const PersonalDashboard = lazy(() => import("./PersonalDashboard"));
const tabs = [
  ["ai", "Trợ lý AI", Bot],
  ["work", "Đến lượt tôi", ListTodo],
  ["overview", "Tổng quan", LayoutDashboard],
  ["inbox", "Hộp việc", Inbox],
  ["calendar", "Lịch cá nhân", CalendarDays],
  ["quick", "Hỏi nhanh", Sparkles],
] as const;

function subscribeToDesk(notify: () => void) {
  window.addEventListener("popstate", notify);
  window.addEventListener("sdg:desk-change", notify);
  window.addEventListener("sdg:open-assistant", notify);
  return () => {
    window.removeEventListener("popstate", notify);
    window.removeEventListener("sdg:desk-change", notify);
    window.removeEventListener("sdg:open-assistant", notify);
  };
}
const currentDeskQuery = () => window.location.search;

function switchDesk(tab: DashboardTab, view?: DeskView) {
  const url = new URL(window.location.href);
  url.searchParams.set("desk", tab);
  if (view) url.searchParams.set("inboxView", view);
  if (url.search === window.location.search) return;
  window.history.pushState(null, "", url.pathname + url.search);
  window.dispatchEvent(new Event("sdg:desk-change"));
}

export function openAssistant() {
  switchDesk("ai");
  window.dispatchEvent(new Event("sdg:open-assistant"));
}

export function DashboardWorkspace({ assistant, aiWorks, children, profile, chat }: {
  assistant?: ReactNode; aiWorks?: ReactNode; children: ReactNode; profile: DeskProfile; chat?: DeskChat;
}) {
  const params = useSearchParams();
  const search = useSyncExternalStore(subscribeToDesk, currentDeskQuery, () => params.toString());
  const query = new URLSearchParams(search);
  const requested = query.get("desk");
  const tab = isDashboardTab(requested) && (assistant || (requested !== "ai" && requested !== "quick"))
    ? requested : !assistant || (!query.has("desk") && query.has("view")) ? "work" : "ai";
  return <Tabs value={tab} onValueChange={value => { if (isDashboardTab(value)) switchDesk(value); }}
    className="min-h-0 flex-1 gap-2">
    <header className="flex min-w-0 shrink-0 flex-wrap items-center gap-x-3 gap-y-1">
      <h1 className="text-xl font-semibold">Bàn làm việc</h1>
      <TabsList aria-label="Bàn làm việc" className="grid h-auto w-full min-w-0 grid-cols-3 group-data-[orientation=horizontal]/tabs:h-auto md:inline-flex md:w-auto md:max-w-full">
        {tabs.map(([key, name, Icon]) => !assistant && (key === "ai" || key === "quick") ? null :
          <TabsTrigger key={key} value={key} className="min-h-10 px-1 text-xs md:px-2 md:text-sm xl:px-4">
            <Icon aria-hidden className="hidden sm:block" />{name}
          </TabsTrigger>)}
      </TabsList>
    </header>
    {/* Giữ nguyên hai thẻ cũ khi chuyển để không mất hội thoại, phiếu nháp hay yêu cầu đang gửi. */}
    {assistant && <TabsContent forceMount value="ai" className="min-h-0 data-[state=inactive]:hidden">{assistant}</TabsContent>}
    <TabsContent forceMount value="work" className="min-h-0 space-y-5 overflow-y-auto data-[state=inactive]:hidden">{children}{aiWorks}</TabsContent>
    {tab !== "work" && tab !== "ai" && <TabsContent value={tab} className="min-h-0 min-w-0 overflow-y-auto">
      <Suspense fallback={<Skeleton className="h-48 w-full" />}>
        <PersonalDashboard tab={tab} profile={profile} chat={chat} query={query}
          openInbox={view => switchDesk("inbox", view)} />
      </Suspense>
    </TabsContent>}
  </Tabs>;
}

// Khi lọc danh sách, giữ lại tham số của cuộc trò chuyện đang mở.
export function DashboardWorkflowLink({ view, page, ...props }: Omit<ComponentProps<typeof Link>, "href"> & { view: string; page?: number }) {
  const params = new URLSearchParams(useSearchParams().toString());
  params.set("desk", "work"); params.set("view", view);
  if (page) params.set("page", String(page)); else params.delete("page");
  return <Link {...props} href={`/?${params}`} scroll={false} />;
}
