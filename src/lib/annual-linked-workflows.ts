import { AnnualError, annualAccessMap, canReadReviewedPlan, visiblePlanScope, type AnnualActor, type AnnualTx } from "./annual-plan-access";
import { workflowActions, canWorkflow } from "./role-catalog";
import { workflowRecordScope } from "./workflow-access";
import { REQUESTED_MONTH_KEY, requestedWorkflowMonth } from "./workflow-period";

export type AnnualWorkflowRow = {
  id: number;
  code: string;
  title: string;
  department: string;
  status: string;
  period: string | null;
  sentAt: string;
};
export type AnnualWorkflowPage = { rows: AnnualWorkflowRow[]; nextBefore: number | null };
const pageSize = 15;
const batchSize = 48;

export async function readAnnualLinkedWorkflows(tx: AnnualTx, a: AnnualActor, planId: number, itemId: number, before?: number): Promise<AnnualWorkflowPage> {
  const item = await tx.muc_ke_hoach.findFirst({
    where: {
      id: itemId, ke_hoach_id: planId, company_id: a.session.companyId, deleted_at: null,
      ke_hoach: { ...visiblePlanScope(a), trang_thai: "CO_HIEU_LUC" },
    },
    select: {
      id: true, parent_id: true, nguoi_thuc_hien_id: true, mau_quy_trinh: { select: { ma: true } },
      ke_hoach: { select: { nam: true, department_id: true, trang_thai: true, nguoi_duyet_id: true } },
    },
  });
  if (!item?.mau_quy_trinh || annualAccessMap(a, item.ke_hoach.department_id, [item],
    canReadReviewedPlan(a, item.ke_hoach)).get(itemId) !== "full")
    throw new AnnualError("Hạng mục chưa có hiệu lực hoặc nằm ngoài phạm vi xem.");
  const actions = workflowActions(a.account.grants);
  if (!canWorkflow(actions, "VIEW")) throw new AnnualError("Tài khoản chưa có quyền xem hồ sơ quy trình.");
  const scope = workflowRecordScope({ ...a.session, employeeId: a.account.employeeId, workflowActions: actions });
  const year = item.ke_hoach.nam;
  const start = new Date(`${year}-01-01T00:00:00+07:00`);
  const end = new Date(`${year + 1}-01-01T00:00:00+07:00`);
  const rows: AnnualWorkflowRow[] = [];
  let cursor = before;
  while (rows.length <= pageSize) {
    const batch = await tx.ho_so_quy_trinh.findMany({
      where: {
        AND: [scope, { OR: [
          { thoi_diem_gui: { gte: start, lt: end } },
          { du_lieu_khoi_tao: { path: [REQUESTED_MONTH_KEY], string_starts_with: `${year}-` } },
          { du_lieu_khoi_tao: { path: [REQUESTED_MONTH_KEY], string_ends_with: `/${year}` } },
        ] }],
        mau: { ma: item.mau_quy_trinh.ma }, trang_thai: { not: "DRAFT" }, thoi_diem_gui: { not: null },
        ...(cursor ? { id: { lt: cursor } } : {}),
      },
      orderBy: { id: "desc" }, take: batchSize,
      select: {
        id: true, ma: true, tieu_de: true, trang_thai: true, thoi_diem_gui: true, du_lieu_khoi_tao: true,
        phong_nguoi_gui: { select: { ten_phong_ban: true } },
      },
    });
    for (const record of batch) {
      const sent = record.thoi_diem_gui;
      if (!sent) continue;
      const period = requestedWorkflowMonth(record.du_lieu_khoi_tao);
      if (period ? !period.startsWith(`${year}-`) : sent < start || sent >= end) continue;
      rows.push({ id: record.id, code: record.ma, title: record.tieu_de, status: record.trang_thai,
        department: record.phong_nguoi_gui.ten_phong_ban, period, sentAt: sent.toISOString() });
      if (rows.length > pageSize) break;
    }
    if (batch.length < batchSize) break;
    cursor = batch[batch.length - 1].id;
  }
  return { rows: rows.slice(0, pageSize), nextBefore: rows.length > pageSize ? rows[pageSize - 1].id : null };
}
