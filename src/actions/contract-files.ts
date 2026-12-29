"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { contractOfficeEditingEnabled, contractOfficeFile, contractOfficeKey, contractTicket, officeCheck, officeOpen } from "@/lib/contract-office";
import { OfficeError, officeEnvironment, signOfficePayload } from "@/lib/shared/onlyoffice";
import { documentAreas } from "@/lib/document-library";
import {
  assertCanAttach, assertContractOfficeClosed, contractCreator, ContractFileError, contractFileLimit, contractTemplateBytes,
  contractOfficeLease, editableContract, readContractBytes, releaseContractOfficeLease, sameNegotiationFile, templateScope, writeContractFile,
} from "@/lib/contract-files";
import { negotiationPdf, negotiationPdfOrigin } from "@/lib/contract-negotiation-pdf";

const id = z.number().int().positive().max(2147483647);
const positive = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(id);
const common = { contractId: positive, revision: positive, requestId: z.string().uuid() };
const uploadSchema = z.union([
  z.object({ ...common, purpose: z.literal("negotiated").optional(), overwrite:z.literal("true").optional(), file: z.instanceof(File).refine(f => f.size > 0 && f.size <= contractFileLimit) }).strict(),
  z.object({ ...common, templateId: positive,
    templateRevision: z.string().regex(/^\d{1,10}$/).transform(Number).pipe(id.or(z.literal(0))) }).strict(),
]);
const failure = (error: unknown) => ({
  success: false as const,
  error: error instanceof ContractFileError || error instanceof OfficeError ? error.message : "Không mở được tệp. Hãy kiểm tra quyền truy cập và thử lại.",
});

export async function listContractTemplates(contractId: number | null, search = "") {
  const parsed = z.object({ contractId: id.nullable(), search: z.string().trim().max(255) }).strict().safeParse({ contractId, search });
  if (!parsed.success) return { success: false as const, error: "Từ khóa không hợp lệ.", fieldErrors: parsed.error.flatten().fieldErrors };
  const user = await getSession();
  if (!user) return failure(null);
  try {
    const templates = await db.$transaction(async tx => {
      const edit = contractId === null ? null : await editableContract(tx, user, contractId);
      if (edit) await assertCanAttach(tx, edit.row);
      const actor = edit?.actor ?? await contractCreator(tx, user);
      const areas = documentAreas(actor);
      const rows = await tx.tai_lieu.findMany({
        where: { ...templateScope(actor), ten: { contains: parsed.data.search, mode: "insensitive" } },
        orderBy: [{ updated_at: "desc" }, { id: "desc" }], take: 50,
        select: { id: true, ten: true, khu_vuc: true, thu_muc: { select: { ten: true } },
          phien_ban: { orderBy: { id: "desc" }, take: 1, select: { id: true } } },
      });
      return rows.map(row => ({ id: row.id, name: row.ten, revision: row.phien_ban[0]?.id ?? 0,
        location: [areas.find(a => a.key === row.khu_vuc)?.label, row.thu_muc?.ten].filter(Boolean).join(" / ") }));
    });
    return { success: true as const, templates };
  } catch (err) { return failure(err); }
}

export async function importContractFile(form: FormData) {
  if (!(form instanceof FormData) || new Set(form.keys()).size !== Array.from(form.keys()).length)
    return { success: false as const, error: "Yêu cầu tải lên không hợp lệ." };
  const value = uploadSchema.safeParse(Object.fromEntries(form));
  if (!value.success) return { success: false as const, error: "Chọn mẫu hoặc một tệp DOCX, PDF tối đa 10 MiB.",
    fieldErrors: value.error.flatten().fieldErrors };
  const { contractId, revision, requestId } = value.data;
  const user = await getSession();
  if (!user) return failure(null);
  try {
    const purpose = "file" in value.data ? value.data.purpose : undefined;
    const template = "templateId" in value.data
      ? { templateId: value.data.templateId, templateRevision: value.data.templateRevision } : undefined;
    const upload = "file" in value.data ? value.data.file : null;
    const file = upload && { name: upload.name, bytes: Buffer.from(await upload.arrayBuffer()) };
    const origin = purpose && file && /\.pdf$/i.test(file.name) ? negotiationPdfOrigin(file.bytes) : null;
    const { copy, version } = await db.$transaction(async tx => {
      const { actor, row } = await editableContract(tx, user, contractId, false, purpose);
      if (row.phien_ban_ghi === revision) await assertCanAttach(tx, row);
      if (row.tep_lam_viec_id) await assertContractOfficeClosed(contractId, row.tep_lam_viec_id);
      if (row.phien_ban_ghi !== revision && !await tx.tep_hop_dong.findFirst({ where: {
        company_id: actor.companyId, hop_dong_id: contractId, ma_yeu_cau: requestId, id: row.tep_lam_viec_id ?? -1,
      }, select: { id: true } })) throw new ContractFileError("Hồ sơ vừa thay đổi. Hãy tải lại trước khi thay tệp.");
      return {
        copy: template ? await contractTemplateBytes(tx, actor, template) : null,
        version: origin ? await tx.phien_ban_hop_dong.findFirst({
          where: { company_id: actor.companyId, hop_dong_id: row.id, so_phien_ban: row.so_phien_ban_hien_tai },
          select: { id: true, tep_pdf: true, tep_nguon: true },
        }) : null,
      };
    });
    let source: { name: string; bytes: Buffer } | null = file ?? copy;
    if (!source) throw new ContractFileError("Hãy chọn một tệp.");
    // Đối chiếu toàn bộ byte với bản in từ kho trước khi nhận ra tệp tải về chưa sửa.
    // Giữ đúng nguồn Word khi PDF này được kết xuất từ DOCX.
    if (origin && version) {
      const pdf = await readContractBytes(version.tep_pdf);
      const issued = await negotiationPdf(pdf, origin, contractId, version.id, version.tep_pdf.id);
      if (source.bytes.equals(issued))
        source = { name: version.tep_nguon.ten_tep_goc, bytes: await readContractBytes(version.tep_nguon) };
    }
    const result = await writeContractFile(user, { contractId, revision, requestId, template, purpose, overwrite: "overwrite" in value.data && value.data.overwrite === "true", ...source });
    revalidatePath("/contracts");
    revalidatePath(`/contracts/${contractId}`);
    return { success: true as const, ...result };
  } catch (err) { return failure(err); }
}

export async function openContractOffice(input: unknown) {
  const parsed = officeOpen.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Hồ sơ không hợp lệ.", fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    const user = await getSession();
    if (!user?.employeeId) return failure(null);
    if (!contractOfficeEditingEnabled)
      throw new OfficeError("Tạm dừng sửa Word trực tiếp. Hãy tải Word về máy, chỉnh sửa rồi tải lại.");
    const env = officeEnvironment();
    const { contractId, fileId, mobile } = parsed.data;
    if (mobile && process.env.OFFICE_MOBILE_EDIT_ENABLED !== "true")
      throw new OfficeError("Hãy mở trên máy tính để chỉnh sửa. Trên điện thoại, bạn có thể xem hoặc tải tệp thay thế.");
    const { file, fileType, lease } = await db.$transaction(tx => contractOfficeFile(tx, user, parsed.data));
    const data = { contractId, fileId, lease, userId: user.userId, employeeId: user.employeeId,
      companyId: user.companyId, version: user.sessionVersion ?? 0 };
    const url = async (purpose: "source" | "callback") =>
      `${env.appUrl}/api/office/contracts/${purpose}?ticket=${await contractTicket(data, purpose)}`;
    const config = {
      width: "100%", height: "100%", documentType: "word", type: mobile ? "mobile" : "desktop",
      document: { fileType, key: contractOfficeKey(data), title: file.ten_tep_goc, url: await url("source"),
        permissions: { edit: true, review: false, comment: false, download: true, print: true } },
      editorConfig: { mode: "edit", lang: "vi", callbackUrl: await url("callback"),
        user: { id: String(user.userId), name: user.fullName }, coEditing: { mode: "fast", change: false },
        customization: { autosave: true, forcesave: false, compactHeader: true, zoom: mobile ? -2 : 100, unit: "cm", help: false } },
    };
    return { success: true as const, lease, script: env.publicUrl + "/web-apps/apps/api/documents/api.js",
      config: { ...config, token: await signOfficePayload(config) } };
  } catch (err) { return failure(err); }
}

export async function contractOfficeStatus(input: unknown) {
  const parsed = officeCheck.safeParse(input);
  const user = await getSession();
  if (!parsed.success || !user) return failure(null);
  try {
    const { contractId, fileId, lease } = parsed.data;
    const state = await db.$transaction(async tx => {
      // Đọc cùng khóa mà callback dùng khi đổi tệp. Tránh nhận nhầm “đóng
      // không sửa” nếu Word vừa lưu xong giữa lúc đọc hồ sơ và kiểm tra phiên.
      const { row } = await editableContract(tx, user, contractId, true, "office");
      if (row.tep_lam_viec_id !== fileId) {
        const received = await tx.tep_hop_dong.findFirst({ where: {
          company_id: user.companyId, hop_dong_id: contractId, ma_yeu_cau: lease, id: row.tep_lam_viec_id ?? -1,
        }, select: { sha256: true } });
        if (!received) throw new ContractFileError("Tệp đã được thay ở cửa sổ khác. Hãy tải lại hồ sơ.");
        return { state: "saved" as const, sameAsBaseline: await sameNegotiationFile(tx, row, received.sha256) };
      }
      return { state: await contractOfficeLease(contractId, fileId) === lease ? "pending" as const : "closed" as const };
    });
    return { success: true as const, ...state };
  } catch (err) { return failure(err); }
}

// Nếu editor không gửi được callback, chủ hồ sơ có thể xác nhận giữ nguyên
// bản trên ERP. Mã phiên cũ hết hiệu lực kể cả khi Office gửi lại sau đó.
export async function discardContractOffice(input: unknown) {
  const parsed = officeCheck.extend({ confirm: z.literal(true) }).strict().safeParse(input);
  const user = await getSession();
  if (!parsed.success || !user) return failure(null);
  try {
    const { contractId, fileId, lease } = parsed.data;
    await db.$transaction(async tx => {
      const { row } = await editableContract(tx, user, contractId, true, "office");
      if (row.tep_lam_viec_id !== fileId || await contractOfficeLease(contractId, fileId) !== lease)
        throw new ContractFileError("Phiên chỉnh sửa vừa thay đổi. Hãy tải lại hồ sơ.");
      await tx.nhat_ky_hoat_dong.create({ data: {
        company_id: user.companyId, account_id: user.userId, ten_dang_nhap: user.username, ho_ten: user.fullName,
        phan_he: "CONTRACT", hanh_dong: "UPDATE", doi_tuong_id: String(row.id), ten_doi_tuong: row.ma,
        mo_ta: "Dừng chờ ONLYOFFICE và giữ nguyên tệp đã lưu tại ERP", du_lieu_moi: { tep_id: fileId },
      } });
      await releaseContractOfficeLease(contractId, fileId, lease);
    });
    return { success: true as const };
  } catch (err) { return failure(err); }
}
