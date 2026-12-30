"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { AiSettings } from "./AiSettings";
import { AiJobForm } from "./AiGovernanceForms";
import { getAiSettings } from "@/actions/ai-settings";
import { getAiGovernance } from "@/actions/ai-governance";
import { confirmAdminExtension } from "@/actions/ai-admin-extension";
import { AiJobSchema } from "@/lib/validations/ai-governance";
import type { AiSettingsView } from "@/lib/validations/ai-settings";
import type { ExtensionPanelProps } from "@/lib/ai-extension";

const notifications = z.array(
  z.object({
    id: z.number(),
    title: z.string(),
    href: z
      .string()
      .regex(
        /^(?:\/(?:tasks|plans|workflows?|accounting)\/|\/\?desk=ai&(?:aiChat=[1-9]\d*&)?aiTask=[1-9]\d*$)/,
      ),
    summary: z.string().nullable(),
    unread: z.number(),
  }),
);
type Governance = Extract<
  Awaited<ReturnType<typeof getAiGovernance>>,
  { success: true }
>;
export default function AiAdminExtension({
  card,
  conversationId,
  requestId,
  disabled,
  onBusy,
  onConfirmed,
  result,
}: ExtensionPanelProps) {
  const [saved, setSaved] = useState(""),
    [error, setError] = useState(""),
    [pending, start] = useTransition();
  const [connection, setConnection] = useState<AiSettingsView | null>(null),
    [policy, setPolicy] = useState<Governance | null>(null);
  const lock = useRef(false),
    d = card.data,
    action = d.action,
    target = typeof d.target === "string" ? d.target : "";
  const ctx = { conversationId, requestId };
  function complete(message: string) {
    setSaved(message);
    onConfirmed?.({ message });
  }
  useEffect(() => {
    let active = true;
    if (result) return;
    if (action === "connection")
      getAiSettings(d.connectionId ?? "new")
        .then((r) => {
          if (active) {
            if (r.success) setConnection(r.settings);
            else setError(r.message);
          }
        })
        .catch(() => {
          if (active) setError("Chưa tải được kết nối.");
        });
    if (action === "job")
      getAiGovernance()
        .then((r) => {
          if (active) {
            if (r.success && r.permissions.manage) setPolicy(r);
            else setError("Bạn chưa có quyền cấu hình kết nối.");
          }
        })
        .catch(() => {
          if (active) setError("Chưa tải được cấu hình.");
        });
    return () => {
      active = false;
    };
  }, [action, d.connectionId, conversationId, requestId, result]);
  if (result || saved)
    return (
      <p role="status" className="text-sm">
        {result?.message ?? saved}
      </p>
    );
  if (action === "notifications") {
    const rows = notifications.safeParse(d.rows);
    return (
      <div className="divide-y">
        {rows.success &&
          rows.data.map((row) => (
            <Link
              key={row.id}
              href={row.href}
              className="block py-2 text-sm hover:underline"
            >
              <strong>{row.title}</strong>
              {row.summary && (
                <span className="block text-muted-foreground">
                  {row.summary}
                </span>
              )}
            </Link>
          ))}
      </div>
    );
  }
  const job = AiJobSchema.safeParse(d.job);
  const initial = job.success
    ? policy?.jobs.find((r) => r.job === job.data)
    : null;
  const connectionId =
    d.connectionId === null || typeof d.connectionId === "number"
      ? d.connectionId
      : (initial?.connectionId ?? null);
  const model =
    d.model === null || typeof d.model === "string"
      ? d.model
      : (initial?.model ?? null);
  return (
    <div className="space-y-3 text-sm">
      <h3 className="font-semibold">{card.title}</h3>
      {target && <p>{target}</p>}
      {action === "connection" && (
        <>
          <p className="text-muted-foreground">
            Thay đổi áp dụng cho các lượt AI dùng kết nối này. Nhập khóa trong ô
            API key của biểu mẫu.
          </p>
          {connection && (
            <fieldset disabled={disabled}>
              <AiSettings
                chat={ctx}
                initialSettings={connection}
                onBusyChange={onBusy}
                onSaved={() => complete("Đã lưu kết nối OpenAI.")}
              />
            </fieldset>
          )}
        </>
      )}
      {action === "job" && (
        <>
          <p className="text-muted-foreground">
            Cấu hình áp dụng cho lần gọi tiếp theo của tác vụ này.
          </p>
          {policy && job.success && (
            <fieldset disabled={disabled}>
              <AiJobForm
                chat={ctx}
                initial={{
                  job: job.data,
                  connectionId,
                  model,
                  prices:
                    initial?.model === model &&
                    initial?.connectionId === connectionId
                      ? (initial?.prices ?? null)
                      : null,
                  version: initial?.version ?? null,
                }}
                connections={policy.connections}
                done={() => complete("Đã lưu cấu hình tác vụ.")}
              />
            </fieldset>
          )}
        </>
      )}
      {["assign", "grant", "roleAction", "access"].includes(String(action)) && (
        <>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
            <dt>Hiện tại</dt>
            <dd>{String(d.before)}</dd>
            <dt>Sau khi lưu</dt>
            <dd>{String(d.after)}</dd>
          </dl>
          {typeof d.count === "number" && (
            <p>Áp dụng cho {d.count} tài khoản đang giữ vai trò.</p>
          )}
          {action === "access" && d.active === false && (
            <p>Phiên đăng nhập đang dùng của tài khoản này sẽ hết hiệu lực.</p>
          )}
          <Button
            tone="info"
            disabled={disabled || pending}
            onClick={() => {
              if (lock.current) return;
              lock.current = true;
              onBusy(true);
              setError("");
              start(async () => {
                try {
                  const r = await confirmAdminExtension(ctx);
                  if (r.success) complete(r.message);
                  else setError(r.message);
                } catch {
                  setError("Chưa xác nhận được kết quả. Mở lại đề xuất.");
                } finally {
                  lock.current = false;
                  onBusy(false);
                }
              });
            }}
          >
            {pending ? "Đang lưu…" : "Xác nhận thay đổi"}
          </Button>
        </>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
