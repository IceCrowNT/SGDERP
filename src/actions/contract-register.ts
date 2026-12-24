"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import { getSession } from "@/lib/auth";
import type { ContractSaveResult } from "@/lib/contract";
import { canEditContractRegister, contractScopes } from "@/lib/contract-access";
import { ContractReviewError } from "@/lib/contract-approval";
import { archiveLocations } from "@/lib/contract-archive";
import { registerFields, registerUpdate } from "@/lib/contract-register";
import { audit, type Actor } from "@/lib/contract-turns";
import { db } from "@/lib/db";
import { currentAccountActor } from "@/lib/rbac-server";
import { contractActions } from "@/lib/role-catalog";
import { contractRegisterEditSchema } from "@/lib/validations/contract";

const denied = "Bạn không có quyền cập nhật sổ hoặc hồ sơ chưa hoàn thành.";
type Tx = Prisma.TransactionClient;

async function withRegister<T>(id:number, write:boolean, run:(tx:Tx,user:Actor,h:Awaited<ReturnType<typeof completed>>) => Promise<T>) {
  const session = await getSession();
  if (!session?.employeeId || !session.isActiveEmployee) throw new ContractReviewError(denied);
  const user = {...session,employeeId:session.employeeId};
  return db.$transaction(async tx => {
    if (write) {
      await tx.$queryRaw`SELECT id FROM chung.tai_khoan WHERE id=${user.userId} AND company_id=${user.companyId} FOR NO KEY UPDATE`;
      await tx.$queryRaw`SELECT id FROM hop_dong.hop_dong WHERE id=${id} AND company_id=${user.companyId} FOR UPDATE`;
    }
    return run(tx,user,await completed(tx,user,id));
  });
}

async function completed(tx:Tx,user:Actor,id:number) {
  const actor = await currentAccountActor(tx,user);
  if (actor.employeeId !== user.employeeId) throw new ContractReviewError(denied);
  const current = {...user,isActiveEmployee:actor.isActiveEmployee,contractActions:contractActions(actor.grants)};
  const { all } = await contractScopes(tx,current,id);
  const h = await tx.hop_dong.findFirst({where:{id,company_id:user.companyId,trang_thai:"HOAN_THANH",AND:[all]}});
  if (!h?.tep_luu_tru_id || !canEditContractRegister(current,h)) throw new ContractReviewError(denied);
  return {...h,tep_luu_tru_id:h.tep_luu_tru_id};
}

function failure(error:unknown) {
  return {success:false as const,error:error instanceof ContractReviewError ? error.message : "Không thể xử lý thông tin sổ hợp đồng. Hãy thử lại."};
}

export async function getContractRegisterEdit(id:number) {
  if (!contractRegisterEditSchema.shape.id.safeParse(id).success) return failure(new ContractReviewError(denied));
  try {
    return await withRegister(id,false,async (tx,user,h) => ({
      success:true as const,code:h.ma, revision:h.phien_ban_ghi, fields:registerFields(h),
      locations:await archiveLocations(tx,user.companyId),location:h.noi_luu_ban_giay ?? "",scanId:h.tep_luu_tru_id,
    }));
  } catch (error) { return failure(error); }
}

export async function updateContractRegister(input:z.infer<typeof contractRegisterEditSchema>): Promise<ContractSaveResult> {
  const parsed = contractRegisterEditSchema.safeParse(input);
  if (!parsed.success) return {success:false,error:parsed.error.issues[0].message};
  const data = parsed.data;
  try {
    const revision = await withRegister(data.id,true,async (tx,user,h) => {
      if (h.phien_ban_ghi !== data.revision)
        throw new ContractReviewError("Thông tin sổ vừa thay đổi. Hãy mở lại hồ sơ để xem dữ liệu mới nhất.");
      const update = await registerUpdate(tx,h,user,data);
      if (!update) return h.phien_ban_ghi;
      await tx.hop_dong.update({
        where:{id:h.id,company_id:h.company_id,phien_ban_ghi:data.revision,trang_thai:"HOAN_THANH"},
        data:{...update.data,phien_ban_ghi:{increment:1}},
      });
      await audit(tx,user,h,"CAP_NHAT_THONG_TIN","Cập nhật thông tin sổ hợp đồng.",{
        fields:update.keys,revision:data.revision+1,...(data.locationId && {locationId:data.locationId}),
      });
      return data.revision+1;
    });
    revalidatePath("/contracts");
    revalidatePath("/contracts/"+data.id);
    return {success:true,id:data.id,revision};
  } catch (error) { return failure(error); }
}
