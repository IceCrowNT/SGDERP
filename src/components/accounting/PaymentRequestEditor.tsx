"use client";

import { useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch, type FieldPath } from "react-hook-form";
import { LoaderCircle, Paperclip, Save, Eye, X } from "lucide-react";
import { toast } from "sonner";
import { getPaymentRequest, removePaymentRequestFile, savePaymentRequest, uploadPaymentRequestFile } from "@/actions/payment-request";
import { readPaymentInvoices } from "@/actions/payment-invoice";
import { vietnameseDongWords } from "@/lib/vietnamese-money";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormRequiredHint } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { paymentRequestInputSchema, type PaymentRequestDetail, type PaymentRequestFormContext, type PaymentRequestInput, type PaymentRequestResult } from "@/lib/payment-request";
import { PaymentRequestSection, RequestSopGuidance } from "./PaymentRequestDetail";
import { PaymentRequestLines, PaymentTextField } from "./PaymentRequestFields";
import { PaymentRequestAuthor, PaymentRequestHeading, paymentRequestsPath, PaymentStatus } from "./PaymentRequestLayout";

type PendingFile = { token: string; file: File };
type SavedDraft = { id: number; version: number };
const subscribe = () => () => {};
const attachmentExtensions = [".pdf", ".png", ".jpg", ".jpeg", ".docx", ".xlsx"];

export function PaymentRequestEditor({ context, detail }: { context: PaymentRequestFormContext; detail?: PaymentRequestDetail }) {
  const router = useRouter();
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const [token] = useState(() => crypto.randomUUID());
  const [saved, setSaved] = useState<SavedDraft | undefined>(detail && { id: detail.id, version: detail.version });
  const [existingFiles, setExistingFiles] = useState(detail?.files || []);
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([]);
  const [removedIds, setRemovedIds] = useState<number[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<PaymentRequestInput["intent"] | null>(null);
  const action = useRef("draft");
  const locked = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const form = useForm<PaymentRequestInput>({
    resolver: zodResolver(paymentRequestInputSchema),
    defaultValues: {
      id: detail?.id, version: detail?.version, token, intent: "draft", sopId: detail?.sop.id,
      description: detail?.description ?? "", beneficiary: detail?.beneficiary || context.authorName, method: detail?.method || "TIEN_MAT",
      bankAccount: detail?.bankAccount ?? "", bankName: detail?.bankName ?? "", project: detail?.project ?? "",
      dueDate: detail?.dueDate ?? "", lines: detail?.lines ?? [], amount:detail?.total ?? 0, proposalId:detail?.proposal?.id ?? null,
    },
  });
  const choice = useWatch({ control: form.control, name: "sopId" });
  const amount=useWatch({control:form.control,name:"amount"}) ?? 0;
  const lines=useWatch({control:form.control,name:"lines"});
  const method = useWatch({ control: form.control, name: "method" });
  const sops = detail && !context.sops.some(sop => sop.id === detail.sop.id) ? [detail.sop, ...context.sops] : context.sops;
  const selected = sops.find(sop => sop.id === choice);

  function addFiles(files: FileList | null) {
    if (!files?.length) return;
    const added: PendingFile[] = [];
    const invalid: string[] = [];
    for (const file of Array.from(files)) {
      if (!file.size || file.size > 10 * 1024 * 1024 || !attachmentExtensions.some(ext => file.name.toLowerCase().endsWith(ext))) {
        invalid.push(file.name);
      } else {
        added.push({token: crypto.randomUUID(), file});
      }
    }
    setPendingFiles(previous => [...previous, ...added]);
    const message = invalid.length ? "Kiểm tra định dạng hoặc dung lượng của tệp " + invalid.join(", ") + "." : "";
    setError(message);
    if (message) toast.error(message);
  }

  function handleResult(result: PaymentRequestResult): SavedDraft | null {
    if (result.success) {
      const cursor = { id: result.id, version: result.version };
      setSaved(cursor);
      form.setValue("id", cursor.id);
      form.setValue("version", cursor.version);
      return cursor;
    }
    let focus = true;
    for (const [field,messages] of Object.entries(result.fieldErrors ?? {})) {
      if (messages?.[0]) {
        form.setError(field as FieldPath<PaymentRequestInput>, { type: "server", message: messages[0] }, { shouldFocus: focus });
        focus = false;
      }
    }
    setError(result.message);
    toast.error(result.message);
    return null;
  }

  async function persist(values: PaymentRequestInput) {
    if (locked.current) return;
    locked.current = true;
    setBusy(values.intent);
    setError("");
    let cursor = saved;
    try {
      const input = values.method === "CHUYEN_KHOAN" ? values : { ...values, bankName: "", bankAccount: "" };
      const nextAction=action.current;
      const initial = handleResult(await savePaymentRequest({ ...input, ...cursor, intent: "draft" }));
      if (!initial) return;
      cursor = initial;
      for (const fileId of removedIds) {
        const next = handleResult(await removePaymentRequestFile({ requestId: cursor.id, fileId, version: cursor.version }));
        if (!next) return;
        cursor = next;
        setExistingFiles(files => files.filter(file => file.id !== fileId));
        setRemovedIds(ids => ids.filter(id => id !== fileId));
      }
      for (const { file, token: uploadToken } of pendingFiles) {
        const data = new FormData();
        data.set("requestId", String(cursor.id));
        data.set("version", String(cursor.version));
        data.set("token", uploadToken);
        data.set("file", file);
        const next = handleResult(await uploadPaymentRequestFile(data));
        if (!next) return;
        cursor = next;
        setPendingFiles(files => files.filter(item => item.token !== uploadToken));
      }
      if (nextAction==="extract" || (nextAction==="preview" && (!input.lines.length || pendingFiles.length>0 || removedIds.length>0) && (existingFiles.some(f=>!removedIds.includes(f.id)) || pendingFiles.length>0))) {
        const extracted=await readPaymentInvoices(cursor.id,cursor.version);
        if (!extracted.data) {setError(extracted.error);toast.error(extracted.error);return;}
        input.lines=extracted.data.lines;
        if(!input.description.trim()) input.description=extracted.data.description;
        form.setValue("lines",input.lines);
        form.setValue("description",input.description);
        const next=handleResult(await savePaymentRequest({...input,...cursor,intent:"draft"}));
        if(!next) return;
        cursor=next;
      }
      form.reset({...input,...cursor,beneficiary:input.beneficiary || context.authorName,intent:"draft"});
      toast.success(nextAction==="extract"?"Đã đọc chứng từ. Kiểm tra lại các hạng mục.":"Đã lưu bản nháp.");
      router.replace(paymentRequestsPath+"/"+cursor.id+(nextAction==="preview"?"?view=review":""));
      router.refresh();
    } catch {
      const message = "Kết nối bị gián đoạn. Hãy kiểm tra hồ sơ đã lưu trước khi thử lại.";
      setError(message);
      toast.error(message);
    } finally {
      // Khi một tệp lỗi, hiển thị những tệp trước đó đã vào bản nháp.
      if (cursor && (pendingFiles.length > 0 || removedIds.length > 0)) {
        try {
          const latest = await getPaymentRequest(cursor.id);
          if (latest) setExistingFiles(latest.files);
        } catch { /* Người lập có thể mở lại bản nháp từ danh sách. */ }
      }
      locked.current = false;
      setBusy(null);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    action.current = submitter instanceof HTMLButtonElement ? submitter.value : "draft";
    form.setValue("intent","draft");
    setError("");
    void form.handleSubmit(persist)(event);
  }

  const validationMessage = form.formState.submitCount > 0 && Object.keys(form.formState.errors).length
    ? "Kiểm tra các trường được đánh dấu trên phiếu." : "";
  const notice = error || validationMessage;
  const author = detail ?? context;
  return <div className="space-y-2.5">
    <header className="flex flex-wrap items-center gap-2">
      <PaymentRequestHeading>{detail ? detail.code : "Lập đề nghị thanh toán"}</PaymentRequestHeading>
      {detail && <PaymentStatus status={detail.status}/>}
    </header>
    {detail?.status==="BO_SUNG" && <p className="rounded border p-2 text-sm"><b>Yêu cầu bổ sung</b> · {detail.decisions?.filter(d=>d.decision==="RETURN").at(-1)?.reason}</p>}
    <PaymentRequestAuthor authorName={author.authorName} departmentName={author.departmentName}/>
    <Form {...form}><form method="post" noValidate onSubmit={onSubmit} aria-busy={Boolean(busy)}>
      <fieldset disabled={!ready || Boolean(busy)} className="min-w-0 space-y-2.5">
        <div className="flex flex-wrap gap-x-2 text-sm text-muted-foreground"><FormRequiredHint/><p>Chỉ cần chọn SOP để lưu nháp.</p></div>
        <div className="grid items-start gap-2.5 @min-[50rem]:grid-cols-[1.1fr_1fr]">
          <PaymentRequestSection title="Thông tin đề nghị">
            <FormField control={form.control} name="sopId" render={({field}) => <FormItem className="min-w-0 gap-1">
              <FormLabel required>Nghiệp vụ thanh toán (SOP)</FormLabel><FormControl>
                <SearchableSelect ref={field.ref} label="Nghiệp vụ thanh toán (SOP)" value={field.value ? String(field.value) : ""}
                  onValueChange={value => field.onChange(Number(value))} onBlur={field.onBlur} className="py-1.5 sm:min-h-9"
                  placeholder="Chọn nghiệp vụ thanh toán" options={sops.map(sop => ({ value: String(sop.id), label: sop.name, description: sop.code + " · Phiên bản " + sop.version }))}
                  emptyMessage="Chưa tìm thấy SOP thanh toán phù hợp."/>
              </FormControl>
              <FormMessage>{!sops.length ? "Chưa có SOP thanh toán được phát hành. Liên hệ người quản lý SOP để bổ sung." : undefined}</FormMessage>
            </FormItem>}/>
            <FormField control={form.control} name="amount" render={({field})=><FormItem>
              <FormLabel>Số tiền đề nghị thanh toán (đồng)</FormLabel><FormControl><Input type="number" min="0" step="1" inputMode="numeric"
                ref={field.ref} name={field.name} value={field.value || ""} onBlur={field.onBlur} placeholder="0"
                onChange={e=>field.onChange(e.currentTarget.value===""?0:e.currentTarget.valueAsNumber)}/></FormControl>
              {Number.isSafeInteger(amount) && amount>0 && <p className="text-xs text-muted-foreground">{vietnameseDongWords(amount)}</p>}<FormMessage/>
            </FormItem>}/>
            <PaymentTextField name="description" label="Nội dung đề nghị" multiline/>
            <div className="grid gap-2 @min-[21rem]:grid-cols-[minmax(0,1fr)_minmax(9rem,0.75fr)]">
              <PaymentTextField name="project" label="Dự án"/><PaymentTextField name="dueDate" label="Hạn thanh toán" type="date"/>
            </div>
          </PaymentRequestSection>
          <PaymentRequestSection title="Thông tin thụ hưởng">
            <div className="grid gap-2 @min-[32rem]:grid-cols-2 @min-[50rem]:grid-cols-1">
              <PaymentTextField name="beneficiary" label="Bên thụ hưởng" placeholder={context.authorName}/>
              <FormField control={form.control} name="method" render={({field}) => <FormItem className="min-w-0 content-start gap-1">
                <FormLabel>Hình thức thanh toán</FormLabel><Select value={field.value} onValueChange={field.onChange}><FormControl>
                  <SelectTrigger className="min-h-10 w-full sm:min-h-9" ref={field.ref} onBlur={field.onBlur}><SelectValue placeholder="Chọn hình thức thanh toán"/></SelectTrigger>
                </FormControl><SelectContent><SelectItem value="TIEN_MAT">Tiền mặt</SelectItem><SelectItem value="CHUYEN_KHOAN">Chuyển khoản</SelectItem></SelectContent></Select><FormMessage/>
              </FormItem>}/>
            </div>
            {method === "CHUYEN_KHOAN" && <div className="grid gap-2 @min-[21rem]:grid-cols-2">
              <PaymentTextField name="bankAccount" label="Số tài khoản" required/><PaymentTextField name="bankName" label="Ngân hàng" required/>
            </div>}
          </PaymentRequestSection>
        </div>
        <PaymentRequestSection title="Hồ sơ và chứng từ kèm theo">
          <div className="grid gap-3 sm:grid-cols-3">
            <FormField control={form.control} name="proposalId" render={({field})=><FormItem><FormLabel>Phiếu đề xuất</FormLabel><FormControl>
              <SearchableSelect label="Phiếu đề xuất" placeholder="Chọn phiếu đã duyệt" value={String(field.value??"")} onValueChange={v=>field.onChange(v?Number(v):null)}
                options={[{value:"",label:"Không liên kết"},...context.proposals.map(p=>({value:String(p.id),label:p.ma,description:p.tieu_de}))]}/>
            </FormControl><FormMessage/></FormItem>}/>
            <label className="grid content-start gap-2 text-sm font-medium">Hợp đồng<select disabled className="h-10 rounded-md border bg-muted px-2 text-muted-foreground"><option>Chưa có danh mục hợp đồng</option></select></label>
            <div className="grid content-start gap-2 text-sm font-medium"><span>Hóa đơn, chứng từ</span><Button type="button" variant="outline" onClick={()=>fileInput.current?.click()}><Paperclip aria-hidden/>Chọn tệp</Button></div>
          </div>
          <Input ref={fileInput} className="hidden" type="file" multiple accept={attachmentExtensions.join(",")} aria-label="Chọn tệp chứng từ"
            onChange={event => {addFiles(event.currentTarget.files); event.currentTarget.value = "";}}/>
          <p id="payment-attachment-hint" className="text-xs text-muted-foreground">PDF, PNG, JPG, DOCX, XLSX. Tối đa 10 MiB mỗi tệp.</p>
          {selected && <RequestSopGuidance sop={selected}/>}
          {(existingFiles.length > 0 || pendingFiles.length > 0) && <ul className="divide-y">
            {existingFiles.map(file => <li key={file.id} className="flex min-w-0 items-center justify-between gap-2">
              {removedIds.includes(file.id) ? <><span className="break-all text-sm text-muted-foreground line-through">{file.name}</span><Button variant="link" type="button" onClick={() => setRemovedIds(ids => ids.filter(id => id !== file.id))}>Hoàn tác</Button></> :
                <><span className="break-all text-sm">{file.name}</span><Button type="button" variant="ghost" size="icon-lg" aria-label={"Gỡ " + file.name} onClick={() => setRemovedIds(ids => [...ids,file.id])}><X aria-hidden/></Button></>}
            </li>)}
            {pendingFiles.map(({file,token: fileToken}) => <li key={fileToken} className="flex items-center justify-between gap-2">
              <span className="break-all text-sm">{file.name} <span className="text-muted-foreground">· Chờ tải lên</span></span>
              <Button type="button" variant="ghost" size="icon-lg" aria-label={"Gỡ " + file.name} onClick={() => setPendingFiles(files => files.filter(item => item.token !== fileToken))}><X aria-hidden/></Button>
            </li>)}
          </ul>}
        </PaymentRequestSection>
        {(pendingFiles.length>0 || existingFiles.some(f=>!removedIds.includes(f.id))) && <Button type="submit" value="extract" variant="outline">{lines.length?"Đọc lại và thay bảng kê bằng AI":"Đọc chứng từ bằng AI"}</Button>}
        {lines.length ? <PaymentRequestLines/> : <details className="rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-medium">Bổ sung bảng kê thủ công</summary><PaymentRequestLines/>
        </details>}
        {notice && <div role="alert" className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          <p>{notice}</p>{saved && !detail && <Link className="underline" href={paymentRequestsPath + "/" + saved.id}>Mở hồ sơ đã lưu</Link>}
        </div>}
        <div className="flex flex-wrap items-center justify-end gap-2 pb-2">
          <Button type="submit" value="draft" variant="outline" className="min-h-10" disabled={Boolean(busy) || !sops.length}>
            {busy === "draft" ? <LoaderCircle className="animate-spin" aria-hidden/> : <Save aria-hidden/>}Lưu nháp
          </Button>
          <Button type="submit" value="preview" className="min-h-10" disabled={Boolean(busy) || !sops.length}>
            <Eye aria-hidden/>Xem lại phiếu
          </Button>
        </div>
      </fieldset>
    </form></Form>
  </div>;
}
