"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useForm, useFormContext, useWatch, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { LoaderCircle, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { mutateAnnualPlan } from "@/actions/annual-plan";
import { suggestAnnualPlanItems } from "@/actions/annual-plan-ai";
import { annualCommand, type AnnualChoice, type AnnualMutationData, type AnnualPlanCommand, type AnnualPlanDetail } from "@/lib/annual-plan";
import { createRequestId } from "@/lib/request-id";
import { annualParentMonths, annualScheduleIssue } from "@/lib/annual-plan-schedule";
import { AnnualSchedulePicker } from "./AnnualSchedulePicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Textarea } from "@/components/ui/textarea";
import { SearchableSelect, type SearchableOption } from "@/components/ui/searchable-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormRequiredHint } from "@/components/ui/form";
import { pointLabel, workStatuses } from "./AnnualPlanDisplay";
import { AnnualSuggestedChildren, availableParentPoints, confirmedBranch, reviewBranch, reviewSuggestedBranch } from "./AnnualSuggestedChildren";

const itemBranchSchema = z.object({ branch: reviewBranch });

type FieldName = FieldPath<AnnualPlanCommand>;
type TextProps = { name: FieldName; label: string; required?: boolean; type?: "text" | "memo" | "date" | "points" | "integer"; disabled?: boolean };
function TextEntry({ name, label, required, type = "text", disabled }: TextProps) {
  const form = useFormContext<AnnualPlanCommand>();
  return <FormField name={name} control={form.control} render={({ field }) => {
    const common = { ...field, value: field.value == null ? "" : String(field.value), "aria-required": required, disabled };
    const numeric = type === "integer" || type === "points";
    return <FormItem><FormLabel required={required}>{label}</FormLabel><FormControl>{type === "memo" ?
      <Textarea {...common} rows={2} maxLength={10000} /> : type === "date" ?
      <DatePicker {...common} label={label} onValueChange={value => field.onChange(value || null)} /> :
      <Input {...common} className="h-10" type={numeric ? "number" : type} min={numeric ? 0 : undefined}
        step={type === "points" ? "0.01" : undefined} onChange={e => field.onChange(e.target.value === "" && numeric ? null :
          numeric ? Number(e.target.value) : e.target.value)} />}
    </FormControl><FormMessage /></FormItem>;
  }} />;
}
function ChoiceEntry({ name, label, options, numeric, required }: { name: FieldName; label: string; options: SearchableOption[]; numeric?: boolean; required?: boolean }) {
  const form = useFormContext<AnnualPlanCommand>();
  return <FormField name={name} control={form.control} render={({ field }) =>
    <FormItem><FormLabel required={required}>{label}</FormLabel><FormControl>
      <SearchableSelect label={label} ref={field.ref} onBlur={field.onBlur} aria-required={required} className="min-h-10"
        options={options} value={field.value == null ? "none" : String(field.value)}
        onValueChange={v => field.onChange(v === "none" ? null : numeric ? Number(v) : v)} />
    </FormControl><FormMessage /></FormItem>} />;
}
const titles: Record<AnnualPlanCommand["kind"], string> = {
  createSuggestedItems: "Thêm hạng mục đã chọn",
  createPlan: "Lập kế hoạch", editPlan: "Đổi tên kế hoạch", createItem: "Thêm đầu việc", editItem: "Sửa mục kế hoạch",
  assign: "Phân công", progress: "Cập nhật kết quả", allocate: "Phân bổ điểm", archive: "Gỡ mục", restore: "Khôi phục mục",
  submitPlan: "Trình giám đốc duyệt", approvePlan: "Duyệt kế hoạch", returnPlan: "Trả kế hoạch để bổ sung",
};
const pick = (rows: AnnualChoice[]): SearchableOption[] => rows.map(r => ({ value: String(r.id), label: r.name }));

export function AnnualPlanEditor({ initial, plan, departments = [], onClose, onSaved }: {
  initial: AnnualPlanCommand; plan?: AnnualPlanDetail; departments?: AnnualChoice[];
  onClose: () => void; onSaved: (data: AnnualMutationData) => void;
}) {
  const form = useForm<AnnualPlanCommand>({ resolver: zodResolver(annualCommand), defaultValues: initial });
  const branchForm = useForm<z.infer<typeof itemBranchSchema>>({
    resolver: zodResolver(itemBranchSchema), defaultValues: { branch: { points: null, children: [] } },
  });
  const [error, setError] = useState("");
  const [snapshot] = useState(plan);
  const retry = useRef({ signature: "", id: initial.requestId });
  const request = useRef<{ signature: string; id: string } | null>(null);
  const requesting = useRef(false);
  const [generating, setGenerating] = useState(false);
  const [branchReady, setBranchReady] = useState(false);
  const busy = form.formState.isSubmitting || generating, dirty = form.formState.isDirty || branchForm.formState.isDirty;
  const item = "itemId" in initial ? snapshot?.items.find(i => i.id === initial.itemId) : undefined;
  const parent = initial.kind === "createItem" ? snapshot?.items.find(i => i.id === initial.parentId) : undefined;
  const itemsById = useMemo(() => new Map(snapshot?.items.map(i => [i.id, i])), [snapshot]);
  const children = initial.kind === "allocate" ? (initial.allocations ?? []).map(a => itemsById.get(a.itemId)!) : [];
  const selected = useWatch({ control: form.control });
  const selectedParent = selected.kind === "createItem" || selected.kind === "editItem" ? selected.parentId : undefined;
  const allowedMonths = annualParentMonths(itemsById, selectedParent === undefined ? item?.parentId ?? null : selectedParent);
  const isNewGroup = selected.kind === "createItem" && selected.itemKind === "NHOM";
  const canSuggestChildren = initial.kind === "createItem" && initial.itemKind === "CONG_VIEC" && snapshot?.canManage && snapshot.status === "NHAP";
  const available = initial.kind === "createItem" && snapshot ? availableParentPoints(snapshot, initial.parentId) : null;
  const heading = initial.kind === "createItem" ? isNewGroup ? "Thêm nhóm" : parent ? "Thêm việc con" : "Thêm đầu việc" : titles[initial.kind];
  const label = initial.kind === "createPlan" ? "Tạo bản nháp" : initial.kind === "submitPlan" || initial.kind === "approvePlan" || initial.kind === "returnPlan" || initial.kind === "archive" || initial.kind === "restore" ? titles[initial.kind] : "Lưu";
  const allowClose = () => { if (!busy && (!dirty || window.confirm("Bỏ các thay đổi chưa lưu?"))) onClose(); };
  useEffect(() => {
    if (!dirty && !busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, busy]);

  async function suggestChildren() {
    if (!canSuggestChildren || !snapshot || initial.kind !== "createItem" || requesting.current) return;
    if (!(await form.trigger("title", { shouldFocus: true }))) return;
    const data = form.getValues();
    if (data.kind !== "createItem") return;
    const input = { planId: snapshot.id, itemDraft: { title: data.title, target: data.target } };
    const signature = JSON.stringify(input);
    if (request.current?.signature !== signature) request.current = { signature, id: createRequestId() };
    if (requesting.current) return;
    requesting.current = true;
    setGenerating(true);
    setError("");
    try {
      const result = await suggestAnnualPlanItems({ ...input, requestId: request.current.id });
      request.current = null;
      if (!result.success) { setError(result.message); return; }
      if (result.data.planVersion !== initial.planVersion) {
        setError("Bản nháp đã thay đổi. Hãy mở lại kế hoạch để lấy gợi ý mới."); return;
      }
      const suggestion = result.data.suggestions[0];
      if (!suggestion) { setError("AI chưa tìm thấy việc con phù hợp với đầu việc này."); return; }
      if (!data.target?.trim()) form.setValue("target", suggestion.target, { shouldDirty: true });
      branchForm.reset({ branch: reviewSuggestedBranch(suggestion, branchReady ? branchForm.getValues("branch.points") : available || null) });
      setBranchReady(true);
    } catch { setError("Chưa nhận được gợi ý việc con. Bạn có thể thử lại hoặc lưu đầu việc đang nhập."); }
    finally { requesting.current = false; setGenerating(false); }
  }

  async function save(data: AnnualPlanCommand) {
    if (requesting.current) return;
    setError("");
    if (data.kind === "createItem" || data.kind === "editItem") {
      const parentId = data.parentId === undefined ? item?.parentId ?? null : data.parentId;
      const schedule = data.schedule === undefined ? item?.schedule ?? null : data.schedule;
      if (data.kind === "createItem" || parentId !== item?.parentId || (schedule?.trim() || null) !== (item?.schedule?.trim() || null)) {
        const issue = annualScheduleIssue(itemsById, parentId, schedule, item?.id);
        if (issue) { form.setError("schedule", { message: issue }, { shouldFocus: true }); return; }
      }
    }
    if (data.kind === "createItem" && canSuggestChildren && branchReady) {
      if (!(await branchForm.trigger(undefined, { shouldFocus: true }))) {
        setError("Kiểm tra quỹ điểm và những việc con đã chọn."); return;
      }
      data = { ...data, ...confirmedBranch(branchForm.getValues("branch")) };
    }
    if (data.kind === "progress" && data.status === "HOAN_THANH" && !data.outcome?.trim()) {
      form.setError("outcome", { message: "Ghi kết quả trước khi hoàn thành." }, { shouldFocus: true }); return;
    }
    if (data.kind === "progress" && item?.status === "HOAN_THANH" && data.status !== "HOAN_THANH" && !data.reason?.trim()) {
      form.setError("reason", { message: "Ghi lý do mở lại." }, { shouldFocus: true }); return;
    }
    if (data.kind === "progress" && data.status === "HOAN_THANH" && item && item.doneChildren < item.childCount) {
      form.setError("status", { message: "Cần hoàn thành các việc con trước." }, { shouldFocus: true }); return;
    }
    const signature = JSON.stringify(data);
    if (retry.current.signature && retry.current.signature !== signature) retry.current.id = createRequestId();
    retry.current.signature = signature;
    try {
      const r = await mutateAnnualPlan({ ...data, requestId: retry.current.id });
      if (!r.success) {
        setError(r.message);
        for (const [k, messages] of Object.entries(r.fieldErrors ?? {})) if (messages?.length)
          form.setError(k as FieldName, { message: messages[0] });
        return;
      }
      form.reset(data);
      toast.success("Đã lưu thay đổi");
      onSaved(r.data);
    } catch { setError("Chưa nhận được kết quả lưu. Hãy thử lại, nội dung đang nhập vẫn được giữ."); }
  }
  const assignees = snapshot?.canManage ? pick(snapshot.people) : snapshot?.personId ? [{ value: String(snapshot.personId), label: "Tôi" }] : [];
  const boundTemplate = item?.workflowTemplate;
  const templateOptions = [
    { value: "none", label: "Không gắn mẫu" },
    ...(boundTemplate ? [{ value: String(boundTemplate.id), label: boundTemplate.name, description: boundTemplate.code }] : []),
    ...(snapshot?.workflowTemplates ?? []).filter(template => template.code !== boundTemplate?.code)
      .map(template => ({ value: String(template.id), label: template.name, description: template.code })),
  ];
  const parentOptions = useMemo(() => {
    if (initial.kind !== "editItem" || !item || !snapshot) return [];
    const blocked = new Set<number>([item.id]);
    const childrenByParent = new Map<number, number[]>();
    for (const row of snapshot.items) {
      if (row.archived || row.status === "HOAN_THANH") blocked.add(row.id);
      if (row.parentId === null) continue;
      const group = childrenByParent.get(row.parentId) ?? [];
      group.push(row.id);
      childrenByParent.set(row.parentId, group);
    }
    const pending = [...blocked];
    for (let i = 0; i < pending.length; i++) {
      for (const id of childrenByParent.get(pending[i]) ?? []) {
        if (!blocked.has(id)) { blocked.add(id); pending.push(id); }
      }
    }
    return snapshot.items.filter(other => !blocked.has(other.id)
      && (item.kind !== "NHOM" || other.kind === "NHOM")
      && (snapshot.status !== "CO_HIEU_LUC" || other.kind === "CONG_VIEC"));
  }, [initial.kind, item, snapshot]);
  let context = item?.title ?? parent?.title ?? snapshot?.title;
  if (initial.kind === "approvePlan") context = "Khi duyệt, kế hoạch có hiệu lực và việc đã phân công sẽ xuất hiện trong danh sách của người nhận.";
  if (initial.kind === "submitPlan") context = "Các mục trong bản nháp sẽ được khóa để giám đốc xem xét.";
  if (initial.kind === "archive") context = `Gỡ “${item?.title}” khỏi bảng đang dùng. Bạn có thể khôi phục trong mục đã gỡ.`;
  return <Dialog open onOpenChange={open => { if (!open) allowClose(); }}>
    <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
      <DialogHeader><DialogTitle>{heading}</DialogTitle><DialogDescription className={!context ? "sr-only" : undefined}>{context || "Nhập thông tin kế hoạch phòng ban."}</DialogDescription></DialogHeader>
      <Form {...form}><form noValidate onSubmit={event => void form.handleSubmit(save, () => setError("Vui lòng kiểm tra các trường được đánh dấu."))(event)} className="space-y-4">
        {["createPlan","editPlan","createItem","editItem","progress","returnPlan"].includes(initial.kind) && <FormRequiredHint />}
        <fieldset className="min-w-0 space-y-4" disabled={busy}>
          {initial.kind === "createPlan" && <>
            <ChoiceEntry name="departmentId" label="Phòng sở hữu" required numeric options={pick(departments)} />
            <TextEntry name="year" label="Năm" type="integer" required /><TextEntry name="title" label="Tên kế hoạch" required />
          </>}
          {initial.kind === "editPlan" && <TextEntry name="title" label="Tên kế hoạch" required />}
          {(initial.kind === "createItem" || initial.kind === "editItem") && <>
            <TextEntry name="title" label={isNewGroup || item?.kind === "NHOM" ? "Tên nhóm" : "Tên công việc"} required />
            <TextEntry name="target" label="Kết quả cần đạt" type="memo" />
            {snapshot?.status === "NHAP" && snapshot.canManage && <>
              <ChoiceEntry name="workflowTemplateId" label="Mẫu quy trình của phòng" numeric options={templateOptions} />
              {templateOptions.length === 1 && <p className="text-sm text-muted-foreground">Phòng chưa có mẫu quy trình đã phát hành.</p>}
            </>}
            {canSuggestChildren && <div className="space-y-3">
              <Button variant="outline" type="button" disabled={busy} onClick={() => void suggestChildren()}>
                {generating ? <LoaderCircle aria-hidden className="animate-spin" /> : <Sparkles aria-hidden />}
                {generating ? "Đang gợi ý việc con…" : branchReady ? "Gợi ý lại việc con" : "AI gợi ý việc con"}
              </Button>
              {branchReady && <Form {...branchForm}><div className="space-y-2 rounded-lg border p-3">
                {branchForm.getValues("branch.children").length === 0 && <p className="text-sm text-muted-foreground">AI chưa đề xuất thêm việc con cho đầu việc này.</p>}
                <AnnualSuggestedChildren name="branch" available={available} />
              </div></Form>}
            </div>}
            {initial.kind === "createItem" && !isNewGroup && <ChoiceEntry name="assigneeId" label="Người thực hiện" numeric
              options={[{ value: "none", label: "Chờ phân công" }, ...assignees]} />}
            <AnnualSchedulePicker allowed={allowedMonths} />
            <TextEntry name="due" label="Hạn hoàn thành" type="date" />
            <TextEntry name="description" label="Nội dung" type="memo" />
            <TextEntry name="solution" label="Giải pháp" type="memo" />
            <TextEntry name="conditions" label="Điều kiện thực hiện" type="memo" />
            {initial.kind === "editItem" && <>
              <ChoiceEntry name="parentId" label="Mục cha" numeric options={[...(snapshot?.status === "CO_HIEU_LUC" ? [] : [{ value: "none", label: "Cấp đầu của kế hoạch" }]), ...parentOptions.map(i => ({ value: String(i.id), label: i.title }))]} />
              {"points" in initial && <TextEntry name="points" label="Quỹ điểm kế hoạch" type="points" />}
            </>}
          </>}
          {initial.kind === "assign" && <ChoiceEntry name="assigneeId" label="Người thực hiện" numeric options={[{ value: "none", label: "Chờ phân công" }, ...assignees]} />}
          {selected.kind === "progress" && <>
            <ChoiceEntry name="status" label="Trạng thái" required options={Object.entries(workStatuses).map(([value,label]) => ({ value, label, disabled: item?.status === "HOAN_THANH" && !snapshot?.canManage && value !== "HOAN_THANH", description: value === "HOAN_THANH" ? "Người cập nhật tự khai báo kết quả." : undefined }))} />
            <TextEntry name="outcome" label="Kết quả thực tế" type="memo" required={selected.status === "HOAN_THANH"} />
            <TextEntry name="blocker" label="Vướng mắc" type="memo" />
            {item?.status === "HOAN_THANH" && selected.status !== "HOAN_THANH" && <TextEntry name="reason" label="Lý do mở lại" type="memo" required />}
          </>}
          {initial.kind === "returnPlan" && <TextEntry name="reason" label="Nội dung cần bổ sung" type="memo" required />}
          {selected.kind === "allocate" && <>
            <p className="text-sm">Quỹ điểm: <strong>{item?.points != null ? pointLabel(item.points) : "Chưa xác nhận"}</strong></p>
            <ChoiceEntry name="mode" label="Cách phân bổ" options={[{value:"parent",label:"Giữ điểm ở mục cha"},{value:"equal",label:"Chia đều cho các mục con"},{value:"manual",label:"Nhập điểm từng mục con"}]} />
            {selected.mode === "manual" ? children.map((child, index) => <TextEntry key={child.id} name={`allocations.${index}.points`} type="points" label={child.title} disabled={child.status === "HOAN_THANH" || (snapshot?.status === "CO_HIEU_LUC" && child.planItem)} />) :
              <p className="text-sm text-muted-foreground">{selected.mode === "parent" ? "Các mục con tiếp tục được theo dõi mà không nhận phần quỹ riêng." : "Phần còn lại được chia đều cho các mục con sau khi giữ điểm của các mục đã duyệt và việc đã hoàn thành."}</p>}
            <TextEntry name="reason" label="Lý do điều chỉnh" type="memo" />
          </>}
        </fieldset>
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <DialogFooter><Button type="button" variant="outline" onClick={allowClose} disabled={busy}>Hủy</Button>
          <Button type="submit" disabled={busy} tone={initial.kind === "createPlan" ? undefined : initial.kind === "returnPlan" ? "warning" : initial.kind === "archive" ? "danger" : initial.kind === "approvePlan" ? "positive" : "info"}>{busy ? "Đang lưu…" : label}</Button></DialogFooter>
      </form></Form>
    </DialogContent>
  </Dialog>;
}
