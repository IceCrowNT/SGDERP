"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import type { ContractDraftInput, ContractSaveResult } from "@/lib/contract";
import { canCreateAppendix, contractScopes } from "@/lib/contract-access";
import { isKhdtDepartment } from "@/lib/contract-approval";
import { db } from "@/lib/db";
import {
  checkContractTemplate, contractCreator, ContractFileError, editableContract, insertContractFile, newContractSource,
  withPreparedContractFile, type PreparedContractFile,
} from "@/lib/contract-files";
import { contractActions } from "@/lib/role-catalog";
import { contractDraftSchema } from "@/lib/validations/contract";

class DraftConflict extends Error {}

export async function saveContractDraft(input: ContractDraftInput, attachment?: FormData): Promise<ContractSaveResult> {
  const user = await getSession();
  if (!user?.contractActions?.includes("CREATE"))
    return {success:false, error:"Bạn cần quyền Lập hợp đồng."};
  const parsed = contractDraftSchema.safeParse(input);
  if (!parsed.success)
    return {success:false, error:"Kiểm tra lại thông tin bản nháp.", fieldErrors:parsed.error.flatten().fieldErrors};
  const v = parsed.data;
  if (attachment !== undefined && v.id !== undefined)
    return {success:false, error:"Hãy thay tệp từ hồ sơ hợp đồng đã lưu."};
  const day = (date?:string) => date === undefined ? undefined : date ? new Date(date+"T00:00:00Z") : null;
  const fields = {
    ten:v.title, so_hop_dong:v.number || null, loai_hop_dong:v.type || null, ten_doi_tac:v.partner || null,
    ma_so_thue_doi_tac:v.taxCode || null, gia_tri:v.amount ? new Prisma.Decimal(v.amount) : null, tien_te:v.currency || null,
    ngay_ky:day(v.signedOn), ngay_hieu_luc:day(v.validFrom), ngay_het_han:day(v.validTo),
  };
  let id: number;
  try {
    const source = attachment === undefined ? undefined : await newContractSource(user, attachment, "save");
    const persist = (prepared?: PreparedContractFile) => db.$transaction(async tx => {
      // Sửa thông tin dùng cùng khóa và lượt xử lý với thao tác thay tệp.
      // Khi tạo mới, khóa tài khoản để hai lần bấm lưu không tạo trùng hồ sơ.
      const edit = v.id === undefined ? null : await editableContract(tx, user, v.id, true);
      if (!edit) {
        await tx.$queryRaw`SELECT id FROM chung.tai_khoan WHERE id=${user.userId} AND company_id=${user.companyId} FOR NO KEY UPDATE`;
      }
      const actor = edit?.actor ?? await contractCreator(tx, user);
      if (v.parentId !== undefined) {
        // Dùng quyền hiện tại trong DB kể cả khi gửi lại cùng mã yêu cầu.
        const reader = { ...actor, contractActions: contractActions(actor.grants) };
        const { all } = await contractScopes(tx, reader, v.parentId);
        const parent = await tx.hop_dong.findFirst({
          where: { id: v.parentId, company_id: reader.companyId, AND: [all] },
          select: { parent_id: true, trang_thai: true },
        });
        if (!parent || !canCreateAppendix(reader, parent))
          throw new DraftConflict("Chỉ có thể lập phụ lục cho hợp đồng gốc đã hoàn thành mà bạn có quyền xem.");
      }
      const row = edit?.row;
      if (v.approvalRoute !== undefined && row && (row.trang_thai !== "NHAP" || row.dot_xu_ly !== 0))
        throw new DraftConflict("Hồ sơ đã trình, không thể đổi luồng duyệt nội bộ.");
      const canChoose = (!row || v.approvalRoute !== undefined) &&
        await isKhdtDepartment(tx, user.companyId, row?.department_id ?? actor.departmentId);
      if (v.approvalRoute !== undefined && !canChoose)
        throw new DraftConflict("Chỉ hồ sơ của phòng KHĐT được chọn luồng duyệt nội bộ.");
      const data = {
        ...fields,
        luong_duyet_noi_bo: canChoose ? v.approvalRoute ?? "THONG_THUONG" : row?.luong_duyet_noi_bo ?? null,
      };
      if (source?.template) await checkContractTemplate(tx, actor, source.template, source.sha256, true);
      const owner = {company_id:user.companyId, tai_khoan_lap_id:user.userId, nhan_su_lap_id:actor.employeeId};
      const select = {id:true, ma:true, phien_ban_ghi:true};
      let record;
      let fileId: number | undefined;
      if (edit) {
        // Kiểm tra trạng thái, tác giả và số kiểm soát ngay trong câu UPDATE.
        // Sửa nháp không tăng số phiên bản văn bản và không tạo lượt duyệt.
        record = await tx.hop_dong.update({
          where:{ id:edit.row.id, ...owner, trang_thai:edit.row.trang_thai, phien_ban_ghi:v.revision },
          data:{ ...data, phien_ban_ghi:{increment:1} }, select,
        });
      } else {
        const existing = await tx.hop_dong.findFirst({
          where:{...owner, ma_yeu_cau:v.requestId},
          select:{id:true, parent_id:true, tep_lam_viec_id:true, ten:true, so_hop_dong:true, loai_hop_dong:true, luong_duyet_noi_bo:true, ten_doi_tac:true,
            ma_so_thue_doi_tac:true, gia_tri:true, tien_te:true,ngay_ky:true,ngay_hieu_luc:true,ngay_het_han:true},
        });
        if (existing) {
          const same = existing.parent_id === (v.parentId ?? null) && Object.entries(data).every(([key,value]) =>
            String(existing[key as keyof typeof data] ?? "") === String(value ?? ""));
          // Gửi lại sau khi mất mạng chỉ thành công nếu đúng cả nội dung lẫn tệp đã lưu.
          const sameFile = prepared ? await tx.tep_hop_dong.findFirst({
            where: { id: existing.tep_lam_viec_id ?? -1, hop_dong_id: existing.id, company_id: user.companyId,
              loai_tep: "LAM_VIEC", ma_yeu_cau: v.requestId, sha256: prepared.source.sha256, ten_tep_goc: prepared.safeName },
            select: { id: true },
          }) : existing.tep_lam_viec_id === null;
          if (!same || !sameFile) throw new DraftConflict("Yêu cầu này đã tạo một hồ sơ khác. Hãy kiểm tra lại sổ hợp đồng.");
          return { id: existing.id, duplicate: true };
        }
        record = await tx.hop_dong.create({
          data:{ ...owner, ...data, parent_id:v.parentId ?? null, department_id:actor.departmentId, ma_yeu_cau:v.requestId }, select,
        });
        if (prepared) {
          const file = await insertContractFile(tx, actor, record.id, v.requestId, prepared);
          fileId = file.id;
          await tx.hop_dong.update({ where: { id: record.id, ...owner }, data: { tep_lam_viec_id: file.id } });
        }
      }
      // Nhật ký hệ thống chỉ lưu mã và lần ghi, không lộ điều khoản, đối tác hay giá trị.
      await tx.nhat_ky_hoat_dong.create({data:{
        company_id:user.companyId, account_id:user.userId, ten_dang_nhap:user.username, ho_ten:user.fullName,
        phan_he:"CONTRACT", hanh_dong:v.id === undefined ? "CREATE" : "UPDATE",
        doi_tuong_id:String(record.id), ten_doi_tuong:record.ma,
        mo_ta:v.id !== undefined ? "Cập nhật thông tin hợp đồng nháp" : v.parentId ? "Lập hồ sơ phụ lục nháp" : "Lập hồ sơ hợp đồng nháp",
        du_lieu_moi:{phien_ban_ghi:record.phien_ban_ghi, ...(v.parentId ? {parent_id:v.parentId} : {}),
          ...(fileId ? {tep_id:fileId, mau_id:source?.template?.templateId ?? null} : {})},
      }});
      return { id: record.id, duplicate: false };
    });
    id = (source ? await withPreparedContractFile(source, persist) : await persist()).id;
  } catch (error) {
    if (error instanceof DraftConflict || error instanceof ContractFileError) return {success:false, error:error.message};
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025")
      return {success:false, error:"Bản nháp đã thay đổi hoặc bạn không còn quyền sửa. Hãy mở lại hồ sơ."};
    return {success:false, error:"Không thể lưu bản nháp. Hãy kiểm tra quyền và thử lại."};
  }
  revalidatePath("/contracts");
  revalidatePath(`/contracts/${id}`);
  return {success:true, id};
}
