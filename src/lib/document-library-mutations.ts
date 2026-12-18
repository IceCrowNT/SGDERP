import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { getSession, hasPermission, type SessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { documentAreas, folderId } from "@/lib/document-library";
import { currentAccountActor } from "@/lib/rbac-server";
import { DOCUMENT_LIMITS } from "@/lib/shared/document-limits";
import { validateUploadedFile } from "@/lib/shared/file-upload";
import { discardDocument, readDocument, storeDocument } from "@/lib/document-storage";

export type LibraryTransaction = <T>(body: (tx: Prisma.TransactionClient) => Promise<T>) => Promise<T>;
const transact: LibraryTransaction = body => db.$transaction(body);

const denied = { success: false, message: "Bạn chưa có quyền thực hiện tại khu vực này." };
class DocumentError extends Error {}

async function access(tx: Prisma.TransactionClient, session: SessionUser, key: string) {
  const actor = await currentAccountActor(tx, session);
  const area = documentAreas({ ...session, ...actor }).find(item => item.key === key);
  if (!area) throw new DocumentError(denied.message);
  return { area, departmentId: actor.departmentId };
}

async function destination(tx: Prisma.TransactionClient, session: SessionUser, data: FormData) {
  const key = data.get("area") ?? "chung";
  if (typeof key !== "string") throw new DocumentError(denied.message);
  const { area, departmentId } = await access(tx, session, key);
  if (!area.write) throw new DocumentError(denied.message);
  const id = folderId(data.get("folder"));
  const company_id = session.companyId;
  await tx.khu_vuc_tai_lieu.upsert({ where: { company_id_ma: { company_id, ma: key } },
    update: {}, create: { company_id, ma: key, phong_ban_id: area.tab === "phong" ? departmentId : null,
      chu_so_huu_id: area.tab === "ca-nhan" ? session.userId : null } });
  if (id && !await tx.thu_muc_tai_lieu.findFirst({ where: { id, company_id, khu_vuc: key }, select: { id: true } }))
    throw new DocumentError("Thư mục không thuộc khu vực đang mở.");
  return { khu_vuc: key, thu_muc_id: id };
}

export async function createDocumentFolder(data: FormData, run: LibraryTransaction = transact) {
  const session = await getSession();
  if (!session || !hasPermission(session, "DOCUMENTS")) return denied;
  const name = z.string().trim().min(1).max(160).safeParse(data.get("name"));
  if (!name.success) return { success: false, message: "Nhập tên thư mục từ 1 đến 160 ký tự." };
  try {
    await run(async tx => {
      const location = await destination(tx, session, data);
      const folder = await tx.thu_muc_tai_lieu.create({ data: { company_id: session.companyId,
        khu_vuc: location.khu_vuc, parent_id: location.thu_muc_id, ten: name.data } });
      await tx.nhat_ky_hoat_dong.create({ data: { company_id: session.companyId, account_id: session.userId,
        ten_dang_nhap: session.username, ho_ten: session.fullName, phan_he: "DOCUMENTS",
        doi_tuong_id: `thu_muc:${folder.id}`, hanh_dong: "CREATE", mo_ta: "Tạo thư mục tài liệu" } });
    });
  } catch (error) {
    if (error instanceof DocumentError) return { success: false, message: error.message };
    if (typeof error === "object" && error && "code" in error && error.code === "P2002")
      return { success: false, message: "Đã có thư mục cùng tên ở cấp này." };
    return { success: false, message: "Chưa tạo được thư mục. Hãy kiểm tra và thử lại." };
  }
  refreshLibrary();
  return { success: true, message: "Đã tạo thư mục." };
}

async function audit(tx: Prisma.TransactionClient, session: SessionUser, id: number, action: "CREATE" | "DELETE" | "RESTORE") {
  await tx.nhat_ky_hoat_dong.create({ data: {
    company_id: session.companyId, account_id: session.userId, ten_dang_nhap: session.username,
    ho_ten: session.fullName, phan_he: "DOCUMENTS", doi_tuong_id: `tai_lieu:${id}`, hanh_dong: action,
    mo_ta: action === "CREATE" ? "Đăng tài liệu vào thư viện" : action === "RESTORE" ? "Khôi phục tài liệu về thư mục cũ" : "Gỡ tài liệu khỏi thư viện",
  } });
}

function refreshLibrary() {
  revalidatePath("/documents");
  revalidatePath("/asset-management");
}

export async function uploadDocument(data: FormData, run: LibraryTransaction = transact) {
  const session = await getSession();
  if (!session || !hasPermission(session, "DOCUMENTS")) return denied;
  const title = z.string().trim().min(1).max(255).safeParse(data.get("title"));
  const request = z.string().uuid().safeParse(data.get("requestId"));
  const file = data.get("file");
  if (!title.success || !request.success || !(file instanceof File) || !file.name)
    return { success: false, message: "Chọn tệp và nhập tên tài liệu (tối đa 255 ký tự)." };

  let validated: Awaited<ReturnType<typeof validateUploadedFile>>;
  if (/\.xls$/i.test(file.name))
    return { success: false, message: "Đây là file Excel .xls đời cũ. Trong Excel, chọn Lưu thành → Excel Workbook (.xlsx), rồi đăng bản mới." };
  if (!file.size || file.size > DOCUMENT_LIMITS.files.maxBytes)
    return { success: false, message: "Tệp phải có nội dung và dung lượng tối đa 10 MiB." };
  try { validated = await validateUploadedFile(file, { allowExcelPrintSettings: true }); }
  catch { return { success: false, message: "Chọn PDF, DOCX, XLSX, PNG hoặc JPEG hợp lệ, tối đa 10 MB. Tệp có mật khẩu hoặc macro chưa được hỗ trợ." }; }

  const key = randomUUID();
  try {
    await storeDocument(key, validated.bytes);
    const stored = await run(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${session.userId}::integer, hashtext(${request.data}))`;
      const location = await destination(tx, session, data);
      const scope = { company_id: session.companyId, nguoi_tao_id: session.userId, ma_yeu_cau: request.data };
      const existing = await tx.tai_lieu.findUnique({ where: { company_id_nguoi_tao_id_ma_yeu_cau: scope } });
      if (existing) {
        if (existing.khu_vuc !== location.khu_vuc || existing.thu_muc_id !== location.thu_muc_id || existing.deleted_at || existing.sha256 !== validated.sha || existing.ten !== title.data || existing.ten_tep_goc !== validated.name)
          throw new DocumentError("Lần đăng này đã được xử lý với nội dung khác hoặc đã được gỡ. Hãy chọn lại tệp.");
        return false;
      }
      const row = await tx.tai_lieu.create({ data: { ...scope, ...location, ten: title.data, ten_tep_goc: validated.name,
        loai_mime: validated.mime, kich_thuoc: validated.bytes.length, khoa_luu_tru: key, sha256: validated.sha } });
      await audit(tx, session, row.id, "CREATE");
      return true;
    });
    if (!stored) await discardDocument(key);
  } catch (error) {
    // A commit can succeed even if its acknowledgement is lost.
    try {
      if (!await db.tai_lieu.findUnique({ where: { khoa_luu_tru: key }, select: { id: true } })) await discardDocument(key);
    } catch { /* Keep bytes until storage and DB are reachable for reconciliation. */ }
    return { success: false, message: error instanceof DocumentError ? error.message : "Chưa xác nhận được lần đăng. Hãy kiểm tra quyền và thử lại." };
  }
  refreshLibrary();
  return { success: true, message: "Đã đăng tài liệu." };
}

export async function removeDocument(id: number, version: string, run: LibraryTransaction = transact) {
  return changeDocumentRemoval(id, version, false, run);
}

export async function restoreDocument(id: number, version: string, run: LibraryTransaction = transact) {
  return changeDocumentRemoval(id, version, true, run);
}

async function changeDocumentRemoval(id: number, version: string, restore: boolean, run: LibraryTransaction) {
  const session = await getSession();
  if (!session || !hasPermission(session, "DOCUMENTS")) return denied;
  if (!z.number().int().positive().safeParse(id).success || !z.string().datetime().safeParse(version).success)
    return { success: false, message: "Thông tin tài liệu không hợp lệ." };
  try {
    await run(async tx => {
      const row = await tx.tai_lieu.findFirst({ where: { id, company_id: session.companyId }, select: { khu_vuc: true } });
      if (!row || !(await access(tx, session, row.khu_vuc)).area.remove) throw new DocumentError(denied.message);
      const scope = { id, company_id: session.companyId, khu_vuc: row.khu_vuc };
      const result = await tx.tai_lieu.updateMany({
        where: { ...scope, deleted_at: restore ? { not: null } : null, updated_at: new Date(version) },
        data: { deleted_at: restore ? null : new Date(), nguoi_xoa_id: restore ? null : session.userId },
      });
      if (result.count) await audit(tx, session, id, restore ? "RESTORE" : "DELETE");
      else if (!await tx.tai_lieu.findFirst({ where: { ...scope, deleted_at: restore ? null : { not: null } }, select: { id: true } }))
        throw new DocumentError("Tài liệu đã thay đổi. Hãy tải lại danh sách.");
    });
  } catch (error) { return { success: false, message: error instanceof DocumentError ? error.message : "Chưa cập nhật được tài liệu. Hãy thử lại." }; }
  refreshLibrary();
  revalidatePath(`/documents/${id}`);
  return { success: true, message: restore ? "Đã khôi phục tài liệu về thư mục cũ." : "Đã gỡ tài liệu." };
}

export async function folderDestinations(key: string, parent: number | null) {
  const actor = await getSession();
  if (!actor || !documentAreas(actor).some(area => area.key === key && area.write))
    return { success: false as const, message: denied.message };
  if (parent !== null && (!Number.isSafeInteger(parent) || parent < 1))
    return { success: false as const, message: "Thư mục không hợp lệ." };
  const scope = { company_id: actor.companyId, khu_vuc: key };
  const current = parent === null ? null : await db.thu_muc_tai_lieu.findFirst({ where: { ...scope, id: parent },
    select: { id: true, ten: true, parent_id: true } });
  if (parent !== null && !current) return { success: false as const, message: "Không tìm thấy thư mục." };
  const choices = await db.thu_muc_tai_lieu.findMany({ where: { ...scope, parent_id: parent },
    select: { id: true, ten: true }, orderBy: [{ ten: "asc" }, { id: "asc" }] });
  return { success: true as const, current, choices };
}

export async function moveLibraryDocument(id: number, version: string, data: FormData, run: LibraryTransaction = transact) {
  const session = await getSession();
  if (!session || !hasPermission(session, "DOCUMENTS")) return denied;
  if (!z.number().int().positive().safeParse(id).success || !z.string().datetime().safeParse(version).success)
    return { success: false, message: "Thông tin tài liệu không hợp lệ." };
  try {
    await run(async tx => {
      const { khu_vuc, thu_muc_id } = await destination(tx, session, data);
      const moved = await tx.tai_lieu.updateMany({ where: { id, company_id: session.companyId, khu_vuc,
        updated_at: new Date(version), deleted_at: null }, data: { thu_muc_id } });
      if (!moved.count) throw new DocumentError("Tài liệu đã thay đổi hoặc nằm ngoài khu vực này. Hãy tải lại.");
      await tx.nhat_ky_hoat_dong.create({ data: { company_id: session.companyId, account_id: session.userId,
        ten_dang_nhap: session.username, ho_ten: session.fullName, phan_he: "DOCUMENTS",
        doi_tuong_id: `tai_lieu:${id}`, hanh_dong: "UPDATE", mo_ta: "Chuyển thư mục tài liệu", du_lieu_moi: { thu_muc_id } } });
    });
  } catch (error) { return { success: false, message: error instanceof DocumentError ? error.message : "Chưa chuyển được tài liệu." }; }
  refreshLibrary();
  return { success: true, message: "Đã chuyển thư mục." };
}

function editedFilename(base: unknown, original: string) {
  const parsed = z.string().trim().min(1).max(255).safeParse(base);
  if (!parsed.success || /[\\/:*?"<>|]/.test(parsed.data) || /^\.+$/.test(parsed.data)
      || Array.from(parsed.data).some(char => char.charCodeAt(0) < 32))
    throw new DocumentError("Tên tệp trống hoặc chứa ký tự không hợp lệ.");
  const extension = original.slice(original.lastIndexOf("."));
  const filename = parsed.data.toLowerCase().endsWith(extension.toLowerCase()) ? parsed.data : parsed.data + extension;
  if (filename.length > 255) throw new DocumentError("Tên tệp quá dài (tối đa 255 ký tự gồm đuôi tệp).");
  return filename;
}

export async function renameDocument(id: number, version: string, base: string, run: LibraryTransaction = transact) {
  const session = await getSession();
  if (!session || !z.number().int().positive().safeParse(id).success || !z.string().datetime().safeParse(version).success) return denied;
  try {
    await run(async tx => {
      const row = await tx.tai_lieu.findFirst({ where: { id, company_id: session.companyId, deleted_at: null },
        select: { ten: true, ten_tep_goc: true, khu_vuc: true } });
      if (!row || !(await access(tx, session, row.khu_vuc)).area.write) throw new DocumentError(denied.message);
      const ten = editedFilename(base, row.ten_tep_goc);
      if (ten === row.ten) return;
      const result = await tx.tai_lieu.updateMany({ where: { id, company_id: session.companyId,
        khu_vuc: row.khu_vuc, deleted_at: null, updated_at: new Date(version) }, data: { ten } });
      if (!result.count) throw new DocumentError("Tài liệu đã thay đổi. Hãy tải lại danh sách.");
      await tx.nhat_ky_hoat_dong.create({ data: { company_id: session.companyId, account_id: session.userId,
        ten_dang_nhap: session.username, ho_ten: session.fullName, phan_he: "DOCUMENTS", doi_tuong_id: `tai_lieu:${id}`,
        hanh_dong: "UPDATE", mo_ta: `Đổi tên “${row.ten}” thành “${ten}”`, du_lieu_cu: { ten: row.ten }, du_lieu_moi: { ten } } });
    });
  } catch (error) { return { success: false, message: error instanceof DocumentError ? error.message : "Chưa đổi được tên tài liệu." }; }
  refreshLibrary();
  revalidatePath(`/documents/${id}`);
  return { success: true, message: "Đã đổi tên tài liệu." };
}

export async function copyDocument(id: number, data: FormData, run: LibraryTransaction = transact) {
  const session = await getSession();
  const request = z.string().uuid().safeParse(data.get("requestId"));
  if (!session || !request.success || !z.number().int().positive().safeParse(id).success) return denied;
  const key = randomUUID();
  try {
    await run(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${session.userId}::integer, hashtext(${request.data}))`;
      const location = await destination(tx, session, data);
      const source = await tx.tai_lieu.findFirst({ where: { id, company_id: session.companyId, deleted_at: null },
        select: { ten_tep_goc: true, khu_vuc: true, loai_mime: true, khoa_luu_tru: true, sha256: true, kich_thuoc: true,
          phien_ban: { orderBy: { id: "desc" }, take: 1, select: { khoa_luu_tru: true, sha256: true, kich_thuoc: true } } } });
      if (!source) throw new DocumentError("Tài liệu nguồn không khả dụng.");
      await access(tx, session, source.khu_vuc);
      const ten = editedFilename(data.get("base"), source.ten_tep_goc);
      const scope = { company_id: session.companyId, nguoi_tao_id: session.userId, ma_yeu_cau: request.data };
      const existing = await tx.tai_lieu.findUnique({ where: { company_id_nguoi_tao_id_ma_yeu_cau: scope } });
      if (existing) {
        const receipt = await tx.nhat_ky_hoat_dong.findFirst({ where: { company_id: session.companyId,
          account_id: session.userId, phan_he: "DOCUMENTS", doi_tuong_id: `tai_lieu:${existing.id}`, hanh_dong: "CREATE",
          du_lieu_moi: { path: ["tai_lieu_nguon_id"], equals: id } }, select: { id: true } });
        if (!receipt || existing.khu_vuc !== location.khu_vuc || existing.thu_muc_id !== location.thu_muc_id || existing.ten !== ten || existing.deleted_at)
          throw new DocumentError("Yêu cầu này đã được sử dụng. Hãy mở lại Tạo bản sao.");
        return;
      }
      const latest = source.phien_ban[0] ?? source;
      const bytes = await readDocument(latest.khoa_luu_tru);
      if (bytes.length !== latest.kich_thuoc || createHash("sha256").update(bytes).digest("hex") !== latest.sha256)
        throw new DocumentError("Nội dung tệp nguồn không khớp với bản đã lưu.");
      await storeDocument(key, bytes);
      const copy = await tx.tai_lieu.create({ data: { ...scope, ...location, ten, ten_tep_goc: ten,
        khoa_luu_tru: key, sha256: latest.sha256, kich_thuoc: latest.kich_thuoc, loai_mime: source.loai_mime } });
      await tx.nhat_ky_hoat_dong.create({ data: { company_id: session.companyId, account_id: session.userId,
        ten_dang_nhap: session.username, ho_ten: session.fullName, phan_he: "DOCUMENTS", doi_tuong_id: `tai_lieu:${copy.id}`,
        hanh_dong: "CREATE", mo_ta: "Tạo bản sao tài liệu", du_lieu_moi: { tai_lieu_nguon_id: id, ten } } });
    });
  } catch (error) {
    try {
      if (!await db.tai_lieu.findUnique({ where: { khoa_luu_tru: key }, select: { id: true } })) await discardDocument(key);
    } catch { /* Keep the file if the commit outcome cannot be verified. */ }
    return { success: false, message: error instanceof DocumentError ? error.message : "Chưa tạo được bản sao." };
  }
  refreshLibrary();
  return { success: true, message: "Đã tạo bản sao tài liệu." };
}
