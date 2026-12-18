export const TASK_ACTIONS = [
  "VIEW",
  "CREATE",
  "EXECUTE",
  "ACCEPT",
  "MANAGE",
] as const;
export type TaskAction = (typeof TASK_ACTIONS)[number];

export const TASK_LABELS: Record<TaskAction, string> = {
  VIEW: "Xem công việc liên quan",
  CREATE: "Tạo phiếu giao việc",
  EXECUTE: "Nhận và thực hiện",
  ACCEPT: "Nghiệm thu việc được chỉ định",
  MANAGE: "Điều phối phòng phụ trách",
};

// Chỉ nhận quyền Công việc đúng phạm vi. Quyền ở phân hệ khác có thể trùng tên thao tác.
export function taskActions(
  grants: { phan_he: string; hanh_dong: string; pham_vi: string }[],
): TaskAction[] {
  return TASK_ACTIONS.filter((a) =>
    grants.some(
      (g) =>
        g.phan_he === "SUPPORT_TASK" &&
        g.hanh_dong === a &&
        g.pham_vi === "ALL",
    ),
  );
}

// Tài khoản phải có quyền xem trước khi dùng bất kỳ thao tác nào của Công việc.
export function canTask(
  actions: readonly TaskAction[] | undefined,
  action: TaskAction = "VIEW",
) {
  return Boolean(
    actions?.includes("VIEW") &&
    (action === "VIEW" || actions.includes(action)),
  );
}
