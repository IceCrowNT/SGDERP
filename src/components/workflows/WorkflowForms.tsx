"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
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
import { diagramForLegacyTemplate, type WorkflowFormField } from "@/lib/workflow-diagram";
import type { getWorkflowDetail, getWorkflowWorkspace } from "@/actions/workflow";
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
  month = false,
  readOnly = false,
  maxLength,
}: {
  name: string;
  label: string;
  description?: string;
  required?: boolean;
  multiline?: boolean;
  month?: boolean;
  readOnly?: boolean;
  maxLength?: number;
}) {
  const { control } = useFormContext();
  return (
    <FormField
      control={control}
      name={name}
      defaultValue=""
      render={({ field }) => (
        <FormItem>
          <FormLabel required={required}>{label}</FormLabel>
          {description && <FormDescription className="whitespace-pre-line break-words">{description}</FormDescription>}
          <FormControl>
            {multiline ? (
              <Textarea
                {...field}
                value={field.value ?? ""}
                aria-required={required}
                readOnly={readOnly}
                maxLength={maxLength}
                rows={4}
              />
            ) : (
              <Input {...field} type={month ? "month" : "text"} value={field.value ?? ""} aria-required={required} readOnly={readOnly} maxLength={maxLength} />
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
  onChange,
}: {
  name: string;
  label: string;
  options: { value: string; label: string }[];
  numeric?: boolean;
  required?: boolean;
  searchable?: boolean;
  onChange?: () => void;
}) {
  const { control } = useFormContext();
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel required={required}>{label}</FormLabel>
          {searchable ? <FormControl><SearchableSelect label={label} ref={field.ref} onBlur={field.onBlur} aria-required={required} value={field.value == null ? "" : String(field.value)} onValueChange={v => {
            if (String(field.value) !== v) onChange?.();
            field.onChange(numeric ? Number(v) : v);
          }} options={options} /></FormControl> : (<Select
            value={field.value == null ? "" : String(field.value)}
            onValueChange={(v) => {
              if (String(field.value) !== v) onChange?.();
              field.onChange(numeric ? Number(v) : v);
            }}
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
export function applyErrors<T extends FieldValues>(
  form: ReturnType<typeof useForm<T>>,
  r: { message: string; fieldErrors?: Record<string, string[] | undefined> },
) {
  for (const [key, errors] of Object.entries(r.fieldErrors ?? {}))
    if (errors?.[0]) form.setError(key as Path<T>, { message: errors[0] });
  toast.error(r.message);
}

export function WorkflowAnswerFields({ fields }: { fields: WorkflowFormField[] }) {
  return fields.map(field => (
    <TextField key={field.key} name={`formAnswers.${field.key}`} label={field.label}
      required={field.required} month={field.type === "month"} multiline={field.type === "textarea"} maxLength={4000} />
  ));
}

export function WorkflowAnswerList({ fields, answers }: { fields: WorkflowFormField[]; answers: unknown }) {
  if (!fields.length || !answers || typeof answers !== "object" || Array.isArray(answers)) return null;
  const values = answers as Record<string, unknown>;
  return <dl className="grid min-w-0 gap-3 text-sm sm:grid-cols-2">
    {fields.map(field => {
      const value = values[field.key];
      return <div key={field.key} className={field.type === "textarea" ? "min-w-0 sm:col-span-2" : "min-w-0"}>
        <dt className="break-words font-medium">{field.label}</dt>
        <dd className="mt-0.5 whitespace-pre-wrap break-words">{typeof value === "string" && value.trim() ? value : "—"}</dd>
      </div>;
    })}
  </dl>;
}
export function DraftDialogContent({
  title,
  initial,
  templates,
  done,
  missingFields,
}: {
  title: string;
  initial?: WorkflowDraftInput;
  templates: Extract<Awaited<ReturnType<typeof getWorkflowWorkspace>>, { success: true }>["templates"];
  done: (id: number) => void;
  missingFields?: WorkflowFormField[];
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
  useEffect(() => {
    missingFields?.forEach((field, index) => form.setError(`formAnswers.${field.key}`,
      { message: `Vui lòng nhập “${field.label}”.` }, { shouldFocus: index === 0 }));
  }, [form, missingFields]);
  const templateId = useWatch({ control: form.control, name: "templateId" });
  const selected = templates.find((t) => t.id === templateId);
  const startNode = selected?.diagram?.nodes.find(node => node.kind === "START");
  const startFields = startNode?.formFields ?? [];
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
            (v) => {
              if (!startFields.length && !v.content.trim()) {
                form.setError("content", { message: "Nhập nội dung yêu cầu" }, { shouldFocus: true });
                return;
              }
              start(async () => {
                setError("");
                const formAnswers = Object.fromEntries(startFields.map(field => [field.key, v.formAnswers?.[field.key] ?? ""]));
                const r = await saveWorkflowDraft({ ...v, formAnswers });
                if (!r.success) {
                  setError(r.message);
                  applyErrors(form, r);
                  return;
                }
                toast.success(r.message);
                done(r.id);
              });
            },
            () => toast.error("Kiểm tra các trường bắt buộc."),
          )}
        >
          <div className="min-h-0 overflow-y-auto overscroll-contain">
            <div className={`grid min-w-0 items-start gap-6 p-4 sm:px-6 ${startFields.length ? "lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" : "lg:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)]"}`}>
              <div className="min-w-0 space-y-4">
                <FormRequiredHint />
                <ChoiceField
                  name="templateId"
                  label="Mẫu quy trình"
                  numeric
                  searchable
                  onChange={() => {
                    form.setValue("formAnswers", {});
                    form.clearErrors(["content", "formAnswers"]);
                  }}
                  options={templates.map((t) => ({
                    value: String(t.id),
                    label: `${t.name} · v${t.revision}`,
                  }))}
                />
                <TextField name="title" label="Tiêu đề yêu cầu" required />
                {startFields.length > 0 && <fieldset className="space-y-4">
                  <legend className="font-semibold">Phiếu khởi tạo</legend>
                  {startNode?.instructions && <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{startNode.instructions}</p>}
                  <WorkflowAnswerFields fields={startFields} />
                </fieldset>}
                <TextField name="content" label="Nội dung yêu cầu" description={startFields.length ? undefined : startNode?.instructions.trim()} multiline required={!startFields.length} />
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
            <Button tone="info" className="min-h-10 w-full sm:w-auto" type="submit" disabled={pending || !templates.length}>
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
type AssignmentTarget = Pick<
  Extract<Awaited<ReturnType<typeof getWorkflowDetail>>, { success: true }>["record"]["assignmentOptions"][number],
  "nodeId" | "name" | "people"
>;

function AssignmentFields({ target, index, disabled }: {
  target: AssignmentTarget;
  index: number;
  disabled: boolean;
}) {
  const { control, setValue, resetField } = useFormContext<WorkflowCommandInput>();
  const prefix = `nextAssignments.${index}` as const;
  const departmentId = useWatch({ control, name: `${prefix}.departmentId` });
  const departments = new Map(target.people.map(person => [person.departmentId, person.departmentName ?? "Chưa gắn phòng ban"]));
  const people = target.people.filter(person => person.departmentId === departmentId);
  return (
    <fieldset className="min-w-0 rounded-lg border px-3 pb-3 pt-2">
      <legend className="max-w-full break-words px-1 text-sm font-semibold">{index + 1}. {target.name}</legend>
      {target.people.length ? (
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          <FormField control={control} name={`${prefix}.departmentId`} render={({ field }) => (
            <FormItem className="min-w-0">
              <FormLabel required>Phòng ban</FormLabel>
              <FormControl>
                <SearchableSelect label="Phòng ban" ref={field.ref} onBlur={field.onBlur} aria-required
                  disabled={disabled} placeholder="Chọn phòng ban"
                  value={field.value === undefined ? "" : String(field.value)}
                  options={Array.from(departments, ([id, label]) => ({ value: String(id), label }))
                    .sort((a, b) => a.label.localeCompare(b.label, "vi"))}
                  onValueChange={value => {
                    if (String(field.value) === value) return;
                    setValue(`${prefix}.nodeId`, target.nodeId);
                    resetField(`${prefix}.employeeId`);
                    field.onChange(value === "null" ? null : Number(value));
                  }} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )} />
          <FormField control={control} name={`${prefix}.employeeId`} render={({ field }) => (
            <FormItem className="min-w-0">
              <FormLabel required>Người xử lý</FormLabel>
              <FormControl>
                <SearchableSelect label="Người xử lý" ref={field.ref} onBlur={field.onBlur} aria-required
                  disabled={disabled || !people.length} placeholder={people.length ? "Chọn nhân sự" : "Chọn phòng ban trước"}
                  value={String(field.value ?? "")} onValueChange={value => field.onChange(Number(value))}
                  options={people.map(person => ({ value: String(person.id), label: person.name }))} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )} />
        </div>
      ) : <p role="alert" className="text-sm text-destructive">Chưa có người đủ quyền xử lý bước này. Hãy liên hệ người quản lý quy trình.</p>}
    </fieldset>
  );
}

export function CommandForm({
  initial,
  people,
  assignmentTargets,
  done,
  onCancel,
  blocked,
  noteLabel = "Ý kiến / lý do",
  requiredNoteLabel,
  reasonRequired = false,
  submitLabel,
  tone,
  formAnswers,
}: {
  initial: WorkflowCommandInput;
  people: PersonOption[];
  assignmentTargets: AssignmentTarget[];
  done: () => void;
  onCancel: () => void;
  blocked: boolean;
  noteLabel?: string;
  requiredNoteLabel?: string;
  reasonRequired?: boolean;
  submitLabel: string;
  tone: ButtonTone;
  formAnswers?: Record<string, string>;
}) {
  const form = useForm<WorkflowCommandInput>({
    resolver: zodResolver(WorkflowCommandSchema),
    defaultValues: initial,
  });
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const needsReason = Boolean(requiredNoteLabel) || reasonRequired || ["REJECT", "REASSIGN", "CANCEL"].includes(initial.command);
  const assigned = useWatch({ control: form.control, name: "nextAssignments" });
  const assignedCount = assignmentTargets.filter((target, index) => {
    const choice = assigned?.[index];
    return choice?.nodeId === target.nodeId && target.people.some(person =>
      person.id === choice.employeeId && person.departmentId === choice.departmentId);
  }).length;
  const incomplete = assignedCount < assignmentTargets.length;
  return (
    <Form {...form}>
      <form
        noValidate
        className="space-y-4"
        onSubmit={form.handleSubmit(
          (v) =>
            start(async () => {
              if (blocked || pending || incomplete) return;
              if (needsReason && !v.reason.trim()) {
                form.setError("reason", { message: requiredNoteLabel ? `Vui lòng nhập “${requiredNoteLabel}”.` : "Nhập lý do" }, { shouldFocus: true });
                return;
              }
              setError("");
              const r = await actOnWorkflow(formAnswers ? { ...v, formAnswers } : v);
              if (!r.success) {
                setError(r.message);
                applyErrors(form, r);
                if ("fieldErrors" in r && typeof r.fieldErrors === "object" && r.fieldErrors !== null &&
                    "nextAssignments" in r.fieldErrors) router.refresh();
                return;
              }
              toast.success(r.message);
              window.dispatchEvent(new Event("sdg:notifications-updated"));
              done();
            }),
          () => toast.error("Kiểm tra thông tin còn thiếu."),
        )}
      >
        {(needsReason || assignmentTargets.length > 0) && <FormRequiredHint />}
        {assignmentTargets.length > 0 && (
          <section className="space-y-3" aria-label="Phân công bước tiếp theo">
            <h4 className="text-sm font-semibold">Phân công bước tiếp theo</h4>
            {assignmentTargets.map((target, index) => (
              <AssignmentFields key={target.nodeId} target={target} index={index} disabled={blocked || pending} />
            ))}
            <p role="status" className="text-sm text-muted-foreground">
              Đã phân công {assignedCount}/{assignmentTargets.length} bước.{incomplete && " Chọn đủ người để tiếp tục."}
            </p>
          </section>
        )}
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
          <Button className="h-auto min-h-10 max-w-full whitespace-normal" type="submit" tone={tone} disabled={blocked || pending || incomplete}>
            {pending ? "Đang xử lý…" : submitLabel}
          </Button>
          <Button className="min-h-10" type="button" variant="ghost" tone="neutral" disabled={pending} onClick={onCancel}>Quay lại</Button>
        </div>
      </form>
    </Form>
  );
}
