"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, RefreshCw, Sparkles } from "lucide-react";
import { getPersonalDesk, type PersonalDesk, type PersonalDeskResult } from "@/actions/personal-desk";
import { TaskCreate } from "@/components/tasks/TaskCreate";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { dashboardReturnHref } from "@/lib/return-navigation";
import { cn } from "@/lib/utils";
import { panel } from "./DeskList";
import { DeskInbox } from "./DeskInbox";
import { PersonalCalendar } from "./PersonalCalendar";
import { allDeskItems, deskItems, totalDeskItems, type DeskProfile, type DeskView, type PersonalTab } from "./personal-desk";

type Props = {
  tab: PersonalTab;
  toolbar: HTMLDivElement | null;
  query: URLSearchParams;
  profile: DeskProfile;
  onOpenAssistant?: () => void;
  openInbox: (view: DeskView) => void;
};

const legacyViews = new Map<string, PersonalDesk["view"]>([["completed", "ended"], ["sent", "following"], ["execute", "actionable"], ["blocked", "coordination"]]);
const dateFormat = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "full" });

// Chỉ gọi khi mở các thẻ mới. Đổi bộ lọc nhanh cũng không để kết quả cũ ghi đè góc nhìn hiện tại.
function useDeskView(view: PersonalDesk["view"] | null, version: number) {
  const [result, setResult] = useState<{ key: string; value: PersonalDeskResult }>();
  const key = view + ":" + version;
  useEffect(() => {
    if (!view) return;
    let active = true;
    getPersonalDesk(view).then(value => {
      if (active) setResult({ key, value });
    }).catch(() => {
      if (active) setResult({ key, value: { success: false, message: "Chưa tải được danh sách. Hãy thử lại." } });
    });
    return () => { active = false; };
  }, [view, key]);
  return result?.key === key ? result.value : undefined;
}

export default function PersonalDashboard({ tab, profile, onOpenAssistant, openInbox, query, toolbar }: Props) {
  const [version, setVersion] = useState(0);
  const selected = query.get("desk") === "inbox" ? query.get("inboxView") : query.get("view");
  // Các chỉ số đầu trang luôn tính trên toàn bộ việc đến lượt mình.
  const main = useDeskView("actionable", version);
  const data = main?.success ? main.data : undefined;
  const requested = legacyViews.get(selected ?? "") ?? selected;
  const view: DeskView = tab !== "work" ? "actionable" : requested === "all" ? "all"
    : data?.filters.find(f => f.key === requested)?.key ?? "actionable";
  const origin = new URLSearchParams(query);
  if (tab === "work") origin.set("view", view);
  const back = dashboardReturnHref(tab, origin);
  const followingCount = data?.filters.find(f => f.key === "following")?.count;
  // Chỉ tải thêm các nhóm có dữ liệu khi mở Tất cả. Giữ riêng hàng điều phối và nháp.
  const needFollowing = (tab === "calendar" || view === "all") && !!followingCount;
  const needParticipated = view === "all" && !!data?.filters.find(f => f.key === "participated")?.count;
  const needEnded = view === "all" && !!data?.filters.find(f => f.key === "ended")?.count;
  const extra = useDeskView(needFollowing ? "following" : view === "actionable" || view === "all" ? null : view, version);
  const participated = useDeskView(needParticipated ? "participated" : null, version);
  const ended = useDeskView(needEnded ? "ended" : null, version);
  const rows = useMemo(() => data ? deskItems(data, back) : [], [data, back]);
  const otherRows = useMemo(() => extra?.success ? deskItems(extra.data, back) : undefined, [extra, back]);
  const following = needFollowing ? otherRows : undefined;
  const current = useMemo(() => {
    if (view === "actionable") return rows;
    if (view !== "all") return otherRows;
    if ((needFollowing && !following) || (needEnded && !ended?.success) || (needParticipated && !participated?.success)) return undefined;
    return allDeskItems(rows, following ?? [], ended?.success ? deskItems(ended.data, back) : [],
      participated?.success ? deskItems(participated.data, back) : []);
  }, [view, rows, otherRows, following, needFollowing, needEnded, ended, needParticipated, participated, back]);
  const error = [extra, ended, participated].find(result => result?.success === false);
  useEffect(() => {
    const refresh = () => setVersion(n => n + 1);
    window.addEventListener("sdg:notifications-updated", refresh);
    return () => window.removeEventListener("sdg:notifications-updated", refresh);
  }, []);
  const retry = <Button variant="outline" size="sm" onClick={() => setVersion(n => n + 1)}>Thử lại</Button>;
  if (main && !main.success) return <p role="alert" className="space-x-3 p-4 text-sm">{main.message} {retry}</p>;
  if (!data) return <div role="status" className="space-y-4 py-4">
    <span className="sr-only">Đang tải Bàn làm việc…</span>
    <Skeleton className="h-24" /><Skeleton className="h-72" />
  </div>;

  const { now, annualError } = data;
  const incomplete = !!annualError && data.view === "actionable";
  const name = profile.fullName.trim().split(/\s+/).slice(-2).join(" ");
  const today = dateFormat.format(now);
  const unavailable = "Chưa có nhóm công việc phù hợp với tài khoản của bạn.";
  const datedCount = rows.filter(r => r.deadline !== null).length;
  const controls = <div className="flex flex-wrap items-center gap-2">
    <Button variant="ghost" size="icon-lg" aria-label="Tải lại dữ liệu" title="Tải lại dữ liệu" onClick={() => setVersion(n => n + 1)}>
      <RefreshCw aria-hidden className="size-4 text-muted-foreground" />
    </Button>
    {tab === "calendar" && <>
      {onOpenAssistant && <Button variant="outline" className="bg-card" onClick={onOpenAssistant}>
        <Sparkles aria-hidden />Trợ lý AI
      </Button>}
      {data.canCreate && <TaskCreate returnHref={back} />}
    </>}
  </div>;

  return <div className={cn("min-w-0 space-y-4 [overflow-wrap:anywhere]", tab !== "work" && "min-h-full rounded-xl bg-muted/40 p-2 sm:p-4")}>
    {annualError && <p role="alert" className="text-sm text-warning-ink">
      Việc kế hoạch · {annualError} {incomplete && "Thống kê chỉ gồm các nguồn đã tải."} {retry}
    </p>}
    {error && !error.success && <p role="alert" className="text-sm text-warning-ink">{error.message} {retry}</p>}
    {tab === "work" && toolbar && createPortal(<>
      <span className="hidden items-center gap-2 text-[13px] text-muted-foreground 2xl:flex"><CalendarDays className="size-4"/>{today}</span>
      {controls}
    </>, toolbar)}
    {tab === "calendar" && <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">Lịch công việc của {name}</h2>
        <p className="mt-1 text-[13px] text-muted-foreground">{today}
          {data.available && " · " + datedCount + " việc có hạn · " + (rows.length - datedCount) + " việc chưa có hạn"}
        </p>
      </div>{controls}
    </header>}
    {!data.available && <p className={cn(panel, "p-4 text-sm text-muted-foreground")}>{unavailable}</p>}
    {tab === "work" && data.available && <DeskInbox data={data} rows={rows} current={current}
      allCount={view === "all" && current ? current.length : totalDeskItems(data)} view={view} query={query} openInbox={openInbox} failed={!!error} />}
    {tab === "calendar" && data.available && <PersonalCalendar rows={rows} now={now} following={following ?? (followingCount === 0 ? [] : undefined)}
      onFollowing={() => openInbox("following")} />}
  </div>;
}
