"use client";

import { useFormContext, useWatch } from "react-hook-form";
import { z } from "zod";
import { annualSuggestedItem, splitAnnualPoints, type AnnualPlanDetail } from "@/lib/annual-plan";
import type { AnnualPlanSuggestion } from "@/lib/annual-plan-ai";
import { Checkbox } from "@/components/ui/checkbox";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { pointLabel } from "./AnnualPlanDisplay";

const childFields = z.object({ title: z.string(), target: z.string(), weight: z.number().nullable() });
export const reviewBranch = z.object({
  points: annualSuggestedItem.shape.points,
  children: z.array(z.discriminatedUnion("selected", [
    childFields.extend({
      selected: z.literal(true), title: annualSuggestedItem.shape.title, target: annualSuggestedItem.shape.target,
      weight: z.number({ invalid_type_error: "Nhập trọng số từ 1 đến 100." }).int().min(1).max(100),
    }),
    childFields.extend({ selected: z.literal(false) }),
  ])),
});
export type ReviewBranch = z.infer<typeof reviewBranch>;
type BranchPath = "branch" | `items.${number}.branch`;
type BranchForm = { branch: ReviewBranch; items: { branch: ReviewBranch }[] };

export function availableParentPoints(plan: AnnualPlanDetail, parentId: number | null) {
  const parent = plan.items.find(row => row.id === parentId);
  if (parent?.points == null) return null;
  const allocated = plan.items.filter(row => row.parentId === parentId && !row.archived)
    .reduce((cents, row) => cents + Math.round((row.points ?? 0) * 100), 0);
  return Math.max(0, Math.round(parent.points * 100) - allocated) / 100;
}

export function reviewSuggestedBranch(suggestion: AnnualPlanSuggestion, points: number | null = null): ReviewBranch {
  return { points, children: suggestion.children.map(child => ({ ...child, selected: true as const })) };
}

export function confirmedBranch(branch: ReviewBranch) {
  const children = branch.children.filter(child => child.selected);
  const points = branch.points ?? null;
  if (!children.length) return points === null ? {} : { points };
  const allocated = splitAnnualPoints(points, children.map(child => child.weight));
  return {
    points,
    children: children.map(({ title, target }, index) => ({ title, target, points: allocated[index] })),
  };
}

export function AnnualSuggestedChildren({ name, available, onBudgetEdit }: { name: BranchPath; available: number | null; onBudgetEdit?: () => void }) {
  const { control, getFieldState, formState } = useFormContext<BranchForm>();
  const branch = useWatch({ control, name });
  const weights = branch.children.filter(row => row.selected).map(row => row.weight ?? 0);
  const percentages = splitAnnualPoints(100, weights);
  const amounts = splitAnnualPoints(branch.points ?? null, weights);
  let selectedIndex = 0;
  return <div className="min-w-0 space-y-3">
    <FormField name={`${name}.points`} control={control} render={({ field }) =>
      <FormItem><FormLabel>Quỹ điểm của đầu việc</FormLabel>
        <FormControl><Input {...field} value={field.value ?? ""} type="number" min={0} step="0.01"
          onChange={event => { field.onChange(event.target.value === "" ? null : Number(event.target.value)); onBudgetEdit?.(); }} /></FormControl>
        {available !== null && <p className="text-xs text-muted-foreground">Quỹ mục cha còn {pointLabel(available)} điểm để phân bổ.</p>}
        <FormMessage /></FormItem>} />
    {branch.children.length > 0 && <div className="space-y-2">
      <h4 className="text-sm font-semibold">Việc con đề xuất</h4>
      <p className="text-xs text-muted-foreground">{branch.points == null
        ? "Nhập quỹ điểm để đổi tỷ lệ thành điểm. Bỏ trống nếu chỉ muốn lưu các việc con."
        : "Quỹ điểm tự chia theo trọng số của các việc con được chọn."}</p>
      {branch.children.map((child, index) => {
        const position = child.selected ? selectedIndex++ : -1;
        const value = percentages[position], amount = amounts[position];
        const prefix = `${name}.children.${index}` as const;
        const invalid = getFieldState(prefix, formState).invalid;
        return <div key={index} className="min-w-0 space-y-2 rounded-md border-l-2 bg-muted/30 p-3">
          <FormField name={`${prefix}.selected`} control={control} render={({ field }) =>
            <FormItem className="flex items-center gap-2">
              <FormControl><Checkbox ref={field.ref} name={field.name} checked={field.value}
                onBlur={field.onBlur} onCheckedChange={checked => field.onChange(checked === true)} /></FormControl>
              <FormLabel className="min-w-0 flex-1 cursor-pointer break-words leading-5">{child.title || "Việc con"}</FormLabel>
            </FormItem>} />
          {child.selected && <p className="break-words text-sm text-muted-foreground">{child.target}</p>}
          {child.selected && <details open={invalid || undefined}>
            <summary className="cursor-pointer py-1 text-sm text-foreground">
              {value != null && <strong>{amount != null && `${pointLabel(amount)} điểm · `}{pointLabel(value)}%</strong>}
              <span className="ml-2 underline underline-offset-2">Sửa việc con</span>
            </summary>
            <div className="space-y-2 pt-2">
              <FormField name={`${prefix}.title`} control={control} render={({ field }) => <FormItem><FormLabel required>Tên việc con</FormLabel>
                <FormControl><Input {...field} maxLength={255} aria-required /></FormControl><FormMessage /></FormItem>} />
              <FormField name={`${prefix}.target`} control={control} render={({ field }) => <FormItem><FormLabel required>Kết quả việc con</FormLabel>
                <FormControl><Textarea {...field} rows={2} maxLength={1000} aria-required /></FormControl><FormMessage /></FormItem>} />
              <FormField name={`${prefix}.weight`} control={control} render={({ field }) => <FormItem><FormLabel required>Trọng số (1–100)</FormLabel>
                <FormControl><Input {...field} type="number" min={1} max={100} step={1} value={field.value ?? ""} aria-required
                  onChange={event => field.onChange(event.target.value === "" ? null : Number(event.target.value))} /></FormControl><FormMessage /></FormItem>} />
            </div>
          </details>}
        </div>;
      })}
    </div>}
  </div>;
}
