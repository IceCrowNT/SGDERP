import type { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";

type TaskFixture = {
  companyId: number;
  accounts: Record<string, { id: number; employee_id: number }>;
  requestDept: { id: number };
  supportDept: { id: number };
};

export async function seedOverdueTask(db: PrismaClient, f: TaskFixture, title: string) {
  const oldest = await db.cong_viec_ho_tro.aggregate({
    where: { company_id: f.companyId }, _min: { han_hoan_thanh: true },
  });
  const oneDay = 86_400_000;
  const due = new Date(Math.min(Date.now(), oldest._min.han_hoan_thanh?.getTime() ?? Date.now()) - oneDay);
  const started = new Date(due.getTime() - oneDay);
  const sender = f.accounts.requester;
  return db.$transaction(async (tx) => {
    const task = await tx.cong_viec_ho_tro.create({
      data: {
        company_id: f.companyId, request_id: randomUUID(), request_hash: "overdue-fixture",
        tieu_de: title, noi_dung: "Kiểm tra máy in tại quầy lễ tân.", hang_muc: "KHAC",
        nguoi_yeu_cau_id: sender.employee_id, tai_khoan_tao_id: sender.id,
        phong_nguoi_yeu_cau_id: f.requestDept.id, phong_ho_tro_id: f.supportDept.id,
        loai_dich_nhan: "CA_NHAN", nguoi_duoc_yeu_cau_id: f.accounts.worker.employee_id,
        che_do_nghiem_thu: "NGUOI_YEU_CAU", nghiem_thu_bat_buoc: true, nguoi_nghiem_thu_id: sender.employee_id,
        created_at: started, bat_dau_luc: started, han_hoan_thanh: due,
      },
    });
    await tx.lich_su_cong_viec.create({
      data: {
        company_id: f.companyId, cong_viec_id: task.id, version: 1, hanh_dong: "TAO", created_at: started,
        tai_khoan_thao_tac_id: sender.id, nhan_su_thao_tac_id: sender.employee_id,
        operation_id: task.request_id, request_hash: task.request_hash, ket_qua: { id: task.id },
      },
    });
    return task;
  });
}
