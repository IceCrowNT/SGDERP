"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, FilePenLine, RefreshCw, Sparkles } from "lucide-react";
import { getPersonalDesk, type PersonalDeskResult } from "@/actions/personal-desk";
import { TaskCreate } from "@/components/tasks/TaskCreate";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { dashboardReturnHref } from "@/lib/return-navigation";
import { cn } from "@/lib/utils";
import { QuickAssistant } from "./DeskAssistant";
import { Count, DeskPages, panel } from "./DeskList";
import { DeskInbox } from "./DeskInbox";
import { QuickGroups, Shortcuts } from "./DeskOverview";
import { PersonalCalendar } from "./PersonalCalendar";
import { deskItems, urgentItems, type DeskChat, type DeskItem, type DeskProfile, type DeskView, type PersonalTab } from "./personal-desk";

type Props = {
  tab: PersonalTab;
  toolbar: HTMLDivElement | null;
  query: URLSearchParams;
  profile: DeskProfile;
  chat?: DeskChat;
  openInbox: (view: DeskView) => void;
};

const legacyViews = new Map<string, DeskView>([["sent", "following"], ["execute", "actionable"], ["blocked", "coordination"]]);
const dateFormat = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "full" });

// Chỉ gọi khi mở các thẻ mới. Đổi bộ lọc nhanh cũng không để kết quả cũ ghi đè góc nhìn hiện tại.
function useDeskView(view: DeskView | null, version: number) {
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

export default function PersonalDashboard({ tab, profile, chat, openInbox, query, toolbar }: Props) {
  const [version, setVersion] = useState(0);
  const [detail, setDetail] = useState<{ title: string; rows: DeskItem[] } | null>(null);
  const selected = query.get("desk") === "inbox" ? query.get("inboxView") : query.get("view");
  // Các chỉ số đầu trang luôn tính trên toàn bộ việc đến lượt mình.
  const main = useDeskView("actionable", version);
  const data = main?.success ? main.data : undefined;
  const requested = legacyViews.get(selected ?? "") ?? selected;
  const view = tab === "work" ? data?.filters.find(f => f.key === requested)?.key ?? "actionable" : "actionable";
  const origin = new URLSearchParams(query);
  if (tab === "work") origin.set("view", view);
  const back = dashboardReturnHref(tab, origin);
  const followingCount = data?.filters.find(f => f.key === "following")?.count;
  const needFollowing = (tab === "calendar" || tab === "quick") && !!followingCount;
  const extra = useDeskView(needFollowing ? "following" : view !== "actionable" ? view : null, version);
  const rows = useMemo(() => data ? deskItems(data, back) : [], [data, back]);
  const otherRows = useMemo(() => extra?.success ? deskItems(extra.data, back) : undefined, [extra, back]);
  const following = needFollowing ? otherRows : undefined;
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

  const show = (title: string, items: DeskItem[]) => setDetail({ title, rows: items });
  const { now, filters, annualError } = data;
  const incomplete = !!annualError && data.view === "actionable";
  const draft = filters.find(f => f.key === "draft");
  const name = profile.fullName.trim().split(/\s+/).slice(-2).join(" ");
  const today = dateFormat.format(now);
  const { late, today: due } = urgentItems(rows, now);
  const unavailable = "Chưa có nhóm công việc phù hợp với tài khoản của bạn.";
  const summary = !data.available ? unavailable : incomplete ? "Chưa tải đủ các việc cần xử lý." :
    "Bạn có " + rows.length + " việc cần xử lý · " + late.length + " quá hạn · " + due.length + " đến hạn hôm nay.";
  const datedCount = rows.filter(r => r.deadline !== null).length;
  const controls = <div className="flex flex-wrap items-center gap-2">
    <Button variant="ghost" size="icon" aria-label="Tải lại dữ liệu" title="Tải lại dữ liệu" onClick={() => setVersion(n => n + 1)}>
      <RefreshCw aria-hidden className="size-4 text-muted-foreground" />
    </Button>
    {tab === "work" || tab === "quick" ? draft && <Button aria-label={draft.title + " " + draft.count} aria-pressed={view === "draft"} variant="outline" className="bg-card" onClick={() => openInbox("draft")}>
      <FilePenLine aria-hidden />Bản nháp <Count value={draft.count} />
    </Button> : chat && <Button variant="outline" className="bg-card" onClick={() => chat.onOpen()}>
      <Sparkles aria-hidden />Trợ lý AI
    </Button>}
    {data.canCreate && <TaskCreate returnHref={back} />}
  </div>;

  return <div className={cn("min-w-0 space-y-4 [overflow-wrap:anywhere]", tab !== "work" && "min-h-full rounded-xl bg-muted/40 p-2 sm:p-4")}>
    {annualError && <p role="alert" className="text-sm text-warning-ink">
      Việc kế hoạch · {annualError} {incomplete && "Thống kê chỉ gồm các nguồn đã tải."} {retry}
    </p>}
    {needFollowing && extra && !extra.success && <p role="alert" className="text-sm text-warning-ink">
      Chưa tải được việc đang theo dõi. {retry}
    </p>}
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
    {!data.available && tab !== "quick" && <>
      <p className={cn(panel, "p-4 text-sm text-muted-foreground")}>{unavailable}</p>
      {tab === "work" && <Shortcuts />}
    </>}
    {tab === "work" && data.available && <>
      {extra && !extra.success && <p role="alert" className="text-sm text-warning-ink">{extra.message} {retry}</p>}
      <DeskInbox data={data} rows={rows} current={view === "actionable" ? rows : otherRows}
        view={view} query={query} openInbox={openInbox} failed={!!extra && !extra.success} />
    </>}
    {tab === "calendar" && data.available && <PersonalCalendar rows={rows} now={now} following={following ?? (followingCount === 0 ? [] : undefined)}
      onFollowing={() => openInbox("following")} />}
    {tab === "quick" && chat && <QuickAssistant name={name} today={today} summary={summary} chat={chat} />}
    {tab === "quick" && data.available && <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Hộp việc của tôi</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" onClick={() => openInbox("actionable")}>Mở Hộp việc</Button>
          {controls}
        </div>
      </div>
      <QuickGroups rows={rows} following={following ?? (followingCount === 0 ? [] : undefined)} show={show} />
    </>}
    <Dialog open={!!detail} onOpenChange={open => { if (!open) setDetail(null); }}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{detail?.title}</DialogTitle>
          <DialogDescription>{detail?.rows.length || 0} mục</DialogDescription>
        </DialogHeader>
        {detail && (detail.rows.length ? <DeskPages rows={detail.rows} /> : <p className="text-sm">Không có việc trong nhóm này.</p>)}
      </DialogContent>
    </Dialog>
  </div>;
}
