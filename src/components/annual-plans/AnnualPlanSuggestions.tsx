"use client";

import { useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { LoaderCircle, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { mutateAnnualPlan } from "@/actions/annual-plan";
import { suggestAnnualPlanItems } from "@/actions/annual-plan-ai";
import { annualSuggestedItem, splitAnnualPoints, type AnnualPlanDetail } from "@/lib/annual-plan";
import { annualPlanSuggestionInput, type AnnualPlanSuggestion } from "@/lib/annual-plan-ai";
import { createRequestId } from "@/lib/request-id";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormRequiredHint } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AnnualSuggestedChildren, availableParentPoints, confirmedBranch, reviewBranch, reviewSuggestedBranch } from "./AnnualSuggestedChildren";

// Only selected rows must satisfy the same validation as a saved work item.
const reviewFormSchema = z.object({
  items: z.array(z.discriminatedUnion("selected", [
    annualSuggestedItem.pick({ parentId: true, title: true, target: true }).extend({ selected: z.literal(true), branch: reviewBranch }),
    z.object({ selected: z.literal(false), parentId: z.number().nullable(), title: z.string(), target: z.string() }),
  ])),
});

type ReviewValues = z.infer<typeof reviewFormSchema>;
type Preview = { planVersion: number; suggestions: AnnualPlanSuggestion[] };

export function AnnualPlanSuggestions({ plan }: { plan: AnnualPlanDetail }) {
  const [open, setOpen] = useState(false);
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button variant="outline"><Sparkles aria-hidden="true" />AI gợi ý hạng mục</Button></DialogTrigger>
    {open && <SuggestionForm plan={plan} onSaved={() => setOpen(false)} />}
  </Dialog>;
}

function SuggestionForm({ plan, onSaved }: { plan: AnnualPlanDetail; onSaved: () => void }) {
  const goalForm = useForm<z.infer<typeof annualPlanSuggestionInput>>({
    resolver: zodResolver(annualPlanSuggestionInput),
    defaultValues: { planId: plan.id, goal: "" },
  });
  const reviewForm = useForm<ReviewValues>({ resolver: zodResolver(reviewFormSchema), defaultValues: { items: [] } });
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState("");
  const request = useRef<{ signature: string; id: string } | null>(null);
  const editedBudgets = useRef(new Set<number>());
  const inFlight = useRef(false);
  const busy = goalForm.formState.isSubmitting || reviewForm.formState.isSubmitting;
  const rows = useWatch({ control: reviewForm.control, name: "items" });
  const selectedCount = rows.filter(row => row.selected).length;

  function requestId(signature: string) {
    if (request.current?.signature !== signature) request.current = { signature, id: createRequestId() };
    return request.current.id;
  }

  function distributeGroupBudget(parentId: number | null) {
    const available = availableParentPoints(plan, parentId);
    if (available === null) return;
    const automatic: number[] = [];
    let remaining = Math.round(available * 100);
    reviewForm.getValues("items").forEach((row, index) => {
      if (!row.selected || row.parentId !== parentId) return;
      if (editedBudgets.current.has(index)) remaining -= Math.round((row.branch.points ?? 0) * 100);
      else automatic.push(index);
    });
    const shares = splitAnnualPoints(remaining > 0 ? remaining / 100 : null, automatic.map(() => 1));
    automatic.forEach((index, i) => reviewForm.setValue(`items.${index}.branch.points`, shares[i]));
  }

  async function generate(input: z.infer<typeof annualPlanSuggestionInput>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setError("");
    try {
      const result = await suggestAnnualPlanItems({ ...input, requestId: requestId(JSON.stringify(input)) });
      request.current = null;
      if (!result.success) {
        if (result.fieldErrors?.goal?.[0]) goalForm.setError("goal", { message: result.fieldErrors.goal[0] }, { shouldFocus: true });
        setError(result.message);
        return;
      }
      if (!result.data.suggestions.length) {
        setError("Chưa có hạng mục mới phù hợp. Bạn có thể bổ sung mục tiêu hoặc thêm đầu việc thủ công.");
        return;
      }
      editedBudgets.current.clear();
      reviewForm.reset({ items: result.data.suggestions.map(item => ({
        parentId: item.parentId, title: item.title, target: item.target, selected: false, branch: reviewSuggestedBranch(item),
      })) });
      setPreview(result.data);
    } catch {
      setError("Chưa nhận được gợi ý. Hãy thử lại với mục tiêu đang nhập.");
    } finally {
      inFlight.current = false;
    }
  }

  async function save({ items }: ReviewValues) {
    if (inFlight.current || !preview) return;
    const chosen = items.filter(item => item.selected).map(({ parentId, title, target, branch }) =>
      ({ parentId, title, target, ...confirmedBranch(branch) }));
    if (!chosen.length) { setError("Chọn ít nhất một hạng mục để thêm."); return; }
    inFlight.current = true;
    setError("");
    try {
      const command = { kind: "createSuggestedItems", planId: plan.id, planVersion: preview.planVersion, items: chosen };
      const result = await mutateAnnualPlan({ ...command, requestId: requestId(JSON.stringify(command)) });
      if (!result.success) { setError(result.fieldErrors?.items?.[0] ?? result.message); return; }
      toast.success(`Đã thêm ${chosen.length} hạng mục vào bản nháp.`);
      onSaved();
    } catch {
      setError("Chưa nhận được kết quả lưu. Hãy thử lại với các hạng mục đang chọn.");
    } finally {
      inFlight.current = false;
    }
  }

  const feedback = error && <p role="alert" className="text-sm text-destructive">{error}</p>;
  return <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl" showCloseButton={!busy}
    onEscapeKeyDown={event => { if (inFlight.current) event.preventDefault(); }}
    onInteractOutside={event => { if (inFlight.current) event.preventDefault(); }}>
    <DialogHeader>
      <DialogTitle>AI gợi ý hạng mục</DialogTitle>
      <DialogDescription>{plan.title} · {plan.department}</DialogDescription>
    </DialogHeader>
    {preview ? <Form {...reviewForm}><form key="review" noValidate className="space-y-4"
      onSubmit={event => void reviewForm.handleSubmit(save, () => setError("Kiểm tra lại các hạng mục đã chọn."))(event)}>
      <p className="text-sm">Chọn hạng mục để xem việc con và phân bổ điểm trước khi lưu.
        {preview.suggestions.some(item => (availableParentPoints(plan, item.parentId) ?? 0) > 0) &&
          " Phần quỹ còn lại của nhóm được chia đều cho các hạng mục đã chọn. Bạn có thể sửa quỹ từng hạng mục."}</p>
      <FormRequiredHint />
      {preview.suggestions.map((item, index) => {
        const selected = rows[index]?.selected;
        const group = item.parentId === null ? "Cấp đầu của kế hoạch" : plan.items.find(row => row.id === item.parentId)?.title;
        return <fieldset key={index} className="min-w-0 space-y-3 rounded-lg border p-3" disabled={busy}>
          <FormField control={reviewForm.control} name={`items.${index}.selected`} render={({ field }) =>
            <FormItem className="flex items-start gap-2">
              <FormControl><Checkbox autoFocus={index === 0} ref={field.ref} name={field.name} onBlur={field.onBlur} checked={field.value}
                onCheckedChange={checked => { field.onChange(checked === true); distributeGroupBudget(item.parentId); }} /></FormControl>
              <FormLabel className="flex-1 cursor-pointer leading-5">Chọn {item.title}</FormLabel>
            </FormItem>} />
          {group && <p className="text-xs text-muted-foreground">{group}</p>}
          <p className="text-sm text-muted-foreground"><strong>Lý do gợi ý</strong> · {item.reason}</p>
          <FormField control={reviewForm.control} name={`items.${index}.title`} render={({ field }) =>
            <FormItem><FormLabel required={selected}>Tên hạng mục</FormLabel>
              <FormControl><Input {...field} maxLength={255} aria-required={selected} /></FormControl><FormMessage /></FormItem>} />
          <FormField control={reviewForm.control} name={`items.${index}.target`} render={({ field }) =>
            <FormItem><FormLabel required={selected}>Kết quả cần đạt</FormLabel>
              <FormControl><Textarea {...field} rows={2} maxLength={1000} aria-required={selected} /></FormControl><FormMessage /></FormItem>} />
          {selected ? <AnnualSuggestedChildren name={`items.${index}.branch`} available={availableParentPoints(plan, item.parentId)}
            onBudgetEdit={() => { editedBudgets.current.add(index); distributeGroupBudget(item.parentId); }} />
            : item.children.length > 0 && <p className="text-xs text-muted-foreground">{item.children.length} việc con được gợi ý</p>}
        </fieldset>;
      })}
      {feedback}
      <DialogFooter className="sticky bottom-0 z-10 -mx-6 border-t bg-background px-6 py-3">
        <Button type="button" variant="outline" disabled={busy} onClick={() => { setPreview(null); setError(""); }}>Đổi mục tiêu</Button>
        <Button type="submit" tone="info" disabled={!selectedCount || busy}>{busy ? <><LoaderCircle aria-hidden="true" className="animate-spin" />Đang lưu…</> : selectedCount ? `Thêm ${selectedCount} hạng mục vào bản nháp` : "Thêm vào bản nháp"}</Button>
      </DialogFooter>
    </form></Form> : <Form {...goalForm}><form key="goal" noValidate className="space-y-4" onSubmit={event => void goalForm.handleSubmit(generate)(event)}>
      <FormRequiredHint />
      <FormField name="goal" control={goalForm.control} render={({ field }) => <FormItem>
        <FormLabel required>Mục tiêu của phòng trong năm</FormLabel>
        <FormControl><Textarea {...field} rows={3} maxLength={2000} aria-required disabled={busy} /></FormControl>
        <FormMessage />
      </FormItem>} />
      <p className="text-sm text-muted-foreground">AI dùng mục tiêu và bản nháp để đề xuất đầu việc, việc con và tỷ lệ chia điểm.</p>
      {feedback}
      <DialogFooter>
        <DialogClose asChild><Button type="button" variant="outline" disabled={busy}>Hủy</Button></DialogClose>
        <Button type="submit" tone="info" disabled={busy}>{busy ? <><LoaderCircle aria-hidden="true" className="animate-spin" />Đang tạo gợi ý…</> : "Tạo gợi ý"}</Button>
      </DialogFooter>
    </form></Form>}
  </DialogContent>;
}
