"use server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { documentFilename, documentReadScope } from "@/lib/document-library";
import { libraryOfficeFile, libraryOfficeKey, libraryTicket } from "@/lib/document-office";
import { OfficeError, officeEnvironment, signOfficePayload } from "@/lib/shared/onlyoffice";

export async function openLibraryOffice(id: number, mobile: boolean, revision?: number, trash = false) {
  try {
    const actor = await getSession();
    if (!actor || !Number.isSafeInteger(id) || id < 1 || typeof mobile !== "boolean" || typeof trash !== "boolean") throw Error();
    if (revision !== undefined && (!Number.isInteger(revision) || revision < 0 || revision > 2147483647)) throw Error();
    const env = officeEnvironment();
    const file = await db.$transaction(tx => libraryOfficeFile(tx, actor, id, { revision, trash }));
    const edit = file.write && (!mobile || process.env.OFFICE_MOBILE_EDIT_ENABLED === "true");
    const data = { fileId: id, base: file.latest, revision, trash, companyId: actor.companyId, userId: actor.userId,
      version: actor.sessionVersion ?? 0, edit };
    const endpoint = async (purpose: "source" | "callback") =>
      `${env.appUrl}/api/office/library/${purpose}?ticket=${await libraryTicket(data, purpose)}`;
    const config = { width: "100%", height: "100%", type: mobile ? "mobile" : "desktop",
      documentType: file.type === "xlsx" ? "cell" : "word", document: { fileType: file.type, title: documentFilename(file.row.ten, file.row.ten_tep_goc),
        key: libraryOfficeKey(data), url: await endpoint("source"), permissions: { edit, review: edit, comment: edit, download: true } },
      editorConfig: { mode: edit ? "edit" : "view", lang: "vi", callbackUrl: await endpoint("callback"),
        user: { id: String(actor.userId), name: actor.fullName }, coEditing: { mode: "fast", change: false },
        customization: { autosave: true, forcesave: false, compactHeader: true, help: false } } };
    return { success: true as const, script: env.publicUrl + "/web-apps/apps/api/documents/api.js",
      config: { ...config, token: await signOfficePayload(config) }, edit };
  } catch (error) { return { success: false as const, message: error instanceof OfficeError ? error.message : "Chưa mở được tài liệu." }; }
}

export async function getDocumentHistory(id: number, trash = false) {
  const actor = await getSession();
  if (!actor || !Number.isSafeInteger(id) || id < 1 || typeof trash !== "boolean") throw Error("Tài liệu không khả dụng.");
  const row = await db.tai_lieu.findFirst({
    where: { id, ...documentReadScope(actor, trash) },
    select: {
      created_at: true, nguoi_tao: { select: { ten_hien_thi: true } },
      phien_ban: { orderBy: { id: "desc" }, select: {
        id: true, created_at: true, nguoi_luu: { select: { ten_hien_thi: true } },
      } },
    },
  });
  if (!row) throw Error("Tài liệu không khả dụng.");
  return [
    ...row.phien_ban.map((version, index) => ({
      id: version.id, label: `Bản lưu ${row.phien_ban.length - index}`,
      date: version.created_at, account: version.nguoi_luu.ten_hien_thi,
    })),
    { id: 0, label: "Bản tải lên", date: row.created_at, account: row.nguoi_tao.ten_hien_thi },
  ];
}
