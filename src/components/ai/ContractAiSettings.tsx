"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, ChevronDown, FlaskConical, LoaderCircle, TriangleAlert } from "lucide-react";
import { useForm, useFormContext, useWatch } from "react-hook-form";
import { toast } from "sonner";

import { saveContractAiSettings } from "@/actions/ai-governance";
import { Button } from "@/components/ui/button";
import { DialogClose } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Textarea } from "@/components/ui/textarea";
import { CONTRACT_RULE_SAMPLE, CONTRACT_RULE_TEMPLATES, analyzeContractRules, previewContractRules } from "@/lib/contract-ai-rules";
import { cn } from "@/lib/utils";
import {
  CONTRACT_INSTRUCTIONS_MAX, SaveContractAiSettingsSchema, type ContractAiSettingsInput, type contractAiSettings,
} from "@/lib/validations/ai-governance";
import { AiModelFields, type GovernanceData } from "./AiGovernanceForms";

type Props = {
  settings: ReturnType<typeof contractAiSettings>;
  connections: GovernanceData["connections"];
};

export function ContractAiCard({ settings, connections, pending, edit }: Props & { pending: boolean; edit: () => void }) {
  const { initial, conflict } = settings;
  const connection = connections.find(row => row.id === initial.connectionId);
  return <article className="space-y-3">
    <h2 className="font-semibold">Trợ lý Hợp đồng</h2>
    <div className="flex flex-wrap items-center gap-3 rounded-xl border p-4">
      <div className="min-w-0 flex-1 basis-80 space-y-1 text-sm [overflow-wrap:anywhere]">
        <h3 className="text-base font-semibold">Điền thông tin, rà soát điều khoản và đối chiếu bản ký</h3>
        {conflict ? <p className="font-medium text-warning-ink">Hai cấu hình cũ khác nhau. Hãy chọn cấu hình dùng chung.</p>
          : <p>{connection ? [connection.name, initial.model ?? connection.model, !connection.enabled && "Đang tạm dừng"].filter(Boolean).join(" · ") : "Chưa bật kết nối AI"}</p>}
        <p className="text-muted-foreground">Khi bật kết nối, OpenAI đọc từng phần khi người lập chọn tệp mới hoặc bấm “Nhờ AI rà soát” trên bản nháp. Số lượt tùy tài liệu, mỗi lượt có thể tính phí.</p>
        <p className="text-muted-foreground">OpenAI có thể thấy dữ liệu nhạy cảm khi xuất hiện lần đầu. Các lượt sau dùng mã thay cho thông tin đã nhận diện. Tệp gốc và bảng mã ở lại ERP.</p>
        <p className="text-muted-foreground">Khi đối chiếu bản ký, ERP đọc bản quét tại chỗ và gọi OpenAI một lần để gợi ý trang cần kiểm tra. OpenAI chỉ nhận tín hiệu đã ẩn danh theo từng trang. Kế toán quyết định lưu.</p>
      </div>
      <Button variant="outline" className="min-h-10" disabled={pending} onClick={edit}>Cấu hình trợ lý</Button>
    </div>
  </article>;
}

function LegacyChoices({ settings, connections }: Props) {
  const form = useFormContext<ContractAiSettingsInput>();
  const choices = [
    ["Đọc thông tin", settings.extract],
    ["Đối chiếu bản ký", settings.compare],
  ] as const;
  return <section className="space-y-3 rounded-xl border border-warning-ink/30 bg-warning-ink/5 p-3 text-sm">
    <h3 className="flex items-center gap-2 font-semibold text-warning-ink"><TriangleAlert aria-hidden className="size-4" />Chọn cấu hình dùng chung</h3>
    <p>Chọn một cấu hình cũ hoặc chọn kết nối ở dưới. Khi lưu, cả hai tác vụ sẽ dùng chung lựa chọn này và các dòng hướng dẫn đã gộp.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      {choices.map(([label, row]) => {
        const connection = connections.find(c => c.id === row?.connectionId);
        const paused = !!row?.connectionId && !connection?.enabled;
        return <div key={label} className="flex min-w-0 flex-col items-start gap-1 rounded-lg border bg-card p-3 [overflow-wrap:anywhere]">
          <h4 className="font-semibold">{label}</h4>
          <p>{connection?.name ?? "Tắt kết nối AI"}{paused && " · Đang tạm dừng"}</p>
          <p>{row?.model ?? (connection && `Theo kết nối · ${connection.model}`)}</p>
          <p className="mb-2 text-xs leading-5 text-muted-foreground">{row?.prices
            ? `USD/triệu token · Đầu vào ${row.prices.input} · Cache ${row.prices.cached} · Đầu ra ${row.prices.output}`
            : row?.model ? "Chưa cấu hình đơn giá riêng" : connection ? "Đơn giá theo kết nối" : null}</p>
          <Button type="button" disabled={paused} className="mt-auto min-h-10" variant="outline"
            aria-label={`Dùng cấu hình ${label}`}
            onClick={() => {
              form.setValue("connectionId", row?.connectionId ?? null, { shouldDirty: true });
              form.setValue("model", row?.model ?? null, { shouldDirty: true });
              form.setValue("prices", row?.prices ?? null, { shouldDirty: true });
              form.setValue("confirmMerge", true);
              form.clearErrors(["connectionId", "model", "prices"]);
              form.setFocus("connectionId");
            }}>Dùng cấu hình này</Button>
        </div>;
      })}
    </div>
  </section>;
}

function RuleExample({ instructions }: { instructions: string }) {
  const sample = useRef<HTMLElement>(null);
  useEffect(() => { sample.current?.scrollIntoView({ block: "nearest" }); }, []);
  const { filled, warnings } = previewContractRules(instructions);
  return <section ref={sample} className="scroll-mb-3 space-y-3 rounded-lg border bg-muted/40 p-3 text-sm">
    <p className="font-medium">Mô phỏng tại ERP · Không gọi OpenAI</p>
    <details>
      <summary className="cursor-pointer py-2 text-transfer-ink">Xem hợp đồng mẫu</summary>
      <p className="whitespace-pre-line text-muted-foreground">{CONTRACT_RULE_SAMPLE}</p>
    </details>
    <div className="grid gap-3 sm:grid-cols-2">
      <div>
        <h4 className="font-semibold text-positive-ink">Ô được gợi ý</h4>
        <ul className="mt-1 list-disc space-y-1 pl-4">{filled.map(item => <li key={item}>{item}</li>)}</ul>
      </div>
      <div>
        <h4 className="font-semibold text-warning-ink">Cần kiểm tra</h4>
        {warnings.length ? <ul className="mt-1 list-disc space-y-1 pl-4">{warnings.map(item => <li key={item}>{item}</li>)}</ul>
          : <p className="mt-1">Mẫu này chưa có cảnh báo theo hướng dẫn.</p>}
      </div>
    </div>
  </section>;
}

const statuses = {
  erp: ["ERP kiểm tra", "text-positive-ink"],
  ai: ["AI hỗ trợ", "text-transfer-ink"],
  unsupported: ["Chưa hỗ trợ", "text-warning-ink"],
};

function ContractInstructions({ instructions, rules }: { instructions: string; rules: ReturnType<typeof analyzeContractRules> }) {
  const form = useFormContext<ContractAiSettingsInput>();
  const [preview, setPreview] = useState(false);
  const limit = CONTRACT_INSTRUCTIONS_MAX;
  return <section className="space-y-3 border-t pt-3 text-sm">
    <FormField control={form.control} name="instructions" render={({ field }) => (
      <FormItem>
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <FormLabel>Hướng dẫn nghiệp vụ</FormLabel>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" tone="info" className="min-h-10 px-2">Chèn mẫu <ChevronDown aria-hidden /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-[min(28rem,90vw)]" align="end">
              {CONTRACT_RULE_TEMPLATES.map(line => {
                const added = rules.some(rule => rule.line === line);
                const next = [field.value.trimEnd(), line].filter(Boolean).join("\n");
                return <DropdownMenuItem key={line} className="min-h-10" disabled={added || next.length > limit}
                  onSelect={() => field.onChange(next)}>
                  {line}{added ? <Check aria-label="Đã chèn" /> : next.length > limit ? " (quá dài)" : null}
                </DropdownMenuItem>;
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <FormControl>
          <Textarea {...field} rows={4} maxLength={limit} className="resize-y leading-6" placeholder={CONTRACT_RULE_TEMPLATES[0]} />
        </FormControl>
        <div className="flex flex-wrap items-start gap-x-3">
          <FormDescription className="min-w-0 flex-1 basis-60">Mỗi dòng một quy tắc. ERP chỉ áp dụng dòng nhận diện được. Tránh nhập dữ liệu thật.</FormDescription>
          <span className="text-xs leading-5 tabular-nums text-muted-foreground">{instructions.length}/{limit.toLocaleString("vi-VN")}</span>
        </div>
        <FormMessage />
      </FormItem>
    )} />
    {!!rules.length && <ul aria-label="Khả năng áp dụng từng dòng" tabIndex={0} className="max-h-44 divide-y overflow-y-auto rounded-lg border px-3 focus-visible:outline-ring">
      {rules.map(rule => <li key={rule.number} className="grid gap-1 py-2 sm:grid-cols-[11rem_1fr]">
        <span className={cn("font-medium", statuses[rule.kind][1])}>Dòng {rule.number} · {statuses[rule.kind][0]}</span>
        <span>{rule.example}</span>
      </li>)}
    </ul>}
    <Button type="button" variant="outline" className="min-h-10" aria-expanded={preview} onClick={() => setPreview(!preview)}>
      <FlaskConical aria-hidden />{preview ? "Ẩn kết quả thử" : "Thử với dữ liệu mẫu"}
    </Button>
    {preview && <RuleExample instructions={instructions} />}
  </section>;
}

export function ContractAiForm({ settings, connections, done }: Props & { done: () => void }) {
  const form = useForm<ContractAiSettingsInput>({ resolver: zodResolver(SaveContractAiSettingsSchema), defaultValues: settings.initial });
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const confirmMerge = useWatch({ control: form.control, name: "confirmMerge" });
  const needsChoice = settings.conflict && !confirmMerge;
  const connectionId = useWatch({ control: form.control, name: "connectionId" });
  const paused = !!connectionId && !connections.some(item => item.id === connectionId && item.enabled);
  const instructions = useWatch({ control: form.control, name: "instructions" });
  const rules = analyzeContractRules(instructions);
  const unsupported = rules.filter(row => row.kind === "unsupported").length;
  const warning = error || (paused ? "Kết nối tạm dừng. Chọn kết nối đang hoạt động hoặc tắt AI."
    : needsChoice ? "Chọn cấu hình dùng chung trước khi lưu."
    : unsupported ? `${unsupported} dòng chưa hỗ trợ sẽ được lưu nhưng chưa áp dụng.` : "");
  const save = form.handleSubmit(values => {
    if (needsChoice || paused || pending) return;
    setError("");
    start(async () => {
      try {
        const result = await saveContractAiSettings(values);
        if (!result.success) {
          setError(result.message);
          if ("fieldErrors" in result) {
            for (const key of ["connectionId", "model", "prices", "instructions"] as const) {
              const message = result.fieldErrors?.[key]?.[0];
              if (message) form.setError(key, { message });
            }
          }
          return;
        }
        toast.success(result.message);
        done();
      } catch { setError("Chưa xác nhận lưu. Tải lại trước khi thử tiếp."); }
    });
  }, () => setError("Kiểm tra các trường đã đánh dấu."));
  return <Form {...form}>
    <form noValidate onSubmit={save} className="flex min-h-0 flex-col">
      <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-4 sm:px-6">
        <fieldset disabled={pending} className="min-w-0 space-y-3 pt-1">
          {settings.conflict && <LegacyChoices settings={settings} connections={connections} />}
          <AiModelFields connections={connections} pending={pending} start={start} setError={setError}
            contract={{ needsChoice, onChoose: () => { if (settings.conflict) form.setValue("confirmMerge", true); } }} />
          <ContractInstructions instructions={instructions} rules={rules} />
        </fieldset>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t px-4 py-3 sm:px-6">
        {warning && <p role={error ? "alert" : "status"} className="mr-auto flex-1 basis-full text-sm text-warning-ink sm:basis-60">{warning}</p>}
        <DialogClose asChild><Button type="button" variant="outline" disabled={pending} className="min-h-10">Hủy</Button></DialogClose>
        <Button type="submit" disabled={pending || needsChoice || paused} className="min-h-10" tone="info">
          {pending && <LoaderCircle aria-hidden className="animate-spin" />}
          {settings.conflict ? "Lưu cấu hình chung" : "Lưu cấu hình"}
        </Button>
      </div>
    </form>
  </Form>;
}
