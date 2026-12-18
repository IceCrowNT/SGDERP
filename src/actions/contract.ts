"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import type { ContractDraftInput, ContractSaveResult } from "@/lib/contract";
import { db } from "@/lib/db";
import { currentActor } from "@/lib/rbac-server";
import { contractDraftSchema } from "@/lib/validations/contract";

class DraftConflict extends Error {}

export async function saveContractDraft(input: ContractDraftInput): Promise<ContractSaveResult> {
  const user = await getSession();
  if (!user?.contractActions?.includes("CREATE"))
    return {success:false, error:"Bạn cần quyền Lập hợp đồng."};
  const parsed = contractDraftSchema.safeParse(input);
  if (!parsed.success)
    return {success:false, error:"Kiểm tra lại thông tin bản nháp.", fieldErrors:parsed.error.flatten().fieldErrors};
  const v = parsed.data;
  const data = {
    ten:v.title, so_hop_dong:v.number || null, loai_hop_dong:v.type || null, ten_doi_tac:v.partner || null,
    ma_so_thue_doi_tac:v.taxCode || null, gia_tri:v.amount ? new Prisma.Decimal(v.amount) : null, tien_te:v.currency || null,
  };
  let id: number;
  try {
    id = await db.$transaction(async tx => {
      // Tuần tự hóa hai lần bấm lưu của cùng tài khoản và kiểm tra lại chủ tài khoản
      // trong giao dịch trước khi tạo cặp định danh cố định của hồ sơ.
      await tx.$queryRaw`SELECT id FROM chung.tai_khoan WHERE id=${user.userId} AND company_id=${user.companyId} FOR UPDATE`;
      const actor = await currentActor(tx, user, "CONTRACT", "CREATE");
      if (!actor.isActiveEmployee || !actor.employeeId || actor.employeeId !== user.employeeId || !actor.departmentId)
        throw new DraftConflict("Cần nhân sự đang làm việc và phòng công tác hợp lệ để lập hợp đồng.");
      const owner = {company_id:user.companyId, tai_khoan_lap_id:user.userId, nhan_su_lap_id:actor.employeeId};
      const select = {id:true, ma:true, phien_ban_ghi:true};
      let record;
      if (v.id !== undefined) {
        // Kiểm tra trạng thái, tác giả và số kiểm soát ngay trong câu UPDATE.
        // Sửa nháp không tăng số phiên bản văn bản và không tạo lượt duyệt.
        record = await tx.hop_dong.update({
          where:{ id:v.id, ...owner, trang_thai:"NHAP", phien_ban_ghi:v.revision },
          data:{ ...data, phien_ban_ghi:{increment:1} }, select,
        });
      } else {
        const existing = await tx.hop_dong.findFirst({
          where:{...owner, ma_yeu_cau:v.requestId},
          select:{id:true, ten:true, so_hop_dong:true, loai_hop_dong:true, ten_doi_tac:true,
            ma_so_thue_doi_tac:true, gia_tri:true, tien_te:true},
        });
        if (existing) {
          const same = Object.entries(data).every(([key,value]) =>
            String(existing[key as keyof typeof data] ?? "") === String(value ?? ""));
          if (!same) throw new DraftConflict("Yêu cầu này đã tạo một hồ sơ khác. Hãy kiểm tra lại sổ hợp đồng.");
          return existing.id;
        }
        record = await tx.hop_dong.create({
          data:{ ...owner, ...data, department_id:actor.departmentId, ma_yeu_cau:v.requestId }, select,
        });
      }
      // Nhật ký hệ thống chỉ lưu mã và lần ghi, không lộ điều khoản, đối tác hay giá trị.
      await tx.nhat_ky_hoat_dong.create({data:{
        company_id:user.companyId, account_id:user.userId, ten_dang_nhap:user.username, ho_ten:user.fullName,
        phan_he:"CONTRACT", hanh_dong:v.id === undefined ? "CREATE" : "UPDATE",
        doi_tuong_id:String(record.id), ten_doi_tuong:record.ma,
        mo_ta:v.id === undefined ? "Lập hồ sơ hợp đồng nháp" : "Cập nhật thông tin hợp đồng nháp",
        du_lieu_moi:{phien_ban_ghi:record.phien_ban_ghi},
      }});
      return record.id;
    });
  } catch (error) {
    if (error instanceof DraftConflict) return {success:false, error:error.message};
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025")
      return {success:false, error:"Bản nháp đã thay đổi hoặc bạn không còn quyền sửa. Hãy mở lại hồ sơ."};
    return {success:false, error:"Không thể lưu bản nháp. Hãy kiểm tra quyền và thử lại."};
  }
  revalidatePath("/contracts");
  revalidatePath(`/contracts/${id}`);
  return {success:true, id};
}
