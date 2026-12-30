import type { cong_viec_ho_tro } from "@prisma/client";
import {
  Check,
  CircleCheck,
  ClipboardCheck,
  Flag,
  Inbox,
  ListTodo,
  RotateCcw,
  Send,
  UserRoundPlus,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { statusColors } from "@/components/ui/badge";

type ProgressTask = Pick<
  cong_viec_ho_tro,
  | "trang_thai"
  | "loai_dich_nhan"
  | "che_do_nghiem_thu"
  | "nhan_luc"
  | "bao_xong_luc"
  | "nghiem_thu_luc"
>;
type Step = {
  stage: keyof typeof stageIcons;
  label: string;
  state: "done" | "current" | "next";
};
const stageIcons = {
  sent: Send,
  assignment: UserRoundPlus,
  receive: Inbox,
  work: ListTodo,
  supplement: RotateCcw,
  review: ClipboardCheck,
  finish: Flag,
  stopped: X,
};

type DisplayTask = ProgressTask & {
  phong_ho_tro: { ten_phong_ban: string };
  nguoi_duoc_yeu_cau: { ho_ten: string } | null;
  nguoi_thuc_hien: { ho_ten: string } | null;
  nguoi_nghiem_thu: { ho_ten: string } | null;
};

export function taskProgressOwner(
  task: DisplayTask,
  departmentHead: string | null,
) {
  switch (task.trang_thai) {
    case "CHO_NHAN":
      if (task.loai_dich_nhan === "PHONG_BAN") {
        return departmentHead
          ? { role: "Người phân công", name: departmentHead }
          : { role: "Phòng phân công", name: task.phong_ho_tro.ten_phong_ban };
      }
      return { role: "Người nhận", name: task.nguoi_duoc_yeu_cau?.ho_ten };
    case "DANG_THUC_HIEN":
    case "CAN_BO_SUNG":
      return { role: "Người thực hiện", name: task.nguoi_thuc_hien?.ho_ten };
    case "CHO_NGHIEM_THU":
      return { role: "Người nghiệm thu", name: task.nguoi_nghiem_thu?.ho_ten };
    default:
      return null;
  }
}

export function taskProgressSteps(
  task: ProgressTask,
  assignedByDepartment: boolean,
): Step[] {
  const status = task.trang_thai;
  const inQueue = status === "CHO_NHAN" && task.loai_dich_nhan === "PHONG_BAN";
  const stopped = status === "DA_HUY" || status === "TU_CHOI";
  const steps: Step[] = [{ stage: "sent", label: "Đã gửi", state: "done" }];

  if (inQueue)
    steps.push({
      stage: "assignment",
      label: "Chờ phân công",
      state: "current",
    });
  else if (assignedByDepartment)
    steps.push({ stage: "assignment", label: "Đã phân công", state: "done" });

  if (task.nhan_luc)
    steps.push({ stage: "receive", label: "Đã nhận", state: "done" });
  else if (!stopped)
    steps.push(
      inQueue
        ? { stage: "receive", label: "Tiếp nhận", state: "next" }
        : { stage: "receive", label: "Chờ nhận", state: "current" },
    );

  if (task.bao_xong_luc)
    steps.push({ stage: "work", label: "Đã báo xong", state: "done" });
  else if (status === "CAN_BO_SUNG")
    steps.push({ stage: "supplement", label: "Cần bổ sung", state: "current" });
  else if (status === "DANG_THUC_HIEN")
    steps.push({ stage: "work", label: "Đang thực hiện", state: "current" });
  else if (!stopped)
    steps.push({ stage: "work", label: "Thực hiện", state: "next" });

  if (stopped) {
    steps.push({
      stage: "stopped",
      label: status === "DA_HUY" ? "Đã hủy" : "Từ chối",
      state: "current",
    });
    return steps;
  }
  if (task.nghiem_thu_luc)
    steps.push({ stage: "review", label: "Đã nghiệm thu", state: "done" });
  else if (status === "CHO_NGHIEM_THU")
    steps.push({ stage: "review", label: "Chờ nghiệm thu", state: "current" });
  else if (task.che_do_nghiem_thu !== "KHONG_CAN")
    steps.push({ stage: "review", label: "Nghiệm thu", state: "next" });

  steps.push({
    stage: "finish",
    label: "Hoàn thành",
    state: status === "HOAN_THANH" ? "current" : "next",
  });
  return steps;
}

export function TaskProgress({
  task,
  assignedByDepartment,
  departmentHead,
}: {
  task: DisplayTask;
  assignedByDepartment: boolean;
  departmentHead: string | null;
}) {
  const steps = taskProgressSteps(task, assignedByDepartment);
  const owner = taskProgressOwner(task, departmentHead);
  return (
    <div className="@container rounded-lg bg-muted/50 px-1 py-3">
      <ol aria-label="Tiến trình công việc" className="flex w-full" role="list">
        {steps.map(({ stage, label, state }, index) => {
          const Icon =
            state === "done"
              ? Check
              : stage === "finish" && state === "current"
                ? CircleCheck
                : stageIcons[stage];
          return (
            <li
              key={stage}
              aria-current={state === "current" ? "step" : undefined}
              className="relative isolate flex min-w-0 flex-1 flex-col items-center gap-2 px-0.5 text-center"
            >
              {index < steps.length - 1 && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute left-1/2 top-4 -z-10 w-full border-t-2",
                    state === "done"
                      ? "border-control-border"
                      : "border-dashed border-muted-foreground/35",
                  )}
                />
              )}
              <span
                aria-hidden="true"
                className={cn(
                  "grid size-8 place-items-center rounded-full border-2",
                  state === "done" &&
                    ["border-transparent", statusColors.complete],
                  state === "next" &&
                    "border-border bg-background text-muted-foreground",
                  state === "current" &&
                    ["border-transparent", stage === "assignment" || stage === "receive" ? statusColors.receive :
                      stage === "review" ? statusColors.pending : statusColors.progress],
                  state === "current" && stage === "supplement" && statusColors.warning,
                  state === "current" && stage === "finish" && statusColors.complete,
                  stage === "stopped" && (task.trang_thai === "TU_CHOI" ? statusColors.danger : statusColors.neutral),
                )}
              >
                <Icon
                  className="size-4"
                  strokeWidth={state === "done" ? 3 : 2}
                />
              </span>
              <span
                className={cn(
                  "max-w-full text-balance text-xs leading-snug [overflow-wrap:anywhere] @lg:text-sm",
                  state === "next" && "text-muted-foreground",
                  state === "current" && "font-semibold",
                )}
              >
                <span className="sr-only">
                  {state === "next"
                    ? "Bước sắp tới: "
                    : state === "done"
                      ? "Đã qua: "
                      : "Hiện tại: "}
                </span>
                <span>{label}</span>
              </span>
              {state === "current" && owner && (
                <span className="-mt-1 hidden max-w-full text-xs text-muted-foreground [overflow-wrap:anywhere] @lg:block">
                  <span className="sr-only">{owner.role} · </span>
                  {owner.name ?? "Chưa xác định"}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {owner && (
        <p className="mt-3 flex flex-wrap items-baseline justify-center gap-x-1.5 px-2 text-center text-xs [overflow-wrap:anywhere] @lg:hidden">
          <span className="text-muted-foreground">{owner.role}</span>
          <span className="min-w-0 font-medium">
            {owner.name ?? "Chưa xác định"}
          </span>
        </p>
      )}
    </div>
  );
}
