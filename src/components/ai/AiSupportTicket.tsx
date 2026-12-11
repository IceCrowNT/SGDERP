"use client";
import { useEffect, useEffectEvent, useState } from "react";
import { getCreatedTaskByRequest } from "@/actions/support-task";
import { TaskCreate } from "@/components/tasks/TaskCreate";
import type { SavedSupportDraft } from "@/lib/ai-support-task";
import { useTaskDraft } from "@/components/tasks/TaskDraftProvider";
import { acceptanceLabels, type TaskAcceptance } from "@/lib/support-task";
import { Button } from "@/components/ui/button";

export function SupportDraftChoices({ draft, disabled, onOpen }: {
  draft: SavedSupportDraft;
  disabled: boolean;
  onOpen: (next: SavedSupportDraft) => void;
}) {
  const [cached, cache] = useTaskDraft<Pick<SavedSupportDraft, "values" | "requestId">>(`create:${draft.requestId}`);
  function choose(acceptance: TaskAcceptance) {
    const values = { ...(cached?.values ?? draft.values), acceptance, ...(acceptance === "KHONG_CAN" && { requirePhoto: false }) };
    cache({ requestId: draft.requestId, values });
    onOpen({ ...draft, values });
  }
  return <div role="group" aria-label="Chọn cách nghiệm thu" className="mt-2 flex flex-wrap gap-2">
    {draft.acceptanceChoices?.map(mode => (
      <Button key={mode} type="button" variant="outline" disabled={disabled} onClick={() => choose(mode)}>
        {acceptanceLabels[mode]}
      </Button>
    ))}
  </div>;
}

export function AiSupportTicket({
  draft,
  onOpenTask,
  onCreated,
  onBusy,
}: {
  draft: SavedSupportDraft;
  onOpenTask: (id: number) => void;
  onCreated: (id: number) => void;
  onBusy?: (busy: boolean) => void;
}) {
  const [, cache] = useTaskDraft(`create:${draft.requestId}`);
  const showSubmittedTask = useEffectEvent(onOpenTask);
  const [state, setState] = useState<{
    loading: boolean;
    error?: string;
  }>({ loading: true });
  useEffect(() => {
    let active = true;
    getCreatedTaskByRequest(draft.requestId)
      .then((r) => {
        if (!active) return;
        if (r.success && r.task) {
          cache(undefined);
          showSubmittedTask(r.task.id);
          return;
        }
        setState(r.success ? { loading: false } : { loading: false, error: r.message });
      })
      .catch(() => {
        if (active)
          setState({
            loading: false,
            error: "Chưa kiểm tra được phiếu giao việc đã gửi. Hãy mở lại bản nháp.",
          });
      });
    return () => {
      active = false;
    };
  }, [draft.requestId, cache]);
  if (state.loading) return <p role="status">Đang kiểm tra phiếu giao việc…</p>;
  if (state.error)
    return (
      <p role="alert" className="text-sm text-destructive">
        {state.error}
      </p>
    );
  return (
    <TaskCreate
      embedded
      onBusy={onBusy}
      initialValues={draft.values}
      initialRequestId={draft.requestId}
      onCreated={onCreated}
    />
  );
}
