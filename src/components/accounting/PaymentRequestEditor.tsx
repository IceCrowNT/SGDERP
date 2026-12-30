"use client";

import { useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch, type FieldPath, type FieldPathValue } from "react-hook-form";
import { LoaderCircle, Paperclip, Save, Eye, X } from "lucide-react";
import { toast } from "sonner";
import { getPaymentRequest, removePaymentRequestFile, savePaymentRequest, uploadPaymentRequestFile } from "@/actions/payment-request";
import type { PaymentCardData, PaymentChatSource } from "@/lib/ai-payment";
import { vietnameseDongWords } from "@/lib/vietnamese-money";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormRequiredHint } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { DongInput } from "./DongInput";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { transferMinimum, transferRequiredMessage, paymentPriorities, paymentRequestInputSchema, type InvoiceReading, type PaymentRequestDetail, type PaymentRequestFormContext, type PaymentRequestInput, type PaymentRequestResult } from "@/lib/payment-request";
import { PaymentRequestSection, RequestSopGuidance } from "./PaymentRequestDetail";
import { PaymentRequestLines, PaymentTextField } from "./PaymentRequestFields";
import { PaymentRequestAuthor, PaymentRequestHeading, paymentRequestsPath, PaymentStatus } from "./PaymentRequestLayout";

type PendingFile = { token: string; file: File };
type SavedDraft = { id: number; version: number };
const subscribe = () => () => {};
const attachmentExtensions = [".pdf", ".png", ".jpg", ".jpeg", ".docx", ".xlsx"];

type ChatDraft = {
  source: PaymentChatSource; data: Extract<PaymentCardData,{mode:"draft"}>;
  onSaved: (id:number) => void; onBusy: (busy:boolean) => void;
};
type EmbeddedEditor = {
  source: PaymentChatSource;
  onSaved: () => void;
  onBusy: (busy: boolean) => void;
  onReload?: () => void;
};
export function PaymentRequestEditor({ context, detail, returnHref, chat, embedded }: {
  context: PaymentRequestFormContext;
  detail?: PaymentRequestDetail;
  returnHref?: string;
  chat?: ChatDraft;
  embedded?: EmbeddedEditor;
}) {
  const router = useRouter();
  const onBusy = embedded?.onBusy ?? chat?.onBusy;
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const [token] = useState(() => chat?.source.requestId ?? crypto.randomUUID());
  const [saved, setSaved] = useState<SavedDraft | undefined>(detail && { id: detail.id, version: detail.version });
  const [existingFiles, setExistingFiles] = useState(detail?.files || []);
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([]);
  const [removedIds, setRemovedIds] = useState<number[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<PaymentRequestInput["intent"] | null>(null);
  const [reading, setReading] = useState(false);
  const [readingNote, setReadingNote] = useState("");
  const undoSuggestions = useRef<Array<() => void>>([]);
  const suggestedBank = useRef<{supplier: string; bankAccount: string; bankName: string} | null>(chat?.data.reading?.bank && !chat.data.reading.ambiguous
    ? {supplier: chat.data.reading.supplier, bankAccount:chat.data.reading.bank.bankAccount, bankName:chat.data.reading.bank.bankName} : null);
  const methodChosen = useRef(false);
  const action = useRef("draft");
  const locked = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const suggested = chat?.data.reading;
  const payee = suggested?.ambiguous ? null : suggested;
  const initialAmount = detail?.total ?? chat?.data.amount ?? 0;
  const form = useForm<PaymentRequestInput>({
    resolver: zodResolver(paymentRequestInputSchema),
    defaultValues: {
      id: detail?.id, version: detail?.version, token, intent: "draft", supplierId:detail?.supplierId ?? null, sopId: detail?.sop?.id ?? suggested?.sopId ?? undefined,
      description: detail?.description ?? (chat?.data.description || suggested?.description || ""), beneficiary: detail?.beneficiary || payee?.supplier || context.authorName, method: initialAmount >= transferMinimum ? "CHUYEN_KHOAN" : detail?.method || (payee?.bank ? "CHUYEN_KHOAN" : "TIEN_MAT"),
      bankAccount: detail?.bankAccount ?? payee?.bank?.bankAccount ?? "", bankName: detail?.bankName ?? payee?.bank?.bankName ?? "", project: detail?.project ?? "",
      priority: detail?.priority ?? "THONG_THUONG", lines: detail?.lines ?? suggested?.lines ?? [], amount:initialAmount, proposalId:detail?.proposal?.id ?? null,
    },
  });
  const choice = useWatch({ control: form.control, name: "sopId" });
  const amount=useWatch({control:form.control,name:"amount"}) ?? 0;
  const lines=useWatch({control:form.control,name:"lines"});
  const method = useWatch({ control: form.control, name: "method" });
  const linkedSop = detail?.sop;
  const sops = linkedSop && !context.sops.some(sop => sop.id === linkedSop.id) ? [linkedSop, ...context.sops] : context.sops;
  const selected = sops.find(sop => sop.id === choice);

  const supplierId = useWatch({control:form.control,name:"supplierId"});
  const account = useWatch({control:form.control,name:"bankAccount"});
  const bankName = useWatch({control:form.control,name:"bankName"});
  const supplier = context.suppliers.find(s=>s.id === supplierId);
  const pairIndex = supplier?.banks.findIndex(p=>p.account === account && p.bank === bankName) ?? -1;

  function chooseSupplier(value: string) {
    const next = context.suppliers.find(s=>String(s.id) === value);
    const pair = next?.banks.find(p=>p.account === account && p.bank === bankName) ?? next?.banks[0];
    form.setValue("supplierId", next?.id ?? null, {shouldDirty:true});
    form.setValue("beneficiary", next?.name ?? context.authorName, {shouldDirty:true});
    form.setValue("bankAccount", pair?.account ?? "");
    form.setValue("bankName", pair?.bank ?? "");
    suggestedBank.current = null;
  }
  function chooseMethod(value: "TIEN_MAT" | "CHUYEN_KHOAN") {
    methodChosen.current = true;
    form.setValue("method",value);
    if (value === "CHUYEN_KHOAN" && supplier && pairIndex < 0 && supplier.banks[0]) {
      form.setValue("bankAccount", supplier.banks[0].account);
      form.setValue("bankName", supplier.banks[0].bank);
    }
  }
  function clearSuggestions() {
    for (const undo of undoSuggestions.current) undo();
    undoSuggestions.current = [];
    suggestedBank.current = null;
    setReadingNote("");
  }

  function editBeneficiary(name: string) {
    const bank = suggestedBank.current;
    if (!bank || bank.supplier.trim().toLocaleLowerCase("vi") === name.trim().toLocaleLowerCase("vi")) return;
    for (const field of ["bankAccount", "bankName"] as const) {
      if (bank[field] && form.getValues(field) === bank[field]) form.setValue(field, "");
    }
    suggestedBank.current = null;
    setReadingNote("Kiểm tra thông tin chuyển khoản của bên thụ hưởng mới.");
  }

  async function scan(files: PendingFile[], replaceLines = false) {
    if (locked.current) return;
    locked.current = true;
    onBusy?.(true);
    setReading(true);
    setError("");
    if (!replaceLines) clearSuggestions();
    try {
      const body = new FormData();
      if (saved) {
        body.set("id", String(saved.id));
        body.set("version", String(saved.version));
        removedIds.forEach(id => body.append("omit", String(id)));
      }
      for (const {file} of files) body.append("file", file);
      if (form.getValues("sopId")) body.set("sopId", String(form.getValues("sopId")));
      const response = await fetch("/api/accounting/requests/read-invoices", {
        method: "POST", headers: {"x-dntt-read": "1"}, body,
      });
      if (!response.headers.get("content-type")?.includes("application/json")) throw new Error("Chưa kết nối được dịch vụ đọc chứng từ. Hãy thử lại.");
      const result: {data?: InvoiceReading; error?: string} = await response.json();
      if (!response.ok || !result.data) throw new Error(result.error || "Chưa đọc được chứng từ.");
      if (replaceLines) clearSuggestions();
      const data = result.data;
      // Khi thay bộ chứng từ, chỉ hoàn lại giá trị do lượt đọc này điền và người dùng chưa sửa.
      function suggest<K extends "sopId" | "beneficiary" | "bankName" | "bankAccount" | "method" | "description" | "lines">(
        key: K, value: FieldPathValue<PaymentRequestInput, K>,
      ) {
        const before = structuredClone(form.getValues(key));
        const applied = JSON.stringify(value);
        // Ghi theo từng trường để giữ trạng thái chỉnh sửa của phần còn lại.
        form.setValue(key, value);
        form.clearErrors(key);
        undoSuggestions.current.push(() => {
          if (key === "method" && (form.getValues("amount") ?? 0) >= transferMinimum) return;
          if (form.getValues("supplierId") && ["beneficiary","bankName","bankAccount"].includes(key)) return;
          if (JSON.stringify(form.getValues(key)) === applied) form.setValue(key, before);
        });
      }
      const v = form.getValues();
      if (!v.sopId && data.sopId && sops.some(s => s.id === data.sopId)) suggest("sopId", data.sopId);
      if (!v.description && data.description) suggest("description", data.description);
      if (data.lines.length && (replaceLines || !v.lines.length)) suggest("lines", data.lines);
      const same = (left: string, right: string) => left.trim().toLocaleLowerCase("vi") === right.trim().toLocaleLowerCase("vi");
      const defaultBeneficiary = !v.beneficiary || (same(v.beneficiary, context.authorName) && !form.getFieldState("beneficiary").isDirty);
      const matchesPayee = defaultBeneficiary || same(v.beneficiary, data.supplier);
      const bank = data.bank;
      const matchesBank = (!v.bankAccount || v.bankAccount === bank?.bankAccount) && (!v.bankName || same(v.bankName, bank?.bankName ?? ""));
      if (!v.supplierId && data.supplier && matchesPayee && matchesBank) {
        if (defaultBeneficiary) suggest("beneficiary", data.supplier);
        if (bank && (v.method === "CHUYEN_KHOAN" || (!methodChosen.current && (!detail || defaultBeneficiary)))) {
          if (v.method !== "CHUYEN_KHOAN") suggest("method", "CHUYEN_KHOAN");
          if (!v.bankAccount && bank.bankAccount) suggest("bankAccount", bank.bankAccount);
          if (!v.bankName && bank.bankName) suggest("bankName", bank.bankName);
          suggestedBank.current = {supplier: data.supplier, bankAccount: v.bankAccount ? "" : bank.bankAccount, bankName: v.bankName ? "" : bank.bankName};
        }
      }
      const notes = ["Đã đọc chứng từ."];
      if (!data.lines.length) notes.push("Chưa đọc được hạng mục để đối chiếu số tiền.");
      else if (v.lines.length && !replaceLines) notes.push("Đã giữ bảng kê đang có. Chọn đọc lại nếu muốn thay bằng các hạng mục trên chứng từ.");

      if (data.ambiguous) notes.push("Có nhiều bên nhận hoặc tài khoản. Anh/chị kiểm tra thông tin thụ hưởng.");
      else if (data.supplier && (!matchesPayee || !matchesBank)) notes.push("Thông tin thụ hưởng trên phiếu khác chứng từ. Anh/chị kiểm tra lại.");
      else if (bank) notes.push("Kiểm tra bên thụ hưởng, số tài khoản và ngân hàng trước khi gửi.");
      setReadingNote(notes.join(" "));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chưa đọc được chứng từ. Hãy thử lại.");
    } finally {
      locked.current = false;
      setReading(false);
      onBusy?.(false);
    }
  }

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
    if (added.length) void scan([...pendingFiles, ...added]);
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
    onBusy?.(true);
    setError("");
    let cursor = saved;
    try {
      const input = values.method === "CHUYEN_KHOAN" ? values : { ...values, bankName: "", bankAccount: "" };
      const nextAction=action.current;
      const initial = handleResult(await savePaymentRequest({ ...input, ...cursor, intent: "draft" }, chat?.source ?? embedded?.source));
      if (!initial) return;
      cursor = initial;
      if (chat) { chat.onSaved(cursor.id); return; }
      for (const fileId of removedIds) {
        const next = handleResult(await removePaymentRequestFile({ requestId: cursor.id, fileId, version: cursor.version }, embedded?.source));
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
        const next = handleResult(await uploadPaymentRequestFile(data, embedded?.source));
        if (!next) return;
        cursor = next;
        setPendingFiles(files => files.filter(item => item.token !== uploadToken));
      }
      form.reset({...input,...cursor,beneficiary:input.beneficiary || context.authorName,intent:"draft"});
      toast.success("Đã lưu bản nháp.");
      if (embedded) { embedded.onSaved(); return; }
      const query = new URLSearchParams();
      if (nextAction === "preview") query.set("view", "review");
      if (returnHref) query.set("returnTo", returnHref);
      router.replace(paymentRequestsPath + "/" + cursor.id + (query.size ? "?" + query : ""));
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
      onBusy?.(false);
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
    {!chat && <header className="flex flex-wrap items-center gap-2">
      <PaymentRequestHeading>{detail ? detail.code : "Lập đề nghị thanh toán"}</PaymentRequestHeading>
      {detail && <PaymentStatus status={detail.status}/>}
    </header>}
    {detail?.status==="BO_SUNG" && <p className="rounded border p-2 text-sm"><b>Yêu cầu bổ sung</b> · {detail.decisions?.filter(d=>d.decision==="RETURN").at(-1)?.reason}</p>}
    <PaymentRequestAuthor authorName={author.authorName} departmentName={author.departmentName}/>
    <Form {...form}><form method="post" noValidate onSubmit={onSubmit} aria-busy={Boolean(busy) || reading}>
      <fieldset disabled={!ready || Boolean(busy) || reading} className="min-w-0 space-y-2.5">
        <div className="flex flex-wrap gap-x-2 text-sm text-muted-foreground"><FormRequiredHint/>{!chat && <p>Có thể để trống SOP và dự án. Khi thêm hóa đơn, hệ thống sẽ gợi ý SOP phù hợp.</p>}
          {chat?.data.notice && <p role="status">{chat.data.notice}</p>}
          {suggested?.ambiguous && <p>Chứng từ có nhiều bên nhận hoặc tài khoản. Kiểm tra bên thụ hưởng trước khi lưu.</p>}</div>
        <div className="grid items-start gap-2.5 @min-[50rem]:grid-cols-[1.1fr_1fr]">
          <PaymentRequestSection title="Thông tin đề nghị">
            <FormField control={form.control} name="sopId" render={({field}) => <FormItem className="min-w-0 gap-1">
              <FormLabel>Nghiệp vụ thanh toán (SOP)</FormLabel><FormControl>
                <SearchableSelect ref={field.ref} label="Nghiệp vụ thanh toán (SOP)" value={field.value ? String(field.value) : ""}
                  onValueChange={value => field.onChange(value ? Number(value) : null)} onBlur={field.onBlur} className="py-1.5 sm:min-h-9"
                  placeholder="Chưa chọn SOP" options={[{value:"", label:"Chưa chọn SOP"}, ...sops.map(sop => ({ value: String(sop.id), label: sop.name, description: sop.code + " · Phiên bản " + sop.version }))]}
                  emptyMessage="Chưa tìm thấy SOP thanh toán phù hợp."/>
              </FormControl>
              <FormMessage/>
            </FormItem>}/>
            <FormField control={form.control} name="amount" render={({field})=><FormItem>
              <FormLabel>Số tiền đề nghị thanh toán (đồng)</FormLabel><FormControl><DongInput {...field} onChange={next=>{
                field.onChange(next);
                if (next >= transferMinimum && form.getValues("method") !== "CHUYEN_KHOAN") chooseMethod("CHUYEN_KHOAN");
              }}/></FormControl>
              {Number.isSafeInteger(amount) && amount>0 && <p className="text-xs text-muted-foreground">{vietnameseDongWords(amount)}</p>}<FormMessage/>
            </FormItem>}/>
            <PaymentTextField name="description" label="Nội dung đề nghị" multiline/>
            <div className="grid gap-2 @min-[21rem]:grid-cols-[minmax(0,1fr)_minmax(9rem,0.75fr)]">
              <PaymentTextField name="project" label="Dự án"/><FormField control={form.control} name="priority" render={({field}) => <FormItem>
                <FormLabel>Độ ưu tiên</FormLabel><Select value={field.value} onValueChange={field.onChange}><FormControl>
                  <SelectTrigger ref={field.ref} onBlur={field.onBlur} className="w-full"><SelectValue/></SelectTrigger>
                </FormControl><SelectContent>{Object.entries(paymentPriorities).map(([key, p]) =>
                  <SelectItem key={key} value={key}>{p.label} · {p.days} ngày</SelectItem>)}</SelectContent></Select>
                <p className="text-xs text-muted-foreground">Tính từ ngày Tổng Giám Đốc duyệt.</p><FormMessage/>
              </FormItem>}/>
            </div>
          </PaymentRequestSection>
          <PaymentRequestSection title="Thông tin thụ hưởng">
            <div className="grid gap-2 @min-[32rem]:grid-cols-2 @min-[50rem]:grid-cols-1">
              <FormField control={form.control} name="supplierId" render={({field})=><FormItem>
                <FormLabel>Nhà cung cấp</FormLabel><FormControl><SearchableSelect label="Nhà cung cấp" value={String(field.value ?? "")}
                  options={[{value:"",label:"Nhập bên thụ hưởng khác"}, ...(supplierId && !supplier ? [{value:String(supplierId),label:detail?.beneficiary ?? "Nhà cung cấp ngừng sử dụng",disabled:true}] : []),
                    ...context.suppliers.map(s=>({value:String(s.id),label:s.name,description:s.taxCode}))]}
                  onValueChange={chooseSupplier} ref={field.ref} onBlur={field.onBlur}/></FormControl><FormMessage/></FormItem>}/>
              {!supplierId && <PaymentTextField name="beneficiary" label="Bên thụ hưởng" placeholder={context.authorName} onEdit={editBeneficiary}/>}
              <FormField control={form.control} name="method" render={({field}) => <FormItem className="min-w-0 content-start gap-1">
                <FormLabel>Hình thức thanh toán</FormLabel><Select value={field.value} onValueChange={chooseMethod}><FormControl>
                  <SelectTrigger className="min-h-10 w-full sm:min-h-9" ref={field.ref} onBlur={field.onBlur}><SelectValue placeholder="Chọn hình thức thanh toán"/></SelectTrigger>
                </FormControl><SelectContent><SelectItem value="TIEN_MAT" disabled={amount >= transferMinimum}>Tiền mặt</SelectItem><SelectItem value="CHUYEN_KHOAN">Chuyển khoản</SelectItem></SelectContent></Select><FormMessage/>
              </FormItem>}/>
            </div>
            {amount >= transferMinimum && <p className="text-xs text-muted-foreground">{transferRequiredMessage}</p>}
            {method === "CHUYEN_KHOAN" && !!supplierId && <FormField control={form.control} name="bankAccount" render={({field})=><FormItem><FormLabel>Tài khoản thụ hưởng</FormLabel>
              <Select value={pairIndex >= 0 ? String(pairIndex) : ""} onValueChange={value=>{
                const pair = supplier?.banks[Number(value)];
                if (pair) {form.setValue("bankAccount",pair.account); form.setValue("bankName",pair.bank);}
              }}><FormControl><SelectTrigger ref={field.ref} onBlur={field.onBlur} className="w-full"><SelectValue placeholder="Chọn tài khoản nhà cung cấp"/></SelectTrigger></FormControl>
              <SelectContent>{supplier?.banks.map((p,i)=><SelectItem key={i} value={String(i)}>{p.account} · {p.bank}</SelectItem>)}</SelectContent></Select>
              {!supplier?.banks.length && <p className="text-sm text-muted-foreground">Cần cập nhật tài khoản nhà cung cấp để chuyển khoản.</p>}<FormMessage/></FormItem>}/>}
            {method === "CHUYEN_KHOAN" && !supplierId && <div className="grid gap-2 @min-[21rem]:grid-cols-2">
              <PaymentTextField name="bankAccount" label="Số tài khoản" required/><PaymentTextField name="bankName" label="Ngân hàng" required/>
            </div>}
          </PaymentRequestSection>
        </div>
        <PaymentRequestSection title="Hồ sơ và chứng từ kèm theo">
          <div className="grid gap-3 sm:grid-cols-3">
            <FormField control={form.control} name="proposalId" render={({field})=><FormItem><FormLabel>Phiếu đề xuất</FormLabel><FormControl>
              <SearchableSelect label="Phiếu đề xuất" placeholder="Chọn quy trình đã hoàn thiện" value={String(field.value??"")} onValueChange={v=>field.onChange(v?Number(v):null)}
                options={[{value:"",label:"Không liên kết"},...context.proposals.map(p=>({value:String(p.id),label:p.ma,description:p.tieu_de}))]}/>
            </FormControl><FormMessage/></FormItem>}/>
            <label className="grid content-start gap-2 text-sm font-medium">Hợp đồng<select disabled className="h-10 rounded-md border bg-muted px-2 text-muted-foreground"><option>Chưa có danh mục hợp đồng</option></select></label>
            {chat ? <div className="space-y-1 text-sm"><b>Hóa đơn, chứng từ</b>{chat.data.files.length ? chat.data.files.map((name,i)=><p key={chat.data.fileIds[i]} className="break-all">{name}</p>) : <p>Chưa đính kèm</p>}</div> :
            <div className="grid content-start gap-2 text-sm font-medium"><span>Hóa đơn, chứng từ</span><Button type="button" variant="outline" onClick={()=>fileInput.current?.click()}><Paperclip aria-hidden/>Chọn tệp</Button></div>}
          </div>
          <Input ref={fileInput} className="hidden" type="file" multiple accept={attachmentExtensions.join(",")} aria-label="Chọn tệp chứng từ"
            onChange={event => {addFiles(event.currentTarget.files); event.currentTarget.value = "";}}/>
          {!chat && <p id="payment-attachment-hint" className="text-xs text-muted-foreground">PDF, PNG, JPG, DOCX, XLSX. Tối đa 10 MiB mỗi tệp.</p>}
          {selected && <RequestSopGuidance sop={selected}/>}
          {(existingFiles.length > 0 || pendingFiles.length > 0) && <ul className="divide-y">
            {existingFiles.map(file => <li key={file.id} className="flex min-w-0 items-center justify-between gap-2">
              {removedIds.includes(file.id) ? <><span className="break-all text-sm text-muted-foreground line-through">{file.name}</span><Button variant="link" type="button" onClick={() => {clearSuggestions(); setRemovedIds(ids => ids.filter(id => id !== file.id));}}>Hoàn tác</Button></> :
                <><span className="break-all text-sm">{file.name}</span><Button type="button" variant="ghost" size="icon-lg" aria-label={"Gỡ " + file.name} onClick={() => {clearSuggestions(); setRemovedIds(ids => [...ids,file.id]);}}><X aria-hidden/></Button></>}
            </li>)}
            {pendingFiles.map(({file,token: fileToken}) => <li key={fileToken} className="flex items-center justify-between gap-2">
              <span className="break-all text-sm">{file.name} <span className="text-muted-foreground">· Chờ tải lên</span></span>
              <Button type="button" variant="ghost" size="icon-lg" aria-label={"Gỡ " + file.name} onClick={() => {clearSuggestions(); setPendingFiles(files => files.filter(item => item.token !== fileToken));}}><X aria-hidden/></Button>
            </li>)}
          </ul>}
        </PaymentRequestSection>
        {(pendingFiles.length>0 || existingFiles.some(f=>!removedIds.includes(f.id))) && <Button type="button" onClick={() => void scan(pendingFiles, true)} variant="outline">{reading ? "Đang đọc chứng từ…" : lines.length ? "Đọc lại và thay bảng kê bằng AI" : "Đọc chứng từ bằng AI"}</Button>}
        {readingNote && <p role="status" className="text-sm text-muted-foreground">{readingNote}</p>}
        {lines.length ? <PaymentRequestLines/> : <details className="rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-medium">Bổ sung bảng kê thủ công</summary><PaymentRequestLines/>
        </details>}
        {notice && <div role="alert" className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          <p>{notice}</p>{saved && !detail && <Link className="underline" href={paymentRequestsPath + "/" + saved.id}>Mở hồ sơ đã lưu</Link>}
          {error && embedded?.onReload && <Button type="button" variant="outline" onClick={embedded.onReload}>Tải lại phiếu</Button>}
        </div>}
        <div className="flex flex-wrap items-center justify-end gap-2 pb-2">
          <Button type="submit" value="draft" variant="outline" className="min-h-10" disabled={Boolean(busy)}>
            {busy === "draft" ? <LoaderCircle className="animate-spin" aria-hidden/> : <Save aria-hidden/>}Lưu nháp
          </Button>
          {!chat && !embedded && <Button tone="info" type="submit" value="preview" className="min-h-10" disabled={Boolean(busy)}>
            <Eye aria-hidden/>Xem lại phiếu
          </Button>}
        </div>
      </fieldset>
    </form></Form>
  </div>;
}
