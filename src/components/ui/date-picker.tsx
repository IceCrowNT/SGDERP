"use client";

import { useState, type ComponentProps } from "react";
import { CalendarDays } from "lucide-react";
import { DayPicker } from "react-day-picker";
import { vi } from "react-day-picker/locale/vi";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { Input } from "./input";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "./popover";

type Props = Omit<ComponentProps<typeof Input>, "value" | "type" | "onChange" | "min" | "max"> & {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  min?: string;
  max?: string;
};

function localIso(date: Date) {
  return [String(date.getFullYear()).padStart(4, "0"), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

function calendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return undefined;
  const day = new Date(value + "T12:00:00");
  return localIso(day) === value ? day : undefined;
}

function displayDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split("-").reverse().join("/") : value;
}

const weekdays = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const arrow = "absolute top-0 flex size-10 items-center justify-center rounded-md hover:bg-muted focus-visible:outline-ring aria-disabled:opacity-40 sm:size-8";

export function DatePicker({ label, value, onValueChange, disabled, readOnly, className, min, max, ...input }: Props) {
  const [open, setOpen] = useState(false);
  const today = new Date();
  const selected = calendarDate(value);
  const earliest = min && calendarDate(min);
  const latest = max && calendarDate(max);
  const available = (iso: string) => (!min || iso >= min) && (!max || iso <= max);
  const baseYear = today.getFullYear();
  const selectedYear = selected?.getFullYear() ?? baseYear;
  const startYear = Math.max(earliest ? earliest.getFullYear() : 1, Math.min(selectedYear, baseYear - 120));
  const endYear = Math.min(latest ? latest.getFullYear() : 9999, Math.max(selectedYear, baseYear + 30));
  function typeDate(text: string) {
    const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
    const iso = match ? [match[3], match[2].padStart(2, "0"), match[1].padStart(2, "0")].join("-") : text.trim();
    // Giữ phần đang gõ hoặc ngày sai để form báo lỗi, kể cả khi ngày là tùy chọn.
    onValueChange(calendarDate(iso) && available(iso) ? iso : displayDate(text));
  }
  function choose(day: Date) {
    onValueChange(localIso(day));
    setOpen(false);
  }
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverAnchor asChild>
      <div className="relative min-w-0">
        <Input {...input} value={displayDate(value)} disabled={disabled} readOnly={readOnly}
          type="text" placeholder="dd/mm/yyyy" onChange={e => typeDate(e.target.value)}
          className={cn("h-10 pr-10 tabular-nums sm:h-9 sm:pr-8", className)} />
        <PopoverTrigger asChild>
          <Button type="button" variant="ghost" size="icon" disabled={disabled || readOnly}
            aria-label={`Mở lịch · ${label}`} className="absolute inset-y-0 right-0 my-auto size-10 text-muted-foreground sm:size-8">
            <CalendarDays aria-hidden />
          </Button>
        </PopoverTrigger>
      </div>
    </PopoverAnchor>
    {open && <PopoverContent aria-label={`Lịch · ${label}`} className="w-[18.75rem] sm:w-[17rem] max-h-[var(--radix-popover-content-available-height)] max-w-[calc(100vw-2rem)] overflow-auto p-2">
      <DayPicker mode="single" required selected={selected} onSelect={choose} defaultMonth={selected ?? today}
        startMonth={new Date(String(startYear).padStart(4, "0") + "-01-01T12:00:00")}
        endMonth={new Date(String(endYear).padStart(4, "0") + "-12-01T12:00:00")}
        disabled={day => !available(localIso(day))} locale={vi} weekStartsOn={1} showOutsideDays
        captionLayout="dropdown" navLayout="around"
        labels={{
          labelMonthDropdown: () => "Chọn tháng", labelYearDropdown: () => "Chọn năm",
          labelNext: () => "Tháng sau", labelPrevious: () => "Tháng trước",
          labelDayButton: (day, state) => [day.toLocaleDateString("vi-VN"), state.today && "Hôm nay", state.selected && "Đang chọn"].filter(Boolean).join(", "),
        }}
        formatters={{ formatWeekdayName: day => weekdays[day.getDay()], formatMonthDropdown: day => `Tháng ${day.getMonth() + 1}` }}
        classNames={{
          month: "relative", month_caption: "flex h-10 items-center justify-center sm:h-8",
          button_previous: cn(arrow, "left-0"), button_next: cn(arrow, "right-0"),
          dropdowns: "flex gap-1", dropdown_root: "relative rounded-md border px-2 py-1 focus-within:ring-2 focus-within:ring-ring",
          dropdown: "absolute inset-0 w-full cursor-pointer opacity-0", caption_label: "pointer-events-none flex items-center gap-1 text-sm font-medium",
          chevron: "size-4 fill-current", month_grid: "mt-2 w-full table-fixed border-collapse",
          weekday: "h-7 text-xs font-medium text-muted-foreground", day: "p-0 text-center",
          day_button: "h-10 w-full max-w-10 rounded-md text-sm tabular-nums hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring sm:h-9 sm:max-w-9",
          today: "[&_button]:border [&_button]:border-muted-foreground",
          selected: "[&_button]:bg-primary [&_button]:font-semibold [&_button]:text-primary-foreground",
          outside: "text-muted-foreground", disabled: "opacity-35",
        }} />
      <div className="mt-1 border-t pt-1">
        <Button type="button" variant="ghost" disabled={!available(localIso(today))} className="h-10 w-full sm:h-8" onClick={() => choose(today)}>Hôm nay</Button>
      </div>
    </PopoverContent>}
  </Popover>;
}
