"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { getAnnualLinkedWorkflows } from "@/actions/annual-plan";
import type { AnnualWorkflowPage } from "@/lib/annual-linked-workflows";
import { workflowDetailHref } from "@/lib/return-navigation";
import { WORKFLOW_STATUS } from "@/lib/workflow-labels";

const sentDate = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });

export function AnnualLinkedWorkflows({ planId, itemId }: { planId: number; itemId: number }) {
  const [page, setPage] = useState<AnnualWorkflowPage>({ rows: [], nextBefore: null });
  const [before, setBefore] = useState<number>();
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    async function load() {
      try {
        const result = await getAnnualLinkedWorkflows(planId, itemId, before);
        if (!current) return;
        if (!result.success) {
          setError(result.message);
          setPage({ rows: [], nextBefore: null });
          return;
        }
        setPage(previous => ({
          rows: before ? [...previous.rows, ...result.data.rows] : result.data.rows,
          nextBefore: result.data.nextBefore,
        }));
      } catch {
        if (current) setError("Chưa tải được hồ sơ quy trình.");
      } finally {
        if (current) setPending(false);
      }
    }
    void load();
    return () => { current = false; };
  }, [planId, itemId, before, attempt]);

  return <section aria-label="Hồ sơ quy trình" className="space-y-2 rounded-lg border p-3">
    <h3 className="font-semibold">Hồ sơ quy trình</h3>
    {page.rows.length > 0 && <ul className="divide-y">
      {page.rows.map(row => <li key={row.id} className="space-y-1 py-2 text-sm">
        <Link prefetch={false} href={workflowDetailHref(row.id, `/plans/${planId}?item=${itemId}`)} className="break-words font-medium text-primary hover:underline">{row.code} · {row.title}</Link>
        <p className="break-words text-xs text-muted-foreground">{WORKFLOW_STATUS[row.status] ?? row.status} · {row.department} · Gửi {sentDate.format(new Date(row.sentAt))}
          {row.period && ` · Kỳ ${row.period.slice(5)}/${row.period.slice(0, 4)}`}</p>
      </li>)}
    </ul>}
    <div aria-live="polite" className="text-sm text-muted-foreground">
      {pending ? "Đang tải hồ sơ…" : error || (!page.rows.length && "Chưa có hồ sơ đã gửi trong năm thuộc phạm vi bạn được xem.")}
    </div>
    {!pending && error && <Button variant="outline" size="sm" onClick={() => {
      setPending(true); setError(""); setBefore(undefined); setAttempt(n => n + 1);
    }}>Tải lại</Button>}
    {!pending && !error && page.nextBefore && <Button variant="outline" size="sm" onClick={() => {
      setPending(true); setBefore(page.nextBefore ?? undefined);
    }}>Xem thêm hồ sơ</Button>}
  </section>;
}
