import { Prisma } from "@prisma/client";
import { isPendingFor, workSelection } from "./contract-access";
import { db } from "./db";
import { contractActions } from "./role-catalog";

type Candidate = { id: number; company_id: number; hop_dong_id: number };
type Options = { now?: Date; companyId?: number; dryRun?: boolean };
type Reminder = Candidate & { accountId: number; kind: "TRUOC_HAN" | "QUA_HAN" };
const batchSize = 50;

// Lấy từng trang hạn có mốc đến lượt, kể cả mốc bị lỡ khi máy chủ tắt.
// Người được giao sau mốc đã nhận hạn trong tin giao việc, không báo bù mốc cũ.
function nextDeadlines(now: Date, afterId: number, companyId?: number) {
  return db.$queryRaw<Candidate[]>`
    SELECT h.id, h.company_id, h.hop_dong_id
    FROM hop_dong.han_xu_ly_hop_dong h
    WHERE h.ket_thuc_luc IS NULL AND h.id > ${afterId}
      ${companyId === undefined ? Prisma.empty : Prisma.sql`AND h.company_id = ${companyId}`}
      AND (h.den_han_luc < ${now} OR (h.nhac_luc <= ${now} AND h.den_han_luc > ${now}))
      AND EXISTS (
        SELECT 1 FROM hop_dong.luot_xu_ly_hop_dong l
        WHERE l.han_xu_ly_id = h.id AND l.company_id = h.company_id
          AND l.ket_thuc_luc IS NULL AND l.trang_thai IN ('CHO_NHOM', 'CHO_XU_LY')
          AND CASE WHEN h.den_han_luc < ${now} THEN l.created_at <= h.den_han_luc ELSE l.created_at < h.nhac_luc END
          AND NOT EXISTS (
            SELECT 1 FROM hop_dong.lan_nhac_hop_dong n
            WHERE n.company_id = h.company_id AND n.han_xu_ly_id = h.id
              AND n.tai_khoan_nhan_id = l.tai_khoan_nhan_id
              AND n.loai_nhac = CASE WHEN h.den_han_luc < ${now} THEN 'QUA_HAN' ELSE 'TRUOC_HAN' END
          )
      )
    ORDER BY h.id LIMIT ${batchSize}
  `;
}

async function processDeadline(tx: Prisma.TransactionClient, row: Candidate, options: Options): Promise<Reminder[]> {
  const { id, company_id, hop_dong_id } = row;
  // Cùng khóa hồ sơ với thao tác duyệt, giao lại và dừng. Bỏ qua hồ sơ đang bận để xét lại ở lần chạy sau.
  const locked = await tx.$queryRaw<{ id: number }[]>`
    SELECT id FROM hop_dong.hop_dong WHERE company_id=${company_id} AND id=${hop_dong_id}
    FOR UPDATE SKIP LOCKED`;
  if (!locked.length) return [];
  const deadline = await tx.han_xu_ly_hop_dong.findFirst({
    where: { ...row, ket_thuc_luc: null },
    select: { den_han_luc: true, nhac_luc: true },
  });
  if (!deadline) return [];

  const now = options.now ?? new Date();
  const { den_han_luc: due, nhac_luc: early } = deadline;
  if (!(now > due || (early && now >= early && now < due))) return [];
  const kind = now > due ? "QUA_HAN" : "TRUOC_HAN";
  const turns = await tx.luot_xu_ly_hop_dong.findMany({
    where: {
      company_id, hop_dong_id, han_xu_ly_id: id,
      ket_thuc_luc: null, trang_thai: { in: ["CHO_NHOM", "CHO_XU_LY"] },
      created_at: kind === "QUA_HAN" ? { lte: due } : { lt: early! },
      tai_khoan_nhan: {
        company_id, cho_phep_dang_nhap: true,
        nhan_su: { company_id, tinh_trang_lam_viec: "ACTIVE" },
        danh_sach_nhac_hop_dong: { none: { company_id, han_xu_ly_id: id, loai_nhac: kind } },
      },
    },
    select: {
      ...workSelection, nhan_su_nhan_id: true,
      tai_khoan_nhan: { select: {
        id: true, employee_id: true,
        danh_sach_vai_tro: {
          where: { vai_tro: { company_id } },
          select: { vai_tro: { select: { danh_sach_quyen: {
            where: { quyen: { phan_he: "CONTRACT" } },
            select: { quyen: { select: { phan_he: true, hanh_dong: true, pham_vi: true } } },
          } } } },
        },
      } },
    },
  });

  // Đối chiếu đúng cặp tài khoản và nhân sự, cùng quy tắc với "Chờ tôi xử lý".
  // Người kiêm nhiều vai trò còn ít nhất một phiếu chỉ nhận một tin.
  const recipients = new Set<number>();
  for (const turn of turns) {
    const account = turn.tai_khoan_nhan;
    if (account.employee_id !== turn.nhan_su_nhan_id) continue;
    const grants = account.danh_sach_vai_tro.flatMap(r => r.vai_tro.danh_sach_quyen.map(p => p.quyen));
    if (isPendingFor({
      userId: account.id, employeeId: account.employee_id, contractActions: contractActions(grants),
    }, turn)) recipients.add(account.id);
  }

  if (!recipients.size || options.dryRun)
    return [...recipients].map(accountId => ({ ...row, accountId, kind }));

  // Chỉ thay tin xử lý của người thật sự được nhắc, giữ tin đối chiếu và trạng thái đọc của người khác.
  const inserted = await tx.lan_nhac_hop_dong.createManyAndReturn({
    data: [...recipients].map(tai_khoan_nhan_id => ({
      company_id, han_xu_ly_id: id, tai_khoan_nhan_id, loai_nhac: kind,
    })),
    skipDuplicates: true,
    select: { tai_khoan_nhan_id: true },
  });
  if (!inserted.length) return [];
  await tx.thong_bao_cong_viec.deleteMany({
    where: {
      company_id, hop_dong_id, bao_cao_doi_chieu_id: null,
      tai_khoan_nhan_id: { in: inserted.map(r => r.tai_khoan_nhan_id) },
    },
  });
  await tx.thong_bao_cong_viec.createMany({
    data: inserted.map(({ tai_khoan_nhan_id }) => ({ company_id, hop_dong_id, tai_khoan_nhan_id, loai: "HOP_DONG" })),
  });
  return inserted.map(r => ({ ...row, accountId: r.tai_khoan_nhan_id, kind }));
}

// Chỉ gọi nội bộ trên máy chủ. Có thể chạy thử theo công ty mà không ghi tin hoặc dấu đã gửi.
export async function runContractReminders(options: Options = {}) {
  const now = options.now ?? new Date();
  const result: Reminder[] = [];
  let afterId = 0;
  let failed = 0;
  for (;;) {
    const batch = await nextDeadlines(now, afterId, options.companyId);
    for (const row of batch) {
      afterId = row.id;
      try {
        const sent = await db.$transaction(tx => processDeadline(tx, row, options));
        result.push(...sent);
      } catch {
        // Một hạn gặp lỗi vẫn cần xét các hạn khác, lần quét tiếp theo sẽ thử lại.
        failed++;
      }
    }
    if (batch.length < batchSize) break;
  }
  if (failed) throw new Error(`Chưa xử lý được ${failed} hạn hợp đồng.`);
  return result;
}

export function startContractReminders() {
  // Nạp lại mã trong môi trường phát triển không nhân đôi bộ hẹn giờ.
  const runtime = globalThis as typeof globalThis & { contractReminderTimer?: NodeJS.Timeout };
  if (runtime.contractReminderTimer) return;
  let running = false;
  async function tick() {
    if (running) return;
    running = true;
    try {
      await runContractReminders();
    } catch {
      // Không ghi lỗi Prisma thô vì có thể chứa dữ liệu hồ sơ hoặc thông tin kết nối.
      console.error("Chưa hoàn tất nhắc hạn hợp đồng. Máy chủ sẽ thử lại ở lần quét tiếp theo.");
    } finally {
      running = false;
    }
  }
  runtime.contractReminderTimer = setInterval(tick, 60_000);
  runtime.contractReminderTimer.unref();
  void tick();
}
