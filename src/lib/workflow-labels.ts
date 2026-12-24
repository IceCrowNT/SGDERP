import type { DiagramNode } from "./workflow-diagram";

export const WORKFLOW_ASSIGNMENT_LABELS = {
  REQUESTER: "Người tạo đơn",
  REQUESTER_DEPARTMENT_HEAD: "Quản lý người tạo đơn",
  SPECIFIC_EMPLOYEE: "Nhân sự cụ thể",
  PREVIOUS_ACTOR: "Do bước trước chỉ định",
} satisfies Record<DiagramNode["assignment"], string>;

export const WORKFLOW_STATUS: Record<string, string> = {
  DRAFT: "Nháp",
  PUBLISHED: "Đang phát hành",
  RETIRED: "Ngừng dùng",
  IN_PROGRESS: "Đang xử lý",
  COMPLETED: "Hoàn tất",
  REJECTED: "Từ chối",
  CANCELLED: "Đã hủy",
  WAITING: "Chưa đến lượt",
  PENDING: "Chờ xử lý",
  BLOCKED: "Tạm dừng",
  APPROVED: "Đã duyệt",
};
export const WORKFLOW_EVENTS: Record<string, string> = {
  DRAFT_CREATED: "Tạo hồ sơ nháp",
  DRAFT_UPDATED: "Cập nhật nháp",
  SUBMITTED: "Gửi hồ sơ",
  STEP_ASSIGNED: "Giao bước xử lý",
  APPROVED: "Duyệt",
  REJECTED: "Từ chối",
  TASK_COMPLETED: "Hoàn tất công việc",
  REASSIGNED: "Chuyển giao",
  BLOCKED: "Tạm dừng bước",
  CANCELLED: "Hủy hồ sơ",
  MATERIALS_UPDATED: "Cập nhật vật tư sử dụng",
  MATERIALS_POSTED: "Ghi nhận tiêu hao",
  PARALLEL_STARTED: "Mở các nhánh song song",
  PARALLEL_ARRIVED: "Nhánh đã xong, chờ các nhánh còn lại",
  PARALLEL_JOINED: "Đủ các nhánh, chuyển bước tiếp theo",
  FINISHED: "Hoàn tất quy trình",
};
