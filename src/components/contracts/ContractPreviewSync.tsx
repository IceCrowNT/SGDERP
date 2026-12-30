"use client";

import { useEffect, useState } from "react";
import { CircleCheck, CircleAlert, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { contractPreviewLeaseMs, contractPreviewQuietMs, type ContractDetailData } from "@/lib/contract";
import { cn } from "@/lib/utils";

type Status = "pending" | "ready" | "error" | "stale";
type Command = "retry" | "now" | "resume";
type Preview = {key:string; status:Status; command?:Command; error?:string};

// Đọc cùng phản hồi với tệp đang mở để cảnh báo theo đúng bản Word/PDF đã chọn.
export function readContractPdfWarning(headers: Headers) {
  const messages = [];
  for (const key of ["X-Contract-Preview-Warning", "X-Contract-QR-Warning"]) {
    const encoded = headers.get(key);
    if (!encoded) continue;
    try { messages.push(decodeURIComponent(encoded)); }
    catch { /* Lỗi mã hóa cảnh báo không được cản việc mở PDF. */ }
  }
  return messages.join(" ");
}

export function ContractPdfWarning({message}: {message?: string}) {
  if (!message) return null;
  return <p role="status" className="flex shrink-0 items-start gap-2 border-b bg-warning/5 px-3 py-2 text-sm text-warning-ink sm:px-4">
    <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
    <span className="min-w-0 wrap-anywhere">{message}</span>
  </p>;
}

export function useContractPreview({id, workingFile, canEdit: editable, canNegotiate}: ContractDetailData) {
  const canEdit = editable || canNegotiate;
  const fileId = workingFile?.id;
  const initial = workingFile?.pdfStatus ?? "ready";
  const key = `${id}/${fileId}/${initial}`;
  const [update, setUpdate] = useState<Preview>();
  // Một lần áp dụng tiếp hoặc hoàn tác có thể đổi tệp trong lúc ERP đang tạo PDF.
  const {status, command, error}: Preview = update?.key === key ? update : {key, status:initial};

  useEffect(() => {
    if (!fileId || status !== "pending") return;
    const url = `/api/contracts/${id}/preview?fileId=${fileId}`;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const started = Date.now();
    let failures = 0;
    let resumed = false;
    async function check(action?: Command) {
      try {
        const response = await fetch(url, {
          cache:"no-store", signal:AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
          ...(action && {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({action})}),
        });
        const result = await response.json();
        if (controller.signal.aborted) return;
        if (result.status === "stale" || result.status === "error" || (response.ok && result.status === "ready")) {
          setUpdate({key,status:result.status,error:typeof result.error === "string" ? result.error : undefined});
          return;
        }
        if (!response.ok || result.status !== "pending") throw Error();
        failures = 0;
      } catch {
        if (controller.signal.aborted) return;
        failures++;
      }
      const elapsed = Date.now() - started;
      if (failures >= 3 || elapsed > 2 * contractPreviewLeaseMs + contractPreviewQuietMs) {
        setUpdate({key,status:"error",error:failures
          ? "Chưa kiểm tra được PDF. Hãy kiểm tra kết nối và quyền truy cập."
          : "Chưa có bản PDF mới. Vui lòng thử lại."});
        return;
      }
      // Nếu máy chủ dừng giữa chừng, chỉ gửi lại yêu cầu khi khóa cũ đã hết hạn.
      timer = setTimeout(() => {
        if (canEdit && !resumed && Date.now() - started >= contractPreviewLeaseMs + contractPreviewQuietMs) {
          resumed = true;
          void check("resume");
        } else void check();
      }, elapsed < 30000 ? 1500 : 5000);
    }
    // Nhường thời gian cho các lượt áp dụng liên tiếp. Mở nháp hoặc thử lại thì chạy ngay.
    timer = setTimeout(() => void check(canEdit ? command ?? "resume" : undefined), command ? 0 : contractPreviewQuietMs);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [id, fileId, canEdit, key, status, command]);

  return {
    status, error, canEdit,
    showNow() {
      if (canEdit && status === "pending" && !command) setUpdate({key,status,command:"now"});
    },
    retry() {
      setUpdate({key,status:"pending",command:"retry"});
    },
  };
}

type Props = {
  preview: ReturnType<typeof useContractPreview>;
  reload: () => void;
  compact?: boolean;
};

export function ContractPreviewSync({preview, reload, compact}: Props) {
  const {status, error, canEdit} = preview;
  const ready = status === "ready";
  const pending = status === "pending";
  const failed = !ready && !pending;
  const stale = status === "stale";
  const Icon = ready ? CircleCheck : pending ? Loader2 : CircleAlert;
  return <div className={cn("flex items-center justify-center gap-2 text-sm",
    compact ? "flex-wrap" : "min-h-64 flex-col border-t bg-muted/50 p-5 text-center")}>
    <div role="status" className={cn("flex items-center gap-1.5 font-medium",
      ready ? "text-positive-ink" : pending ? "text-transfer-ink" : "text-warning-ink")}>
      <Icon aria-hidden className={cn("size-4 shrink-0", pending && "motion-safe:animate-spin")} />
      {ready ? "PDF nháp đã sẵn sàng" : pending ? "Đang tạo PDF nháp…" : stale ? "Nháp đã thay đổi" : "Chưa có PDF nháp"}
    </div>
    {!compact && <p className="max-w-md text-muted-foreground">
      {stale ? "Tải lại hồ sơ để xem bản mới nhất." : error ||
        (canEdit ? "Đã lưu nháp Word. Bạn có thể tiếp tục chỉnh sửa."
        : pending ? "Bản xem sẽ tự mở khi có PDF." : "Vui lòng báo người lập kiểm tra bản nháp.")}
    </p>}
    {failed && <Button type="button" size="sm" variant={compact ? "ghost" : "outline"} tone="info"
      className="max-md:min-h-10" onClick={stale ? reload : preview.retry}>
      <RotateCcw aria-hidden />{stale ? "Tải lại hồ sơ" : canEdit ? "Thử lại" : "Kiểm tra lại"}
    </Button>}
  </div>;
}
