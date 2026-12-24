"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { getAccountNotifications } from "@/actions/notification";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { noticeHref } from "@/lib/notification-navigation";
import { cn } from "@/lib/utils";
import { heading, panel } from "./DeskList";
import { NavigationIcon, workIcons } from "./NavigationIcon";

type Result = Awaited<ReturnType<typeof getAccountNotifications>>;
const clock = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });

export function DeskNotices({ userId, back }: { userId: number; back: string }) {
  const [data, setData] = useState<Result | null>(null);
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    function refresh() { setVersion(n => n + 1); }
    getAccountNotifications(1, userId, "all").then(value => {
      if (active) { setData(value); setError(false); }
    }).catch(() => { if (active) setError(true); });
    window.addEventListener("sdg:notifications-updated", refresh);
    return () => { active = false; window.removeEventListener("sdg:notifications-updated", refresh); };
  }, [userId, version]);
  const rows = data?.success ? data.rows.filter(n => n.title).slice(0, 3) : [];
  return <section className={cn(panel, "p-4")}>
    <h2 className={cn(heading, "mb-2")}><Bell aria-hidden className="size-4 text-muted-foreground" />Thông báo gần đây</h2>
    {error || data?.success === false ? <div role="alert" className="text-sm">
      Chưa tải được thông báo. <Button variant="ghost" size="sm" onClick={() => setVersion(n => n + 1)}>Thử lại</Button>
    </div> : !data ? <Skeleton className="h-16" /> : !rows.length ?
      <p className="text-sm text-muted-foreground">Chưa có thông báo.</p> :
      <ul className="divide-y">{rows.map(n => {
        const kind = n.source === "paymentRequest" ? "payment" : n.source === "planItem" ? "plan" : n.source;
        return <li key={n.id}><Link prefetch={false} href={noticeHref(n, back)}
          className="flex items-start gap-2 rounded-md py-2.5 text-[13px] hover:bg-muted/50 focus-visible:outline-ring">
          <NavigationIcon {...workIcons[kind]} className="mt-0.5 size-4" />
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            <span className="line-clamp-2 font-medium">{n.title}</span>
            <span className="mt-1 block text-xs text-muted-foreground">
              {clock.format(new Date(n.created_at))}{(n.actionLabel || n.summary) && " · " + (n.actionLabel || n.summary)}
            </span>
          </span>
        </Link></li>;
      })}</ul>}
  </section>;
}
