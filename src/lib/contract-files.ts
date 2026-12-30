import { contractWordPreview } from "./contract-word-preview";
import type { PreviewWarning } from "./contract-preview-layout";
import type { PreviewAccess } from "./contract-preview-advice";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Prisma, tep_hop_dong } from "@prisma/client";
import { z } from "zod";
import { DOCUMENT_LIMITS } from "@/lib/shared/document-limits";
import { AttachmentError, safeAttachmentName } from "@/lib/shared/attachment";
import { convertOfficeToPdf, runDocumentWorker, validateEditableOffice } from "@/lib/shared/document-runtime";
import type { SessionUser } from "@/lib/auth";
import { contractScopes, createdContracts } from "@/lib/contract-access";
import { contractWordType } from "@/lib/contract";
import { readNegotiationStage } from "@/lib/contract-suggestions";
import { db } from "@/lib/db";
import { documentFilename, documentReadScope } from "@/lib/document-library";
import { readDocument } from "@/lib/document-storage";
import { officeUploadId } from "@/lib/shared/onlyoffice";
import { currentActor } from "@/lib/rbac-server";
import { isWordComparison } from "@/lib/validations/contract";

export class ContractFileError extends Error {}
export { contractWordType };
const pdfType = "application/pdf";
export const contractFileLimit = DOCUMENT_LIMITS.files.maxBytes;
const root = () => path.resolve(process.env.CONTRACT_STORAGE_DIR || "var/contract-files");
const diskPath = (key: string) => path.join(root(), z.string().uuid().parse(key));
export const contractPreviewMarker = (key: string) => diskPath(key) + ".preview";
// Đọc theo khóa PDF đã qua kiểm tra quyền, độc lập với khóa đồng bộ của Word.
// Tệp cũ không có dấu cảnh báo. Không đưa nội dung tùy ý trong kho ra header.
export async function readPreviewWarning(pdfKey: string): Promise<PreviewWarning | undefined> {
  try {
    const code = await readFile(contractPreviewMarker(pdfKey), "utf8");
    const { previewWarnings } = await import("./contract-preview-layout");
    return Object.hasOwn(previewWarnings, code) ? code as PreviewWarning : "manual";
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? undefined : "manual";
  }
}
export const contractProgressPath = (requestId: string, company: number, user: number, contract: number, scan: number) =>
  diskPath(requestId) + `.compare.${company}.${user}.${contract}.${scan}`;
const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
type FileDigest = Pick<tep_hop_dong, "khoa_luu_tru" | "sha256" | "kich_thuoc">;
type StoreFile = (bytes: Buffer, warning?: PreviewWarning) => Promise<FileDigest>;
type Tx = Prisma.TransactionClient;

export async function firstContractFileName(tx: Tx, companyId: number, contractId: number) {
  const first = await tx.phien_ban_hop_dong.findFirstOrThrow({
    where: { company_id: companyId, hop_dong_id: contractId, so_phien_ban: 1 },
    select: { tep_nguon: { select: { ten_tep_goc: true } } },
  });
  return first.tep_nguon.ten_tep_goc;
}

export { firstVersionTurn } from "./contract-version";

export async function readContractBytes(file: FileDigest) {
  let bytes: Buffer;
  try { bytes = await readFile(diskPath(file.khoa_luu_tru)); }
  catch { throw new ContractFileError("Không tìm thấy tệp hợp đồng trong kho."); }
  if (bytes.length !== file.kich_thuoc || sha(bytes) !== file.sha256)
    throw new ContractFileError("Tệp khác với bản đã ghi nhận. Hãy liên hệ quản trị viên kiểm tra kho tệp.");
  return bytes;
}

// Chưa có phiên bản khi tải nháp. Khóa của tệp nguồn sinh ra một mã yêu cầu
// dành riêng cho PDF để mọi lần đọc đều tìm đúng bản đã kết xuất, kể cả sau khi thay tệp.
const pdfRequestId = (key: string) => officeUploadId(key, "pc01-pdf");

export async function getContractSource(tx: Tx, contractId: number, companyId: number, sourceId: number) {
  const where = { company_id: companyId, hop_dong_id: contractId };
  const source = await tx.tep_hop_dong.findFirst({ where: { ...where, id: sourceId, loai_tep: { in: ["NGUON", "LAM_VIEC"] } } });
  if (!source || ![pdfType, contractWordType].includes(source.loai_mime))
    throw new ContractFileError("Thiếu tệp gốc của hợp đồng.");
  return source;
}

export function findContractPdf(tx: Tx, contractId: number, companyId: number, key: string) {
  return tx.tep_hop_dong.findFirst({ where: {
    company_id: companyId, hop_dong_id: contractId,
    loai_tep: "PDF_TRINH", loai_mime: pdfType, ma_yeu_cau: pdfRequestId(key),
  } });
}

export async function getContractFilePair(tx: Tx, contractId: number, companyId: number, sourceId: number) {
  const source = await getContractSource(tx, contractId, companyId, sourceId);
  const pdf = source.loai_mime === pdfType ? source : await findContractPdf(tx, contractId, companyId, source.khoa_luu_tru);
  if (!pdf) throw new ContractFileError("Bản PDF chưa đồng bộ với nháp Word. Hãy chờ hoặc thử tạo lại PDF trước khi trình.");
  await readContractBytes(source);
  if (source.id !== pdf.id) await readContractBytes(pdf);
  return { source, pdf };
}

// Chỉ giữ mã phiên, không ghi vé đăng nhập hoặc JWT trong tệp khóa.
// Tất cả thao tác đổi khóa, thay tệp và trình đều khóa cùng hàng hop_dong trước.
const leaseDir = () => path.join(root(), "office");
const leasePath = (contractId: number, fileId: number) => path.join(leaseDir(), `${contractId}-${fileId}`);
export async function contractOfficeLease(contractId: number, fileId: number) {
  try { return z.string().uuid().parse(await readFile(leasePath(contractId, fileId), "utf8")); }
  catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw new ContractFileError("Không xác minh được trạng thái lưu của ONLYOFFICE.");
  }
}
export async function startContractOfficeLease(contractId: number, fileId: number) {
  const active = await contractOfficeLease(contractId, fileId);
  if (active) return active;
  await mkdir(leaseDir(), { recursive: true, mode: 0o700 });
  const id = randomUUID();
  await writeFile(leasePath(contractId, fileId), id, { flag: "wx", mode: 0o600 });
  return id;
}
export async function releaseContractOfficeLease(contractId: number, fileId: number, id: string) {
  if (await contractOfficeLease(contractId, fileId) === id) await rm(leasePath(contractId, fileId));
}
export async function assertContractOfficeClosed(contractId: number, sourceId: number) {
  if (await contractOfficeLease(contractId, sourceId))
    throw new ContractFileError("ONLYOFFICE đang mở hoặc chưa lưu xong. Đóng các cửa sổ soạn thảo và chờ bản lưu về ERP.");
}

export async function contractCreator(tx: Tx, user: SessionUser) {
  const actor = await currentActor(tx, user, "CONTRACT", "CREATE");
  if (!actor.isActiveEmployee || !actor.employeeId || !actor.departmentId || actor.employeeId !== user.employeeId)
    throw new ContractFileError("Tài khoản cần gắn với người lập đang làm việc và có phòng công tác.");
  return { ...user, ...actor, employeeId: actor.employeeId, departmentId: actor.departmentId };
}

export async function editableContract(tx: Tx, user: SessionUser, contractId: number, lock = false,
  purpose: "draft" | "resolution" | "negotiated" | "preview" | "office" = "draft") {
  if (lock) {
    await tx.$queryRaw`SELECT id FROM chung.tai_khoan WHERE id=${user.userId} AND company_id=${user.companyId} FOR NO KEY UPDATE`;
    await tx.$queryRaw`SELECT id FROM hop_dong.hop_dong WHERE id=${contractId} AND company_id=${user.companyId} FOR UPDATE`;
  }
  const actor = await contractCreator(tx, user);
  const row = await tx.hop_dong.findFirst({
    where: { id: contractId, ...createdContracts(actor), OR: [
      { trang_thai: { in: ["NHAP", "BO_SUNG"] }, phien_ban_chot_muc_1_id: null },
      { trang_thai: "THUONG_THAO", phien_ban_chot_muc_1_id: { not: null } },
    ] },
    select: { id: true, company_id: true, ma: true, phien_ban_ghi: true, tep_lam_viec_id: true, trang_thai: true,
      department_id: true, luong_duyet_noi_bo: true, dot_xu_ly: true, so_phien_ban_hien_tai: true },
  });
  if (!row) throw new ContractFileError("Hồ sơ đã chuyển bước hoặc bạn không có quyền sửa.");
  // Word chỉ làm việc trên bản sao sau khi người lập đã chốt bản đi thương thảo.
  if (purpose === "office" && row.trang_thai !== "THUONG_THAO")
    throw new ContractFileError("Tệp gốc đã khóa từ khi tải lên. Không thể chỉnh sửa trực tiếp.");
  if (row.trang_thai !== "NHAP" && !(await contractScopes(tx, actor, contractId)).pendingIds.has(contractId))
    throw new ContractFileError("Hồ sơ không còn ở lượt xử lý của người lập.");
  let stage:Awaited<ReturnType<typeof readNegotiationStage>> | undefined;
  if (row.trang_thai === "THUONG_THAO") {
    if (purpose === "draft")
      throw new ContractFileError("Đã duyệt thẩm định. Chỉ được xác nhận toàn bộ chỉnh sửa hoặc tải bản sau thương thảo.");
    if (purpose === "negotiated" || purpose === "office") {
      stage = await readNegotiationStage(tx, row);
      if (stage !== "ready" && stage !== "external")
        throw new ContractFileError("Hãy xử lý hết đề xuất và chốt bản đi thương thảo trước khi tải bản mới.");
    }
  } else if (purpose === "negotiated") {
    throw new ContractFileError("Hồ sơ chưa đến bước thương thảo.");
  }
  return { row, actor, stage };
}

export async function assertCanAttach(tx: Tx, row: Awaited<ReturnType<typeof editableContract>>["row"]) {
  if (!row.tep_lam_viec_id || row.trang_thai === "THUONG_THAO") return;
  if (row.trang_thai !== "BO_SUNG")
    throw new ContractFileError("Bản soạn thảo đã khóa. Không thể thay tệp gốc sau khi lưu.");
  const stage = await readNegotiationStage(tx, row);
  if (stage === "decide" || stage === "seal")
    throw new ContractFileError("Hồ sơ có chỉnh sửa bắt buộc. Hãy trình lại để áp dụng toàn bộ chỉnh sửa.");
}

// Danh sách tự đối chiếu chỉ để đọc. Nháp bôi đen trên ERP còn lưu các
// chỉnh sửa có thể làm lại, nên phải giữ riêng khi người lập đổi cách sửa.
export function assertNegotiationSource(file: tep_hop_dong, stage: Awaited<ReturnType<typeof readNegotiationStage>> | undefined, office: boolean) {
  if (office && file.loai_mime !== contractWordType)
    throw new ContractFileError("Tệp PDF đã khóa. Chỉ có thể sửa bản sao Word sau thương thảo.");
  if (stage === "external" && file.thay_doi_thuong_thao && !isWordComparison(file.thay_doi_thuong_thao))
    throw new ContractFileError("Hãy bỏ nháp sửa trên ERP trước khi đổi cách sửa.");
}

export type ContractTemplate = { templateId: number; templateRevision: number };
const allowedTemplates = [{ ten_tep_goc: { endsWith: ".docx", mode: "insensitive" as const } },
  { ten_tep_goc: { endsWith: ".pdf", mode: "insensitive" as const } }];
export const templateScope = (user: SessionUser) => ({ ...documentReadScope(user), OR: allowedTemplates });

async function templateFile(tx: Tx, actor: SessionUser, template: ContractTemplate, lock = false) {
  if (lock) await tx.$queryRaw`SELECT id FROM chung.tai_lieu WHERE id=${template.templateId} AND company_id=${actor.companyId} FOR UPDATE`;
  const row = await tx.tai_lieu.findFirst({
    where: { id: template.templateId, ...templateScope(actor) },
    select: { ten: true, ten_tep_goc: true, khoa_luu_tru: true, sha256: true, kich_thuoc: true,
      phien_ban: { orderBy: { id: "desc" }, take: 1, select: { id: true, khoa_luu_tru: true, sha256: true, kich_thuoc: true } } },
  });
  if (!row || (row.phien_ban[0]?.id ?? 0) !== template.templateRevision)
    throw new ContractFileError("Mẫu đã đổi hoặc không còn khả dụng. Hãy chọn lại.");
  return { name: documentFilename(row.ten, row.ten_tep_goc), file: row.phien_ban[0] ?? row };
}

export async function contractTemplateBytes(tx: Tx, user: SessionUser, template: ContractTemplate) {
  const { name, file } = await templateFile(tx, user, template);
  if (file.kich_thuoc > contractFileLimit) throw new ContractFileError("Mẫu vượt 10 MiB.");
  const bytes = await readDocument(file.khoa_luu_tru);
  if (bytes.length !== file.kich_thuoc || sha(bytes) !== file.sha256)
    throw new ContractFileError("Nội dung mẫu không khớp bản đã lưu.");
  return { name, bytes };
}

const fileId = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(z.number().max(2147483647));
const newSource = z.union([
  z.object({ file: z.instanceof(File).refine(f => f.size > 0 && f.size <= contractFileLimit) }).strict(),
  z.object({ templateId: fileId, templateRevision: z.union([fileId, z.literal("0").transform(() => 0)]) }).strict(),
]);

// Trước khi lưu, tệp tải lên chỉ nằm trong yêu cầu hiện tại. Lần lưu gửi lại
// cùng tệp, đối chiếu mã băm để không gắn nhầm bản người lập đã kiểm tra.
export async function newContractSource(user: SessionUser, form: FormData, mode: "read" | "save") {
  if (!(form instanceof FormData) || new Set(form.keys()).size !== Array.from(form.keys()).length)
    throw new ContractFileError("Yêu cầu nhập tệp không hợp lệ.");
  const metaKey = mode === "read" ? "aiRequestId" : "sha256";
  const data = Object.fromEntries(form);
  const meta = (mode === "read" ? z.string().uuid() : z.string().regex(/^[a-f0-9]{64}$/)).safeParse(data[metaKey]);
  delete data[metaKey];
  const parsed = newSource.safeParse(data);
  if (!meta.success || !parsed.success) throw new ContractFileError("Chọn lại một tệp DOCX hoặc PDF tối đa 10 MiB.");
  const actor = await contractCreator(db, user);
  const template = "templateId" in parsed.data ? parsed.data : undefined;
  const { name, bytes } = "file" in parsed.data
    ? { name: parsed.data.file.name, bytes: Buffer.from(await parsed.data.file.arrayBuffer()) }
    : await contractTemplateBytes(db, actor, parsed.data);
  const sha256 = sha(bytes);
  if (mode === "save" && sha256 !== meta.data)
    throw new ContractFileError("Tệp đã thay đổi sau khi đọc. Hãy chọn lại tệp trước khi lưu.");
  return { name, bytes, template, sha256, aiRequestId: mode === "read" ? meta.data : undefined };
}

export async function checkContractTemplate(tx: Tx, actor: SessionUser, template: ContractTemplate, sha256: string, lock = false) {
  const current = await templateFile(tx, actor, template, lock);
  if (current.file.sha256 !== sha256) throw new ContractFileError("Mẫu đã thay đổi. Hãy chọn lại.");
}

function sourceInfo(name: string, bytes: Buffer) {
  const safeName = safeAttachmentName(name);
  if (!/\.(docx|pdf)$/i.test(safeName) || !bytes.length || bytes.length > contractFileLimit)
    throw new ContractFileError("Chọn tệp DOCX hoặc PDF có nội dung, tối đa 10 MiB.");
  return { safeName, isDocx: /\.docx$/i.test(safeName) };
}

async function validatePdf(preview: Buffer) {
  try {
    if (preview.subarray(0, 5).toString() !== "%PDF-") throw Error();
    const inspected = await runDocumentWorker("inspect_pdf", {}, [{ bytes: preview }]);
    if (!inspected.pdf?.pages) throw Error();
  } catch {
    throw new ContractFileError(`PDF không đọc được, có mật khẩu hoặc vượt ${DOCUMENT_LIMITS.pdf.maxPages} trang.`);
  }
}

export async function validateNewContractFile(name: string, bytes: Buffer) {
  const { isDocx } = sourceInfo(name, bytes);
  if (isDocx) {
    try { await validateEditableOffice(await contractWordPreview(bytes), "docx", false, { allowFooterPageNumber: "complex" }); }
    catch (err) {
      throw new ContractFileError(err instanceof AttachmentError ? err.message : "Không đọc được tệp Word này.");
    }
  } else await validatePdf(bytes);
  return { pdf: !isDocx };
}

// Ghi đè là một phần của giao dịch nộp bản mới, kể cả khi lần lưu
// thất bại sau khi đã dọn nháp. Giữ nguyên phản hồi và các lượt khác.
export async function clearTurnDrafts(tx:Tx, user:SessionUser, contractId:number, turnId:number, confirmed:boolean, pdfIds?:number[]) {
  // Ghi chú của nháp Pháp chế đã gỡ không thuộc văn bản đang mở.
  const where = {company_id:user.companyId,hop_dong_id:contractId,luot_xu_ly_id:turnId,
    ...(pdfIds && {OR:[{tep_id:null},{tep_id:{in:pdfIds}}]}),
    tai_khoan_tao_id:user.userId,nhan_su_tao_id:user.employeeId!,trang_thai:"MO",parent_id:null};
  if (!confirmed) {
    if (await tx.y_kien_hop_dong.findFirst({where,select:{id:true}}))
      throw new ContractFileError("Lượt này có ghi chú hoặc chỉnh sửa. Hãy tải lại hồ sơ và xác nhận ghi đè.");
    return 0;
  }
  return (await tx.y_kien_hop_dong.updateMany({where,data:{trang_thai:"DA_XOA"}})).count;
}

type WriteInput = {
  overwrite?:boolean;
  contractId: number; requestId: string; name: string; bytes: Buffer;
} & ({ revision: number; template?: ContractTemplate; office?: never; purpose?: "negotiated" } |
  { office: { fileId: number; mime: string }; revision?: never; template?: never; purpose?: never });

export type PreparedContractFile = { safeName: string; mime: string; source: FileDigest; pdf: FileDigest | null };

// Điểm xuất duy nhất cho Word của PC01. Kiểm tra trước khi đối chiếu, lưu hoặc
// đóng QR. Không chạy trên PDF tải trực tiếp hay xuất lại PDF đã duyệt.
export async function renderWordPdf(bytes: Buffer, access?: PreviewAccess, exportBookmarkDestinations = false) {
  const { inspectWordLayout, checkContractPreview } = await import("./contract-preview-layout");
  let layout: Awaited<ReturnType<typeof inspectWordLayout>> | undefined;
  let preview: Buffer;
  try {
    const word = await contractWordPreview(bytes, async (doc, zip) => {
      layout = await inspectWordLayout(doc, zip).catch(() => undefined);
    });
    preview = await convertOfficeToPdf(word, "docx", { allowFooterPageNumber: "complex", exportBookmarkDestinations });
  } catch (err) {
    throw new ContractFileError("Không thể tạo PDF từ Word. " + (err instanceof AttachmentError ? err.message : "Hãy thử lại hoặc chọn tệp PDF."));
  }
  await validatePdf(preview);
  return checkContractPreview(layout, preview, validatePdf, access ? async evidence => {
    const { suggestPreviewCheck } = await import("./contract-preview-advice");
    return suggestPreviewCheck(access, evidence);
  } : undefined);
}

// Chỉ giữ các tệp mà giao dịch đã gắn vào hồ sơ, kể cả khi hai tiến trình cùng lưu.
export async function withStoredFiles<T extends { duplicate: boolean }>(
  persist: (store: StoreFile) => Promise<T>,
) {
  const stored: string[] = [];
  async function store(content: Buffer, warning?: PreviewWarning) {
    const key = randomUUID();
    await writeFile(diskPath(key), content, { mode: 0o600, flag: "wx" });
    stored.push(key);
    // Khóa của PDF, tách khỏi khóa đồng bộ trên Word. Không ghi nội dung hợp đồng.
    if (warning) await writeFile(contractPreviewMarker(key), warning, { mode: 0o600, flag: "wx" });
    return { khoa_luu_tru: key, kich_thuoc: content.length, sha256: sha(content) };
  }
  // Việc đổi Word sang PDF có thể mất thời gian. Không giữ khóa DB khi chạy LibreOffice.
  try {
    await mkdir(root(), { recursive: true, mode: 0o700 });
    const result = await persist(store);
    if (!result.duplicate) stored.length = 0;
    return result;
  } finally {
    // Trường hợp mất kết nối lúc commit, chỉ bỏ tệp sau khi chắc chắn DB không dùng.
    for (const key of stored) {
      try {
        if (!await db.tep_hop_dong.findUnique({ where: { khoa_luu_tru: key }, select: { id: true } })) {
          await rm(diskPath(key), { force: true });
          await rm(contractPreviewMarker(key), { force: true });
        }
      } catch { /* Giữ để đối chiếu khi kho tệp hoặc DB hoạt động trở lại. */ }
    }
  }
}

export async function withPreparedContractFile<T extends { duplicate: boolean }>(
  { name, bytes, access }: { name: string; bytes: Buffer; access?: PreviewAccess },
  persist: (file: PreparedContractFile, pdf: Buffer | undefined, store: StoreFile) => Promise<T>,
  mode: "import" | "draftWord" | "negotiation" = "import",
) {
  const { safeName, isDocx } = sourceInfo(name, bytes);
  let preview: Buffer | undefined;
  let warning: PreviewWarning | undefined;
  if (mode === "draftWord") {
    if (!isDocx) throw new ContractFileError("Bản lưu phải là tệp Word.");
    await validateNewContractFile(name, bytes);
  } else if (isDocx) {
    ({ bytes: preview, warning } = await renderWordPdf(bytes, access, mode === "negotiation"));
  } else await validatePdf(bytes);
  return withStoredFiles(async store => persist({
    safeName, mime: isDocx ? contractWordType : pdfType,
    source: await store(bytes), pdf: preview ? await store(preview, warning) : null,
  }, isDocx ? preview : bytes, store));
}

export async function withRenderedContractPdf<T extends { duplicate: boolean }>(
  word: Buffer, persist: (pdf: FileDigest) => Promise<T>, access: PreviewAccess,
) {
  const result = await renderWordPdf(word, access);
  return withStoredFiles(async store => persist(await store(result.bytes, result.warning)));
}

export function insertContractPdf(tx: Tx, source: tep_hop_dong, pdf: FileDigest) {
  const { company_id, hop_dong_id, tai_khoan_tao_id } = source;
  return tx.tep_hop_dong.create({ data: {
    company_id, hop_dong_id, tai_khoan_tao_id, ...pdf, loai_tep: "PDF_TRINH", loai_mime: pdfType,
    ten_tep_goc: source.ten_tep_goc.replace(/\.docx$/i, ".pdf"), ma_yeu_cau: pdfRequestId(source.khoa_luu_tru),
  } });
}

export async function insertContractFile(tx: Tx, actor: SessionUser, contractId: number, requestId: string,
  { safeName, mime, source, pdf }: PreparedContractFile, changes?: Prisma.InputJsonObject) {
  const owner = { company_id: actor.companyId, hop_dong_id: contractId, tai_khoan_tao_id: actor.userId };
  const file = await tx.tep_hop_dong.create({ data: { ...owner, ...source, loai_tep: "LAM_VIEC",
    ten_tep_goc: safeName, loai_mime: mime, ma_yeu_cau: requestId, thay_doi_thuong_thao: changes } });
  if (pdf) await insertContractPdf(tx, file, pdf);
  return file;
}

// So sánh cả tệp để phân biệt trường hợp chỉ dàn lại trang với tệp không đổi.
export async function sameNegotiationFile(tx: Tx, row: Awaited<ReturnType<typeof editableContract>>["row"], sha256: string) {
  return !!await tx.phien_ban_hop_dong.findFirst({
    where: { company_id: row.company_id, hop_dong_id: row.id, so_phien_ban: row.so_phien_ban_hien_tai, tep_nguon: { sha256 } },
    select: { id: true },
  });
}

export async function writeContractFile(user: SessionUser, input: WriteInput) {
  const { contractId, requestId, office, template } = input;
  if (input.purpose && (template || office)) throw new ContractFileError("Bản sau thương thảo phải là tệp tải lên.");
  if (office && office.mime !== contractWordType) throw new ContractFileError("Tệp PDF đã khóa.");
  const word = input.purpose === "negotiated" && /\.docx$/i.test(input.name)
    ? await (await import("./contract-word-revisions")).processLegalWordUpload(input.bytes) : undefined;
  const bytes = word?.bytes ?? input.bytes;
  const access: PreviewAccess = { user, check: async tx => {
    const { row } = await editableContract(tx, user, contractId, false, office ? "office" : input.purpose);
    if (office ? row.tep_lam_viec_id !== office.fileId : row.phien_ban_ghi !== input.revision)
      throw new ContractFileError("Hồ sơ vừa thay đổi.");
  } };
  const result = await withPreparedContractFile({ name:input.name, bytes, access }, async (prepared, pdf, store) => {
    const raw = word?.hasTrackedChanges ? await store(input.bytes) : undefined;
    // Cả tệp tải lại và bản Word trả về từ ONLYOFFICE đều so với bản chốt
    // cùng lượt. Dựng PDF và đối chiếu trước khi khóa hồ sơ để ghi.
    const comparison = (input.purpose === "negotiated" || office) && prepared.mime === contractWordType && pdf
      ? await (await import("./contract-negotiation-comparison")).prepareWordComparison(user, contractId, bytes, pdf)
      : undefined;
    return db.$transaction(async tx => {
      const { row, actor, stage } = await editableContract(tx, user, contractId, true, office ? "office" : input.purpose);
      const owner = { company_id: actor.companyId, hop_dong_id: contractId, tai_khoan_tao_id: actor.userId };
      const sameAsBaseline = (input.purpose === "negotiated" || !!office) && await sameNegotiationFile(tx, row, prepared.source.sha256);
      const prior = await tx.tep_hop_dong.findFirst({ where: { ...owner, ma_yeu_cau: requestId, loai_tep: "LAM_VIEC" } });
      if (prior) {
        if (prior.sha256 !== prepared.source.sha256 || prior.id !== row.tep_lam_viec_id)
          throw new ContractFileError("Yêu cầu đã dùng cho lần lưu khác. Hãy tải lại hồ sơ.");
        return { fileId: prior.id, revision: row.phien_ban_ghi, duplicate: true, sameAsBaseline };
      }
      await assertCanAttach(tx, row);
      if (comparison && comparison.baseVersion !== row.so_phien_ban_hien_tai)
        throw new ContractFileError("Bản đi thương thảo vừa thay đổi. Hãy tải lại hồ sơ.");
      if ((office || (stage === "external" && !input.overwrite)) && row.tep_lam_viec_id)
        assertNegotiationSource(await getContractSource(tx, row.id, row.company_id, row.tep_lam_viec_id), stage, !!office);
      if (office) {
        if (office.mime !== prepared.mime || office.fileId !== row.tep_lam_viec_id ||
          await contractOfficeLease(contractId, office.fileId) !== requestId)
          throw new ContractFileError("Phiên chỉnh sửa này đã hết hiệu lực hoặc định dạng tệp đã thay đổi.");
      } else {
        if (input.revision !== row.phien_ban_ghi)
          throw new ContractFileError("Hồ sơ vừa thay đổi. Hãy tải lại trước khi thay tệp.");
        if (row.tep_lam_viec_id) await assertContractOfficeClosed(contractId, row.tep_lam_viec_id);
        if (template) await checkContractTemplate(tx, actor, template, prepared.source.sha256, true);
      }
      let cleared = 0;
      if (input.purpose === "negotiated") {
        const turn = await tx.luot_xu_ly_hop_dong.findFirstOrThrow({where:{
          company_id:row.company_id,hop_dong_id:contractId,dot_xu_ly:row.dot_xu_ly,buoc:"THUONG_THAO",
          trang_thai:"CHO_XU_LY",ket_thuc_luc:null,tai_khoan_nhan_id:actor.userId,nhan_su_nhan_id:actor.employeeId,
          phien_ban:{so_phien_ban:row.so_phien_ban_hien_tai},
        },select:{id:true}});
        if (stage === "external" && !input.overwrite) throw new ContractFileError("Hãy xác nhận ghi đè bản nháp sau thương thảo.");
        cleared = await clearTurnDrafts(tx,actor,contractId,turn.id,!!input.overwrite);
        if (raw) await tx.tep_hop_dong.create({data:{
          ...owner,...raw,loai_tep:"TAI_LIEU_KEM",loai_mime:contractWordType,ten_tep_goc:prepared.safeName,
          ma_yeu_cau:randomUUID(),nhom_tai_lieu:randomUUID(),luot_xu_ly_id:turn.id,
        }});
      }
      const file = await insertContractFile(tx, actor, contractId, requestId, prepared, sameAsBaseline ? undefined : comparison);
      const updated = await tx.hop_dong.update({ where: { id: row.id, company_id: actor.companyId, phien_ban_ghi: row.phien_ban_ghi },
        data: { tep_lam_viec_id: file.id, phien_ban_ghi: { increment: 1 } }, select: { phien_ban_ghi: true } });
      await tx.nhat_ky_hoat_dong.create({ data: {
        company_id: actor.companyId, account_id: actor.userId, ten_dang_nhap: actor.username, ho_ten: actor.fullName,
        phan_he: "CONTRACT", hanh_dong: "UPDATE", doi_tuong_id: String(row.id), ten_doi_tuong: row.ma,
        mo_ta: office ? "Lưu bản Word sau thương thảo từ ONLYOFFICE"
          : template ? "Sao chép mẫu vào hồ sơ hợp đồng" : input.purpose ? "Tải bản sau thương thảo" : "Tải văn bản hợp đồng",
        du_lieu_moi: { tep_id: file.id, so_y_kien_ghi_de:cleared, phien_ban_ghi: updated.phien_ban_ghi, mau_id: template?.templateId ?? null },
      } });
      return { fileId: file.id, revision: updated.phien_ban_ghi, duplicate: false, sameAsBaseline };
    });
  });
  return { fileId: result.fileId, revision: result.revision, ...(result.sameAsBaseline && { sameAsBaseline: true }) };
}
