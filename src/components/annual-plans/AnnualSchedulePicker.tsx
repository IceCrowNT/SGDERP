import { useId } from "react";
import { useFormContext } from "react-hook-form";
import type { AnnualPlanCommand } from "@/lib/annual-plan";
import { annualMonthsLabel, monthsOfYear, parseAnnualScheduleMonths } from "@/lib/annual-plan-schedule";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { FormControl, FormDescription, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { Textarea } from "@/components/ui/textarea";

export function AnnualSchedulePicker({ allowed }: { allowed: number[] | null }) {
  const form = useFormContext<AnnualPlanCommand>();
  const textId = useId();
  return <FormField name="schedule" control={form.control} render={({ field }) => {
    const schedule = field.value ?? "";
    const months = parseAnnualScheduleMonths(schedule) ?? [];
    return <FormItem>
      <FormControl><fieldset ref={field.ref} onBlur={field.onBlur} tabIndex={-1} className="min-w-0">
        <legend className="mb-2 text-sm font-medium">Thời gian theo kế hoạch</legend>
        <div className="grid grid-cols-6 gap-y-1 rounded-md border p-1 sm:grid-cols-12">
          {monthsOfYear.map(month => {
            const selected = months.includes(month);
            const outside = allowed !== null && !allowed.includes(month);
            return <Button key={month} type="button" variant="ghost" aria-label={`Tháng ${month}`} aria-pressed={selected}
              disabled={outside && !selected} className="h-10 flex-col gap-1 rounded px-0 text-xs tabular-nums disabled:opacity-35"
              onClick={() => field.onChange(annualMonthsLabel(selected ? months.filter(value => value !== month) : [...months, month]) || null)}>
              <span aria-hidden className={cn("size-2.5 rounded-full border border-muted-foreground", selected && "border-transfer-ink bg-transfer-ink ring-2 ring-transfer-ink/20")} />
              {month}
            </Button>;
          })}
        </div>
      </fieldset></FormControl>
      <FormDescription>
        {months.length ? annualMonthsLabel(months) : schedule || "Chưa chọn tháng."}
        {allowed && <span className="block">Lịch mục cha · {annualMonthsLabel(allowed) || "Không có tháng chung."}</span>}
      </FormDescription>
      <details className="text-sm">
        <summary className="w-fit cursor-pointer text-muted-foreground">Nhập lịch bằng chữ</summary>
        <label htmlFor={textId} className="sr-only">Lịch dạng chữ</label>
        <Textarea id={textId} className="mt-2" rows={2} maxLength={10000} value={schedule}
          onChange={event => field.onChange(event.target.value)} onBlur={field.onBlur} />
      </details>
      <FormMessage />
    </FormItem>;
  }} />;
}
