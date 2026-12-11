import { z } from "zod";
import { annualPlanSuggestions } from "./annual-plan-ai";
import type { SessionUser } from "./auth";
import type { AiJob } from "./validations/ai-governance";

export const deskSources = ["task", "workflow", "annual", "payment"] as const;
export const sourceLabels = {
  task: "Công việc",
  workflow: "Quy trình",
  annual: "Việc kế hoạch",
  payment: "Đề nghị thanh toán",
};
export const deskId = z.number().int().min(1).max(2147483647);
export const deskSuggestionCard = annualPlanSuggestions.extend({
  type: z.literal("suggestions"),
  planId: deskId,
  planVersion: deskId,
});
export const deskPage = z.number().int().min(1).max(10000).default(1);
export const deskFilters = z
  .object({
    source: z.enum(["all", ...deskSources]).default("all"),
    period: z.enum(["all", "today", "this_week", "overdue"]).default("all"),
    page: deskPage,
  })
  .strict();
export type DeskFilters = z.infer<typeof deskFilters>;
export type DeskSource = (typeof deskSources)[number];
export const deskRow = z.object({
  id: deskId,
  planId: deskId.optional(),
  title: z.string(),
  step: z.string(),
  due: z.string().nullable(),
});
export const deskGroup = z.object({
  source: z.enum(deskSources),
  rows: z.array(deskRow),
  total: z.number().int().nullable(),
  nextPage: z.number().int().nullable(),
  notice: z.string().optional(),
});
export type DeskGroup = z.infer<typeof deskGroup>;
export function deskLink(source: DeskSource, row: z.infer<typeof deskRow>) {
  if (source === "annual") return "/plans/" + row.planId + "?item=" + row.id;
  const base = { task: "/tasks/", workflow: "/workflows/", payment: "/accounting/requests/" };
  return base[source] + row.id;
}
export const commandTitles = {
  createPlan: "Lập kế hoạch năm",
  editPlan: "Đổi tên kế hoạch",
  submitPlan: "Trình kế hoạch",
  approvePlan: "Duyệt kế hoạch",
  returnPlan: "Trả lại kế hoạch",
  createItem: "Thêm hạng mục",
  editItem: "Sửa hạng mục",
  assign: "Phân công",
  allocate: "Phân bổ điểm",
  progress: "Cập nhật tiến độ",
} as const;
const number = { type: "integer", minimum: 1 };
const string = { type: "string" };
const planId = number;
const props = { planId, page: number };
function tool(name: string, description: string, properties: Record<string, unknown>, required: string[] = []) {
  return {
    type: "function",
    name,
    description,
    strict: false,
    parameters: { type: "object", properties, required, additionalProperties: false },
  };
}
export const tools = [
  tool(
    "list_my_work",
    "Tổng hợp việc cá nhân đang chờ xử lý theo nguồn. Lọc hạn theo lịch Việt Nam. Mỗi nguồn có phân trang và trạng thái riêng. Chỉ kết luận số lượng từ nguồn đã đọc được.",
    {
      source: { type: "string", enum: ["all", ...deskSources] },
      period: { type: "string", enum: ["all", "today", "this_week", "overdue"] },
      page: number,
    },
  ),
  tool(
    "search_annual_plans",
    "Tìm kế hoạch năm được xem và các phòng được phép lập kế hoạch. Mặc định năm hiện tại.",
    { year: number, page: number },
  ),
  tool(
    "get_annual_plan",
    "Đọc kế hoạch và phiên bản. section=items để tra hạng mục, section=people để tìm người đủ điều kiện giao việc trong phòng. Lọc theo search hoặc itemId, có phân trang.",
    {
      ...props,
      search: string,
      section: { type: "string", enum: ["items", "people"] },
      itemId: number,
    },
    ["planId"],
  ),
  tool("get_annual_item_history", "Đọc lịch sử thay đổi một đầu việc kế hoạch.", { ...props, itemId: number }, [
    "planId",
    "itemId",
  ]),
  tool(
    "prepare_annual_suggestions",
    "Gợi ý hạng mục và việc con cho mục tiêu trong kế hoạch nháp. Người dùng chọn, sửa và phân điểm trước khi thêm.",
    { planId, goal: string },
    ["planId", "goal"],
  ),
  tool(
    "prepare_annual_plan_action",
    "Lập đề xuất, cần người dùng xác nhận. Đọc kế hoạch/hạng mục để lấy ID và phiên bản. createPlan cần departmentId,year,title; createItem cần planVersion,title,itemKind,parentId (null nếu cấp đầu); editItem cần version,title và trường cần đổi; assign cần version,assigneeId; progress cần version,status (HOAN_THANH cần outcome); allocate cần planVersion,mode (manual cần allocations); editPlan/submitPlan/approvePlan/returnPlan cần planVersion (trả lại cần reason). HOAN_THANH ghi kết quả tiến độ. Quyết định nghiệm thu hạng mục của Tổng giám đốc (KH10) chưa có công cụ.",
    {
      kind: { type: "string", enum: Object.keys(commandTitles) },
      planId,
      itemId: number,
      departmentId: number,
      year: number,
      title: string,
      version: number,
      planVersion: number,
      itemKind: { type: "string", enum: ["NHOM", "CONG_VIEC"] },
      parentId: { type: ["integer", "null"] },
      assigneeId: { type: ["integer", "null"] },
      points: { type: ["number", "null"] },
      due: { type: ["string", "null"], description: "Ngày YYYY-MM-DD" },
      description: string,
      target: string,
      solution: string,
      conditions: string,
      schedule: string,
      status: { type: "string", enum: ["CHUA_THUC_HIEN", "DANG_THUC_HIEN", "HOAN_THANH"] },
      outcome: string,
      blocker: string,
      reason: string,
      mode: { type: "string", enum: ["equal", "manual", "parent"] },
      allocations: {
        type: "array",
        items: {
          type: "object",
          properties: { itemId: number, points: { type: ["number", "null"] } },
          required: ["itemId", "points"],
          additionalProperties: false,
        },
      },
    },
    ["kind"],
  ),
];
export function canUse(session: SessionUser, job: AiJob, name: string) {
  if (!tools.some((tool) => tool.name === name)) return false;
  if (name === "list_my_work") return true;
  const grants = session.annualPlanActions ?? [];
  if (!grants.includes("VIEW")) return false;
  if (name === "prepare_annual_suggestions") return job !== "LOOKUP" && grants.includes("MANAGE");
  if (name === "prepare_annual_plan_action")
    return job !== "LOOKUP" && grants.some((action) => ["MANAGE", "APPROVE", "UPDATE"].includes(action));
  return true;
}
