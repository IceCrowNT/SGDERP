"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { decidePaymentRequest } from "@/actions/payment-request";
import {
  editablePayment, submissionIssue,
  type PaymentRequestDetail,
} from "@/lib/payment-request";
import { formatRequestMoney } from "./PaymentRequestLayout";
import { PaymentSlipPreview, PaymentEvidence } from "./PaymentPreview";

export function PaymentReview({ detail: r }: { detail: PaymentRequestDetail }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const editable = r.isOwner && editablePayment(r.status);
  const sum = r.lines.reduce((n, line) => n + line.amount, 0);
  const issue = submissionIssue(r.total, r.lines, r.method, r.bankAccount, r.bankName);
  const match = r.total > 0 && sum === r.total;
  const path = "/api/accounting/requests/" + r.id + "/document?v=" + r.version;
  const latestReturn = r.decisions
    ?.filter((d) => d.decision === "RETURN")
    .at(-1);
  function decide(decision: "SUBMIT" | "APPROVE" | "RETURN") {
    setError("");
    start(async () => {
      try {
        const res = await decidePaymentRequest({
          id: r.id,
          version: r.version,
          decision,
          reason,
        });
        if (!res.success) {
          setError(res.message);
          return;
        }
        router.replace("/accounting/requests/" + r.id);
        router.refresh();
      } catch {
        setError("Kết nối gián đoạn. Mở lại hồ sơ để kiểm tra kết quả.");
      }
    });
  }
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">
          {editable ? "Rà soát đề nghị thanh toán" : r.code}
        </h1>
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
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {r.canReview && (
        <label className="grid gap-1 text-sm font-medium">
          Lý do trả bổ sung
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={2000}
          />
        </label>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {editable && (
          <>
            <Button variant="outline" asChild>
              <Link href={"/accounting/requests/" + r.id}>
                Quay lại chỉnh sửa
              </Link>
            </Button>
            <Button
              disabled={Boolean(issue) || busy}
              onClick={() => decide("SUBMIT")}
            >
              Xác nhận và gửi trưởng phòng
            </Button>
          </>
        )}
        {r.canReview && (
          <>
            <Button
              variant="outline"
              disabled={busy || !reason.trim()}
              onClick={() => decide("RETURN")}
            >
              Trả bổ sung
            </Button>
            <Button disabled={busy} onClick={() => decide("APPROVE")}>
              Duyệt phiếu
            </Button>
          </>
        )}
      </div>
    </section>
  );
}
