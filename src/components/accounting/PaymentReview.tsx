"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { decidePaymentRequest } from "@/actions/payment-request";
import type { PaymentChatSource } from "@/lib/ai-payment";
import {
  editablePayment, submissionIssue,
  type PaymentRequestDetail,
} from "@/lib/payment-request";
import { formatRequestMoney, PaymentStatus } from "./PaymentRequestLayout";
import { PaymentSlipPreview, PaymentEvidence } from "./PaymentPreview";

type EmbeddedReview = {
  source: PaymentChatSource;
  disabled: boolean;
  onBusy: (busy: boolean) => void;
  onEdit: () => void;
  onDecided: () => void;
  onReload: () => void;
};

export function PaymentReview({ detail: r, returnHref, embedded }: { detail: PaymentRequestDetail; returnHref?: string; embedded?: EmbeddedReview }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const lock = useRef(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const editable = r.isOwner && editablePayment(r.status);
  const canReview = !embedded && r.canReview;
  const sum = r.lines.reduce((n, line) => n + line.amount, 0);
  const issue = submissionIssue(r.total, r.lines, r.method, r.bankAccount, r.bankName);
  const match = r.total > 0 && sum === r.total;
  const path = "/api/accounting/requests/" + r.id + "/document?v=" + r.version;
  const latestReturn = r.decisions
    ?.filter((d) => d.decision === "RETURN")
    .at(-1);
  function decide(decision: "SUBMIT" | "APPROVE" | "RETURN") {
    if (lock.current || embedded?.disabled) return;
    lock.current = true;
    embedded?.onBusy(true);
    setError("");
    start(async () => {
      try {
        const res = await decidePaymentRequest({
          id: r.id,
          version: r.version,
          decision,
          reason,
        }, embedded?.source);
        if (!res.success) {
          setError(res.message);
          return;
        }
        if (embedded) embedded.onDecided();
        else {
          router.replace(returnHref ?? ("/accounting/requests/" + r.id));
          router.refresh();
        }
      } catch {
        setError("Kết nối gián đoạn. Mở lại hồ sơ để kiểm tra kết quả.");
      } finally {
        lock.current = false;
        embedded?.onBusy(false);
      }
    });
  }
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {embedded ? <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold">{r.code}</h3><PaymentStatus status={r.status}/>
        </div> : <h1 className="text-2xl font-semibold">{editable ? "Rà soát đề nghị thanh toán" : r.code}</h1>}
        {r.status === "DA_DUYET" && (
          <Button asChild variant="outline"><a href={path + "&format=pdf"}>In hồ sơ</a></Button>
        )}
      </div>
      <p className={match ? "text-sm" : "text-sm text-destructive"}>
        Số tiền đề nghị <b>{formatRequestMoney(r.total)}</b> · Tổng bảng kê{" "}
        <b>{formatRequestMoney(sum)}</b> ·{" "}
        {match ? "Khớp số tiền" : "Chưa khớp hoặc thiếu số tiền"}
      </p>
      {editable && issue && <p className="text-sm text-destructive">{issue}</p>}
      {latestReturn && (
        <p className="text-sm">
          Lý do trả bổ sung lần {latestReturn.round} · {latestReturn.name} ·{" "}
          {latestReturn.reason}
        </p>
      )}
      <PaymentSlipPreview detail={r} />
      {r.files.map(file => <PaymentEvidence key={file.id} requestId={r.id} file={file} />)}
      {canReview && (
        <label className="grid gap-1 text-sm font-medium">
          Lý do trả bổ sung
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={2000}
          />
        </label>
      )}
      {(editable || canReview) && <div className={"flex flex-wrap items-center justify-end gap-2" +
        (embedded ? " sticky bottom-0 z-10 -mx-3 border-t bg-card px-3 py-2" : "")}>
        {error && <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <p role="alert" className="text-sm text-destructive">{error}</p>
          {embedded && <Button type="button" variant="outline" onClick={embedded.onReload} disabled={busy}>Tải lại phiếu</Button>}
        </div>}
        {editable && (
          <>
            {embedded ? <Button type="button" variant="outline" onClick={embedded.onEdit} disabled={busy || embedded.disabled}>
              Chỉnh sửa
            </Button> : <Button variant="outline" asChild>
              <Link href={"/accounting/requests/" + r.id + (returnHref ? "?returnTo=" + encodeURIComponent(returnHref) : "")}>
                Quay lại chỉnh sửa
              </Link>
            </Button>}
            <Button
              tone="info"
              disabled={Boolean(issue) || busy || embedded?.disabled}
              onClick={() => decide("SUBMIT")}
            >
              {busy ? "Đang gửi…" : "Xác nhận và gửi trưởng phòng"}
            </Button>
          </>
        )}
        {canReview && (
          <>
            <Button
              variant="outline"
              tone="warning"
              disabled={busy || !reason.trim()}
              onClick={() => decide("RETURN")}
            >
              Trả bổ sung
            </Button>
            <Button tone="positive" variant="outline" disabled={busy} onClick={() => decide("APPROVE")}>
              Duyệt phiếu
            </Button>
          </>
        )}
      </div>}
    </section>
  );
}
