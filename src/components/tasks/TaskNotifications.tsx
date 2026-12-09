"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Link from "next/link";
import { Bell, Check, CheckCheck, ChevronRight, Volume2, VolumeX } from "lucide-react";
import { useNotificationAlerts, type AccountAlert } from "./use-task-notification-alerts";
import { annualNotificationHref, taskNotificationHref, workflowDetailHref } from "@/lib/task-navigation";
import {
  getTaskNotifications,
  readTaskNotification,
} from "@/actions/support-task";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/components/ui/popover";
type Data = Extract<
  Awaited<ReturnType<typeof getTaskNotifications>>,
  { success: true }
>;
const localZone = "Asia/Ho_Chi_Minh";
const calendarDay = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeZone: localZone });
const hourMinute = new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: localZone });
const fullTime = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short", timeZone: localZone });

function noticeTime(value: Date | string) {
  const date = new Date(value);
  const now = new Date();
  const day = calendarDay.format(date);
  if (day === calendarDay.format(now)) return hourMinute.format(date);
  if (day === calendarDay.format(now.getTime() - 86_400_000)) return "Hôm qua";
  return day;
}

function noticeHref(notice: Pick<AccountAlert, "source" | "targetId"> & { planHref?: string }, returnHref: string) {
  if (notice.planHref) return annualNotificationHref(notice.planHref, returnHref);
  if (notice.source === "paymentRequest") return `/accounting/requests/${notice.targetId}`;
  return notice.source === "workflow"
    ? workflowDetailHref(notice.targetId, returnHref)
    : taskNotificationHref(notice.targetId, returnHref);
}

export function AccountNotifications({ accountId, returnHref }: { accountId: number; returnHref: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [page, setPage] = useState(1);
  const [throughId, setThroughId] = useState<number>();
  const [onlyActionable, setOnlyActionable] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const [pulseRevision, setPulseRevision] = useState(0);
  const router = useRouter();
  const destination = useRef(returnHref);
  const mounted = useRef(false);
  const toastId = `task-notification-${accountId}`;

  useEffect(() => { destination.current = returnHref; }, [returnHref]);
  useEffect(() => {
    mounted.current = true;
    const onUpdate = () => setPulseRevision(n => n + 1);
    window.addEventListener("sdg:notifications-updated", onUpdate);
    return () => {
      window.removeEventListener("sdg:notifications-updated", onUpdate);
      mounted.current = false;
      toast.dismiss(toastId);
    };
  }, [toastId]);

  function refreshInbox() { setRevision(n => n + 1); }
  function refreshPulse() { setPulseRevision(n => n + 1); }

  async function markRead(id: number, scope: "task" | "inbox" = "task") {
    try {
      const result = await readTaskNotification(id, accountId, scope);
      if (!mounted.current) return false;
      if (!result.success) {
        setError(result.message);
        if (result.code === "FORBIDDEN" || result.code === "UNAUTHENTICATED") {
          setData(null);
          toast.dismiss(toastId);
        }
        return false;
      }
      setError("");
      refreshPulse();
      return true;
    } catch {
      if (mounted.current) setError("Chưa đánh dấu được thông báo. Hãy thử lại.");
      return false;
    }
  }

  function activateChatTicket(id: number, href: string) {
    const url = new URL(window.location.href);
    if (url.pathname !== "/" || !href.startsWith("/?desk=ai")) return "navigate";
    const request = new CustomEvent("sdg:before-open-task-notification", { detail: id, cancelable: true });
    if (!window.dispatchEvent(request)) return "blocked";
    // The chat may have restored its selection after this link was rendered.
    // Update from the live URL so opening a notice preserves that conversation.
    url.searchParams.set("desk", "ai");
    url.searchParams.set("aiTask", String(id));
    url.searchParams.delete("aiWork");
    url.searchParams.delete("aiTaskView");
    if (url.href !== window.location.href) window.history.pushState(null, "", url);
    window.dispatchEvent(new CustomEvent("sdg:open-task-notification", { detail: id }));
    return "opened";
  }

  function showArrival(latest: AccountAlert, count: number) {
    if (open) return;
    const isWorkflow = latest.source === "workflow";
    const latestLabel = latest.actionLabel ?? latest.summary ?? (isWorkflow ? "Hồ sơ quy trình vừa cập nhật" : "Công việc vừa cập nhật");
    const openLabel = count > 1 ? "Xem thông báo" : isWorkflow || latest.source === "paymentRequest" ? "Mở hồ sơ" : "Mở công việc";
    let handled = false;
    toast(count === 1 ? latestLabel : `${count} thông báo mới`, {
      id: toastId,
      description: count === 1 ? latest.title : undefined,
      icon: <Bell aria-hidden="true" className="size-4" />,
      action: {
        label: <>
          <span className="absolute inset-0 cursor-pointer rounded-[var(--border-radius)] group-focus-visible:ring-2 group-focus-visible:ring-ring">
            <span className="sr-only">{openLabel}</span>
          </span>
          <ChevronRight aria-hidden="true" className="pointer-events-none size-4" />
        </>,
        onClick: async () => {
          if (handled) return;
          handled = true;
          if (count > 1) {
            setPage(1);
            setThroughId(undefined);
            setOnlyActionable(false);
            setOpen(true);
            return;
          }
          const href = noticeHref(latest, destination.current);
          const target = latest.source === "task" ? activateChatTicket(latest.targetId, href) : "navigate";
          if (target === "blocked") return;
          if (await markRead(latest.id)) {
            setOpen(false);
            if (target === "navigate") router.push(href);
          } else if (mounted.current) {
            setOpen(true);
          }
        },
      },
      closeButton: true,
      onDismiss: () => { handled = true; },
      duration: 8000,
      position: "top-right",
      classNames: {
        actionButton: "group bg-transparent! text-muted-foreground!",
        closeButton: "before:absolute before:-inset-2.5",
        description: "line-clamp-2 break-words",
      },
    });
  }

  const { unread, sound, toggleSound } = useNotificationAlerts(
    accountId, pulseRevision, showArrival, () => { if (open) refreshInbox(); },
    (failure) => {
      setData(null);
      setError(failure.message);
      toast.dismiss(toastId);
    },
  );

  useEffect(() => {
    if (!open) return;
    let alive = true;
    async function load() {
      try {
        const result = await getTaskNotifications(page, accountId, onlyActionable, throughId);
        if (!alive) return;
        if (result.success) {
          const lastPage = Math.max(1, Math.ceil(result.total / 20));
          if (page > lastPage) {
            setPage(lastPage);
            if (lastPage === 1) setThroughId(undefined);
            return;
          }
          setData(result);
          setError("");
        } else {
          setData(null);
          setError(result.message);
          toast.dismiss(toastId);
        }
      } catch {
        if (alive) setError("Chưa tải được thông báo. Hãy thử lại.");
      }
    }
    void load();
    return () => { alive = false; };
  }, [accountId, open, page, revision, toastId, onlyActionable, throughId]);

  function changePage(next: number) {
    setThroughId(next === 1 ? undefined : data?.throughId);
    setPage(next);
    setData(null);
  }

  return (
    <Popover
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        setData(null);
        setError("");
        if (value) {
          setPage(1);
          setThroughId(undefined);
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative size-10 shrink-0 rounded-full"
          aria-label={`Thông báo${unread !== null ? `, ${unread} chưa đọc` : ""}`}
        >
          <Bell className="size-5" aria-hidden="true" />
          {unread !== null && unread > 0 && (
            <span aria-hidden="true" className="pointer-events-none absolute -right-0.5 top-0 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-none text-primary-foreground">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        aria-label="Thông báo"
        align="end"
        className="max-h-[min(70dvh,36rem)] w-[min(24rem,calc(100vw-2rem))] overflow-y-auto px-3 py-2"
      >
        <div className="flex items-center gap-1">
          <h2 className="mr-auto font-semibold">Thông báo</h2>
          {Boolean(data?.unread && !onlyActionable) && (
            <Button
              variant="ghost" size="icon" className="size-10 shrink-0"
              aria-label="Đánh dấu tất cả đã đọc" title="Đánh dấu tất cả đã đọc"
              disabled={pending}
              onClick={() => start(async () => { if (data) await markRead(data.throughId, "inbox"); })}
            >
              <CheckCheck aria-hidden="true" />
            </Button>
          )}
          <Button
            variant="ghost" size="icon" className="size-10 shrink-0"
            aria-label="Âm báo" aria-pressed={sound} title={sound ? "Tắt âm báo" : "Bật âm báo"}
            onClick={() => {
              void toggleSound().catch(() => toast.error("Trình duyệt chưa phát được âm báo."));
            }}
          >
            {sound ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
          </Button>
        </div>
        <div role="group" aria-label="Lọc thông báo" className="mb-1 flex gap-1 border-b pb-2">
          {([false, true] as const).map(filter => (
            <Button
              key={String(filter)} size="sm" className="min-h-10" variant={filter === onlyActionable ? "secondary" : "ghost"}
              aria-pressed={filter === onlyActionable}
              onClick={() => {
                if (filter === onlyActionable) return;
                setOnlyActionable(filter);
                changePage(1);
              }}
            >
              {filter ? "Cần bạn xử lý" : "Tất cả"}
            </Button>
          ))}
        </div>
        {error && (
          <div role="alert" className="space-y-2 text-sm text-destructive">
            {error}
            <Button
              variant="outline"
              className="min-h-10"
              onClick={() => { refreshInbox(); refreshPulse(); }}
            >
              Thử lại
            </Button>
          </div>
        )}
        {!data && !error && <p role="status">Đang tải thông báo…</p>}
        {data?.rows.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {onlyActionable ? "Chưa có thông báo nào cần bạn xử lý." : "Chưa có thông báo."}
          </p>
        )}
        <ul className="divide-y">
          {data?.rows.map((n) => (
            <li key={`${n.source}:${n.targetId}`} className="relative flex min-h-14 items-center gap-1 py-2">
              <div className="min-w-0 flex-1">
                {n.title ? (
                  <Link
                    className={`block break-words text-sm after:absolute after:inset-0 hover:underline ${n.unreadCount ? "font-semibold" : "font-medium"}`}
                    href={noticeHref(n, returnHref)}
                    title={n.summary ?? undefined}
                    onClick={(event) => {
                      if (n.source === "task" && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                        const target = activateChatTicket(n.targetId, event.currentTarget.getAttribute("href") ?? "");
                        if (target !== "navigate") event.preventDefault();
                        if (target === "blocked") {
                          setOpen(false);
                          return;
                        }
                      }
                      if (n.unreadCount) start(async () => { await markRead(n.id); });
                      setOpen(false);
                    }}
                  >
                    {n.title}
                  </Link>
                ) : (
                  <p className="text-sm text-muted-foreground">Bạn không còn quyền xem {n.source === "workflow" ? "hồ sơ này" : "công việc này"}.</p>
                )}
                <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
                  {(n.actionLabel || n.summary) && <span>{n.actionLabel ?? n.summary}</span>}
                  {n.actionLabel && n.summary && <span className="sr-only">{n.summary}</span>}
                  <time dateTime={new Date(n.created_at).toISOString()} title={fullTime.format(new Date(n.created_at))}>
                    <span aria-hidden="true">{noticeTime(n.created_at)}</span>
                    <span className="sr-only">{fullTime.format(new Date(n.created_at))}</span>
                  </time>
                </div>
              </div>
              {n.unreadCount > 0 && (
                <Button
                  size="icon" variant="ghost" className="group relative size-10 shrink-0 text-primary"
                  disabled={pending} aria-label="Đánh dấu đã đọc" title="Đánh dấu đã đọc"
                  aria-description={`${n.unreadCount} cập nhật chưa đọc`}
                  onClick={() => start(async () => { await markRead(n.id); })}
                >
                  <span aria-hidden="true" className="size-2 rounded-full bg-primary group-hover:hidden group-focus-visible:hidden" />
                  <Check aria-hidden="true" className="hidden group-hover:block group-focus-visible:block" />
                </Button>
              )}
            </li>
          ))}
        </ul>
        {data && data.total > 20 && (
          <nav
            aria-label="Phân trang thông báo"
            className="flex items-center justify-between gap-2"
          >
            <Button
              variant="outline"
              disabled={pending || page === 1}
              onClick={() => changePage(page - 1)}
            >
              Mới hơn
            </Button>
            <span className="text-xs">Trang {page}</span>
            <Button
              variant="outline"
              disabled={pending || page * 20 >= data.total}
              onClick={() => changePage(page + 1)}
            >
              Cũ hơn
            </Button>
          </nav>
        )}
      </PopoverContent>
    </Popover>
  );
}
