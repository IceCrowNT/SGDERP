"use client";

import { useId, useState } from "react";
import { RadioGroup } from "radix-ui";
import { BookOpen, ChevronDown, ListChecks, Loader2, ScanText, TriangleAlert } from "lucide-react";
import { useFormContext, useWatch } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage, FormRequiredHint } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ContractApprovalRoute, ContractDraftInput } from "@/lib/contract";
import type { ContractAiField, ContractEvidence, ContractReference } from "@/lib/contract-ai-extract";
import { cn } from "@/lib/utils";
import { SuggestedChange, type useContractReading } from "./ContractAiEvidence";
import { differs } from "./contract-draft-suggestions";
import { formatAmount } from "./contract-view";

const fields: { name: ContractAiField; label: string; max?: number; date?: boolean; wide?: boolean }[] = [
  { name: "title", label: "Tên hợp đồng", max: 255, wide: true },
  { name: "type", label: "Loại hợp đồng", max: 100 },
  { name: "number", label: "Số hợp đồng", max: 100 },
  { name: "partner", label: "Tên đối tác", max: 255, wide: true },
  { name: "taxCode", label: "Mã số thuế đối tác", max: 50 },
  { name: "currency", label: "Tiền tệ", max: 3 },
  { name: "amount", label: "Giá trị hợp đồng" },
  { name: "signedOn", label: "Ngày ký", date: true },
  { name: "validFrom", label: "Có hiệu lực từ", date: true },
  { name: "validTo", label: "Hết hiệu lực", date: true },
];

const entryOrder: ContractAiField[] = [
  "title", "type", "partner", "taxCode", "number", "amount", "currency", "signedOn", "validFrom", "validTo",
];
const entryFields = [...fields].sort((a, b) => entryOrder.indexOf(a.name) - entryOrder.indexOf(b.name));
const appendixLabels: Partial<Record<ContractAiField, string>> = {
  title: "Tên phụ lục", type: "Loại phụ lục", number: "Số phụ lục", amount: "Giá trị phụ lục",
};
const approvalRoutes: { value: ContractApprovalRoute; label: string }[] = [
  { value: "THONG_THUONG", label: "Thông thường" },
  { value: "QUA_BQLDA", label: "Qua Ban QLDA" },
];

type Props = { creating: boolean; appendix: boolean; reader: ReturnType<typeof useContractReading> };

// Hai ô chờ chưa đăng ký với biểu mẫu, nên không tham gia đọc AI hoặc lưu nháp.
function PendingLink({ label, placeholder, wide }: { label: string; placeholder: string; wide?: boolean }) {
  const id = useId();
  return <div className={cn("grid min-w-0 content-start gap-1.5", wide && "md:col-span-2")}>
    <div className="flex min-h-6 flex-wrap items-center gap-x-2 gap-y-1">
      <Label htmlFor={id}>{label}</Label>
      <span id={id + "-hint"} className="text-xs text-muted-foreground">Sắp có</span>
    </div>
    <Select disabled>
      <SelectTrigger id={id} aria-describedby={id + "-hint"}
        className="w-full min-w-0 bg-muted/50 data-[size=default]:h-10 disabled:opacity-100">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
    </Select>
  </div>;
}

function revealSource(element: HTMLDivElement | null) {
  element?.scrollIntoView({ block: "nearest" });
}

function ReferenceList({ items }: { items: ContractReference[] }) {
  return <section aria-label="Thông tin tham khảo" className="min-w-0 space-y-2 text-sm">
    <h3 className="flex items-center gap-2 text-base font-semibold">
      <ListChecks aria-hidden className="size-4" />Thông tin tham khảo
    </h3>
    <p className="text-xs leading-5 text-muted-foreground">Các mục này chưa điền vào hồ sơ. Chọn từng dòng để xem nguồn.</p>
    <div className="divide-y rounded-lg border bg-card [overflow-wrap:anywhere]">
      {items.map(({ label, value, currency, period, location, quote }, index) => (
        <details key={index} className="group" onToggle={event => {
          if (event.currentTarget.open) event.currentTarget.scrollIntoView({ block: "nearest" });
        }}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 py-2 marker:hidden">
            <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
              <span className="text-muted-foreground">{label}</span>
              <span className="font-medium tabular-nums">
                {currency ? formatAmount(value) + " " + currency : value}{period && "/" + period}
              </span>
            </span>
            <ChevronDown aria-hidden className="size-4 shrink-0 text-transfer-ink transition-transform group-open:rotate-180" />
          </summary>
          <div className="space-y-1 px-3 pb-3 text-xs leading-5">
            <p className="font-medium text-transfer-ink">{location}</p>
            <blockquote className="border-l-2 pl-2 text-muted-foreground">“{quote}”</blockquote>
          </div>
        </details>
      ))}
    </div>
  </section>;
}

function ClauseReview({ clauses }: Pick<Props["reader"], "clauses">) {
  if (!clauses) return null;
  if (clauses === "pending") return <p role="status" className="flex items-start gap-2 text-sm text-transfer-ink">
    <Loader2 aria-hidden className="mt-0.5 size-4 shrink-0 animate-spin" />Nếu lưu nháp ngay, hồ sơ chỉ ghi nhận các ô đang hiển thị.
  </p>;
  const report = clauses.success ? clauses.report : undefined;
  return <section className="space-y-2 text-sm">
    <h3 className="flex items-center gap-2 text-base font-semibold">
      <ScanText aria-hidden className="size-4" />Rà soát điều khoản
    </h3>
    {!clauses.success && <p role="status" className="rounded-lg bg-warning-ink/10 p-3 text-warning-ink">{clauses.error}</p>}
    {report && <>
      <p role="status" className="text-muted-foreground">
        {report.checkedCount
          ? `Đã xem ${report.checkedCount} đoạn · ${report.findings.length} điểm cần lưu ý`
          : "Chưa đủ căn cứ để rà soát tự động."}
      </p>
      {report.findings.map(({ title, detail, location, quote }, index) => (
        <details key={index} className="group rounded-lg border bg-card [overflow-wrap:anywhere]"
          onToggle={event => {
            if (event.currentTarget.open) event.currentTarget.scrollIntoView({ block: "nearest" });
          }}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 p-3 marker:hidden">
            <span><span className="block font-medium">{title}</span>
              <span className="text-xs text-transfer-ink">{location} · Xem trích đoạn</span></span>
            <ChevronDown aria-hidden className="size-4 shrink-0 transition-transform group-open:rotate-180" />
          </summary>
          <div className="space-y-2 px-3 pb-3 leading-relaxed">
            <blockquote className="border-l-2 pl-2 text-muted-foreground">“{quote}”</blockquote>
            <p>{detail}</p>
          </div>
        </details>
      ))}
      {report.warnings.map(text => <p key={text} className="text-warning-ink">{text}</p>)}
      <p className="text-xs leading-5 text-muted-foreground">Đối chiếu trích đoạn gốc trước khi lưu. Các lưu ý này chỉ hiện trong lần đọc này.</p>
    </>}
  </section>;
}

export function ContractDraftFields({ creating, appendix, reader }: Props) {
  const form = useFormContext<ContractDraftInput>();
  const routeLabel = useId();
  const { isSubmitting } = form.formState;
  const values = useWatch({ control: form.control });
  const entering = creating && !reader.upload;
  const orderedFields = entering ? entryFields : fields;
  const inputs = appendix ? orderedFields.map(field => ({ ...field, label: appendixLabels[field.name] ?? field.label })) : orderedFields;
  const comparing = creating && !!reader.upload;
  const [selection, setSelection] = useState<{ name: ContractAiField; item: ContractEvidence }>();
  const suggestions = creating ? reader.result?.fields : undefined;
  const references = reader.result?.references ?? [];
  const warnings = reader.result?.warnings ?? [];
  const selected = selection && suggestions?.[selection.name] === selection.item ? selection.name : undefined;
  const changes = inputs.filter(({ name }) => values[name] && differs(name, values[name], reader.result?.fields[name]?.value));
  const active = selected ?? changes[0]?.name ?? inputs.find(f => suggestions?.[f.name])?.name;
  const related = [
    changes.some(f => f.name === "partner" || f.name === "taxCode") && "tên đối tác và mã số thuế",
    changes.some(f => f.name === "amount" || f.name === "currency") && "giá trị và tiền tệ",
  ].filter(Boolean);

  function preview(name: ContractAiField) {
    const item = suggestions?.[name];
    if (!item) return;
    return <div className="space-y-2 rounded-lg border bg-muted/50 p-3 text-sm leading-relaxed [overflow-wrap:anywhere]">
      <p className="font-semibold text-transfer-ink">{inputs.find(f => f.name === name)?.label} · {item.location}</p>
      <SuggestedChange name={name} item={item} value={values[name]} disabled={isSubmitting || reader.loading}
        accept={() => { reader.accept(name); form.setFocus(name); }} />
      <blockquote>“{item.quote}”</blockquote>
    </div>;
  }

  return <div className={cn("grid gap-5", comparing && "lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]")}>
    {!!changes.length && <div role="status" className="col-span-full rounded-lg bg-transfer-ink/5 px-3 py-2 text-sm leading-relaxed">
      <strong className="font-medium text-transfer-ink">{changes.length} ô khác với văn bản.</strong>{" "}
      Chọn “Dùng gợi ý” để thay từng ô.
      {!!related.length && <span className="block text-muted-foreground">Kiểm tra lại {related.join(", ")} trước khi lưu.</span>}
    </div>}
    {!creating && !!references.length && <ReferenceList items={references} />}
    <div className={cn("grid min-w-0 content-start gap-x-4 gap-y-3 sm:grid-cols-2", entering && "md:grid-cols-3")}>
      {values.approvalRoute && <FormField control={form.control} name="approvalRoute" render={({ field }) => (
        <FormItem className="col-span-full gap-0">
          <FormLabel id={routeLabel}>Duyệt nội bộ</FormLabel>
          <FormControl>
            <RadioGroup.Root aria-labelledby={routeLabel} value={field.value} onValueChange={field.onChange}
              onBlur={field.onBlur} disabled={isSubmitting} className="flex flex-wrap gap-x-3 sm:gap-x-6">
              {approvalRoutes.map(({ value, label }) => (
                <RadioGroup.Item key={value} value={value} ref={field.value === value ? field.ref : undefined}
                  className="flex min-h-10 items-center gap-1.5 rounded-md text-sm font-medium hover:text-transfer-ink focus-visible:outline-ring disabled:opacity-75 data-[state=checked]:text-transfer-ink sm:gap-2">
                  <span className="grid size-4 shrink-0 place-items-center rounded-full border border-current">
                    <RadioGroup.Indicator className="size-2 rounded-full bg-current" />
                  </span>
                  {label}
                </RadioGroup.Item>
              ))}
            </RadioGroup.Root>
          </FormControl>
          <FormMessage />
        </FormItem>
      )} />}
      {inputs.map(({ name, label, max, date, wide }) => {
        const required = name === "title" || (name === "currency" && !!values.amount?.trim());
        const item = suggestions?.[name];
        const differing = differs(name, values[name], item?.value);
        const action = differing ? values[name] ? "Xem thay đổi" : "Gợi ý" : "Nguồn";
        return <FormField key={name} control={form.control} name={name} render={({ field }) => (
          <FormItem className={cn("min-w-0 content-start gap-1.5", wide && (entering ? "md:col-span-2" : "sm:col-span-2"))}>
            <div className="flex min-h-6 items-center justify-between gap-1">
              <FormLabel required={required}>{label}</FormLabel>
              {item && <Button type="button" size="xs" variant="ghost" tone="info"
                className={cn("-my-2 min-h-10 sm:my-0 sm:min-h-6", (differing || selected === name) && "bg-transfer-ink/10", active === name && "lg:bg-transfer-ink/10")}
                aria-label={`${action} của ${label}`}
                onClick={() => {
                  if (selected === name && !window.matchMedia("(min-width: 64rem)").matches) setSelection(undefined);
                  else setSelection({ name, item });
                }}>
                {action}
              </Button>}
            </div>
            <FormControl>
              {date ? <DatePicker {...field} label={label} value={field.value ?? ""} autoComplete="off"
                aria-required={required} readOnly={isSubmitting} className="sm:h-10"
                onValueChange={value => { reader.edited(name); field.onChange(value); }} /> :
              <Input {...field} type="text" value={field.value ?? ""} maxLength={max}
                aria-required={required} readOnly={isSubmitting} className={cn("h-10", name === "amount" && "tabular-nums")}
                inputMode={name === "amount" ? "decimal" : undefined}
                autoCapitalize={name === "currency" ? "characters" : undefined}
                placeholder={name === "currency" ? "VND, USD, EUR" : undefined}
                onChange={event => {
                  reader.edited(name);
                  const value = event.target.value;
                  field.onChange(name === "currency" ? value.toUpperCase() : name === "amount" ? value.replace(",", ".") : value);
                }} />}
            </FormControl>
            {name === "amount" && values.amount && /^\d{1,18}(\.\d{1,2})?$/.test(values.amount)
              && <FormDescription>{formatAmount(values.amount)} {values.currency}</FormDescription>}
            {name === "amount" && !values.amount && references.some(item => item.period)
              && <FormDescription>Chỉ nhập tổng giá trị. Xem giá theo kỳ ở mục Thông tin tham khảo.</FormDescription>}
            <FormMessage />
            {!creating && reader.evidence(name, field.value)}
            {item && selected === name && <div ref={revealSource} className="lg:hidden">{preview(name)}</div>}
          </FormItem>
        )} />;
      })}
      {creating && !appendix && <div className={cn("col-span-full grid min-w-0 gap-x-4 gap-y-3", entering && "md:grid-cols-3")}>
        <PendingLink label="Đề xuất" placeholder="Chọn đề xuất đã lập" />
        <PendingLink label="Hạng mục công việc – dự án" placeholder="Chọn hạng mục từ kế hoạch năm" wide={entering} />
      </div>}
      <div className="col-span-full"><FormRequiredHint /></div>
    </div>
    {comparing && <aside className="min-w-0 space-y-4 self-start lg:border-l lg:pl-5">
      {(active || !references.length) && <div className="hidden space-y-2 lg:block">
        <h3 className="flex items-center gap-2 font-semibold"><BookOpen aria-hidden className="size-4" />Đối chiếu văn bản</h3>
        {active ? preview(active) : <p className="rounded-lg border bg-muted/50 p-3 text-sm leading-relaxed text-muted-foreground">
          {reader.loading || reader.clauses === "pending" ? "Bạn có thể nhập trong lúc chờ. Các ô bạn đã sửa sẽ được giữ lại."
            : "Chưa có trích đoạn để đối chiếu. Bạn có thể nhập thông tin từ văn bản gốc."}
        </p>}
      </div>}
      {!!references.length && <ReferenceList items={references} />}
      <ClauseReview clauses={reader.clauses} />
      {!!warnings.length && <div className="space-y-2">
        <h3 className="flex items-center gap-2 font-semibold"><TriangleAlert aria-hidden className="size-4 text-warning-ink" />Cần kiểm tra ({warnings.length})</h3>
        <ul className="space-y-2 text-sm">{warnings.map(warning => <li key={warning}
          className="rounded-lg bg-warning-ink/10 p-3 text-warning-ink [overflow-wrap:anywhere]">{warning}</li>)}</ul>
      </div>}
    </aside>}
    {!creating && <ClauseReview clauses={reader.clauses} />}
  </div>;
}
