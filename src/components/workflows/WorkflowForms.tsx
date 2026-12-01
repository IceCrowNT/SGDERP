"use client";
import { useState, useTransition } from "react";
import {
  useForm,
  useWatch,
  useFormContext,
  type FieldValues,
  type Path,
} from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { X } from "lucide-react";
import {
  saveWorkflowDraft,
  actOnWorkflow,
} from "@/actions/workflow";
import {
  WorkflowDraftSchema,
  WorkflowCommandSchema,
  type WorkflowDraftInput,
  type WorkflowCommandInput,
} from "@/lib/validations/workflow";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Button, type ButtonTone } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { diagramForLegacyTemplate } from "@/lib/workflow-diagram";
import type { getWorkflowWorkspace } from "@/actions/workflow";
import { templateNodeSubtitle, WorkflowRunDiagram } from "./WorkflowRunDiagram";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormDescription,
  FormMessage,
  FormRequiredHint,
} from "@/components/ui/form";
export type PersonOption = { id: number; name: string };
export function TextField({
  name,
  label,
  description,
  required = false,
  multiline = false,
  readOnly = false,
}: {
  name: string;
  label: string;
  description?: string;
  required?: boolean;
  multiline?: boolean;
  readOnly?: boolean;
}) {
  const { control } = useFormContext();
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel required={required}>{label}</FormLabel>
          {description && <FormDescription className="whitespace-pre-line break-words">{description}</FormDescription>}
          <FormControl>
            {multiline ? (
              <Textarea
                {...field}
                aria-required={required}
                readOnly={readOnly}
                rows={4}
              />
            ) : (
              <Input {...field} aria-required={required} readOnly={readOnly} />
            )}
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}
export function ChoiceField({
  name,
  label,
  options,
  numeric = false,
  required = true,
  searchable = false,
}: {
  name: string;
  label: string;
  options: { value: string; label: string }[];
  numeric?: boolean;
  required?: boolean;
  searchable?: boolean;
}) {
  const { control } = useFormContext();
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel required={required}>{label}</FormLabel>
          {searchable ? <FormControl><SearchableSelect label={label} ref={field.ref} onBlur={field.onBlur} aria-required={required} value={field.value == null ? "" : String(field.value)} onValueChange={v => field.onChange(numeric ? Number(v) : v)} options={options} /></FormControl> : (<Select
            value={field.value == null ? "" : String(field.value)}
            onValueChange={(v) => field.onChange(numeric ? Number(v) : v)}
          >
            <FormControl>
              <SelectTrigger
                ref={field.ref}
                onBlur={field.onBlur}
                aria-required={required}
                className="w-full h-10"
              >
                <SelectValue placeholder="Chọn…" />
              </SelectTrigger>
            </FormControl>
            <SelectContent>
              {options.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>)}
          <FormMessage />
        </FormItem>
      )}
    />
  );
}
function applyErrors<T extends FieldValues>(
  form: ReturnType<typeof useForm<T>>,
  r: { message: string; fieldErrors?: Record<string, string[] | undefined> },
) {
  for (const [key, errors] of Object.entries(r.fieldErrors ?? {}))
    if (errors?.[0]) form.setError(key as Path<T>, { message: errors[0] });
  toast.error(r.message);
}
export function DraftDialogContent({
  title,
  initial,
  templates,
  done,
}: {
  title: string;
  initial?: WorkflowDraftInput;
  templates: Extract<Awaited<ReturnType<typeof getWorkflowWorkspace>>, { success: true }>["templates"];
  done: (id: number) => void;
}) {
  const form = useForm<WorkflowDraftInput>({
    resolver: zodResolver(WorkflowDraftSchema),
    defaultValues: initial ?? {
      templateId: templates[0]?.id,
      title: "",
      content: "",
    },
  });
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const templateId = useWatch({ control: form.control, name: "templateId" });
  const selected = templates.find((t) => t.id === templateId);
  const contentInstructions = selected?.diagram?.nodes.find(node => node.kind === "START")?.instructions.trim();
  return (
    <DialogContent showCloseButton={false} className="h-dvh w-full max-w-full grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden rounded-none border-0 p-0 sm:h-[calc(100dvh-2rem)] sm:w-[calc(100%-2rem)] sm:max-w-none sm:rounded-xl sm:border">
      <DialogHeader className="border-b px-4 py-4 pr-14 text-left sm:px-6 sm:pr-14">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>Lưu nháp để kiểm tra nội dung trước khi gửi.</DialogDescription>
      </DialogHeader>
      <Form {...form}>
        <form
          noValidate
          className="grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto]"
          onSubmit={form.handleSubmit(
            (v) =>
              start(async () => {
                setError("");
                const r = await saveWorkflowDraft(v);
                if (!r.success) {
                  setError(r.message);
                  applyErrors(form, r);
                  return;
                }
                toast.success(r.message);
                done(r.id);
              }),
            () => toast.error("Kiểm tra các trường bắt buộc."),
          )}
        >
          <div className="min-h-0 overflow-y-auto overscroll-contain">
            <div className="grid min-w-0 items-start gap-6 p-4 sm:px-6 lg:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)]">
              <div className="min-w-0 space-y-4">
                <FormRequiredHint />
                <ChoiceField
                  name="templateId"
                  label="Mẫu quy trình"
                  numeric
                  searchable
                  options={templates.map((t) => ({
                    value: String(t.id),
                    label: `${t.name} · v${t.revision}`,
                  }))}
                />
                <TextField name="title" label="Tiêu đề yêu cầu" required />
                <TextField name="content" label="Nội dung yêu cầu" description={contentInstructions} multiline required />
              </div>
              {selected && (
                <section className="min-w-0 space-y-3">
                  <h3 className="text-sm font-semibold">Sơ đồ quy trình</h3>
                  <WorkflowRunDiagram key={selected.id} fitToWidth diagram={selected.diagram ?? diagramForLegacyTemplate(selected.steps)}
                    subtitle={node => templateNodeSubtitle(node, selected.steps.find(step => step.employeeId === node.employeeId)?.employeeName)} />
                </section>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-3 border-t px-4 py-3 sm:px-6">
            {error && <p role="alert" className="min-w-0 flex-auto text-sm text-destructive">{error}</p>}
            <Button className="min-h-10 w-full sm:w-auto" type="submit" disabled={pending || !templates.length}>
              {pending ? "Đang lưu…" : "Lưu hồ sơ nháp"}
            </Button>
          </div>
        </form>
      </Form>
      <DialogClose asChild>
        <Button type="button" variant="ghost" size="icon" className="absolute top-2 right-2 size-10" aria-label="Đóng">
          <X aria-hidden="true" />
        </Button>
      </DialogClose>
    </DialogContent>
  );
}
export function CommandForm({
  initial,
  people,
  done,
  onCancel,
  blocked,
  noteLabel = "Ý kiến / lý do",
  requiredNoteLabel,
  reasonRequired = false,
  submitLabel,
  tone,
}: {
  initial: WorkflowCommandInput;
  people: PersonOption[];
  done: () => void;
  onCancel: () => void;
  blocked: boolean;
  noteLabel?: string;
  requiredNoteLabel?: string;
  reasonRequired?: boolean;
  submitLabel: string;
  tone: ButtonTone;
}) {
  const form = useForm<WorkflowCommandInput>({
    resolver: zodResolver(WorkflowCommandSchema),
    defaultValues: initial,
  });
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const needsReason = Boolean(requiredNoteLabel) || reasonRequired || ["REJECT", "REASSIGN", "CANCEL"].includes(initial.command);
  return (
    <Form {...form}>
      <form
        noValidate
        className="space-y-4"
        onSubmit={form.handleSubmit(
          (v) =>
            start(async () => {
              if (blocked || pending) return;
              if (needsReason && !v.reason.trim()) {
                form.setError("reason", { message: requiredNoteLabel ? `Vui lòng nhập “${requiredNoteLabel}”.` : "Nhập lý do" }, { shouldFocus: true });
                return;
              }
              setError("");
              const r = await actOnWorkflow(v);
              if (!r.success) {
                setError(r.message);
                applyErrors(form, r);
                return;
              }
              toast.success(r.message);
              window.dispatchEvent(new Event("sdg:notifications-updated"));
              done();
            }),
          () => toast.error("Kiểm tra thông tin còn thiếu."),
        )}
      >
        {needsReason && <FormRequiredHint />}
        {initial.command === "REASSIGN" && (
          <ChoiceField
            name="employeeId"
            label="Người nhận công việc"
            numeric
            searchable
            options={people.map((p) => ({
              value: String(p.id),
              label: p.name,
            }))}
          />
        )}
        <TextField
          name="reason"
          label={requiredNoteLabel ?? noteLabel}
          multiline
          required={needsReason}
        />
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button className="h-auto min-h-10 max-w-full whitespace-normal" type="submit" tone={tone} disabled={blocked || pending}>
            {pending ? "Đang xử lý…" : submitLabel}
          </Button>
          <Button className="min-h-10" type="button" variant="outline" tone="neutral" disabled={pending} onClick={onCancel}>Quay lại</Button>
        </div>
      </form>
    </Form>
  );
}
