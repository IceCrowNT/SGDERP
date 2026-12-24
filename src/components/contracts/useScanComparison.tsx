"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { compareContractScan } from "@/actions/contract-archive";
import type { CompareProgress } from "@/lib/contract-compare-progress";
import { createRequestId } from "@/lib/request-id";
import { ContractCompareProgress } from "./ContractCompareProgress";

type Run = { requestId: string; scanId: number; startedAt: number; progress?: CompareProgress };

// Giữ lượt đối chiếu ở cấp hồ sơ vì khi thay tệp, khung thao tác chuyển từ
// phía trên báo cáo cũ sang cạnh bản ký nháy rồi trở lại phía trên báo cáo mới.
export function useScanComparison(id: number) {
  const router = useRouter();
  const [run, setRun] = useState<Run>();
  const [failure, setFailure] = useState<{id:number;message:string}>();
  const pending = useRef(false);
  const section = useRef<HTMLElement>(null);
  const done = run?.progress?.stage === "done";
  const requestId = run?.requestId;
  const scanId = run?.scanId;

  useEffect(() => {
    if (requestId && section.current && section.current.getBoundingClientRect().top < 72)
      section.current.scrollIntoView({block:"start"});
  }, [requestId]);

  useEffect(() => {
    if (!requestId || !scanId) return;
    if (done) {
      const timer = setTimeout(() => setRun(undefined), 1200);
      return () => clearTimeout(timer);
    }
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const response = await fetch(`/api/contracts/${id}/compare-progress?scanId=${scanId}&requestId=${requestId}`, {
          cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        });
        if (response.status === 200) {
          const progress: CompareProgress = await response.json();
          if (!controller.signal.aborted) setRun(current =>
            current && current.requestId === requestId && current.progress?.stage !== "done"
              ? { ...current, progress } : current);
        }
      } catch { /* Mất nhịp cập nhật không khởi động lại AI. Server Action trả kết quả cuối. */ }
      if (!controller.signal.aborted) timer = setTimeout(poll, 1000);
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [id, scanId, requestId, done]);

  async function compare(scanId: number, revision: number, versionId: number) {
    if (pending.current) return;
    pending.current = true;
    const startedAt = Date.now();
    const requestId = createRequestId();
    setRun({requestId, scanId, startedAt});
    setFailure(undefined);
    try {
      const result = await compareContractScan({id, revision, versionId, scanId, requestId});
      if (result.success) {
        setRun({requestId, scanId, startedAt, progress: {
          stage:"done", ai: !!result.usedAi, elapsedMs: Date.now() - startedAt,
        }});
        return;
      }
      setFailure({id:scanId, message:result.error});
      toast.error(result.error);
      setRun(undefined);
    } catch {
      const message = "Chưa nhận được kết quả đối chiếu. Hãy kiểm tra kết nối và thử lại.";
      setFailure({id:scanId, message});
      toast.error(message);
      setRun(undefined);
    } finally {
      pending.current = false;
      router.refresh();
    }
  }

  const panel = run && <section ref={section} aria-label="Tiến độ đối chiếu" className="scroll-mt-[4.5rem] min-w-0 rounded-xl border border-transfer/20 bg-status-progress-soft/65 p-3">
    <ContractCompareProgress progress={run.progress} startedAt={run.startedAt} />
  </section>;
  return {panel, compare, failure};
}
