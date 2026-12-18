import type { Prisma } from "@prisma/client";
import type { SessionUser } from "./auth";
import { todayVietnam } from "./shared/date";
import { annualNoticeScope } from "./annual-plan-access";
import { taskActor } from "./support-task-access";
import { canTask } from "./support-task-permissions";
import { flowSelect, flowSteps, inboxScopes, taskSelect, ticketStep } from "./dashboard-inbox";
import { paymentSopScope, pendingPaymentReview } from "./payment-request-access";
import { db } from "./db";
import { deskSources, type DeskFilters, type DeskGroup, type DeskSource } from "./ai-desk";

export function deskDeadline(period: DeskFilters["period"], timestamp: boolean, now = new Date()) {
  if (period === "all") return undefined;
  const midnight = new Date(todayVietnam(now) + "T00:00:00Z");
  const day = 86_400_000;
  const offset = timestamp ? 7 * 3_600_000 : 0;
  const start = +midnight - offset;
  if (period === "overdue") return { lt: new Date(start) };
  const monday = start - ((midnight.getUTCDay() + 6) % 7) * day;
  return period === "today"
    ? { gte: new Date(start), lt: new Date(start + day) }
    : { gte: new Date(monday), lt: new Date(monday + 7 * day) };
}

async function groupPage(
  tx: Prisma.TransactionClient,
  s: SessionUser,
  source: DeskSource,
  filters: DeskFilters,
  now: Date,
): Promise<DeskGroup> {
  const take = 8,
    skip = (filters.page - 1) * take;
  const result = (rows: DeskGroup["rows"], total: number, notice?: string): DeskGroup => ({
    source,
    rows,
    total,
    nextPage: skip + take < total ? filters.page + 1 : null,
    ...(notice && { notice }),
  });
  const date = deskDeadline(filters.period, false, now);
  if (source === "task") {
    if (!s.isActiveEmployee || !canTask(s.taskActions)) return result([], 0);
    const actor = await taskActor(tx, s);
    const scope = inboxScopes(s, actor, now).actionable.tasks!;
    const where = { AND: [scope], han_hoan_thanh: deskDeadline(filters.period, true, now) };
    const total = await tx.cong_viec_ho_tro.count({ where });
    const rows = await tx.cong_viec_ho_tro.findMany({
      where,
      select: taskSelect,
      take,
      skip,
      orderBy: [{ han_hoan_thanh: { sort: "asc", nulls: "last" } }, { id: "desc" }],
    });
    return result(
      rows.map((row) => ({
        id: row.id,
        title: row.tieu_de,
        step: ticketStep(row, actor, "actionable"),
        due: row.han_hoan_thanh ? todayVietnam(row.han_hoan_thanh) : null,
      })),
      total,
    );
  }
  if (source === "workflow") {
    const where = inboxScopes(s, null, now).actionable.flows;
    if (!where) return result([], 0);
    if (date) return result([], 0, "Bước quy trình chưa có trường hạn xử lý.");
    const total = await tx.ho_so_quy_trinh.count({ where });
    const rows = await tx.ho_so_quy_trinh.findMany({
      where,
      select: flowSelect,
      take,
      skip,
      orderBy: [{ updated_at: "desc" }, { id: "desc" }],
    });
    return result(
      rows.map((row) => ({
        id: row.id,
        title: row.ma + " · " + row.tieu_de,
        step: flowSteps(row, s, "actionable").join(" · "),
        due: null,
      })),
      total,
    );
  }
  if (source === "annual") {
    const scope = await annualNoticeScope(tx, s);
    if (!scope) return result([], 0);
    const where = { AND: [scope.actionable], han_hoan_thanh: date };
    const total = await tx.muc_ke_hoach.count({ where });
    const rows = await tx.muc_ke_hoach.findMany({
      where,
      take,
      skip,
      orderBy: [{ han_hoan_thanh: { sort: "asc", nulls: "last" } }, { id: "desc" }],
      select: { id: true, ke_hoach_id: true, tieu_de: true, nguoi_thuc_hien_id: true, han_hoan_thanh: true },
    });
    return result(
      rows.map((row) => ({
        id: row.id,
        planId: row.ke_hoach_id,
        title: row.tieu_de,
        step: row.nguoi_thuc_hien_id === s.employeeId ? "Cập nhật tiến độ" : "Phân công",
        due: row.han_hoan_thanh?.toISOString().slice(0, 10) ?? null,
      })),
      total,
    );
  }
  const where = {
    company_id: s.companyId,
    AND: [paymentSopScope],
    han_thanh_toan: date,
    OR: [pendingPaymentReview(s), { tai_khoan_lap_id: s.userId, trang_thai: "BO_SUNG" }],
  };
  const total = await tx.de_nghi_ke_toan.count({ where });
  const rows = await tx.de_nghi_ke_toan.findMany({
    where,
    take,
    skip,
    orderBy: [{ han_thanh_toan: { sort: "asc", nulls: "last" } }, { id: "desc" }],
    select: { id: true, ma: true, noi_dung: true, trang_thai: true, han_thanh_toan: true },
  });
  return result(
    rows.map((row) => ({
      id: row.id,
      title: row.ma + (row.noi_dung ? " · " + row.noi_dung.slice(0, 160) : ""),
      step: row.trang_thai === "BO_SUNG" ? "Bổ sung đề nghị" : "Duyệt đề nghị",
      due: row.han_thanh_toan?.toISOString().slice(0, 10) ?? null,
    })),
    total,
  );
}

export async function readDeskInbox(s: SessionUser, filters: DeskFilters) {
  const sources = filters.source === "all" ? deskSources : [filters.source];
  const now = new Date();
  // Mỗi nguồn giữ một ảnh chụp nhất quán cho số lượng và dòng, một lỗi không làm mất các nguồn còn lại.
  const results = await Promise.allSettled(
    sources.map((source) =>
      db.$transaction((tx) => groupPage(tx, s, source, filters, now), { isolationLevel: "RepeatableRead" }),
    ),
  );
  return results.map((r, i): DeskGroup =>
    r.status === "fulfilled"
      ? r.value
      : {
          source: sources[i],
          rows: [],
          total: null,
          nextPage: null,
          notice: "Chưa tải được nguồn này. Hãy thử lại riêng nguồn này.",
        },
  );
}
