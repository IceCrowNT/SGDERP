import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { checkLibraryTicket, libraryOfficeFile, libraryOfficeKey } from "@/lib/document-office";
import { boundedOfficeBytes, officeResultUrl, verifyOfficeCallback } from "@/lib/shared/onlyoffice";
import { discardDocument, storeDocument } from "@/lib/document-storage";
import { validateUploadedFile } from "@/lib/shared/file-upload";

export const maxDuration = 60;
export async function POST(request: Request) {
  let key: string | undefined;
  try {
    const { data, actor } = await checkLibraryTicket(request, "callback");
    const raw = await boundedOfficeBytes(new Response(request.body), 65536);
    const token = request.headers.get("authorization")?.replace(/^Bearer /i, "") || JSON.parse(raw.toString()).token;
    const callback = await verifyOfficeCallback(token);
    if (callback.key !== libraryOfficeKey(data)) throw Error();
    // Office commits the shared editing session after the last editor leaves.
    if ([1, 4].includes(callback.status)) return Response.json({ error: 0 });
    if (callback.status !== 2 || !data.edit || !callback.url) throw Error();
    const file = await db.$transaction(tx => libraryOfficeFile(tx, actor, data.fileId, { write: true }));
    if (callback.filetype && callback.filetype !== file.type) throw Error();
    const bytes = await boundedOfficeBytes(await fetch(officeResultUrl(callback.url), {
      signal: AbortSignal.timeout(20000), redirect: "error", cache: "no-store" }));
    const checked = await validateUploadedFile(new File([new Uint8Array(bytes)], file.row.ten_tep_goc), { allowExcelPrintSettings: true });
    const storageKey = randomUUID();
    key = storageKey;
    await storeDocument(storageKey, checked.bytes);
    const inserted = await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM chung.tai_lieu WHERE id=${data.fileId} AND company_id=${data.companyId} FOR UPDATE`;
      const fresh = await libraryOfficeFile(tx, actor, data.fileId, { write: true });
      const prior = await tx.phien_ban_tai_lieu.findUnique({ where: { tai_lieu_id_khoa_nguon: { tai_lieu_id: data.fileId, khoa_nguon: data.base } } });
      if (prior && prior.sha256 === checked.sha) return false;
      if (fresh.latest !== data.base) throw Error();
      await tx.phien_ban_tai_lieu.create({ data: { tai_lieu_id: data.fileId, company_id: actor.companyId,
        nguoi_luu_id: actor.userId, khoa_nguon: data.base, khoa_luu_tru: storageKey, sha256: checked.sha, kich_thuoc: bytes.length } });
      await tx.tai_lieu.update({ where: { id: data.fileId }, data: { updated_at: new Date() } });
      await tx.nhat_ky_hoat_dong.create({ data: { company_id: actor.companyId, account_id: actor.userId,
        ten_dang_nhap: actor.username, ho_ten: actor.fullName, phan_he: "DOCUMENTS", doi_tuong_id: `tai_lieu:${data.fileId}`,
        hanh_dong: "UPDATE", mo_ta: "Lưu phiên chỉnh sửa trong thư viện." } });
      return true;
    });
    if (!inserted) await discardDocument(storageKey);
    return Response.json({ error: 0 });
  } catch {
    if (key) {
      try { if (!await db.phien_ban_tai_lieu.findUnique({ where: { khoa_luu_tru: key } })) await discardDocument(key); }
      catch { /* Reconcile disk after uncertain commits. */ }
    }
    return Response.json({ error: 1 });
  }
}
