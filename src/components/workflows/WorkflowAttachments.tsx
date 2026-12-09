"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, Printer } from "lucide-react";
import { toast } from "sonner";
import { uploadWorkflowAttachment } from "@/actions/workflow-attachments";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createRequestId } from "@/lib/request-id";

type UploadTarget = { stepId?: number; version: string; stepName?: string };

function UploadForm({ recordId, target }: { recordId: number; target: UploadTarget }) {
  const router = useRouter();
  const inputId = useId();
  const [selection, setSelection] = useState<{ requestId: string; version: string } | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  return <form className="space-y-2" aria-label="Đính kèm tài liệu" onSubmit={event => {
    event.preventDefault();
    if (!selection || pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    data.set("recordId", String(recordId));
    data.set("requestId", selection.requestId);
    data.set("version", selection.version);
    if (target.stepId) data.set("stepId", String(target.stepId));
    setError("");
    start(async () => {
      try {
        const result = await uploadWorkflowAttachment(data);
        if ("error" in result) {
          setError(result.error);
          return;
        }
        form.reset();
        setSelection(null);
        if (result.printError) {
          setError(`Đã lưu bản gốc. ${result.printError}`);
        } else {
          toast.success("Đã đính kèm tài liệu.");
        }
        router.refresh();
      } catch {
        setError("Chưa nhận được phản hồi. Hãy thử đính kèm lại tệp đã chọn.");
      }
    });
  }}>
    <Label htmlFor={inputId}>
      {target.stepName ? `Đính kèm vào bước “${target.stepName}”` : "Đính kèm vào hồ sơ nháp"}
    </Label>
    <p id={`${inputId}-hint`} className="text-xs text-muted-foreground">PDF, Word (.docx), Excel (.xlsx), PNG hoặc JPEG. Tối đa 10 MB.</p>
    <div className="flex flex-col gap-2 sm:flex-row">
      <Input id={inputId} name="file" type="file" className="min-h-10 flex-1" required
        accept=".pdf,.docx,.xlsx,.png,.jpg,.jpeg" disabled={pending} aria-describedby={`${inputId}-hint`}
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          const tooLarge = file && file.size > 10 * 1024 * 1024;
          setSelection(file && !tooLarge ? { requestId: createRequestId(), version: target.version } : null);
          setError(tooLarge ? "Tệp vượt quá 10 MB. Hãy chọn tệp nhỏ hơn." : "");
        }} />
      <Button className="min-h-10" variant="outline" type="submit" disabled={!selection || pending}>
        {pending ? "Đang đính kèm…" : "Đính kèm"}
      </Button>
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </form>;
}

export function WorkflowAttachments({ recordId, files, uploadTarget }: {
  recordId: number;
  files: { id: string; name: string }[];
  uploadTarget?: UploadTarget;
}) {
  if (!files.length && !uploadTarget) return null;
  return <section className="min-w-0 space-y-3 rounded-xl border bg-card p-4 sm:p-5">
    <h2 className="font-semibold">Tài liệu đính kèm</h2>
    {files.length > 0 && <ul className="divide-y">
      {files.map(file => {
        const href = `/api/workflows/${recordId}/attachments/${file.id}`;
        return <li key={file.id} className="space-y-1 py-2 first:pt-0">
          <p className="break-all text-sm font-medium">{file.name}</p>
          <div className="flex flex-wrap items-center gap-x-2">
            <Button variant="outline" size="sm" className="min-h-10" asChild>
              <a href={href} target="_blank" rel="noopener"><Printer aria-hidden="true" />Xem bản in có QR<span className="sr-only"> · {file.name} (mở thẻ mới)</span></a>
            </Button>
            <Button variant="ghost" size="sm" className="min-h-10" asChild>
              <a href={`${href}?download=1`}><Download aria-hidden="true" />Tải PDF có QR<span className="sr-only"> · {file.name}</span></a>
            </Button>
            <Button variant="ghost" size="sm" className="min-h-10" asChild>
              <a href={`${href}?original=1`}>Tải bản gốc<span className="sr-only"> · {file.name}</span></a>
            </Button>
          </div>
        </li>;
      })}
    </ul>}
    {uploadTarget && <UploadForm key={`${recordId}/${uploadTarget.stepId ?? "draft"}`} recordId={recordId} target={uploadTarget} />}
  </section>;
}
