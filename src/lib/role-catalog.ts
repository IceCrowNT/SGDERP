import { TASK_ACTIONS, type TaskAction } from "@/lib/support-task-permissions";

export type PermissionLevel = "NONE" | "VIEW" | "MANAGE";

// Only functions whose server guards are implemented belong in this matrix.
export const ROLE_MODULES = [
  { code: "HR_LEAVE", label: "Quản lý nghỉ phép", description: "Cập nhật ngày vào làm, ngày nghỉ và xuất báo cáo phép trong công ty", levels: ["NONE", "MANAGE"] },
  { code: "SUPPLIERS", label: "Quản lý nhà cung cấp", description: "Cập nhật thông tin và tài khoản ngân hàng của nhà cung cấp", levels: ["NONE", "MANAGE"] },
  { code: "PAYMENT_CREATE", label: "Tạo ĐNTT", description: "Lập đề nghị thanh toán mới", levels: ["NONE", "MANAGE"] },
  { code: "PAYMENT_ACCOUNTANT", label: "Duyệt ĐNTT · Kế toán", description: "Duyệt hoặc trả bổ sung ở bước Kế toán", levels: ["NONE", "MANAGE"] },
  { code: "PAYMENT_CHIEF", label: "Duyệt ĐNTT · Kế toán trưởng", description: "Duyệt hoặc trả bổ sung ở bước Kế toán trưởng", levels: ["NONE", "MANAGE"] },
  { code: "PAYMENT_CFO", label: "Duyệt ĐNTT · Giám Đốc Tài Chính", description: "Duyệt hoặc trả bổ sung ở bước Giám Đốc Tài Chính", levels: ["NONE", "MANAGE"] },
  { code: "PAYMENT_DIRECTOR", label: "Duyệt ĐNTT · Tổng Giám Đốc", description: "Duyệt hoặc trả bổ sung ở bước Tổng Giám Đốc", levels: ["NONE", "MANAGE"] },
  { code: "PAYMENT_VIEW_ALL", label: "Xem toàn bộ ĐNTT", description: "Xem mọi phiếu đã trình và chứng từ trong công ty", levels: ["NONE", "VIEW"] },
  { code: "ACCOUNTING_SOP", label: "SOP kế toán", description: "Bộ mẫu và danh mục chứng từ của Kế toán", levels: ["NONE", "VIEW", "MANAGE"] },
  { code: "DOCUMENT_COLLAB", label: "Cộng tác tài liệu phòng", description: "Kết hợp quyền Xem tài liệu để đăng và chỉnh sửa trong phòng hiện tại", levels: ["NONE", "MANAGE"] },
  { code: "DOCUMENTS", label: "Tài liệu", description: "Tra cứu thư viện công ty, phòng hiện tại và cá nhân", levels: ["NONE", "VIEW", "MANAGE"] },
  { code: "INVENTORY", label: "Vật tư và phụ kiện", description: "Mặt hàng, tồn kho, cấp phát và thu hồi toàn công ty", levels: ["NONE", "VIEW", "MANAGE"] },
  {
    code: "ASSETS",
    label: "Tài sản",
    description: "Hồ sơ thiết bị, loại tài sản và lịch sử thay đổi",
    levels: ["NONE", "VIEW", "MANAGE"],
  },
  {
    code: "LOCATIONS",
    label: "Vị trí & không gian",
    description: "Danh mục không gian dùng chung, độc lập nhân sự và tài sản",
    levels: ["NONE", "VIEW", "MANAGE"],
  },
  {
    code: "HR",
    label: "Nhân sự và phòng ban",
    description: "Hồ sơ nhân sự, danh bạ và cơ cấu phòng ban",
    levels: ["NONE", "VIEW", "MANAGE"],
  },
  {
    code: "ACCOUNTS",
    label: "Tài khoản đăng nhập",
    description: "Cấp tài khoản, khóa/mở và đặt lại mật khẩu",
    levels: ["NONE", "MANAGE"],
  },
  {
    code: "ROLES",
    label: "Vai trò và phân quyền",
    description: "Quản lý cho phép cấp mọi quyền trong công ty",
    levels: ["NONE", "VIEW", "MANAGE"],
  },
  {
    code: "AUDIT",
    label: "Nhật ký hoạt động",
    description: "Xem lịch sử thao tác trong công ty",
    levels: ["NONE", "VIEW"],
  },
] as const;
export const LEVEL_LABELS: Record<PermissionLevel, string> = {
  NONE: "Không truy cập",
  VIEW: "Xem",
  MANAGE: "Quản lý",
};
export type PermissionGrant = {
  phan_he: string;
  hanh_dong: string;
  pham_vi: string;
};
export const CONTRACT_ACTIONS = [
  "CREATE", "READ_ALL", "MANAGE", "KHDT_APPROVE", "BQLDA_APPROVE", "LEGAL_REVIEW", "LEGAL_ASSIGN",
  "CHIEF_APPROVE", "ACCOUNTING_APPROVE", "UPLOAD_SCAN", "ARCHIVE", "MANAGE_DEADLINES",
] as const;
export type ContractAction = (typeof CONTRACT_ACTIONS)[number];
export const CONTRACT_LABELS: Record<ContractAction, string> = {
  CREATE: "Lập hợp đồng",
  READ_ALL: "Đọc toàn bộ hợp đồng",
  MANAGE: "Quản lý hợp đồng",
  KHDT_APPROVE: "Duyệt nội bộ cấp 1 · Trưởng phòng KHĐT",
  BQLDA_APPROVE: "Duyệt nội bộ cấp 2 · Ban QLDA",
  LEGAL_REVIEW: "Thẩm định pháp chế",
  LEGAL_ASSIGN: "Giao việc thẩm định",
  CHIEF_APPROVE: "Duyệt hợp đồng · Kế toán trưởng",
  ACCOUNTING_APPROVE: "Duyệt hợp đồng · Trưởng phòng Kế toán",
  UPLOAD_SCAN: "Nhập bản quét hợp đồng",
  ARCHIVE: "Quản lý lưu trữ hợp đồng",
  MANAGE_DEADLINES: "Cài đặt hạn xử lý hợp đồng",
};

type ContractSession = { contractActions?: readonly ContractAction[]; mustChangePassword?: boolean };
export function canManageDeadlines(user?: ContractSession | null) {
  return Boolean(user && !user.mustChangePassword && user.contractActions?.includes("MANAGE_DEADLINES"));
}

export function hasContractBusinessGrant(user?: ContractSession | null) {
  return Boolean(user?.contractActions?.some(action => action !== "MANAGE_DEADLINES"));
}

// Mỗi ô cấp một quyền riêng. Đọc toàn bộ không cho duyệt thay người được giao.
export function contractActions(grants: PermissionGrant[]): ContractAction[] {
  return CONTRACT_ACTIONS.filter(action => grants.some(grant =>
    grant.phan_he === "CONTRACT" && grant.pham_vi === "ALL" && grant.hanh_dong === action,
  ));
}
export const ANNUAL_PLAN_ACTIONS = ["VIEW", "UPDATE", "MANAGE", "VIEW_ALL", "APPROVE"] as const;
export type AnnualPlanAction = (typeof ANNUAL_PLAN_ACTIONS)[number];
export const ANNUAL_PLAN_LABELS: Record<AnnualPlanAction, string> = {
  VIEW: "Xem việc kế hoạch được giao",
  UPDATE: "Chia việc và cập nhật kết quả",
  MANAGE: "Quản lý kế hoạch phòng phụ trách",
  VIEW_ALL: "Xem kế hoạch có hiệu lực của toàn công ty",
  APPROVE: "Duyệt hoặc trả lại kế hoạch phòng",
};
export function annualPlanActions(grants: PermissionGrant[]): AnnualPlanAction[] {
  return ANNUAL_PLAN_ACTIONS.filter(action => grants.some(grant =>
    grant.phan_he === "ANNUAL_PLAN" && grant.pham_vi === "ALL" && grant.hanh_dong === action,
  ));
}
export function canAnnualPlan(actions: readonly AnnualPlanAction[] | undefined, action: AnnualPlanAction = "VIEW") {
  return Boolean(actions?.includes("VIEW") && actions.includes(action));
}
// Only implemented AI actions belong in the editable catalog.
export const AI_ACTIONS = ["MANAGE_CONNECTIONS", "MANAGE_LIMITS", "VIEW_USAGE"] as const;
export type AiAction = (typeof AI_ACTIONS)[number];
export const AI_LABELS: Record<AiAction, string> = {
  MANAGE_CONNECTIONS: "Quản lý kết nối & model AI",
  MANAGE_LIMITS: "Quản lý hạn mức AI",
  VIEW_USAGE: "Xem mức sử dụng AI trong công ty",
};
export function aiActions(grants: PermissionGrant[]): AiAction[] {
  return AI_ACTIONS.filter(action => grants.some(p => p.phan_he === "AI" && p.hanh_dong === action && p.pham_vi === "ALL"));
}
export function canManageAiConnections(session: { aiActions?: AiAction[]; mustChangePassword?: boolean } | null | undefined) {
  return Boolean(session && !session.mustChangePassword && session.aiActions?.includes("MANAGE_CONNECTIONS"));
}
export function canAi(session: { aiActions?: AiAction[]; mustChangePassword?: boolean } | null | undefined, action: AiAction) {
  return Boolean(session && !session.mustChangePassword && session.aiActions?.includes(action));
}
export function canAdministerAi(session: { aiActions?: AiAction[]; mustChangePassword?: boolean } | null | undefined) {
  return (["MANAGE_CONNECTIONS", "MANAGE_LIMITS", "VIEW_USAGE"] as const).some(action => canAi(session, action));
}
export function permissionLevels(grants: PermissionGrant[]) {
  const result: Record<string, PermissionLevel> = {};
  for (const p of grants) {
    // Scoped grants must never silently become company-wide access.
    if (p.pham_vi !== "ALL" || p.phan_he === "ANNUAL_PLAN" || p.phan_he === "CONTRACT") continue;
    if (p.hanh_dong === "MANAGE") result[p.phan_he] = "MANAGE";
    else if (p.hanh_dong === "VIEW" && result[p.phan_he] !== "MANAGE")
      result[p.phan_he] = "VIEW";
  }
  return result;
}
export const WORKFLOW_ACTIONS = [
  "VIEW",
  "CREATE",
  "APPROVE",
  "EXECUTE",
  "MANAGE",
] as const;
export type WorkflowAction = (typeof WORKFLOW_ACTIONS)[number];
export const WORKFLOW_LABELS: Record<WorkflowAction, string> = {
  VIEW: "Xem hồ sơ liên quan",
  CREATE: "Tạo và gửi hồ sơ",
  APPROVE: "Duyệt bước được giao",
  EXECUTE: "Thực hiện bước được giao",
  MANAGE: "Quản lý mẫu và điều phối",
};
export function workflowActions(grants: PermissionGrant[]): WorkflowAction[] {
  return WORKFLOW_ACTIONS.filter((a) =>
    grants.some(
      (p) =>
        p.phan_he === "WORKFLOW" && p.pham_vi === "ALL" && p.hanh_dong === a,
    ),
  );
}
export function canWorkflow(
  actions: readonly WorkflowAction[] | undefined,
  action: WorkflowAction = "VIEW",
) {
  if (!actions) return false;
  const view = actions.includes("VIEW") || actions.includes("MANAGE");
  return view && (action === "VIEW" || actions.includes(action));
}
export function isEditableGrant(p: PermissionGrant) {
  return (
    p.pham_vi === "ALL" &&
    ((p.phan_he === "CONTRACT" && CONTRACT_ACTIONS.includes(p.hanh_dong as ContractAction)) ||
      (p.phan_he === "ANNUAL_PLAN" && ANNUAL_PLAN_ACTIONS.includes(p.hanh_dong as AnnualPlanAction)) ||
      (p.phan_he === "SUPPORT_TASK" && TASK_ACTIONS.includes(p.hanh_dong as TaskAction)) ||
      (p.phan_he === "AI" && AI_ACTIONS.includes(p.hanh_dong as AiAction)) ||
      (p.phan_he === "WORKFLOW" &&
      WORKFLOW_ACTIONS.includes(p.hanh_dong as WorkflowAction)) ||
      ROLE_MODULES.some(
        (m) =>
          m.code === p.phan_he &&
          (m.levels as readonly string[]).includes(p.hanh_dong),
      ))
  );
}
