"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { getSession, hasPermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { currentActor } from "@/lib/rbac-server";
import { supplierBanks, supplierInput } from "@/lib/accounting-supplier";

export async function getSupplierCatalog() {
  const session = await getSession();
  if (!session) return null;
  const canManage = hasPermission(session, "SUPPLIERS", "MANAGE");
  const rows = await db.nha_cung_cap.findMany({
    where: {company_id: session.companyId, ...(canManage ? {} : {dang_su_dung:true})},
    orderBy: [{ten:"asc"}, {id:"asc"}],
  });
  return {canManage, rows: rows.map(r => ({
    id:r.id, version:r.updated_at.toISOString(), name:r.ten, taxCode:r.ma_so_thue ?? "",
    phone:r.so_dien_thoai, email:r.email, address:r.dia_chi, active:r.dang_su_dung, banks:supplierBanks(r),
  }))};
}

export async function saveSupplier(input: unknown) {
  const session = await getSession();
  if (!session || !hasPermission(session, "SUPPLIERS", "MANAGE")) return {error:"Bạn cần quyền quản lý nhà cung cấp."};
  const parsed = supplierInput.safeParse(input);
  if (!parsed.success) return {error:parsed.error.issues[0].message};
  const v = parsed.data;
  const [a,b,c] = v.banks;
  const data = {ten:v.name, dia_chi:v.address, ma_so_thue:v.taxCode || null, so_dien_thoai:v.phone,
    email:v.email, dang_su_dung:v.active, so_tk_1:a.account || null, ngan_hang_1:a.bank || null,
    so_tk_2:b.account || null, ngan_hang_2:b.bank || null, so_tk_3:c.account || null, ngan_hang_3:c.bank || null};
  try {
    await db.$transaction(async tx => {
      await currentActor(tx, session, "SUPPLIERS");
      const record = v.id ? await tx.nha_cung_cap.update({
        where:{id:v.id, company_id:session.companyId, updated_at:new Date(v.version!)}, data,
      }) : await tx.nha_cung_cap.create({data:{...data, company_id:session.companyId}});
      await tx.nhat_ky_hoat_dong.create({data:{company_id:session.companyId, account_id:session.userId,
        ten_dang_nhap:session.username, ho_ten:session.fullName, phan_he:"SUPPLIERS", hanh_dong:v.id ? "UPDATE" : "CREATE",
        doi_tuong_id:String(record.id), ten_doi_tuong:record.ten, mo_ta:v.id ? "Cập nhật nhà cung cấp." : "Thêm nhà cung cấp."}});
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === "P2002") return {error:"Mã số thuế đã có trong danh mục."};
      if (err.code === "P2025") return {error:"Nhà cung cấp đã thay đổi. Tải lại trang để mở bản mới."};
    }
    return {error:"Không thể lưu nhà cung cấp. Kiểm tra quyền và thử lại."};
  }
  revalidatePath("/accounting/suppliers");
  revalidatePath("/accounting/requests", "layout");
  return {error:null};
}
