import { z } from "zod";
import { hasPermission, type SessionUser } from "./auth";
import { canWorkflow } from "./role-catalog";
import type { AiJob } from "./validations/ai-governance";

const id = z.number().int().positive().max(2147483647);
const page = z.number().int().positive().max(100000).default(1);
const search = z.string().trim().max(120).default("");
const status = z.enum(["ALL", "ACTIVE", "LEFT", "UNKNOWN"]);
export const HrReadPage = z.object({ page }).strict();
export const HrLookup = HrReadPage.extend({ search });
export const HrEmployeeSearch = HrLookup.extend({
  departmentId: id.nullable().optional(), includeChildren: z.boolean().default(true), status: status.default("ALL"),
});
export const HrDepartmentSearch = HrLookup.extend({ parentId: id.nullable().optional() });
export const HrReadRecord = HrReadPage.extend({ id });
export const HrAssigneeCheck = z.object({ id, kind: z.enum(["APPROVAL", "TASK"]) }).strict();

const idParam = { type: "integer", minimum: 1 };
const nullableId = { type: ["integer", "null"], minimum: 1 };
const paging = { page: { type: "integer", minimum: 1, maximum: 100000 } };
const lookup = { ...paging, search: { type: "string", maxLength: 120 } };
function tool(name: string, description: string, properties: Record<string, unknown>, required: string[] = []) {
  return { type: "function", name, description, strict: false, parameters: { type: "object", properties, required, additionalProperties: false } };
}

export const AI_HR_READ_TOOLS = [
  tool("get_hr_overview", "Thống kê hồ sơ nhân sự theo tình trạng làm việc và số đang làm ở từng nhánh phòng ban cấp cao nhất. KPI là bản mẫu, không có dữ liệu KPI thực tế.", paging),
  tool("search_hr_employees", "Tra hồ sơ Nhân sự theo tên có/không dấu, mã, chức vụ, phòng. departmentId=null tìm người chưa gắn phòng, includeChildren mặc định có. Dùng khi cần xác định nhân sự kể cả người chưa có tài khoản. Danh tính được hiển thị tại ERP theo thứ tự kết quả.", {
    ...lookup, departmentId: nullableId, includeChildren: { type: "boolean" }, status: { type: "string", enum: status.options },
  }),
  tool("get_hr_employee", "Đọc hồ sơ Nhân sự: chức vụ, tình trạng, phòng công tác và phụ trách, vị trí, quản lý trực tiếp, ngày vào làm, số tài khoản. Mở hồ sơ ngay trong chat để xem thông tin liên hệ/cá nhân, gồm giới tính; dữ liệu này chỉ hiển thị trong ERP. Khi có nhiều phòng phụ trách, dùng page. Không suy quyền quy trình từ chức vụ.", { ...paging, id: idParam }, ["id"]),
  tool("search_hr_departments", "Tìm mã/tên phòng, đơn vị, bộ phận và cơ cấu. parentId=null cho đơn vị gốc, parentId là ID phòng để tìm đơn vị con trực tiếp. Trả người phụ trách và số nhân sự trực thuộc.", { ...lookup, parentId: nullableId }),
  tool("get_hr_department", "Đọc hồ sơ phòng ban, người phụ trách được chỉ định và danh sách nhân sự trực thuộc phân trang. Để tìm tất cả nhân sự cả nhánh, dùng search_hr_employees với departmentId.", { ...paging, id: idParam }, ["id"]),
  tool("lookup_hr_work_locations", "Tìm vị trí làm việc còn sử dụng có thể gán cho nhân sự, theo tên, đường dẫn hoặc mã của phòng/khu vực/chỗ ngồi.", lookup),
  tool("lookup_hr_account_roles", "Tìm vai trò có thể cấp khi người dùng yêu cầu tạo tài khoản kèm hồ sơ. Không suy vai trò từ chức vụ. Để dùng vai trò mặc định không cần chọn ID.", lookup),
  tool("check_hr_workflow_assignee", "Kiểm tra vì sao một nhân sự cụ thể có hoặc chưa đủ điều kiện nhận một loại bước quy trình (TASK thực hiện, APPROVAL duyệt). Chỉ chẩn đoán khả năng được chỉ định chung, không thay việc kiểm tra theo từng hồ sơ.", { id: idParam, kind: { type: "string", enum: ["APPROVAL", "TASK"] } }, ["id", "kind"]),
];

const names = new Set(AI_HR_READ_TOOLS.map(tool => tool.name));
export function canUseHrReadTool(session: SessionUser, _job: AiJob, name: string): boolean {
  if (!names.has(name) || !hasPermission(session, "HR")) return false;
  if (name === "lookup_hr_account_roles") return hasPermission(session, "HR", "MANAGE") && hasPermission(session, "ACCOUNTS", "MANAGE");
  if (name === "lookup_hr_work_locations") return hasPermission(session, "HR", "MANAGE");
  if (name === "check_hr_workflow_assignee") return canWorkflow(session.workflowActions, "MANAGE");
  return true;
}
