import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { decideContractArchive, uploadContractScan } from "@/actions/contract-archive";
import { archiveReasonRequired, contractVersionName, type ContractArchive, type ContractDetailData, type ContractSaveResult } from "@/lib/contract";
import { contractArchiveSchema, contractScanSchema } from "@/lib/validations/contract";
import { createRequestId } from "@/lib/request-id";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage, FormRequiredHint } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Textarea } from "@/components/ui/textarea";

export type ArchiveAction = "upload" | "assign" | "hold" | "archive" | "cancel";
type Props = {
  data: ContractDetailData;
  archive: ContractArchive;
  versionId: number;
  action: ArchiveAction;
  onClose: () => void;
  onUpload: (scanId:number, revision:number) => void;
};

export function ContractArchiveDialog({data, archive, versionId, action, onClose, onUpload}: Props) {
  const router = useRouter();
  const [revision] = useState(data.revision);
  const pending = useRef(false);
  const requestId = useRef("");
  const changed = revision !== data.revision;
  const uploading = action === "upload";
  const assigning = action === "assign";
  const saving = action === "archive";
  const cancelling = action === "cancel";
  const reasonRequired = cancelling || action === "hold" || !!(saving && archive.report && archiveReasonRequired(archive.report));
  const title = {
    upload: archive.scan ? "Thay bản quét" : "Nhập bản quét",
    assign: "Giao Kế toán nhập bản quét",
    archive: "Xác nhận lưu trữ",
    hold: "Hợp đồng có thay đổi, cần kiểm tra",
    cancel: "Hủy bộ hợp đồng?",
  }[action];
  const submitLabel = {
    upload: "Tải lên và đối chiếu", assign: "Xác nhận giao", archive: "Xác nhận lưu trữ",
    hold: "Chờ xác nhận lại", cancel: "Xác nhận hủy bộ hợp đồng",
  }[action];
  const schema = z.object({
    file: contractScanSchema.shape.file.optional().refine(file => !uploading || !!file, "Chọn bản quét PDF."),
    recipient: z.string().min(assigning ? 1 : 0, "Chọn người nhập bản quét."),
    received: z.boolean().refine(value => !saving || value, "Xác nhận đã nhận và kiểm tra bộ giấy đã ký."),
    location: z.string().trim().max(255, "Nơi lưu tối đa 255 ký tự."),
    reason: z.string().trim().max(1000, "Nội dung tối đa 1.000 ký tự.").min(reasonRequired ? 1 : 0, "Nhập lý do để lưu cùng lịch sử xử lý."),
  });
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema), defaultValues: {recipient:"", received:false, location:"", reason:""},
  });
  const {isSubmitting, errors, isDirty} = form.formState;

  async function save({file, recipient, received, reason, location}: z.infer<typeof schema>) {
    if (pending.current || changed) return;
    pending.current = true;
    try {
      requestId.current ||= createRequestId();
      const common = {id:data.id, revision, versionId, requestId:requestId.current};
      let result: ContractSaveResult;
      if (uploading && file) {
        const body = new FormData();
        for (const [key,value] of Object.entries(common)) body.set(key, String(value));
        body.set("file", file);
        result = await uploadContractScan(body);
      } else {
        const person = archive.candidates.find(candidate => String(candidate.accountId) === recipient);
        const decision = contractArchiveSchema.safeParse(assigning
          ? {...common, decision:action, accountId:person?.accountId, employeeId:person?.employeeId}
          : {...common, decision:action, scanId:archive.scan?.id, reportId:archive.reportId, reason,
            ...(saving && {location, received})});
        if (!decision.success) {
          form.setError("root", {message:"Hồ sơ hoặc người được giao đã thay đổi. Hãy kiểm tra lại."});
          return;
        }
        result = await decideContractArchive(decision.data);
      }
      if (!result.success) {
        form.setError("root", {message:result.error});
        for (const key of ["file", "recipient", "received", "location", "reason"] as const) {
          const message = result.fieldErrors?.[key === "recipient" ? "accountId" : key]?.[0];
          if (message) { form.setError(key, {message}, {shouldFocus:true}); break; }
        }
        return;
      }
      if (uploading && result.pdfId && result.revision) {
        // Chỉ đối chiếu đúng tệp và lần cập nhật vừa được máy chủ xác nhận.
        onUpload(result.pdfId, result.revision);
        return;
      }
      toast.success({
        upload:"Đã nhập bản quét.", assign:"Đã giao nhập bản quét.", archive:"Đã lưu trữ hợp đồng.",
        hold:"Đã chuyển sang chờ xác nhận lại.", cancel:"Đã hủy bộ hợp đồng.",
      }[action]);
      onClose();
      router.refresh();
    } catch {
      form.setError("root", {message:"Chưa xác nhận được kết quả. Hãy kiểm tra kết nối và hồ sơ trước khi thử lại."});
    } finally {
      pending.current = false;
    }
  }

  return <Dialog open onOpenChange={open => { if (!open && !pending.current) onClose(); }}>
    <DialogContent showCloseButton={false} className="max-h-[85dvh] w-[95vw] max-w-[95vw] overflow-y-auto p-4 [overflow-wrap:anywhere] sm:max-w-lg sm:p-6"
      onInteractOutside={event => { if (isDirty || pending.current) event.preventDefault(); }}>
      <DialogHeader className="min-w-0 text-left">
        <DialogTitle className="leading-snug">{title}</DialogTitle>
        <DialogDescription>{data.code} · {data.title} · {contractVersionName(data)}</DialogDescription>
      </DialogHeader>
      <Form {...form}>
        <form className="min-w-0 space-y-3 text-sm" noValidate
          onSubmit={event => void form.handleSubmit(save, () => toast.error("Kiểm tra các trường được đánh dấu."))(event)}>
          {uploading && <>
            <p>Quét hợp đồng{data.signing?.attachmentCount ? " và " + data.signing.attachmentCount + " tệp đính kèm" : ""} theo đúng thứ tự bản trình ký vào một tệp PDF.</p>
            {archive.scan && <p className="rounded-lg bg-warning/10 p-3 text-warning-ink">
              Bản quét và báo cáo cũ vẫn được giữ. Chỉ kết quả đối chiếu tệp mới được dùng để duyệt lưu.
            </p>}
            <FormField control={form.control} name="file" render={({field}) => <FormItem className="min-w-0">
              <FormLabel required>Bản quét đã ký</FormLabel>
              <FormControl><Input ref={field.ref} type="file" aria-required name={field.name} accept=".pdf,application/pdf" className="h-11 py-2"
                disabled={isSubmitting} onBlur={field.onBlur} onChange={e => {requestId.current = ""; field.onChange(e.target.files?.[0]);}} /></FormControl>
              <FormDescription>PDF có đủ các trang, tối đa 10 MiB. Trợ lý AI sẽ gợi ý trang cần ưu tiên kiểm tra.</FormDescription>
              <FormMessage />
            </FormItem>} />
          </>}
          {assigning && <FormField control={form.control} name="recipient" render={({field}) => <FormItem className="min-w-0">
            <FormLabel required>Người nhập bản quét</FormLabel>
            <FormControl><SearchableSelect label="Người nhập bản quét" aria-required placeholder="Chọn người nhập" disabled={isSubmitting}
              ref={field.ref} value={field.value} onValueChange={field.onChange} onBlur={field.onBlur}
              options={archive.candidates.map(person => ({value:String(person.accountId), label:person.name}))} /></FormControl>
            <FormDescription>{archive.assignedTo && "Lượt của " + archive.assignedTo + " sẽ kết thúc. "}Người được giao có thể đọc hồ sơ và nhập bản quét. Kế toán quyết định lưu hoặc hủy.</FormDescription>
            <FormMessage />
          </FormItem>} />}
          {!uploading && !assigning && <>
            <p className="rounded-lg border bg-muted/40 p-3">Bản quét · <strong>{archive.scan?.name}</strong></p>
            {cancelling ? <p className="text-negative-ink">Không thể mở lại hồ sơ đã hủy. Nếu làm lại, hãy lập hồ sơ mới.</p>
              : !saving ? <p>Kế toán giữ hồ sơ để trao đổi trực tiếp với các bên. Sau đó có thể tiếp tục lưu hoặc hủy bộ hợp đồng.</p>
              : <>
                {reasonRequired && <p className="text-warning-ink">Báo cáo có sai khác hoặc nội dung chưa đọc chắc chắn. Hãy ghi kết quả kiểm tra và lý do vẫn lưu.</p>}
                <FormField control={form.control} name="received" render={({field}) => <FormItem>
                  <div className="flex items-center gap-2">
                    <FormControl><Checkbox aria-required disabled={isSubmitting} ref={field.ref} checked={field.value}
                      onBlur={field.onBlur} onCheckedChange={field.onChange} /></FormControl>
                    <FormLabel required className="min-h-10 cursor-pointer leading-snug">Tôi đã nhận bản giấy có chữ ký Tổng Giám đốc và đối chiếu đủ bộ.</FormLabel>
                  </div>
                  <FormMessage />
                </FormItem>} />
                <FormField control={form.control} name="location" render={({field}) => <FormItem>
                  <FormLabel>Nơi lưu bản giấy</FormLabel>
                  <FormControl><Input {...field} className="min-h-10" readOnly={isSubmitting} maxLength={255} /></FormControl>
                  <FormMessage />
                </FormItem>} />
              </>}
            <FormField control={form.control} name="reason" render={({field}) => <FormItem>
              <FormLabel required={reasonRequired}>{cancelling ? "Lý do hủy" : !saving ? "Nội dung cần kiểm tra" : reasonRequired ? "Lý do chấp nhận lưu" : "Ghi chú lưu trữ"}</FormLabel>
              <FormControl><Textarea {...field} rows={3} maxLength={1000} aria-required={reasonRequired} readOnly={isSubmitting} /></FormControl>
              <FormMessage />
            </FormItem>} />
          </>}
          <FormRequiredHint />
          {changed && !isSubmitting && <p role="alert" className="text-negative-ink">Hồ sơ đã thay đổi. Kiểm tra lại trước khi xác nhận.</p>}
          {errors.root?.message && <p role="alert" className="text-negative-ink">{errors.root.message}</p>}
          <DialogFooter className="flex-wrap">
            <Button type="button" variant="outline" className="min-h-10" disabled={isSubmitting} onClick={onClose}>Quay lại</Button>
            <Button type="submit" disabled={isSubmitting || changed} className="h-auto min-h-10 whitespace-normal"
              tone={cancelling ? "danger" : saving ? "positive" : action === "hold" ? "warning" : "info"}>
              {isSubmitting && <Loader2 aria-hidden className="animate-spin" />}{submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </Form>
    </DialogContent>
  </Dialog>;
}
