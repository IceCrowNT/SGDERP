import type { Prisma } from "@prisma/client";
import type { Round } from "./contract-turns";
import {
  contractDueAt, contractReminderAt, deadlineDaysSchema, deadlineKey, defaultDeadlineDays, usesFullSaturday,
  type DeadlineSettings,
} from "./contract-deadlines";

type Tx = Prisma.TransactionClient;

export async function readDeadlineSettings(tx: Tx, companyId: number): Promise<DeadlineSettings> {
  const row = await tx.cau_hinh_han_hop_dong.findFirst({
    where: { company_id: companyId }, orderBy: { id: "desc" },
    select: { id: true, so_ngay_tung_buoc: true },
  });
  return row
    ? { version: row.id, days: deadlineDaysSchema.parse(row.so_ngay_tung_buoc) }
    : { version: null, days: defaultDeadlineDays };
}

async function inProjectBoard(tx: Tx, company_id: number, id: number | null) {
  const units = await tx.phong_ban.findMany({
    where: { company_id }, select: { id: true, parent_id: true, ma_phong_ban: true },
  });
  const tree = new Map(units.map(unit => [unit.id, unit]));
  while (id !== null) {
    const unit = tree.get(id);
    if (!unit) break;
    if (unit.ma_phong_ban === "QLDA_NDV") return true;
    tree.delete(id);
    id = unit.parent_id;
  }
  return false;
}

export async function deadlineStart(tx: Tx, companyId: number) {
  const settings = await readDeadlineSettings(tx, companyId);
  return { settings, start: new Date() };
}

// Chuyển người trong cùng bước giữ cả trường hợp lượt cũ chưa có hạn.
export type DeadlineSource = { reuse: number | null } | Awaited<ReturnType<typeof deadlineStart>>;

export async function openDeadline(
  tx: Tx, round: Round, step: string, role: string, employeeId: number,
  source?: DeadlineSource,
) {
  if (source && "reuse" in source) return source.reuse;
  const key = deadlineKey(step, role);
  if (!key) return null;
  const { company_id } = round;
  let board = false;
  if (key === "CHO_TRUONG_BO_PHAN" || key === "CHO_TRUONG_PHONG") {
    const person = await tx.nhan_su.findFirstOrThrow({
      where: { company_id, id: employeeId }, select: { department_id: true },
    });
    board = await inProjectBoard(tx, company_id, person.department_id);
  } else if (key === "DUYET_DONG_THOI") {
    const contract = await tx.hop_dong.findFirstOrThrow({
      where: { company_id, id: round.hop_dong_id }, select: { department_id: true },
    });
    board = await inProjectBoard(tx, company_id, contract.department_id);
  }
  const fullSaturday = usesFullSaturday(key, board);
  const { start, settings } = source ?? await deadlineStart(tx, company_id);
  const days = settings.days[key];
  const deadline = await tx.han_xu_ly_hop_dong.create({
    data: {
      ...round, buoc: step, nhanh: key === "DUYET_DONG_THOI" ? "CHUNG" : role,
      cau_hinh_han_id: settings.version, so_ngay: days, thu_bay_ca_ngay: fullSaturday,
      bat_dau_luc: start, den_han_luc: contractDueAt(start, days, fullSaturday),
      nhac_luc: contractReminderAt(start, days, fullSaturday),
    },
    select: { id: true },
  });
  return deadline.id;
}
