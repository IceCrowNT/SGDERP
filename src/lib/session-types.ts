import type { AiAction, AnnualPlanAction, ContractAction, PermissionLevel, WorkflowAction } from "@/lib/role-catalog";
import type { TaskAction } from "@/lib/support-task-permissions";

// Phiên dùng dữ liệu tài khoản và quyền hiện hành. Mã xác thực chỉ mang các trường nhận diện cần thiết.
export interface SessionUser {
  contractActions?: ContractAction[];
  hasContractRecords?: boolean;
  annualPlanActions?: AnnualPlanAction[];
  taskActions?: TaskAction[];
  aiActions?: AiAction[];
  workflowActions?: WorkflowAction[];
  mustChangePassword?: boolean;
  userId: number;
  employeeId?: number | null;
  isActiveEmployee?: boolean;
  sessionVersion?: number;
  username: string;
  fullName: string;
  employeeCode: string;
  position?: string | null;
  avatarUrl?: string | null;
  companyId: number;
  departmentId?: number | null;
  departmentName?: string | null;
  roleCodes: string[];
  permissions: Record<string, PermissionLevel>;
}
