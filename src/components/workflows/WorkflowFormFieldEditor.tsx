import { useId, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { REQUESTED_MONTH_KEY } from "@/lib/workflow-period";
import { normalizeSearchText } from "@/lib/search-text";
import { MAX_WORKFLOW_FORM_FIELDS, workflowFormFieldKeySchema, type WorkflowFormField } from "@/lib/workflow-diagram";

function fieldKey(label: string, fields: WorkflowFormField[]) {
  const slug = normalizeSearchText(label).replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60);
  const base = workflowFormFieldKeySchema.safeParse(slug).success ? slug : "truong";
  const used = new Set(fields.map(field => field.key));
  let key = base;
  for (let suffix = 2; used.has(key); suffix++) key = `${base}_${suffix}`;
  return key;
}

export function WorkflowFormFieldEditor({ title, fields, startForm, disabled, onChange }: {
  title: string;
  startForm: boolean;
  fields: WorkflowFormField[];
  disabled: boolean;
  onChange: (fields: WorkflowFormField[]) => void;
}) {
  const id = useId();
  const [newLabel, setNewLabel] = useState("");
  const atLimit = fields.length >= MAX_WORKFLOW_FORM_FIELDS;
  function addField() {
    const label = newLabel.trim();
    if (disabled || atLimit || !label) return;
    onChange([...fields, { key: fieldKey(label, fields), label, type: "text", required: false }]);
    setNewLabel("");
  }
  function edit(index: number, changes: Partial<Omit<WorkflowFormField, "key">>) {
    onChange(fields.map((field, i) => i === index ? { ...field, ...changes } : field));
  }
  function move(index: number, offset: number) {
    const ordered = [...fields];
    const destination = index + offset;
    [ordered[index], ordered[destination]] = [ordered[destination], ordered[index]];
    onChange(ordered);
  }
  return <section aria-label={title} className="space-y-3 border-t pt-3">
    <h5 className="text-sm font-semibold">{title}</h5>
    {fields.map((field, index) => <div key={field.key} role="group" aria-label={field.label || `Trường ${index + 1}`}
      className="space-y-2 rounded-md border bg-muted/30 p-2">
      <div className="flex items-center gap-1">
        <Label htmlFor={id + field.key} className="mr-auto">Tên trường</Label>
        <Button type="button" size="icon-sm" variant="ghost" aria-label={`Đưa ${field.label} lên`}
          disabled={disabled || index === 0} onClick={() => move(index, -1)}><ArrowUp /></Button>
        <Button type="button" size="icon-sm" variant="ghost" aria-label={`Đưa ${field.label} xuống`}
          disabled={disabled || index === fields.length - 1} onClick={() => move(index, 1)}><ArrowDown /></Button>
        <Button type="button" size="icon-sm" variant="ghost" aria-label={`Xóa trường ${field.label}`}
          disabled={disabled} onClick={() => onChange(fields.filter((_, i) => i !== index))}><Trash2 /></Button>
      </div>
      <Input id={id + field.key} value={field.label} maxLength={160} aria-required disabled={disabled}
        onChange={event => edit(index, { label: event.target.value })} />
      {field.type === "month" ? <p className="text-sm text-muted-foreground">Tháng dùng để xếp hồ sơ vào năm kế hoạch.</p> : <Select value={field.type} disabled={disabled}
        onValueChange={value => edit(index, { type: value === "textarea" ? "textarea" : "text" })}>
        <SelectTrigger className="w-full" aria-label={`Kiểu nhập của ${field.label}`}><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="text">Văn bản một dòng</SelectItem><SelectItem value="textarea">Văn bản nhiều dòng</SelectItem></SelectContent>
      </Select>}
      <Label className="min-h-8 cursor-pointer gap-2">
        <Checkbox checked={field.required} disabled={disabled || field.type === "month"} onCheckedChange={checked => edit(index, { required: checked === true })} />
        Bắt buộc nhập
      </Label>
    </div>)}
    <div className="space-y-1">
      <Label htmlFor={id + "-new"}>Tên trường mới</Label>
      <Input id={id + "-new"} value={newLabel} maxLength={160} disabled={disabled || atLimit}
        onChange={event => setNewLabel(event.target.value)} onKeyDown={event => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); addField(); }
        }} />
      <Button type="button" size="sm" variant="outline" disabled={disabled || atLimit || !newLabel.trim()} onClick={addField}>
        <Plus />Thêm trường
      </Button>
      {startForm && !fields.some(field => field.key === REQUESTED_MONTH_KEY && field.type === "month") && (
        <Button type="button" size="sm" variant="outline" className="ml-1"
          disabled={disabled || (atLimit && !fields.some(field => field.key === REQUESTED_MONTH_KEY))}
          onClick={() => {
            const index = fields.findIndex(field => field.key === REQUESTED_MONTH_KEY);
            if (index >= 0) edit(index, { type: "month", required: true });
            else onChange([...fields, { key: REQUESTED_MONTH_KEY, label: "Tháng đề nghị cấp", type: "month", required: true }]);
          }}><Plus />Tháng đề nghị cấp</Button>
      )}
      {atLimit && <p className="text-xs text-muted-foreground">Đã đủ {MAX_WORKFLOW_FORM_FIELDS} trường.</p>}
    </div>
  </section>;
}
