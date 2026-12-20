import { Check, Circle, Clock3 } from "lucide-react";
import { versionLabel, type ContractDetailData } from "@/lib/contract";
import { cn } from "@/lib/utils";
import { assessmentSteps, getContractProgress } from "./contract-progress";

export function assessmentStep(data: ContractDetailData) {
  const step = assessmentSteps.find(step => step.status === data.status);
  if (!step) return;
  const task = step.status === "THAM_DINH_PHAP_CHE" ? "Thẩm định" : "Duyệt";
  const title = step.role + " · " + task + " " + versionLabel(data.version) + (step.nextRole ? "" : " và chốt mức 1");
  return {...step, title};
}

export function AssessmentProgress({ data }: { data: ContractDetailData }) {
  if (!assessmentStep(data) && (data.status !== "THUONG_THAO" || data.phase4)) return null;
  const { reviews } = getContractProgress(data);
  return <section aria-label="Thẩm định lần đầu" className="mb-4 rounded-lg border p-3">
    <h3 className="font-semibold">Thẩm định · {versionLabel(data.version)} · Đợt {data.round}</h3>
    <ol className="mt-3 space-y-3">
      {reviews.map(step => {
        const active = step.state === "active";
        const approved = step.state === "done";
        const Icon = active ? Clock3 : approved ? Check : Circle;
        return <li key={step.label} aria-current={active ? "step" : undefined} className="flex gap-2">
          <span className={cn("grid size-6 shrink-0 place-items-center rounded-full", active
            ? "bg-status-progress-soft text-status-progress-ink" : approved
            ? "bg-status-complete-soft text-status-complete-ink" : "text-muted-foreground")}>
            <Icon className="size-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className={cn("font-medium", active && "font-semibold text-transfer-ink")}>{step.label}</p>
            <p className={cn("text-sm", active ? "text-transfer-ink" : "text-muted-foreground")}>
              {[active ? "Đang chờ" : approved ? "Đã duyệt" : "Chưa duyệt", step.detail].filter(Boolean).join(" · ")}
            </p>
          </div>
        </li>;
      })}
    </ol>
  </section>;
}
