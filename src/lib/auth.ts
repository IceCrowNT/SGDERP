import { sessionRenewalDelay, SESSION_MAX_AGE, verifySessionToken } from "@/lib/session-token";
export { createSessionToken, verifySessionToken } from "@/lib/session-token";
import { cookies } from "next/headers";

export type PermissionLevel = "NONE" | "VIEW" | "MANAGE";

export interface SessionUser {
  contractActions?: import("@/lib/role-catalog").ContractAction[];
  hasContractRecords?: boolean;
  annualPlanActions?: import("@/lib/role-catalog").AnnualPlanAction[];
  taskActions?: import("@/lib/support-task").TaskAction[];
  aiActions?: import("@/lib/role-catalog").AiAction[];
  workflowActions?: import("@/lib/role-catalog").WorkflowAction[];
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

const COOKIE_NAME = "sdg_session";
/** Read the signed cookie and resolve its current account and rights from the database. */
export async function getAccountBrowserSession() {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return null;
  const claims = await verifySessionToken(token);
  if (!claims) return null;
  const { readAccountSession } = await import("@/lib/account-session");
  const user = await readAccountSession(claims.userId);
  if (!user || user.companyId !== claims.companyId || user.sessionVersion !== (claims.sessionVersion ?? 0))
    return null;
  return { user, renewIn: sessionRenewalDelay(claims) };
}

export async function getSession(options?: {
  allowPasswordChange?: boolean;
}): Promise<SessionUser | null> {
  try {
    const session = await getAccountBrowserSession();
    if (!session || (session.user.mustChangePassword && !options?.allowPasswordChange)) return null;
    return session.user;
  } catch {
    return null;
  }
}

/**
 * Gán cookie Session an toàn cho Client
 */
export async function setSessionCookie(token: string) {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
}

/**
 * Xóa cookie Session khi Đăng xuất
 */
export async function deleteSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}

/**
 * Helper kiểm tra cấp độ quyền trực tiếp từ Session (0ms, không query DB)
 */
export function hasPermission(
  session: SessionUser | null | undefined,
  module: string,
  level: "VIEW" | "MANAGE" = "VIEW",
): boolean {
  if (!session?.permissions) return false;
  const userLevel = session.permissions[module];
  if (!userLevel || userLevel === "NONE") return false;
  if (level === "VIEW") return userLevel === "VIEW" || userLevel === "MANAGE";
  if (level === "MANAGE") return userLevel === "MANAGE";
  return false;
}
