import { useId, useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { ChevronDown, Eye, FileText, MapPin, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SearchableSelect } from "@/components/ui/searchable-select";
import type { ContractArchive, ContractRegisterFields as Fields } from "@/lib/contract";
import { contractRegisterFieldsSchema } from "@/lib/validations/contract";
import { cn } from "@/lib/utils";
import { contractAutofill, differs } from "./contract-draft-suggestions";
import { formatAmount } from "./contract-view";

type Suggestions = NonNullable<ContractArchive["report"]>["suggestions"];
type Locations = NonNullable<ContractArchive["locations"]>;
type RegisterForm = { fields: Fields; locationId: string; location: string };
type Field = { name: keyof Fields; label: string; max?: number; date?: boolean };

const inputs: Field[] = [
  { name: "title", label: "Tên hợp đồng", max: 255 },
  { name: "type", label: "Loại hợp đồng", max: 100 },
  { name: "partner", label: "Đối tác", max: 255 },
  { name: "taxCode", label: "Mã số thuế", max: 50 },
  { name: "number", label: "Số hợp đồng", max: 100 },
  { name: "amount", label: "Giá trị hợp đồng" },
  { name: "currency", label: "Tiền tệ", max: 3 },
  { name: "signedOn", label: "Ngày ký", date: true },
  { name: "validFrom", label: "Có hiệu lực từ", date: true },
  { name: "validTo", label: "Hết hiệu lực", date: true },
];

export function archiveDefaults(data: Fields, suggestions: Suggestions) {
  const original = {} as Fields;
  for (const {name} of inputs) original[name] = data[name] ?? "";
  const fields = {...original};
  if (!suggestions?.length) return fields;
  // Cùng quy tắc kiểm tra cặp đối tác/MST và giá trị/tiền tệ như lúc lập hồ sơ.
  const evidence = Object.fromEntries(suggestions.map(item => [item.field, {...item, location:String(item.page)}]));
  const manual = new Set(suggestions.filter(item => !item.auto).map(item => item.field));
  for (const [name, value] of contractAutofill(original, manual, evidence)) fields[name] = value;
  // Giữ nguyên dữ liệu ban đầu nếu các gợi ý không hợp lệ khi ghép với hồ sơ.
  return contractRegisterFieldsSchema.safeParse(fields).success ? fields : original;
}

export function registerFieldError(errors?: Record<string, string[] | undefined>) {
  for (const {name} of inputs) {
    const path = `fields.${name}` as const;
    const message = errors?.[path]?.[0] ?? errors?.[name]?.[0];
    if (message) return {path, message};
  }
}

function scanLink(id: number, scanId: number, page?: number) {
  return `/api/contracts/${id}/files/${scanId}?preview=1` + (page ? `#page=${page}` : "");
}

export function RegisterScan({id, scanId, name}: {id:number; scanId:number; name?:string}) {
  return <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 rounded-lg border bg-muted/40 px-3 py-1">
    <div className="flex min-w-0 flex-1 basis-48 items-center gap-2 py-1">
      <FileText aria-hidden className="size-5 shrink-0 text-negative-ink" />
      <span>Bản quét{name && <> · <strong>{name}</strong></>}</span>
    </div>
    <Button asChild variant="ghost" tone="info" className="min-h-10 px-2">
      <a href={scanLink(id, scanId)} target="_blank" rel="noopener noreferrer">
        <Eye aria-hidden />Xem bản ký<span className="sr-only"> (mở thẻ mới)</span>
      </a>
    </Button>
  </div>;
}

function Source({id, scanId, item, label, different, disabled, accept}: {
  id: number; scanId: number; item: NonNullable<Suggestions>[number]; label: string;
  different: boolean; disabled: boolean; accept: () => void;
}) {
  const [open, setOpen] = useState(false);
  const value = item.field === "amount" ? formatAmount(item.value)
    : /^\d{4}-\d{2}-\d{2}$/.test(item.value) ? item.value.split("-").reverse().join("/") : item.value;
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild>
      <Button type="button" variant="ghost" tone="info" size="xs" className="min-h-10 px-1 sm:min-h-6"
        aria-label={`Gợi ý cho ${label} · Trang ${item.page}`}>
        <Sparkles aria-hidden className="size-3.5" />{different ? "Gợi ý · " : ""}Trang {item.page}
      </Button>
    </PopoverTrigger>
    <PopoverContent aria-label={`Nguồn của ${label}`}
      className="max-h-[var(--radix-popover-content-available-height)] w-80 max-w-[calc(100vw-2rem)] space-y-2 overflow-y-auto p-3 text-sm [overflow-wrap:anywhere]">
      <p className="font-semibold text-transfer-ink">{label} · {value}</p>
      <blockquote className="border-l-2 pl-2">“{item.quote}”</blockquote>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button asChild size="sm" variant="link" tone="info" className="min-h-10 px-0">
          <a href={scanLink(id, scanId, item.page)} target="_blank" rel="noopener noreferrer">
            <Eye aria-hidden />Xem trang {item.page}<span className="sr-only"> (mở thẻ mới)</span>
          </a>
        </Button>
        {different && <Button type="button" variant="outline" tone="info" disabled={disabled} className="min-h-10"
          onClick={() => { accept(); setOpen(false); }}>Dùng gợi ý</Button>}
      </div>
    </PopoverContent>
  </Popover>;
}

export function ContractRegisterFields({id, scanId, suggestions, appendix}: {
  id:number; scanId:number; suggestions?: Suggestions; appendix?:boolean;
}) {
  const {control, formState: {errors, isSubmitting}, setValue} = useFormContext<RegisterForm>();
  const fields = useWatch({control, name:"fields"});
  const [collapsed, setCollapsed] = useState(false);
  const sectionId = useId();
  const expanded = !collapsed || !!errors.fields;
  const filled = suggestions?.filter(item => !differs(item.field, fields[item.field], item.value)).length ?? 0;
  const proposed = (suggestions?.length ?? 0) - filled;

  function input({name, label, max, date}: Field) {
    if (appendix) label = label.replace("hợp đồng", "phụ lục");
    const item = suggestions?.find(s => s.field === name);
    const different = differs(name, fields[name], item?.value);
    const style = cn("h-10 sm:h-10", item && !different && "border-transfer/65 bg-status-progress-soft dark:bg-status-progress-soft");
    return <FormField key={name} control={control} name={`fields.${name}`} render={({field}) => (
      <FormItem className="min-w-0 grid-rows-[1fr_auto] gap-1">
        <div className="flex min-h-6 flex-wrap items-center gap-x-2">
          <FormLabel>{label}</FormLabel>
          {item && <Source item={item} label={label} id={id} scanId={scanId} disabled={isSubmitting} different={different}
            accept={() => setValue(field.name, item.value, { shouldDirty: true, shouldValidate: true })} />}
        </div>
        <FormControl>
          {date ? <DatePicker {...field} className={style} label={label} autoComplete="off"
            onValueChange={field.onChange} readOnly={isSubmitting} />
            : <Input {...field} readOnly={isSubmitting} maxLength={max} className={style}
              placeholder={name === "currency" ? "VND, USD, EUR" : "Chưa có thông tin"}
              inputMode={name === "amount" ? "decimal" : undefined}
              onChange={event => {
                const v = event.target.value;
                field.onChange(name === "currency" ? v.toUpperCase() : name === "amount" ? v.replace(",", ".") : v);
              }} />}
        </FormControl>
        <FormMessage />
      </FormItem>
    )} />;
  }

  return <section className="space-y-2 border-y py-3">
    <h3>
      <Button type="button" variant="ghost" className="h-auto min-h-10 w-full flex-wrap justify-between p-0 text-left font-semibold whitespace-normal sm:min-h-9"
        aria-controls={sectionId} aria-expanded={expanded} onClick={() => setCollapsed(expanded)}>
        <span className="text-base sm:text-lg">Thông tin sổ hợp đồng</span>
        <span className="flex items-center gap-2 rounded-lg bg-status-progress-soft px-2 py-1.5 text-sm text-transfer-ink">
          {(filled || proposed) ? <><Sparkles aria-hidden className="size-4" />
            AI {filled > 0 && `bổ sung ${filled} trường`}{filled > 0 && proposed > 0 && " · "}{proposed > 0 && `${proposed} gợi ý`}</>
            : expanded ? "Thu gọn" : "Mở rộng"}
          <ChevronDown aria-hidden className={cn("size-4", expanded && "rotate-180")} />
        </span>
      </Button>
    </h3>
    <div id={sectionId} hidden={!expanded} className="space-y-2">
      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">{inputs.slice(0,4).map(input)}</div>
      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-3">{inputs.slice(4).map(input)}</div>
    </div>
  </section>;
}

export function RegisterLocation({locations = [], max = 255}: {locations?:Locations; max?:number}) {
  const form = useFormContext<RegisterForm>();
  const {isSubmitting} = form.formState;
  const [manual, setManual] = useState(() => !!form.getValues("location"));
  const catalog = locations.length > 0 && !manual;
  return <FormField control={form.control} key={catalog ? "catalog" : "manual"}
    name={catalog ? "locationId" : "location"} render={({field}) => <FormItem className="min-w-0 content-start gap-1">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-2">
        <FormLabel>Nơi lưu bản giấy</FormLabel>
        {locations.length > 0 && <Button type="button" size="sm" variant="link" tone="info"
          className="min-h-10 px-1 sm:min-h-8" disabled={isSubmitting} onClick={() => {
            field.onChange("");
            setManual(!manual);
          }}>
          {catalog ? "Nhập tay" : "Chọn từ danh mục"}
        </Button>}
      </div>
      {catalog ? <div className="flex min-w-0 items-center gap-1">
        <FormControl><SearchableSelect label="Nơi lưu bản giấy" placeholder="Chọn nơi lưu" className="flex-1"
          ref={field.ref} value={field.value} onValueChange={field.onChange} onBlur={field.onBlur}
          disabled={isSubmitting} options={locations.map(item => ({
            value:String(item.id), label:item.label, description:item.description, icon:<MapPin className="size-4" />,
          }))} /></FormControl>
        {field.value && <Button type="button" variant="ghost" size="icon" className="size-10"
          aria-label="Bỏ chọn nơi lưu" title="Bỏ chọn nơi lưu" disabled={isSubmitting}
          onClick={() => { field.onChange(""); form.setFocus("locationId"); }}><X aria-hidden /></Button>}
      </div> : <FormControl><Input {...field} className="min-h-10" placeholder="Nhập tên tủ hoặc vị trí lưu"
        readOnly={isSubmitting} maxLength={max} /></FormControl>}
      <FormMessage />
    </FormItem>} />;
}
