"use client";

import { useEffect, useRef, useState } from "react";
import { useFieldArray, useForm, useWatch, type Path } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDown, Plus, X } from "lucide-react";
import { toast } from "sonner";
import type { PaymentChatSource } from "@/lib/ai-payment";
import { saveAccountingSop } from "@/actions/accounting-sop";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormRequiredHint } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { saveSopSchema, type SopInput, type SopRow, type SopType } from "@/lib/accounting-sop";
import { findOmegaTemplate, type OmegaTemplateOption } from "@/lib/accounting-omega-templates";
import { OmegaDownload } from "./OmegaDownload";
import { publishedTypeLabels, referenceLabels, stepLabels, typeLabels } from "./sop-labels";

type Values = SopInput & { id?: number; updatedAt?: string };
const blank: SopInput = {
  code: "", name: "", group: "", type: "CHUA_PHAN_LOAI", documents: [], checks: "", notes: "",
  steps: [], allowPartial: false, settlementId: null, refundId: null, supplementId: null,
};

type Props = {
  row?: SopRow;
  chat?:PaymentChatSource;
  rows: SopRow[];
  accounts: { id: number; name: string }[];
  omegaTemplates: OmegaTemplateOption[];
  onSaved: () => void;
  onDirty: (dirty: boolean) => void;
  onBusy: (busy: boolean) => void;
};

export function AccountingSopEditor({ row, rows, accounts, omegaTemplates, onSaved, onDirty, onBusy, chat }: Props) {
  const reference = {
    "Mã SOP": row?.reference["Mã SOP"] ?? "",
    "SLA": row?.reference.SLA ?? "",
    "File Import": row?.reference["File Import"] ?? "",
    "TK Nợ": row?.reference["TK Nợ"] ?? "",
    "TK Có": row?.reference["TK Có"] ?? "",
  };
  const form = useForm<Values>({ resolver: zodResolver(saveSopSchema), defaultValues: row ? {
    id: row.id, updatedAt: row.updatedAt, code: row.code, name: row.name, group: row.group, type: row.type,
    documents: row.documents, checks: row.checks, notes: row.notes, reference, steps: row.steps,
    allowPartial: row.allowPartial, settlementId: row.settlementId, refundId: row.refundId, supplementId: row.supplementId,
  } : { ...blank, reference } });
  const [message, setMessage] = useState("");
  const submitting = useRef(false);
  const [stepsOpen, setStepsOpen] = useState(false);
  const steps = useFieldArray({ control: form.control, name: "steps" });
  const [type, stepValues, omegaValue] = useWatch({ control: form.control, name: ["type", "steps", "reference.File Import"] });
  const omegaCode = findOmegaTemplate(omegaValue)?.code;
  const omegaTemplate = omegaTemplates.find(template => template.code === omegaCode);
  const { isSubmitting, isDirty, errors } = form.formState;
  const stepsError = errors.steps?.root?.message ?? errors.steps?.message;
  useEffect(() => { onDirty(isDirty); }, [isDirty, onDirty]);
  useEffect(() => { onBusy(isSubmitting); return () => onBusy(false); }, [isSubmitting, onBusy]);
  useEffect(() => {
    if (!isDirty) return;
    const guard = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [isDirty]);

  async function save(values: Values) {
    if (submitting.current) return;
    submitting.current = true; setMessage("");
    try {
      const result = await saveAccountingSop(values,chat);
      if (!result.success) {
        setMessage(result.message);
        const errors = Object.entries(result.fieldErrors ?? {});
        for (const [key, messages] of errors) {
          if (messages[0]) form.setError(key as Path<Values>, { type: "server", message: messages[0] });
        }
        if (errors.some(([key]) => key === "steps" || key.startsWith("steps."))) setStepsOpen(true);
        if (errors.length) form.setFocus(errors[0][0] as Path<Values>);
        return;
      }
      toast.success("Đã lưu và phát hành SOP."); onSaved();
    } catch {
      setMessage("Chưa lưu được SOP. Hãy thử lại.");
    } finally { submitting.current = false; }
  }

  function textField(name: "code" | "name" | "group", label: string, lines?: number) {
    const required = name === "name" || (name === "code" && !row);
    return <FormField control={form.control} name={name} render={({ field }) => <FormItem>
      <FormLabel required={required}>{label}</FormLabel><FormControl>{lines
        ? <Textarea {...field} rows={lines} aria-required={required} />
        : <Input {...field} readOnly={name === "code" && Boolean(row)} aria-required={required} />}</FormControl>
      <FormMessage />
    </FormItem>} />;
  }
  function longTextField(name: "notes" | "checks", label: string) {
    return <FormField control={form.control} name={name} render={({ field }) => <FormItem>
      <FormLabel>{label}</FormLabel>
      <div className="relative min-w-0">
        {/* Dòng trống cuối cũng phải chiếm chỗ khi người dùng nhấn Enter. */}
        <span aria-hidden="true" className="invisible block min-h-14 border border-transparent px-3 py-2 text-base wrap-break-word whitespace-pre-wrap md:text-sm">{field.value}{"\u200b"}</span>
        <FormControl><Textarea {...field} rows={2} className="absolute inset-0 h-full resize-none" /></FormControl>
      </div>
      <FormMessage />
    </FormItem>} />;
  }
  function referenceField(key: Exclude<keyof typeof referenceLabels, "File Import">) {
    return <FormField control={form.control} name={`reference.${key}` as const} render={({ field }) => <FormItem className="min-w-0">
      <FormLabel>{referenceLabels[key]}</FormLabel>
      <FormControl><Input {...field} value={field.value ?? ""} /></FormControl>
      <FormMessage />
    </FormItem>} />;
  }
  function selectField(
    name: "type" | `steps.${number}.action` | `steps.${number}.assignment`, label: string,
    options: Record<string, string>, onChange?: (value: string) => void,
  ) {
    return <FormField control={form.control} name={name} render={({ field }) => <FormItem>
      <FormLabel required={name === "type"}>{label}</FormLabel><Select value={field.value in options ? field.value : ""} onValueChange={value => { field.onChange(value); onChange?.(value); }}>
        <FormControl><SelectTrigger className="min-h-10 w-full" ref={field.ref} onBlur={field.onBlur} aria-required={name === "type"}><SelectValue placeholder="Chọn loại nghiệp vụ">{options[field.value]}</SelectValue></SelectTrigger></FormControl>
        <SelectContent>{Object.entries(options).map(([key, text]) => <SelectItem key={key} value={key}>{text}</SelectItem>)}</SelectContent>
      </Select><FormMessage />
    </FormItem>} />;
  }
  function clearUnusedLinks(nextType: string) {
    if (nextType !== "TAM_UNG") form.setValue("settlementId", null, { shouldDirty: true });
    if (nextType !== "HOAN_UNG") {
      form.setValue("refundId", null, { shouldDirty: true }); form.setValue("supplementId", null, { shouldDirty: true });
      form.setValue("allowPartial", false, { shouldDirty: true });
    }
  }
  function linkField(key: "settlementId" | "refundId" | "supplementId", targetType: SopType, label: string) {
    const options = rows.filter(option => option.type === targetType && option.status === "DA_PHAT_HANH")
      .map(option => ({ value: String(option.id), label: `${option.code} · ${option.name}`, description: `Phiên bản ${option.version}` }));
    return <FormField control={form.control} name={key} render={({ field }) => {
      const retired = field.value && rows.find(item => item.id === field.value && item.status === "NGUNG_SU_DUNG");
      return <FormItem>
      <FormLabel>{label} (tùy chọn)</FormLabel><FormControl><SearchableSelect ref={field.ref} onBlur={field.onBlur} label={label} value={String(field.value ?? "none")}
        options={[{ value: "none", label: "Không liên kết" }, ...options, ...(retired ? [{ value: String(retired.id), label: `${retired.code} · ${retired.name}`, description: "Đã ngừng sử dụng.", disabled: true }] : [])]}
        onValueChange={value => field.onChange(value === "none" ? null : Number(value))} /></FormControl>
      {options.length === 0 && <p className="text-xs text-muted-foreground">Chưa có mẫu {typeLabels[targetType].toLocaleLowerCase("vi")} đã phát hành.</p>}
      <FormMessage />
    </FormItem>; }} />;
  }
  return <Form {...form}><form onSubmit={event => { void form.handleSubmit(save, errors => { if (errors.steps) setStepsOpen(true); setMessage("Kiểm tra các trường được đánh dấu trước khi lưu."); })(event); }} noValidate className="space-y-4">
    <FormRequiredHint />
    <fieldset disabled={isSubmitting} className="min-w-0 space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {textField("code", "Mã nghiệp vụ")}{selectField("type", "Loại nghiệp vụ", publishedTypeLabels, clearUnusedLinks)}
      </div>
      {textField("name", "Tên nghiệp vụ", 2)}
      <div className="grid gap-4 sm:grid-cols-2">
        {textField("group", "Nhóm nghiệp vụ")}{referenceField("Mã SOP")}
      </div>
      <FormField control={form.control} name="documents" render={({ field }) => <FormItem>
        <FormLabel>Biểu mẫu và chứng từ</FormLabel><FormControl><Textarea ref={field.ref} onBlur={field.onBlur} rows={2} defaultValue={field.value.join("\n")}
          placeholder="Mỗi biểu mẫu hoặc chứng từ một dòng" onChange={event => field.onChange(event.target.value.split(/\r?\n/).map(line => line.trim()).filter(Boolean))} /></FormControl>
        <FormMessage />
      </FormItem>} />
      {referenceField("SLA")}
      <fieldset className="min-w-0 rounded-lg border px-3 pb-3">
        <legend className="px-1 text-sm font-semibold">Hạch toán</legend>
        <div className="mt-1 grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3">
          <FormField control={form.control} name="reference.File Import" render={({ field }) => <FormItem className="col-span-2 min-w-0 sm:col-span-1">
            <FormLabel>{referenceLabels["File Import"]}</FormLabel>
            <Select value={omegaCode ?? (field.value ? "legacy" : "none")} onValueChange={value => field.onChange(value === "none" ? "" : value)}>
              <FormControl><SelectTrigger ref={field.ref} onBlur={field.onBlur} className="min-h-10 w-full">
                <SelectValue>{omegaCode ?? (field.value || "Chưa gắn mẫu")}</SelectValue>
              </SelectTrigger></FormControl>
              <SelectContent>
                <SelectItem value="none">Chưa gắn mẫu</SelectItem>
                {field.value && !omegaCode && <SelectItem value="legacy" disabled>{field.value} (mã cũ)</SelectItem>}
                {omegaTemplates.map(template => <SelectItem key={template.code} value={template.code}>
                  {template.code} · {template.name}
                </SelectItem>)}
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>} />
          {referenceField("TK Nợ")}{referenceField("TK Có")}
        </div>
        {omegaValue?.trim() && <div className="mt-2">{omegaTemplate
          ? <OmegaDownload template={omegaTemplate} />
          : <p className="text-sm text-muted-foreground">Chưa có mẫu cho mã này.</p>}</div>}
      </fieldset>
      {longTextField("notes", "Lưu ý và hồ sơ bắt buộc")}
      {longTextField("checks", "Các mục kế toán cần kiểm tra")}
      {type === "TAM_UNG" && linkField("settlementId", "HOAN_UNG", "SOP hoàn ứng tiếp theo")}
      {type === "HOAN_UNG" && <div className="space-y-4">
        {linkField("refundId", "THU_HOI", "SOP thu hồi tiền thừa")}{linkField("supplementId", "CHI_BO_SUNG", "SOP chi bổ sung")}
        <FormField control={form.control} name="allowPartial" render={({ field }) => <FormItem className="flex min-h-10 items-center gap-2">
          <FormControl><Checkbox ref={field.ref} onBlur={field.onBlur} checked={field.value} onCheckedChange={checked => field.onChange(checked === true)} /></FormControl>
          <FormLabel>Cho phép hoàn ứng từng phần</FormLabel><FormMessage />
        </FormItem>} />
      </div>}
      <details className="group rounded-lg border px-3" open={stepsOpen} onToggle={event => setStepsOpen(event.currentTarget.open)}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 py-2 text-sm font-semibold">
          Các bước xử lý tham khảo{steps.fields.length > 0 && ` (${steps.fields.length})`}
          <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-3 pb-3">
          <p className="text-sm text-muted-foreground">Anh/chị có thể ghi lại ai dự kiến kiểm tra, duyệt hoặc xác nhận thu/chi. Danh sách này hiện chỉ dùng để tra cứu trong SOP.</p>
          <Button variant="outline" type="button" className="min-h-10" onClick={() => steps.append({ action: "KIEM_TRA", assignment: "TRUONG_PHONG", accountId: null })}>
            <Plus aria-hidden="true" />Thêm bước
          </Button>
          {steps.fields.map((step, index) => <div key={step.id} className="space-y-3 border-t pt-3">
            <div className="flex items-center justify-between"><span className="text-sm font-medium">Bước {index + 1}</span>
              <Button variant="ghost" type="button" size="icon-lg" aria-label={`Bỏ bước ${index + 1}`} onClick={() => steps.remove(index)}><X /></Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {selectField(`steps.${index}.action`, "Thao tác", stepLabels)}
              {selectField(`steps.${index}.assignment`, "Giao cho", { TRUONG_PHONG: "Trưởng phòng người lập", DICH_DANH: "Người cụ thể" },
                () => form.setValue(`steps.${index}.accountId`, null, { shouldDirty: true }))}
            </div>
            {stepValues[index]?.assignment === "DICH_DANH" && <FormField control={form.control} name={`steps.${index}.accountId`} render={({ field }) => <FormItem>
              <FormLabel required>Người phụ trách</FormLabel><FormControl><SearchableSelect ref={field.ref} onBlur={field.onBlur} aria-required
                label={`Người phụ trách bước ${index + 1}`} value={String(field.value ?? "")} options={accounts.map(person => ({ value: String(person.id), label: person.name }))}
                onValueChange={id => field.onChange(Number(id))} /></FormControl><FormMessage />
            </FormItem>} />}
            {form.formState.errors.steps?.[index]?.message && <p role="alert" className="text-sm text-destructive">{form.formState.errors.steps[index]?.message}</p>}
          </div>)}
          {stepsError && <p role="alert" className="text-sm text-destructive">{stepsError}</p>}
        </div>
      </details>
    </fieldset>
    {message && <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{message}</p>}
    <div className="sticky bottom-0 flex justify-end border-t bg-background py-3">
      <Button tone="info" type="submit" className="min-h-10" disabled={isSubmitting || (row?.status === "DA_PHAT_HANH" && !isDirty && !chat)}>{isSubmitting ? "Đang lưu…" : chat ? "Lưu và phát hành SOP" : "Lưu"}</Button>
    </div>
  </form></Form>;
}
