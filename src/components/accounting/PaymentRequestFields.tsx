"use client";

import { useFieldArray, useFormContext, useWatch } from "react-hook-form";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { DongInput } from "./DongInput";
import { Textarea } from "@/components/ui/textarea";
import type { PaymentRequestInput, PaymentRequestLine } from "@/lib/payment-request";
import { formatRequestMoney } from "./PaymentRequestLayout";
import { PaymentRequestSection } from "./PaymentRequestDetail";

export function emptyPaymentLine(): PaymentRequestLine {
  return { description: "", documentNumber: "", documentDate: "", amount: 0 };
}

type TextName = "description" | "beneficiary" | "bankAccount" | "bankName" | "project" | "dueDate"
  | `lines.${number}.quantity` | `lines.${number}.unitPrice` | `lines.${number}.description` | `lines.${number}.documentNumber` | `lines.${number}.documentDate`;

export function PaymentTextField({ name, label, required, type = "text", multiline = false, placeholder, onEdit }: {
  name: TextName; label: string; required?: boolean; type?: "text" | "date"; multiline?: boolean; placeholder?: string; onEdit?: (value: string) => void;
}) {
  const { control } = useFormContext<PaymentRequestInput>();
  return <FormField control={control} name={name} render={({field}) => <FormItem className="min-w-0 content-start gap-1">
    <FormLabel required={required}>{label}</FormLabel>
    <FormControl>{multiline ? <Textarea {...field} value={field.value??""} rows={2} className="py-1.5" aria-required={required} placeholder={placeholder}/> : type === "date" ?
      <DatePicker {...field} label={label} value={String(field.value ?? "")} aria-required={required}
        onValueChange={value => { field.onChange(value); onEdit?.(value); }} /> :
      <Input {...field} value={field.value??""} className="h-10 sm:h-9" type={type} aria-required={required} placeholder={placeholder}
        onChange={event => {field.onChange(event); onEdit?.(event.target.value);}}/>}</FormControl>
    <FormMessage/>
  </FormItem>}/>;
}

export function PaymentRequestLines() {
  const { control, formState: { errors } } = useFormContext<PaymentRequestInput>();
  const {fields, append, remove} = useFieldArray({ control, name: "lines" });
  const values = useWatch({ control, name: "lines" });
  const total = values.reduce((sum,line) => sum + (line.amount || 0), 0);
  const error = errors.lines?.root?.message || errors.lines?.message;
  return <PaymentRequestSection title="Bảng kê thanh toán" action={
    <Button variant="outline" type="button" className="h-10 sm:h-9" onClick={() => append(emptyPaymentLine())}>
      <Plus aria-hidden/>Thêm dòng
    </Button>
  }>
    <div className="@container/lines min-w-0">
      <table aria-label="Bảng kê thanh toán" className="block w-full text-sm @2xl/lines:table @2xl/lines:table-fixed">
        <colgroup className="hidden @2xl/lines:table-column-group">
          <col/><col className="w-[18%]"/><col className="w-36"/><col className="w-[22%]"/><col className="w-10"/>
        </colgroup>
        <thead className="hidden border-y bg-muted/50 text-left text-muted-foreground @2xl/lines:table-header-group [&_th]:px-2 [&_th]:py-1.5 [&_th]:font-medium">
          <tr>
            <th scope="col">Diễn giải <span aria-hidden className="text-destructive">*</span></th>
            <th scope="col">Số chứng từ</th>
            <th scope="col">Ngày chứng từ</th>
            <th scope="col" className="text-right">Số tiền (đồng) <span aria-hidden className="text-destructive">*</span></th>
            <th scope="col"><span className="sr-only">Thao tác</span></th>
          </tr>
        </thead>
        <tbody className="block divide-y @2xl/lines:table-row-group">
          {fields.map((row, index) => <tr key={row.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.5rem] items-end gap-x-2 gap-y-2 py-2.5 first:pt-0 @2xl/lines:table-row @2xl/lines:[&_label]:sr-only @2xl/lines:[&_td]:px-1 @2xl/lines:[&_td]:py-1 @2xl/lines:[&_td]:align-top">
            <td className="col-span-3 min-w-0">
              <PaymentTextField name={`lines.${index}.description`} label="Diễn giải" required/>
              <details className="mt-1"><summary className="cursor-pointer text-xs text-muted-foreground">Số lượng và đơn giá</summary>
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <PaymentTextField name={`lines.${index}.quantity`} label="Số lượng" placeholder="Số lượng"/>
                  <PaymentTextField name={`lines.${index}.unitPrice`} label="Đơn giá" placeholder="Đơn giá"/>
                </div></details>
            </td>
            <td className="min-w-0">
              <PaymentTextField name={`lines.${index}.documentNumber`} label="Số chứng từ"/>
            </td>
            <td className="col-span-2 min-w-0">
              <PaymentTextField name={`lines.${index}.documentDate`} label="Ngày chứng từ" type="date"/>
            </td>
            <td className="col-span-2 min-w-0">
              <FormField control={control} name={`lines.${index}.amount`} render={({field}) => <FormItem className="min-w-0 content-start gap-1">
                <FormLabel required>Số tiền (đồng)</FormLabel>
                <FormControl><DongInput {...field} aria-required className="h-10 text-right tabular-nums sm:h-9"/></FormControl>
                <FormMessage/>
              </FormItem>}/>
            </td>
            <td className="text-right">
              <Button aria-label={`Xóa dòng ${index + 1}`} title={`Xóa dòng ${index + 1}`} className="size-10 @2xl/lines:size-8"
                size="icon" type="button" variant="ghost" onClick={() => remove(index)}>
                <Trash2 aria-hidden className="size-4"/>
              </Button>
            </td>
          </tr>)}
        </tbody>
        <tfoot className="block border-t bg-muted/40 font-semibold @2xl/lines:table-footer-group">
          <tr className="flex flex-wrap items-baseline justify-between gap-2 px-2 py-2 @2xl/lines:table-row">
            <th scope="row" colSpan={3} className="text-left @2xl/lines:px-2 @2xl/lines:py-2 @2xl/lines:text-right">Tổng bảng kê</th>
            <td className="min-w-0 text-right wrap-anywhere tabular-nums @2xl/lines:pr-4"><output>{Number.isSafeInteger(total) ? formatRequestMoney(total) : "Vượt giới hạn"}</output></td>
            <td className="hidden @2xl/lines:table-cell"/>
          </tr>
        </tfoot>
      </table>
      {error && <p role="alert" className="mt-1 text-sm text-destructive">{error}</p>}
    </div>
  </PaymentRequestSection>;
}
