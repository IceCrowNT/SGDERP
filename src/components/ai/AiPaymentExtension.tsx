"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import Link from "next/link";
import { openPaymentExtension } from "@/actions/ai-payment";
import { decidePaymentRequest } from "@/actions/payment-request";
import { AccountingSopEditor } from "@/components/accounting/AccountingSopEditor";
import { SopDetail } from "@/components/accounting/AccountingSopCatalog";
import { PaymentEvidence, PaymentSlipPreview } from "@/components/accounting/PaymentPreview";
import { PaymentRequestEditor } from "@/components/accounting/PaymentRequestEditor";
import { PaymentReview } from "@/components/accounting/PaymentReview";
import { formatRequestMoney, PaymentStatus } from "@/components/accounting/PaymentRequestLayout";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { ExtensionPanelProps } from "@/lib/ai-extension";
import { submissionIssue } from "@/lib/payment-request";

type View = Awaited<ReturnType<typeof openPaymentExtension>>;
const ignoreDirty = () => {};
const decisionLabels = {
  SUBMIT: "Xác nhận và gửi trưởng phòng",
  APPROVE: "Duyệt phiếu",
  RETURN: "Trả bổ sung",
};

export default function AiPaymentExtension(props: ExtensionPanelProps) {
  return <PaymentPanel key={`${props.conversationId}:${props.requestId}`} {...props} />;
}

function PaymentPanel({ conversationId, requestId, disabled, onBusy, onConfirmed, result }: ExtensionPanelProps) {
  const [view, setView] = useState<View>();
  const [version, setVersion] = useState(0);
  const [editing, setEditing] = useState(false);
  const [relatedId, setRelatedId] = useState<number>();
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const showReceipt = useEffectEvent((receipt: NonNullable<ExtensionPanelProps["result"]>) => {
    if (!result) onConfirmed?.(receipt);
  });
  useEffect(() => {
    let current = true;
    openPaymentExtension({ conversationId, requestId })
      .then((next) => {
        if (!current) return;
        if (next.type === "result" || next.type === "savedDraft") showReceipt(next.result);
        setView(next);
        setRelatedId(undefined);
        setReason(next.type === "payment" && next.data.mode === "decision" ? next.data.reason : "");
        setError("");
      })
      .catch(() => {
        if (current) setView({ type: "error", message: "Không mở được hồ sơ. Hãy thử lại." });
      });
    return () => {
      current = false;
    };
  }, [conversationId, requestId, version]);
  const source = { conversationId, requestId };

  function reload() {
    setEditing(false);
    setView(undefined);
    setVersion((v) => v + 1);
  }

  if (!view)
    return (
      <p role="status" className="p-3 text-sm">
        Đang mở hồ sơ…
      </p>
    );
  if (view.type === "error")
    return (
      <div className="space-y-2 p-3 text-sm">
        <p role="alert">{view.message}</p>
        <Button variant="outline" onClick={reload}>
          Tải lại
        </Button>
      </div>
    );
  if (view.type === "result") return <p role="status" className="p-3 text-sm">{view.result.message}</p>;
  if (view.type === "savedDraft") {
    const { detail, context } = view;
    return (
      <div className="@container min-w-0 p-3">
        {editing && context ? (
          <fieldset disabled={disabled} className="min-w-0">
            <PaymentRequestEditor context={context} detail={detail}
              embedded={{ source, onBusy, onSaved: reload, onReload: reload }} />
          </fieldset>
        ) : (
          <PaymentReview detail={detail}
            embedded={{ source, disabled, onBusy, onEdit: () => setEditing(true), onDecided: reload, onReload: reload }} />
        )}
      </div>
    );
  }
  if (view.type === "draft")
    return (
      <fieldset disabled={disabled} className="@container min-w-0 p-3">
        <PaymentRequestEditor
          context={view.context}
          chat={{ source, data: view.data, onBusy, onSaved: reload }}
        />
      </fieldset>
    );
  if (view.type === "sop") {
    const { catalog, data, row } = view;
    if (data.mode === "editSop")
      return (
        <fieldset disabled={disabled} className="min-w-0 space-y-3 p-3">
          <p className="text-sm">Kiểm tra {row.code} trước khi lưu và phát hành.</p>
          {Object.keys(data.changes).length > 0 && (
            <details className="rounded-md border p-2 text-sm">
              <summary className="cursor-pointer">
                Thay đổi đề xuất ({Object.keys(data.changes).length})
              </summary>
              <dl className="mt-2 space-y-2">
                {(
                  [
                    ["name", "Tên SOP"],
                    ["group", "Nhóm"],
                    ["documents", "Chứng từ"],
                    ["checks", "Kiểm tra"],
                    ["notes", "Lưu ý"],
                  ] as const
                ).map(([key, label]) => {
                  const previous = row[key],
                    next = data.changes[key];
                  if (next === undefined) return null;
                  return (
                    <div key={key}>
                      <dt className="font-medium">{label}</dt>
                      <dd className="whitespace-pre-wrap text-muted-foreground">
                        Hiện tại ·{" "}
                        {Array.isArray(previous) ? previous.join("\n") || "Trống" : previous || "Trống"}
                      </dd>
                      <dd className="whitespace-pre-wrap">
                        Đề xuất · {Array.isArray(next) ? next.join("\n") || "Trống" : next || "Trống"}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </details>
          )}
          <AccountingSopEditor
            chat={source}
            row={{ ...row, ...data.changes }}
            {...catalog}
            onDirty={ignoreDirty}
            onBusy={onBusy}
            onSaved={() => setVersion((v) => v + 1)}
          />
        </fieldset>
      );
    const current = catalog.rows.find((s) => s.id === relatedId) ?? row;
    return (
      <section className="space-y-3 p-3">
        <h3 className="font-semibold">
          {current.code} · {current.name} · Phiên bản {current.version}
        </h3>
        {current.id !== row.id && (
          <Button variant="outline" onClick={() => setRelatedId(undefined)}>
            Về SOP đã chọn
          </Button>
        )}
        <SopDetail {...catalog} row={current} onSelect={setRelatedId} />
      </section>
    );
  }
  const { detail, data } = view;
  const issue = submissionIssue(
    detail.total,
    detail.lines,
    detail.method,
    detail.bankAccount,
    detail.bankName,
  );
  async function confirm() {
    if (data.mode !== "decision" || disabled || lock.current) return;
    lock.current = true;
    setSaving(true);
    onBusy(true);
    setError("");
    try {
      const saved = await decidePaymentRequest(
        { id: detail.id, version: data.version, decision: data.decision, reason },
        source,
      );
      if (!saved.success) setError(saved.message);
      else
        setView({
          type: "result",
          result: {
            id: saved.id,
            message:
              data.decision === "RETURN"
                ? "Đã trả phiếu để bổ sung."
                : data.decision === "SUBMIT"
                  ? "Đã trình trưởng phòng."
                  : "Đã duyệt phiếu.",
          },
        });
    } catch {
      setError("Kết nối bị gián đoạn. Mở lại thẻ để kiểm tra kết quả.");
    } finally {
      lock.current = false;
      setSaving(false);
      onBusy(false);
    }
  }
  return (
    <section className="space-y-3 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PaymentStatus status={detail.status} />
        <Link href={"/accounting/requests/" + detail.id} className="text-sm underline">
          Mở hồ sơ kế toán
        </Link>
      </div>
      <PaymentSlipPreview detail={detail} />
      {detail.files.map((file) => (
        <PaymentEvidence key={file.id} requestId={detail.id} file={file} />
      ))}
      {data.mode === "decision" && (
        <div className="space-y-2 border-t pt-3">
          <p className="text-sm">
            Số tiền đề nghị <b>{formatRequestMoney(detail.total)}</b> · Tổng bảng kê{" "}
            <b>{formatRequestMoney(detail.lines.reduce((sum, l) => sum + l.amount, 0))}</b>
          </p>
          {data.decision === "SUBMIT" && issue && (
            <p role="alert" className="text-sm text-destructive">
              {issue}
            </p>
          )}
          {data.decision === "RETURN" && (
            <label className="grid gap-1 text-sm font-medium">
              Lý do trả bổ sung
              <Textarea
                maxLength={2000}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                disabled={disabled || saving}
              />
            </label>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button
            variant={data.decision === "SUBMIT" ? "default" : "outline"}
            tone={data.decision === "APPROVE" ? "positive" : data.decision === "RETURN" ? "warning" : "info"}
            disabled={
              disabled ||
              saving ||
              (data.decision === "RETURN" && !reason.trim()) ||
              (data.decision === "SUBMIT" && Boolean(issue))
            }
            onClick={confirm}
          >
            {decisionLabels[data.decision]}
          </Button>
        </div>
      )}
    </section>
  );
}
