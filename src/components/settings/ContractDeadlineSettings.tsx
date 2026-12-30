"use client";

import { useId, useState, useSyncExternalStore, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarClock, Info, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { getDeadlineSettings, saveDeadlineSettings } from "@/actions/contract-deadlines";
import {
  deadlineDaysSchema, deadlineSteps, previewDeadline, usesFullSaturday,
  type DeadlineDays, type DeadlineKey, type DeadlineSettings,
} from "@/lib/contract-deadlines";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage, FormRequiredHint } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

const groups = Array.from(new Set(deadlineSteps.map(step => step.group)), group => ({
  group, steps: deadlineSteps.filter(step => step.group === group),
}));
const dateFormat = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh", weekday: "long", year: "numeric", month: "2-digit", day: "2-digit",
});
const timeFormat = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const subscribe = () => () => {};

export function ContractDeadlineSettings({ initial, initialHandoff }: { initial: DeadlineSettings; initialHandoff: string }) {
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const [settings, setSettings] = useState(initial);
  const [selected, selectStep] = useState<DeadlineKey>(deadlineSteps[0].key);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const formId = useId();
  const form = useForm<DeadlineDays>({ defaultValues: initial.days, resolver: zodResolver(deadlineDaysSchema) });
  const draft = useWatch({ control: form.control });
  const dirty = deadlineSteps.some(({ key }) => draft[key] !== settings.days[key]);
  const invalid = Object.keys(form.formState.errors).length > 0;
  const busy = !ready || pending;

  function reset(next: DeadlineSettings) {
    setSettings(next);
    form.reset(next.days);
    setError("");
  }

  function compare() {
    start(async () => {
      try {
        const latest = await getDeadlineSettings();
        if (!latest) return setError("Không thể đọc cài đặt. Hãy kiểm tra lại quyền truy cập.");
        // Giữ những ô người dùng đã sửa và nhận giá trị mới nhất cho các ô còn lại.
        const current = form.getValues();
        reset(latest);
        for (const { key } of deadlineSteps) {
          if (current[key] !== settings.days[key]) form.setValue(key, current[key], { shouldDirty: true });
        }
        toast.success("Đã tải bản mới nhất và giữ các ô bạn sửa. Hãy kiểm tra trước khi lưu.");
      } catch {
        setError("Chưa tải được cài đặt mới nhất. Hãy thử lại.");
      }
    });
  }

  function save(days: DeadlineDays) {
    if (busy || !dirty) return;
    start(async () => {
      setError("");
      try {
        const result = await saveDeadlineSettings({ version: settings.version, days });
        if (!result.success) return setError(result.error);
        reset(result.settings);
        toast.success("Đã lưu hạn xử lý hợp đồng cho các lượt mới.");
      } catch {
        setError("Chưa xác nhận được kết quả lưu. Hãy đối chiếu bản đã lưu trước khi thử lại.");
      }
    });
  }

  return <Form {...form}>
    <div className="@container space-y-4">
      <div className="grid items-start gap-4 @min-[46rem]:grid-cols-[minmax(0,1fr)_20rem]">
        <form id={formId} aria-label="Hạn xử lý hợp đồng" noValidate className="min-w-0"
          onSubmit={form.handleSubmit(save)}>
          <Card className="@container/steps min-w-0 gap-4 p-4 shadow-none sm:p-5">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold">Hợp đồng</h2>
                <span className={cn("rounded-full px-2.5 py-1 text-xs font-medium",
                  dirty ? "bg-warning/10 text-warning-ink" : "bg-muted text-muted-foreground")}>
                  {dirty ? "Có thay đổi chưa lưu" : settings.version === null ? "Đang dùng thời hạn mặc định" : "Đang dùng thời hạn đã lưu"}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <p className="text-sm">Số ngày làm việc cho từng bước xử lý.</p>
                <FormRequiredHint />
              </div>
            </div>
            <div className="grid gap-x-6 gap-y-5 @min-[36rem]/steps:grid-cols-2">
              {groups.map(({ group, steps }) => <fieldset key={group} disabled={busy}
                className={cn("min-w-0 space-y-2", steps[0]?.key === "LAI_PHAP_CHE" && "@min-[36rem]/steps:row-span-2")}>
                <legend className="mb-2 w-full border-b pb-2 text-sm font-semibold text-transfer-ink">{group}</legend>
                {steps.map(({ key, label }) => <FormField key={key} control={form.control} name={key} render={({ field }) => (
                  <FormItem className="grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1">
                    <FormLabel required className="block leading-snug">
                      <span className="sr-only">{group} · </span>{label}
                    </FormLabel>
                    <FormControl>
                      <Input {...field} type="number" inputMode="numeric" min={1} max={32767} step={1}
                        aria-required="true" className="h-10 w-22 scroll-mt-20 scroll-mb-32 px-2 text-center tabular-nums"
                        value={Number.isNaN(field.value) ? "" : field.value}
                        onChange={event => field.onChange(event.currentTarget.valueAsNumber)}
                        onFocus={() => selectStep(key)} />
                    </FormControl>
                    {key === "CHO_LUU_TRU" && <FormDescription className="col-span-full">
                      Hạn của Kế toán tính từ lần tải lên gần nhất.
                    </FormDescription>}
                    {field.value !== settings.days[key] && <p className="col-span-full text-right text-xs text-muted-foreground">
                      Đang áp dụng {settings.days[key]} ngày
                    </p>}
                    <FormMessage className="col-span-full" />
                  </FormItem>
                )} />)}
              </fieldset>)}
            </div>
            <section aria-label="Nguyên tắc thông báo" className="space-y-2 rounded-lg bg-muted/60 p-3 text-sm">
              <h3 className="flex items-center gap-2 font-semibold">
                <Info aria-hidden className="size-4 shrink-0 text-transfer-ink" />
                Nguyên tắc thông báo
              </h3>
              <p>Chuông ERP báo hạn khi nhận việc và tự động nhắc người còn lượt xử lý.</p>
              <ul className="list-disc space-y-1 pl-5 marker:text-transfer-ink">
                <li><strong>Hạn 1 ngày</strong> — Nhắc lúc 07:30 ngày đến hạn nếu vẫn còn thời gian.</li>
                <li><strong>Hạn từ 2 ngày</strong> — Nhắc trước 1 ngày làm việc, cùng giờ với hạn xử lý.</li>
                <li><strong>Quá hạn</strong> — Báo một lần cho người còn việc cần xử lý.</li>
              </ul>
            </section>
          </Card>
        </form>
        <DeadlinePreview selected={selected} selectStep={selectStep} days={draft[selected]} initialHandoff={initialHandoff} />
      </div>
      <div className={cn("space-y-2", dirty && "sticky bottom-0 z-10 border-t bg-background py-3")}>
        {(invalid || error) && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-negative/30 bg-negative/5 p-3 text-sm">
          <p>{invalid ? "Kiểm tra lại số ngày tại các bước được đánh dấu." : error}</p>
          {!invalid && <Button type="button" variant="outline" className="min-h-10"
            disabled={busy} onClick={compare}>Đối chiếu bản đã lưu</Button>}
        </div>}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {!invalid && !error && <p className="mr-auto text-sm text-muted-foreground">Chỉ áp dụng cho lượt mới trong công ty. Lượt đang xử lý giữ nguyên hạn.</p>}
          <Button type="button" variant="outline" className="min-h-10" disabled={busy || !dirty}
            onClick={() => reset(settings)}>Bỏ thay đổi</Button>
          <Button tone="info" type="submit" form={formId} className="min-h-10" disabled={busy || !dirty}>
            {pending ? <Loader2 aria-hidden className="animate-spin" /> : <Save aria-hidden />}
            Lưu thay đổi
          </Button>
        </div>
      </div>
    </div>
  </Form>;
}

function DeadlinePreview({ selected, selectStep, days, initialHandoff }: {
  selected: DeadlineKey; selectStep: (step: DeadlineKey) => void; days?: number; initialHandoff: string;
}) {
  const [handoff, setHandoff] = useState(initialHandoff);
  const [project, setProject] = useState(false);
  const id = useId();
  const step = deadlineSteps.find(item => item.key === selected)!;
  const startLabel = selected === "CHO_LUU_TRU" ? "Lần tải bản quét lên gần nhất" : "Thời điểm bàn giao";
  const canChoose = usesFullSaturday(selected, true) !== usesFullSaturday(selected, false);
  const saturday = usesFullSaturday(selected, project);
  const due = previewDeadline(selected, days ?? 0, handoff, project);

  return <aside aria-label="Xem thử hạn xử lý" className="min-w-0 @min-[46rem]:sticky @min-[46rem]:top-20">
    <Card className="gap-4 p-4 shadow-none sm:p-5">
      <h2 className="flex items-center gap-2 font-semibold"><CalendarClock className="size-5 text-transfer-ink" aria-hidden />Xem thử hạn xử lý</h2>
      <div className="grid min-w-0 gap-2">
        <Label htmlFor={id + "-step"}>Bước xử lý</Label>
        <Select value={selected} onValueChange={value => selectStep(value as DeadlineKey)}>
          <SelectTrigger id={id + "-step"} className="min-h-10 w-full min-w-0 whitespace-normal text-left data-[size=default]:h-auto">
            <SelectValue>
              <span className="block">
                <span className="block text-xs text-muted-foreground">{step.group}</span>
                {step.label}
              </span>
            </SelectValue>
          </SelectTrigger>
          <SelectContent position="popper" className="w-[var(--radix-select-trigger-width)]">
            {groups.map(({ group, steps }) => <SelectGroup key={group}>
              <SelectLabel>{group}</SelectLabel>
              {steps.map(step => <SelectItem className="min-h-10" key={step.key} value={step.key}>
                <span className="block">{step.label}</span>
              </SelectItem>)}
            </SelectGroup>)}
          </SelectContent>
        </Select>
      </div>
      <div className="grid min-w-0 gap-2">
        <Label htmlFor={id + "-handoff"}>{startLabel}</Label>
        <Input id={id + "-handoff"} type="datetime-local" className="h-10 max-w-full dark:scheme-dark"
          value={handoff} onChange={event => setHandoff(event.target.value)} />
      </div>
      <div className="grid min-w-0 gap-2">
        <Label htmlFor={id + "-unit"}>{selected === "DUYET_DONG_THOI" ? "Đơn vị lập hồ sơ" : "Đơn vị xử lý"}</Label>
        <Select value={saturday ? "project" : "office"} onValueChange={value => setProject(value === "project")} disabled={!canChoose}>
          <SelectTrigger id={id + "-unit"} className="w-full min-h-10 disabled:bg-muted disabled:opacity-100">
            <SelectValue>{saturday ? "Ban QLDA" : "Khối văn phòng"}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem className="min-h-10" value="office">Khối văn phòng</SelectItem>
            <SelectItem className="min-h-10" value="project">Ban QLDA</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div aria-live="polite" className="rounded-lg bg-status-progress-soft p-3 text-sm text-status-progress-ink">
        {due ? <>
          <p>Đến hạn sau {days} ngày làm việc</p>
          <time dateTime={due.toISOString()} className="mt-1 block font-semibold tabular-nums">
            <span className="block text-xl">{timeFormat.format(due)}</span>{dateFormat.format(due)}
          </time>
        </> : <p>{handoff ? "Kiểm tra số ngày và thời điểm bắt đầu." : "Nhập thời điểm bắt đầu để xem hạn."}</p>}
      </div>
      <p className="text-sm text-muted-foreground">Tính theo giờ Việt Nam, bỏ Chủ nhật. Thứ Bảy {saturday ? "tính cả ngày" : "chỉ tính từ 07:30 đến 11:30"}. Chưa trừ ngày lễ, Tết.</p>
    </Card>
  </aside>;
}
