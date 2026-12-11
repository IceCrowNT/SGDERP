"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { z } from "zod";
import { getAnnualPlan } from "@/actions/annual-plan";
import { confirmAiDeskProposal } from "@/actions/ai-desk";
import type { ExtensionPanelProps } from "@/lib/ai-extension";
import type { AnnualPlanDetail } from "@/lib/annual-plan";
import { deskGroup, deskSuggestionCard, deskId, deskLink, sourceLabels } from "@/lib/ai-desk";
import { displayAssetDate } from "@/lib/asset-depreciation";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { SuggestionForm } from "@/components/annual-plans/AnnualPlanSuggestions";

export default function AiDeskExtension({
  card,
  conversationId,
  requestId,
  disabled,
  onBusy,
  onConfirmed,
  result,
}: ExtensionPanelProps) {
  const [plan, setPlan] = useState<AnnualPlanDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(result);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const receipt = saved ?? result;
  const preview = deskSuggestionCard.safeParse(card.data);
  async function submit(review?: unknown) {
    if (disabled || pending.current) return { success: false, message: "Đang xử lý đề xuất." };
    pending.current = true;
    setBusy(true);
    onBusy(true);
    setError("");
    try {
      const r = await confirmAiDeskProposal({ conversationId, requestId, ...(review ? { review } : {}) });
      if (r.success) { setSaved(r); onConfirmed?.(r); }
      else setError(r.message);
      return r;
    } catch {
      const message = "Chưa nhận được kết quả. Hãy mở lại cuộc chat để kiểm tra.";
      setError(message);
      return { success: false, message };
    } finally {
      pending.current = false;
      setBusy(false);
      onBusy(false);
    }
  }
  async function open() {
    if (!preview.success || disabled || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const r = await getAnnualPlan(preview.data.planId);
      if (!r.success) {
        setError(r.message);
        return;
      }
      if (!r.data.canSubmit || r.data.version !== preview.data.planVersion) {
        setError("Bản nháp hoặc quyền quản lý đã thay đổi. Hãy yêu cầu gợi ý mới.");
        return;
      }
      setPlan(r.data);
    } catch {
      setError("Chưa tải được kế hoạch. Hãy thử lại.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  if (card.data.type === "inbox") {
    const groups = z.array(deskGroup).safeParse(card.data.groups);
    if (!groups.success) return null;
    return (
      <section className="min-w-0 space-y-4">
        {groups.data.map((g) => (
          <div key={g.source} className="space-y-1">
            <h4 className="font-semibold">
              {sourceLabels[g.source]}
              {g.total !== null && " (" + g.total + ")"}
            </h4>
            {g.notice && <p className="text-sm text-muted-foreground">{g.notice}</p>}
            {g.rows.map((row) => (
              <Link
                key={row.id}
                href={deskLink(g.source, row)}
                className="block rounded-md px-2 py-1 hover:bg-muted focus-visible:ring-2"
              >
                <span className="block break-words text-sm font-medium">{row.title}</span>
                <span className="text-xs text-muted-foreground">
                  {row.step}
                  {row.due && " · Hạn " + displayAssetDate(row.due)}
                </span>
              </Link>
            ))}
            {g.nextPage && <p className="text-xs text-muted-foreground">Còn trang {g.nextPage}</p>}
          </div>
        ))}
      </section>
    );
  }
  if (card.data.type === "history") {
    const q = z
      .object({
        planId: deskId,
        itemId: deskId,
        rows: z.array(
          z.object({
            id: deskId,
            at: z.string(),
            actor: z.string(),
            message: z.string(),
            before: z.string().nullable(),
            after: z.string().nullable(),
          }),
        ),
      })
      .safeParse(card.data);
    if (!q.success) return null;
    return (
      <section className="space-y-2 text-sm">
        <Link className="underline" href={"/plans/" + q.data.planId + "?item=" + q.data.itemId}>
          Mở hạng mục
        </Link>
        {q.data.rows.map((row) => (
          <div key={row.id} className="space-y-1 border-t py-2">
            <p className="text-xs text-muted-foreground">
              {new Date(row.at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })} · {row.actor}
            </p>
            <p>{row.message}</p>
            {row.before && <p>Trước · {row.before}</p>}
            {row.after && <p>Sau · {row.after}</p>}
          </div>
        ))}
      </section>
    );
  }
  if (receipt)
    return (
      <div role="status" className="space-y-1 text-sm">
        <p>{receipt.message}</p>
        {receipt.id && (
          <Link
            className="underline underline-offset-2"
            href={"/plans/" + receipt.id + (receipt.itemId ? "?item=" + receipt.itemId : "")}
          >
            {receipt.itemId ? "Mở đầu việc" : "Mở kế hoạch"}
          </Link>
        )}
      </div>
    );
  const lines = z.array(z.string()).safeParse(card.data.lines);
  return (
    <section className="space-y-3">
      {lines.success && (
        <ul className="space-y-1 text-sm">
          {lines.data.map((line, index) => (
            <li className="whitespace-pre-line break-words" key={index}>
              {line}
            </li>
          ))}
        </ul>
      )}
      {card.data.type === "action" && (
        <Button disabled={disabled || busy} onClick={() => void submit()}>
          {busy ? "Đang lưu…" : "Xác nhận"}
        </Button>
      )}
      {card.data.type === "suggestions" && preview.success && (
        <>
          <ul className="list-disc pl-4 text-sm">
            {preview.data.suggestions.map((item, i) => (
              <li key={i}>{item.title}</li>
            ))}
          </ul>
          <Button disabled={disabled || busy} onClick={() => void open()}>
            Chọn và sửa hạng mục
          </Button>
          {plan && (
            <Dialog
              open
              onOpenChange={(v) => {
                if (!v && !pending.current) setPlan(null);
              }}
            >
              <SuggestionForm
                plan={plan}
                initialPreview={preview.data}
                confirmReview={submit}
                onSaved={() => setPlan(null)}
              />
            </Dialog>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
