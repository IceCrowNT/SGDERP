"use client";

import { useEffect, useEffectEvent, useRef, useState, type ReactElement } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { FileText, Loader2, Pencil, Plus, Save, ScanText, ShieldAlert, X } from "lucide-react";
import { toast } from "sonner";
import { saveContractDraft } from "@/actions/contract";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import type { ContractAppendixParent, ContractApprovalRoute, ContractDetailData, ContractDraftInput, ContractSaveResult } from "@/lib/contract";
import { createRequestId } from "@/lib/request-id";
import { contractDraftSchema } from "@/lib/validations/contract";
import { detailHref } from "./contract-view";
import { ContractAiNotice, ReadingSummary, useContractReading } from "./ContractAiEvidence";
import { ContractFilePicker } from "./ContractFilePicker";
import { ContractDraftFields } from "./ContractDraftFields";

type DraftProps = {
  initialApprovalRoute?: ContractApprovalRoute;
  backHref: string;
  source?: { fileId: number; autoOpen?: boolean; onOpen?: () => void };
  isAppendix?: boolean;
} & (
  | { draft?: undefined; parent?: ContractAppendixParent }
  | { draft: Omit<ContractDraftInput, "requestId" | "approvalRoute" | "parentId">; parent?: ContractDetailData["appendixParent"] }
);

export function ContractDraftDialog(props: DraftProps) {
  const [requested, setRequested] = useState(false);
  const { draft, parent } = props;
  const trigger = !draft && parent ? (
    <Button type="button" variant="outline" tone="info" size="sm" className="min-h-10 @min-[52rem]:min-h-8"
      aria-label={`Tạo phụ lục cho ${parent.code}`} aria-haspopup="dialog" onClick={requested ? undefined : () => setRequested(true)}>
      <Plus aria-hidden />Tạo phụ lục
    </Button>
  ) : null;
  // Trong sổ hợp đồng, chỉ khởi tạo biểu mẫu và bộ đọc tệp khi người dùng bấm vào dòng này.
  if (trigger && !requested) return trigger;
  return <DraftDialog {...props} appendixTrigger={trigger} />;
}

function DraftDialog({ draft, parent, initialApprovalRoute, backHref, source, isAppendix, appendixTrigger }:
  DraftProps & { appendixTrigger: ReactElement | null }) {
  const appendix = !!(parent || isAppendix);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const saving = useRef(false);
  const form = useForm<ContractDraftInput>({ resolver: zodResolver(contractDraftSchema) });
  const reader = useContractReading(form, saving);
  const document = source && draft?.id && draft.revision
    ? { id: draft.id, revision: draft.revision, fileId: source.fileId } : undefined;
  const { isSubmitting, isDirty, errors, defaultValues } = form.formState;
  const { upload, result: reading } = reader;

  function changeOpen(next: boolean) {
    if (saving.current) return;
    reader.clear();
    if (next) {
      form.reset({
        title: "", number: "", type: "", partner: "", taxCode: "", amount: "", currency: "VND",
        signedOn: "", validFrom: "", validTo: "",
        ...draft,
        ...(!draft && parent && { parentId: parent.id, partner: parent.partner, taxCode: parent.taxCode ?? "" }),
        ...(initialApprovalRoute && { approvalRoute: initialApprovalRoute }),
        requestId: createRequestId(),
      });
      if (document) void reader.read(document);
    }
    setOpen(next);
  }

  const autoOpen = !!appendixTrigger || !!source?.autoOpen;
  const openRequested = useEffectEvent(() => {
    if (!open) changeOpen(true);
    source?.onOpen?.();
  });
  useEffect(() => {
    if (!autoOpen) return;
    const timer = window.setTimeout(() => openRequested(), 0);
    return () => window.clearTimeout(timer);
  }, [autoOpen]);

  async function save(input: ContractDraftInput) {
    if (saving.current || reader.blocked) return;
    // So với dữ liệu lúc mở, tránh ghi lại nháp sau khi người dùng sửa rồi nhập lại giá trị cũ.
    if (draft?.id && !upload && defaultValues &&
        (Object.keys(input) as (keyof ContractDraftInput)[]).every(key => input[key] === defaultValues[key])) {
      changeOpen(false);
      return;
    }
    saving.current = true;
    try {
      const result: ContractSaveResult = await saveContractDraft(input, reader.sourceForm());
      if (!result.success) {
        form.setError("root", { message: result.error });
        let focus = true;
        for (const [field, messages] of Object.entries(result.fieldErrors ?? {})) {
          if (!messages?.[0]) continue;
          form.setError(field as keyof ContractDraftInput, { message: messages[0] }, { shouldFocus: focus });
          focus = false;
        }
        return;
      }
      toast.success(draft ? "Đã cập nhật bản nháp." : appendix ? "Đã tạo hồ sơ phụ lục." : "Đã tạo hồ sơ hợp đồng.");
      reader.clear();
      setOpen(false);
      if (draft) router.refresh();
      else router.push(detailHref(result.id, backHref));
    } catch {
      form.setError("root", { message: "Chưa xác nhận được kết quả lưu. Kiểm tra kết nối và thử lại." });
    } finally {
      saving.current = false;
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        {appendixTrigger ?? <Button variant={draft ? "outline" : "default"} size={draft ? "default" : "lg"} className="min-h-10">
          {document ? <><ScanText aria-hidden />Đọc thông tin</> : draft ? <><Pencil aria-hidden />Sửa thông tin hồ sơ</> : <><Plus aria-hidden />Lập hợp đồng</>}
        </Button>}
      </DialogTrigger>
      <DialogContent showCloseButton={false} className={cn("max-h-[85dvh] w-[95vw] scroll-pb-32 grid-cols-1 gap-0 overflow-y-auto p-0 sm:max-w-xl",
        !draft && (upload ? "sm:max-w-2xl lg:max-w-5xl" : "sm:max-w-[51.5rem]"))}
        onInteractOutside={event => { if (isDirty || isSubmitting || upload) event.preventDefault(); }}>
        <DialogHeader className="px-5 pt-5 text-left">
          <DialogTitle>{document ? "Điền thông tin từ văn bản" : draft ? appendix ? "Sửa thông tin phụ lục" : "Sửa thông tin hồ sơ"
            : appendix ? "Tạo phụ lục" : "Lập hợp đồng"}</DialogTitle>
          {parent && <p className="text-sm leading-relaxed [overflow-wrap:anywhere]">
            <span className="font-medium text-transfer-ink">Hợp đồng gốc · {parent.code}</span>
            {parent.number && <span> · Số {parent.number}</span>}
            <span className="block text-muted-foreground">{parent.title}</span>
          </p>}
          <DialogDescription className={draft ? "" : "sr-only"}>{document
            ? "Dữ liệu đã lưu hoặc nhập tay được giữ nguyên. Xem nguồn, sửa nếu cần rồi lưu nháp để xác nhận."
            : draft ? "Thao tác này chỉ cập nhật thông tin hồ sơ. Văn bản gốc được giữ nguyên."
            : "Word (.docx) hoặc PDF · Tối đa 10 MB"}</DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form noValidate onSubmit={event => void form.handleSubmit(save, () => toast.error("Kiểm tra các trường được đánh dấu."))(event)}>
            <div className="space-y-4 p-4 sm:px-5">
              {!draft && <section className="space-y-2 rounded-xl bg-transfer-ink/[0.07] p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-1 basis-56 items-center gap-3">
                    <FileText aria-hidden className="size-10 shrink-0 rounded-lg bg-card p-2 text-transfer-ink" />
                    <div className="min-w-0">
                      <p className="font-semibold [overflow-wrap:anywhere]">{upload ? "Bản soạn thảo · " + upload.file.name : "Chọn tệp hoặc nhập thông tin"}</p>
                      {upload && <div role="status" className="mt-0.5 text-xs leading-5 text-muted-foreground">
                        {reader.loading ? <span className="flex items-center gap-1 text-transfer-ink">
                          <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden />Đang đọc thông tin chung và các bên… Bạn có thể tiếp tục nhập.
                        </span> : reading ? <ReadingSummary reading={reading} clauses={reader.clauses} /> : "Word (.docx) hoặc PDF · Tối đa 10 MB"}
                      </div>}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
                    <ContractFilePicker onPick={file => void reader.choose(file)} replacing={!!upload} disabled={isSubmitting} />
                    {upload && <Button type="button" variant="outline" aria-label="Gỡ" className="min-h-10 max-sm:size-10" disabled={isSubmitting}
                      onClick={() => void reader.choose()}><X aria-hidden /><span className="hidden sm:inline">Gỡ</span></Button>}
                  </div>
                </div>
                {reader.error && <p role="alert" className="text-negative-ink">{reader.error}</p>}
                <ContractAiNotice automatic />
              </section>}
              {!draft && upload && <p className="text-sm text-muted-foreground">Bạn không thể đổi tệp sau khi lưu nháp.</p>}
              {document && reader.panel(document)}
              <ContractDraftFields creating={!draft} appendix={appendix} reader={reader} />
            </div>
            <div className="sticky bottom-0 z-10 border-t bg-background px-4 py-3 sm:px-5">
              {errors.root?.message && <p role="alert" className="mb-3 text-sm text-negative-ink">{errors.root.message}</p>}
              <DialogFooter className="flex-col sm:items-center">
                {!draft && reader.error && <p className="flex items-start gap-1.5 text-xs leading-5 text-warning-ink sm:mr-auto">
                  <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                  Đổi hoặc gỡ tệp trước khi lưu.
                </p>}
                <div className="grid grid-cols-2 gap-2 sm:flex">
                  <Button type="button" variant="outline" className="min-h-10" onClick={() => changeOpen(false)} disabled={isSubmitting}>Hủy</Button>
                  <Button type="submit" tone="info" className="min-h-10" disabled={isSubmitting || reader.blocked}>
                    {isSubmitting ? <><Loader2 aria-hidden className="animate-spin" />Đang lưu…</> : <><Save aria-hidden />Lưu nháp</>}
                  </Button>
                </div>
              </DialogFooter>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
