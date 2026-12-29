"use client";

import { lazy, Suspense, useSyncExternalStore, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Bot, CalendarDays, LayoutDashboard, Sparkles } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { isDashboardTab, type DashboardTab } from "@/lib/return-navigation";
import type { DeskChat, DeskProfile, DeskView } from "./personal-desk";

const PersonalDashboard = lazy(() => import("./PersonalDashboard"));
const tabs = [
  ["work", "Tổng hợp", LayoutDashboard],
  ["ai", "Trợ lý AI", Bot],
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
  if (view) {
    url.searchParams.set("view", view);
    url.searchParams.delete("inboxView");
    url.searchParams.delete("page");
  }
  if (url.search === window.location.search) return;
  window.history.pushState(null, "", url.pathname + url.search);
  window.dispatchEvent(new Event("sdg:desk-change"));
}

export function openAssistant() {
  switchDesk("ai");
  window.dispatchEvent(new Event("sdg:open-assistant"));
}

export function DashboardWorkspace({ assistant, aiWorks, profile, chat }: {
  assistant?: ReactNode; aiWorks?: ReactNode; profile: DeskProfile; chat?: DeskChat;
}) {
  const params = useSearchParams();
  const search = useSyncExternalStore(subscribeToDesk, currentDeskQuery, () => params.toString());
  const query = new URLSearchParams(search);
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null);
  // Các liên kết đã gửi trước khi gộp ba tab vẫn mở đúng hộp việc.
  const desk = query.get("desk");
  const requested = isDashboardTab(desk) ? (desk === "overview" || desk === "inbox" ? "work" : desk) : null;
  const tab = requested && (assistant || (requested !== "ai" && requested !== "quick"))
    ? requested : !assistant || (!query.has("desk") && query.has("view")) ? "work" : "ai";
  return <Tabs value={tab} onValueChange={value => { if (isDashboardTab(value)) switchDesk(value); }}
    className="min-h-0 flex-1 gap-2">
    <header className="flex min-w-0 shrink-0 flex-wrap items-center gap-x-3 gap-y-1">
      <h1 className="text-xl font-semibold">Bàn làm việc</h1>
      <TabsList aria-label="Bàn làm việc" className="grid h-auto w-full min-w-0 grid-cols-2 group-data-[orientation=horizontal]/tabs:h-auto md:inline-flex md:w-auto md:max-w-full">
        {tabs.map(([key, name, Icon]) => !assistant && (key === "ai" || key === "quick") ? null :
          <TabsTrigger key={key} value={key} className="min-h-10 px-1 text-xs md:px-2 md:text-sm xl:px-4">
            <Icon aria-hidden className="hidden sm:block" />{name}
          </TabsTrigger>)}
      </TabsList>
      <div ref={setToolbar} className="ml-auto flex max-w-full flex-wrap items-center gap-2 empty:hidden" />
    </header>
    {/* Giữ hội thoại và các tệp chưa gửi khi chuyển sang công việc. */}
    {assistant && <TabsContent forceMount value="ai" className="min-h-0 data-[state=inactive]:hidden">{assistant}</TabsContent>}
    {tab !== "ai" && <TabsContent value={tab} className="min-h-0 min-w-0 space-y-4 overflow-y-auto pb-2">
      <Suspense fallback={<Skeleton className="h-48 w-full" />}>
        <PersonalDashboard tab={tab} profile={profile} chat={chat} query={query} toolbar={toolbar}
          openInbox={view => switchDesk("work", view)} />
      </Suspense>
      {tab === "work" && aiWorks}
    </TabsContent>}
  </Tabs>;
}
