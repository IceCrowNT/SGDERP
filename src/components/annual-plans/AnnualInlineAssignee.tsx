import { useRef, useState } from "react";
import { toast } from "sonner";
import { mutateAnnualPlan } from "@/actions/annual-plan";
import type { AnnualItem, AnnualPlanCommand } from "@/lib/annual-plan";
import { createRequestId } from "@/lib/request-id";
import { Button } from "@/components/ui/button";
import { SearchableSelect, type SearchableOption } from "@/components/ui/searchable-select";

type Assignment = Extract<AnnualPlanCommand, { kind: "assign" }>;

export function AnnualInlineAssignee({ planId, item, options }: {
  planId: number; item: AnnualItem; options: SearchableOption[];
}) {
  const [change, setChange] = useState<Assignment | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const chosenId = change ? change.assigneeId : item.assigneeId;

  function choose(value: string) {
    const assigneeId = value === "none" ? null : Number(value);
    setError("");
    setChange(assigneeId === item.assigneeId ? null : {
      kind: "assign", planId, itemId: item.id, version: item.version, assigneeId, requestId: createRequestId(),
    });
  }

  async function save() {
    if (!change || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError("");
    try {
      const result = await mutateAnnualPlan(change);
      if (!result.success) {
        setError(result.message);
        return;
      }
      setChange(null);
      toast.success(change.assigneeId === null ? "Đã chuyển việc về danh sách chờ phân công." : "Đã lưu phân công.");
    } catch {
      setError("Chưa nhận được kết quả lưu. Bạn có thể thử lại.");
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return <div className="w-full max-w-xs space-y-1">
    <SearchableSelect label={`Người thực hiện · ${item.title}`} value={chosenId === null ? "none" : String(chosenId)}
      placeholder={item.assignee ?? "Chưa giao"} options={options} onValueChange={choose} disabled={saving}
      searchPlaceholder="Tìm người thực hiện…" className="px-2" />
    {item.needsReassignment && <span className="block text-xs text-warning-ink">Cần giao lại</span>}
    {change && <div className="flex flex-wrap gap-1">
      <Button type="button" size="sm" tone="info" disabled={saving} onClick={save}>{saving ? "Đang lưu…" : "Lưu"}</Button>
      <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={() => { setChange(null); setError(""); }}>Hủy</Button>
    </div>}
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
  </div>;
}
