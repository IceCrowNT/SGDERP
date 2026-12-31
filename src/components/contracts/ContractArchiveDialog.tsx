import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Archive, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { decideContractArchive, uploadContractScan } from "@/actions/contract-archive";
import { archiveHasWarnings, contractVersionName, type ContractArchive, type ContractDetailData, type ContractSaveResult } from "@/lib/contract";
import { contractArchiveSchema, contractRegisterFieldsSchema, contractScanSchema } from "@/lib/validations/contract";
import { createRequestId } from "@/lib/request-id";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage, FormRequiredHint } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { differs } from "./contract-draft-suggestions";
import { archiveDefaults, ContractRegisterFields, RegisterLocation, RegisterScan, registerFieldError } from "./ContractRegisterFields";

export const paperReceiptLabel = "Đã nhận đủ bản giấy";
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
  const reasonRequired = cancelling || action === "hold";
  const suggestions = archive.report?.suggestions;
  const title = {
    upload: archive.scan ? "Thay bản quét" : "Nhập bản quét",
    assign: "Giao Kế toán nhập bản quét",
    archive: "Lưu trữ hợp đồng",
    hold: "Hợp đồng có thay đổi, cần kiểm tra",
    cancel: "Hủy bộ hợp đồng?",
  }[action];
  const submitLabel = {
    upload: "Tải lên và đối chiếu", assign: "Xác nhận giao", archive: paperReceiptLabel,
    hold: "Chờ xác nhận lại", cancel: "Xác nhận hủy bộ hợp đồng",
  }[action];
  const schema = z.object({
    file: contractScanSchema.shape.file.optional().refine(file => !uploading || !!file, "Chọn bản quét PDF."),
    recipient: z.string().min(assigning ? 1 : 0, "Chọn người nhập bản quét."),
    received: z.boolean().refine(value => !saving || value, "Vui lòng xác nhận đã nhận đủ bản giấy."),
    fields: contractRegisterFieldsSchema.optional(),
    locationId: z.string(),
    location: z.string().trim().max(255, "Nơi lưu tối đa 255 ký tự."),
    reason: z.string().trim().max(1000, "Nội dung tối đa 1.000 ký tự.").min(reasonRequired ? 1 : 0, "Nhập lý do để lưu cùng lịch sử xử lý."),
  });
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema), defaultValues: {
      recipient:"", received:false, locationId:"", location:"", reason:"",
      fields: saving ? archiveDefaults(data, suggestions) : undefined,
    },
  });
  const {isSubmitting, errors, isDirty} = form.formState;

  async function save({file, recipient, received, reason, locationId, location, fields}: z.infer<typeof schema>) {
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
        const storage = locationId ? {locationId:Number(locationId)} : location ? {location} : {};
        const decision = contractArchiveSchema.safeParse(assigning
          ? {...common, decision:action, accountId:person?.accountId, employeeId:person?.employeeId}
          : {...common, decision:action, scanId:archive.scan?.id, reportId:archive.reportId, reason,
            ...(saving && {...storage, received, fields})});
        if (!decision.success) {
          form.setError("root", {message:"Hồ sơ hoặc người được giao đã thay đổi. Hãy kiểm tra lại."});
          return;
        }
        result = await decideContractArchive(decision.data);
      }
      if (!result.success) {
        form.setError("root", {message:result.error});
        const issue = registerFieldError(result.fieldErrors);
        if (issue) form.setError(issue.path, {message:issue.message}, {shouldFocus:true});
        for (const key of ["file", "recipient", "received", "locationId", "location", "reason"] as const) {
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
    <DialogContent showCloseButton={saving && !isSubmitting} className={cn("max-h-[85dvh] w-[95vw] max-w-[95vw] overflow-y-auto p-4 [overflow-wrap:anywhere] sm:p-6",
      saving ? "gap-3 sm:max-w-[50rem]" : "sm:max-w-lg")}
      onInteractOutside={event => { if (isDirty || pending.current) event.preventDefault(); }}>
      <DialogHeader className="min-w-0 text-left">
        <DialogTitle className={cn("leading-snug", saving && "pr-8 text-xl font-bold")}>{title}</DialogTitle>
        <DialogDescription>{data.code} · {data.title}{!saving && " · " + contractVersionName(data)}</DialogDescription>
      </DialogHeader>
      <Form {...form}>
        <form className={cn("min-w-0 text-sm", saving ? "space-y-2" : "space-y-3")} noValidate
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
              <FormDescription>Chọn PDF đủ trang, tối đa 10 MiB. ERP gửi các cặp ảnh trích từ bản ký nháy và bản quét đến OpenAI để đối chiếu. Ảnh có thể chứa thông tin nhận diện.</FormDescription>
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
            {saving && archive.scan ? <RegisterScan id={data.id} scanId={archive.scan.id} name={archive.scan.name} />
              : <p className="rounded-lg border bg-muted/40 p-3">Bản quét · <strong>{archive.scan?.name}</strong></p>}
            {cancelling ? <p className="text-negative-ink">Không thể mở lại hồ sơ đã hủy. Nếu làm lại, hãy lập hồ sơ mới.</p>
              : !saving ? <p>Kế toán giữ hồ sơ để trao đổi trực tiếp với các bên. Sau đó có thể tiếp tục lưu hoặc hủy bộ hợp đồng.</p>
              : <>
                {archive.report && archiveHasWarnings(archive.report) &&
                  <p className="text-warning-ink">Báo cáo có sai khác hoặc nội dung chưa đọc rõ.</p>}
                <FormField control={form.control} name="received" render={({field}) => <FormItem>
                  <div className="flex items-center gap-2">
                    <FormControl><Checkbox aria-required disabled={isSubmitting} ref={field.ref} checked={field.value}
                      onBlur={field.onBlur} onCheckedChange={field.onChange} /></FormControl>
                    <FormLabel required className="min-h-10 cursor-pointer leading-snug">{paperReceiptLabel}</FormLabel>
                  </div>
                  <FormMessage />
                </FormItem>} />
                {archive.scan && <ContractRegisterFields id={data.id} scanId={archive.scan.id}
                  appendix={data.isAppendix} suggestions={suggestions?.filter(item => differs(item.field, data[item.field], item.value))} />}
              </>}
            <div className={saving ? "grid gap-x-4 gap-y-2 sm:grid-cols-2" : undefined}>
              {saving && <RegisterLocation locations={archive.locations} />}
              <FormField control={form.control} name="reason" render={({field}) => <FormItem className={saving ? "content-start gap-1" : undefined}>
                <FormLabel className={saving ? "min-h-8" : undefined} required={reasonRequired}>
                  {cancelling ? "Lý do hủy" : !saving ? "Nội dung cần kiểm tra" : "Ghi chú lưu trữ"}
                </FormLabel>
                <FormControl><Textarea {...field} rows={saving ? 1 : 3} maxLength={1000} aria-required={reasonRequired}
                  className={saving ? "min-h-10" : undefined} placeholder={saving ? "Nhập ghi chú nếu cần" : undefined}
                  readOnly={isSubmitting} /></FormControl>
                <FormMessage />
              </FormItem>} />
            </div>
          </>}
          {!saving && <FormRequiredHint />}
          {changed && !isSubmitting && <p role="alert" className="text-negative-ink">Hồ sơ đã thay đổi. Kiểm tra lại trước khi xác nhận.</p>}
          {errors.root?.message && <p role="alert" className="text-negative-ink">{errors.root.message}</p>}
          <DialogFooter className={cn("flex-wrap", saving && "pt-1 sm:items-center")}>
            {saving && <div className="mr-auto"><FormRequiredHint /></div>}
            <Button type="button" variant="outline" className="min-h-10" disabled={isSubmitting} onClick={onClose}>Quay lại</Button>
            <Button type="submit" disabled={isSubmitting || changed} className="h-auto min-h-10 whitespace-normal"
              tone={cancelling ? "danger" : saving ? "positive" : action === "hold" ? "warning" : "info"}>
              {isSubmitting ? <Loader2 aria-hidden className="animate-spin" /> : saving && <Archive aria-hidden />}{submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </Form>
    </DialogContent>
  </Dialog>;
}
