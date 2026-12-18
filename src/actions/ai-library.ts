"use server";

import { createHash, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession, type SessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { currentAccountActor } from "@/lib/rbac-server";
import { documentAreas, documentFilename } from "@/lib/document-library";
import { readDocument, storeDocument, discardDocument } from "@/lib/document-storage";
import { ChatMetadataSchema, type ChatTrace } from "@/lib/ai-chat";
import { assertChatSources } from "@/lib/ai-chat-server";
import { normalizeSearchText } from "@/lib/search-text";
import {
  AiLibraryProposalSchema, canUseLibraryTool, LibraryInspectSchema, LibraryPrepareSchema,
  LibrarySearchSchema, type AiLibraryProposal, type AiLibraryResult,
} from "@/lib/ai-library";
import type { AiJob } from "@/lib/validations/ai-governance";
import { inspectWeeklyWorkbook, rollWeeklyWorkbook, WeeklyWorkbookError } from "@/lib/weekly-workbook";
import { DOCUMENT_LIMITS } from "@/lib/shared/document-limits";

type Tx = Prisma.TransactionClient;
class LibraryError extends Error {}
const unavailable = "Tài liệu không còn trong thư viện bạn được xem.";
const stale = "Tài liệu nguồn đã thay đổi. Hãy lập lại đề xuất từ bản đã lưu mới nhất.";
const pageSize = 20;
function message(error: unknown) {
  if (error instanceof LibraryError || error instanceof WeeklyWorkbookError) return error.message;
  if (error instanceof z.ZodError) {
    if (error.issues.some(issue => issue.path[0] === "filename"))
      return "Hãy chọn một tên tệp .xlsx mới, tối đa 255 ký tự và không kèm đường dẫn.";
    return "Kiểm tra ngày đầu kỳ, tên trang tính và địa chỉ một ô ghi khoảng ngày hoặc hai ô bắt đầu, kết thúc.";
  }
  return "Chưa xử lý được tài liệu. Hãy kiểm tra thư viện và thử lại.";
}

async function searchDocuments(session: SessionUser, input: unknown, trace: ChatTrace) {
  const p = LibrarySearchSchema.parse(input);
  const areas = documentAreas(session);
  const tab = { company: "chung", department: "phong", personal: "ca-nhan", all: "all" }[p.area];
  const allowed = p.area === "all" ? areas : areas.filter(area => area.tab === tab);
  if (!allowed.length) throw new LibraryError("Bạn chưa có khu vực tài liệu này.");
  if (p.area !== "all") trace.filters.areaKey = allowed[0].key;
  const formats = { xlsx: ["xlsx"], docx: ["docx"], pdf: ["pdf"], image: ["png", "jpg", "jpeg"], all: [] }[p.fileType];
  const terms = normalizeSearchText(p.search).replace(/\bbao cao\b/g, "bc").split(/\s+/).filter(Boolean);
  // Chuẩn hóa giống ô tìm kiếm tiếng Việt, kể cả tên file lưu dưới dạng "BC tuan".
  // Lọc/phân trang ngay trong PostgreSQL để không đọc toàn bộ kho về máy chủ.
  const normalizedName = Prisma.sql`replace(translate(regexp_replace(normalize(lower(d.ten || ' ' || d.ten_tep_goc), NFD), ${'[\u0300-\u036f]'}, '', 'g'), 'đ', 'd'), 'bao cao', 'bc')`;
  const rows = await db.$queryRaw<Array<{
    id: number; title: string; filename: string; area: string; folder: string | null; folderId: number | null; updated: Date;
  }>>`
    SELECT d.id, d.ten AS title, d.ten_tep_goc AS filename, d.khu_vuc AS area,
           f.ten AS folder, d.thu_muc_id AS "folderId", d.updated_at AS updated
    FROM chung.tai_lieu d
    LEFT JOIN chung.thu_muc_tai_lieu f ON (f.id, f.company_id, f.khu_vuc) = (d.thu_muc_id, d.company_id, d.khu_vuc)
    WHERE d.company_id = ${session.companyId} AND d.deleted_at IS NULL
      AND d.khu_vuc IN (${Prisma.join(allowed.map(area => area.key))})
      ${formats.length ? Prisma.sql`AND lower(substring(d.ten_tep_goc from '[^.]+$')) IN (${Prisma.join(formats)})` : Prisma.empty}
      ${terms.length ? Prisma.sql`AND ${Prisma.join(terms.map(t => Prisma.sql`strpos(${normalizedName}, ${t}) > 0`), " AND ")}` : Prisma.empty}
    ORDER BY d.updated_at DESC, d.id DESC
    LIMIT ${pageSize + 1} OFFSET ${(p.page - 1) * pageSize}
  `;
  const visible = rows.slice(0, pageSize);
  const paths = await libraryFolderPaths(session.companyId, allowed.map(a => a.key), visible.flatMap(row => row.folderId ? [row.folderId] : []));
  for (const row of visible) if (row.folderId) row.folder = paths.get(row.folderId) ?? row.folder;
  trace.references = [{ kind: "libraryDocuments", ids: visible.map(row => row.id) }];
  trace.libraryLinks = visible.map(row => ({
    id: row.id, title: row.title, location: [allowed.find(area => area.key === row.area)?.label, row.folder].filter(Boolean).join(" / "),
    ...(!/\.(?:xlsx|docx)$/i.test(row.filename) && { download: true }),
  }));
  return { rows: visible.map(row => ({
    id: row.id, title: row.title, filename: row.filename, folderId: row.folderId, folder: row.folder,
    area: allowed.find(area => area.key === row.area)?.label, updated: row.updated.toISOString(),
  })), nextPage: rows.length > pageSize ? p.page + 1 : null };
}

// File uploads and ONLYOFFICE versions are immutable blobs. Read the latest committed
// version, and pin the copy to both its revision and the document's folder/version.
async function sourceFile(tx: Tx, session: SessionUser, id: number, write: boolean) {
  const areas = documentAreas(session);
  const row = await tx.tai_lieu.findFirst({
    where: { id, company_id: session.companyId, deleted_at: null, khu_vuc: { in: areas.map(a => a.key) } },
    select: { id: true, ten: true, ten_tep_goc: true, khu_vuc: true, thu_muc_id: true, updated_at: true,
      sha256: true, khoa_luu_tru: true, kich_thuoc: true,
      phien_ban: { orderBy: { id: "desc" }, take: 1, select: { id: true, sha256: true, khoa_luu_tru: true, kich_thuoc: true } },
    },
  });
  if (!row) throw new LibraryError(unavailable);
  if (!/\.xlsx$/i.test(row.ten_tep_goc)) throw new LibraryError("Chọn báo cáo nguồn ở định dạng Excel .xlsx.");
  const area = areas.find(area => area.key === row.khu_vuc)!;
  if (write && !area.write) throw new LibraryError("Bạn có quyền xem tài liệu này. Để tạo bản tuần mới, cần quyền đăng tài liệu tại cùng khu vực.");
  const revision = row.phien_ban[0] ?? row;
  return { id, title: row.ten, filename: documentFilename(row.ten, row.ten_tep_goc), key: revision.khoa_luu_tru, sha: revision.sha256,
    size: revision.kich_thuoc, area, folderId: row.thu_muc_id, version: row.updated_at.toISOString(), revision: row.phien_ban[0]?.id ?? 0 };
}
type Source = Awaited<ReturnType<typeof sourceFile>>;

async function loadBytes(source: Source) {
  if (source.size <= 0 || source.size > DOCUMENT_LIMITS.files.maxBytes) throw new LibraryError("Bản Excel vượt dung lượng của thư viện.");
  const bytes = await readDocument(source.key);
  if (bytes.length !== source.size || createHash("sha256").update(bytes).digest("hex") !== source.sha)
    throw new LibraryError("Tệp lưu trên máy chủ chưa khớp với phiên bản trong thư viện. Hãy nhờ quản trị viên kiểm tra.");
  return bytes;
}
// Resolve just the selected folders and ancestors, including identically named leaves.
async function libraryFolderPaths(companyId: number, areas: string[], folderIds: number[]) {
  const ids = [...new Set(folderIds)];
  if (!ids.length) return new Map<number, string>();
  const rows = await db.$queryRaw<Array<{ id: number; label: string }>>`
    WITH RECURSIVE paths AS (
      SELECT f.id AS leaf, f.parent_id, f.company_id, f.khu_vuc, f.ten::text AS label, ARRAY[f.id] AS seen
      FROM chung.thu_muc_tai_lieu f
      WHERE f.company_id = ${companyId} AND f.khu_vuc IN (${Prisma.join(areas)}) AND f.id IN (${Prisma.join(ids)})
      UNION ALL
      SELECT p.leaf, f.parent_id, f.company_id, f.khu_vuc, f.ten || ' / ' || p.label, p.seen || f.id
      FROM paths p JOIN chung.thu_muc_tai_lieu f
        ON (f.id, f.company_id, f.khu_vuc) = (p.parent_id, p.company_id, p.khu_vuc)
      WHERE NOT f.id = ANY(p.seen)
    )
    SELECT leaf AS id, label FROM paths WHERE parent_id IS NULL
  `;
  return new Map(rows.map(row => [row.id, row.label]));
}
async function folderPath(session: SessionUser, source: Source) {
  if (!source.folderId) return "Thư mục gốc";
  const paths = await libraryFolderPaths(session.companyId, [source.area.key], [source.folderId]);
  const label = paths.get(source.folderId);
  if (!label) throw new LibraryError(stale);
  return label;
}
async function ensureNewFilename(tx: Tx, companyId: number, source: Source, filename: string) {
  const name = { equals: filename, mode: "insensitive" as const };
  const exists = await tx.tai_lieu.findFirst({
    where: { company_id: companyId, deleted_at: null, khu_vuc: source.area.key, thu_muc_id: source.folderId,
      OR: [{ ten: name }, { ten_tep_goc: name }] }, select: { id: true },
  });
  if (exists) throw new LibraryError("Thư mục này đã có tài liệu cùng tên. Hãy mở tệp hiện có hoặc chọn một tên mới.");
}
function sourceMatches(source: Source, proposal: AiLibraryProposal) {
  return source.id === proposal.sourceId && source.version === proposal.sourceVersion && source.sha === proposal.sourceSha256
    && source.revision === proposal.sourceRevision && source.folderId === proposal.folderId && source.area.key === proposal.areaKey;
}

export async function executeAiLibraryTool(name: string, input: unknown, job: AiJob = "GENERAL", selectedDocumentId?: number): Promise<{
  output: unknown; trace: ChatTrace; proposal?: AiLibraryProposal;
}> {
  const trace: ChatTrace = { tool: name, filters: {}, references: [] };
  try {
    const session = await getSession();
    if (!session || !canUseLibraryTool(session, job, name)) throw new LibraryError("Bạn chưa có quyền dùng thao tác tài liệu này.");
    if (name === "search_library_documents") return { trace, output: await searchDocuments(session, input, trace) };
    const prepare = name === "prepare_library_weekly_report";
    const p = prepare ? LibraryPrepareSchema.parse(input) : undefined;
    const sourceId = p?.sourceId ?? LibraryInspectSchema.parse(input).id;
    if (selectedDocumentId !== undefined && sourceId !== selectedDocumentId)
      throw new LibraryError(`Người dùng đã chọn tài liệu thư viện ID ${selectedDocumentId}. Hãy dùng ID này cho tệp nguồn.`);
    const source = await sourceFile(db, session, sourceId, prepare);
    trace.filters.areaKey = source.area.key;
    trace.references = [{ kind: "libraryDocuments", ids: [source.id] }];
    trace.libraryLinks = [{ id: source.id, title: source.title }];
    const bytes = await loadBytes(source);
    if (!p) return { trace, output: { id: source.id, title: source.title, savedRevision: source.revision, ...await inspectWeeklyWorkbook(bytes) } };
    const options = { ...(p.sheet && { sheet: p.sheet }), ...(p.cells && { cells: p.cells }), ...(p.targetStart && { targetStart: p.targetStart }) };
    const report = await rollWeeklyWorkbook(bytes, source.filename, options);
    const proposal = AiLibraryProposalSchema.parse({
      sourceId: source.id, sourceTitle: source.title, sourceVersion: source.version, sourceRevision: source.revision, sourceSha256: source.sha,
      areaKey: source.area.key, areaLabel: source.area.label, folderId: source.folderId, folderLabel: await folderPath(session, source),
      filename: p.filename ?? report.filename, sourceStart: report.sourceStart, sourceEnd: report.sourceEnd,
      targetStart: report.targetStart, targetEnd: report.targetEnd, changes: report.changes, options,
    });
    await ensureNewFilename(db, session.companyId, source, proposal.filename);
    return { trace, output: { awaitingConfirmation: true }, proposal };
  } catch (error) {
    return { trace, output: { error: message(error) } };
  }
}

type Confirmation = { conversationId: number; requestId: string };
async function savedProposal(tx: Tx, session: SessionUser, p: Confirmation) {
  const owner = { company_id: session.companyId, account_id: session.userId };
  const row = await tx.tin_nhan_ai.findFirst({
    where: { hoi_thoai_id: p.conversationId, company_id: session.companyId, hoi_thoai: owner, ma_yeu_cau: p.requestId,
      vai_tro: "TRO_LY", trang_thai: "HOAN_TAT" },
    select: { id: true, du_lieu_kem_theo: true, hoi_thoai: { select: { trang_thai: true } } },
  });
  const metadata = ChatMetadataSchema.safeParse(row?.du_lieu_kem_theo).data;
  const proposal = metadata?.libraryProposal;
  if (!row || !metadata || !proposal) throw new LibraryError("Không tìm thấy đề xuất báo cáo trong cuộc chat của bạn.");
  const actor = { ...session, ...await currentAccountActor(tx, session) };
  if (!documentAreas(actor).some(area => area.key === proposal.areaKey && area.write))
    throw new LibraryError("Quyền đăng tài liệu ở thư mục báo cáo đã thay đổi.");
  const history = await tx.tin_nhan_ai.findMany({
    where: { hoi_thoai_id: p.conversationId, company_id: session.companyId },
    select: { vai_tro: true, trang_thai: true, du_lieu_kem_theo: true },
  });
  await assertChatSources(tx, actor, history);
  if (!metadata.libraryResult && row.hoi_thoai.trang_thai !== "DANG_MO") throw new LibraryError("Khôi phục cuộc chat trước khi xác nhận.");
  return { messageId: row.id, metadata, proposal, actor };
}

export async function confirmAiLibraryProposal(input: unknown): Promise<
  ({ success: true } & AiLibraryResult) | { success: false; message: string }
> {
  const p = z.object({ conversationId: z.number().int().positive().max(2147483647), requestId: z.string().uuid() }).strict().safeParse(input);
  const session = await getSession();
  if (!p.success || !session) return { success: false, message: "Phiên hoặc đề xuất không hợp lệ." };
  let storageKey: string | undefined;
  try {
    const original = await db.$transaction(tx => savedProposal(tx, session, p.data));
    if (original.metadata.libraryResult) return { success: true, ...original.metadata.libraryResult };
    const proposal = original.proposal;
    const source = await sourceFile(db, original.actor, proposal.sourceId, true);
    if (!sourceMatches(source, proposal)) throw new LibraryError(stale);

    // Build from the reviewed immutable revision outside DB locks. The Office callback
    // locks the source before appending a revision, so confirmation can recheck it atomically.
    const report = await rollWeeklyWorkbook(await loadBytes(source), source.filename, proposal.options);
    if (report.sourceStart !== proposal.sourceStart || report.sourceEnd !== proposal.sourceEnd ||
        report.targetStart !== proposal.targetStart || report.targetEnd !== proposal.targetEnd || !isDeepStrictEqual(report.changes, proposal.changes))
      throw new LibraryError("Nội dung chuyển kỳ đã thay đổi. Hãy lập lại đề xuất để kiểm tra.");
    if (report.bytes.length > DOCUMENT_LIMITS.files.maxBytes) throw new LibraryError("Báo cáo mới vượt dung lượng 10 MiB của thư viện.");
    const sha = createHash("sha256").update(report.bytes).digest("hex");
    const key = randomUUID();
    storageKey = key;
    await storeDocument(key, report.bytes);

    const result = await db.$transaction(async tx => {
      // Match the company → conversation order used by other chat confirmations.
      await tx.$queryRaw`SELECT id FROM chung.cong_ty WHERE id=${session.companyId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM ai.hoi_thoai_ai WHERE id=${p.data.conversationId} AND company_id=${session.companyId} AND account_id=${session.userId} FOR UPDATE`;
      const current = await savedProposal(tx, session, p.data);
      if (current.metadata.libraryResult) return { receipt: current.metadata.libraryResult, stored: false };
      if (!isDeepStrictEqual(current.proposal, proposal)) throw new LibraryError(stale);
      await tx.$queryRaw`SELECT id FROM chung.tai_lieu WHERE id=${source.id} AND company_id=${session.companyId} FOR UPDATE`;
      const latest = await sourceFile(tx, current.actor, source.id, true);
      if (!sourceMatches(latest, proposal)) throw new LibraryError(stale);
      await ensureNewFilename(tx, session.companyId, latest, proposal.filename);
      const row = await tx.tai_lieu.create({ data: {
        company_id: session.companyId, nguoi_tao_id: session.userId, ma_yeu_cau: p.data.requestId,
        ten: proposal.filename, ten_tep_goc: proposal.filename, khu_vuc: latest.area.key, thu_muc_id: latest.folderId,
        loai_mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        kich_thuoc: report.bytes.length, khoa_luu_tru: key, sha256: sha,
      }, select: { id: true, ten: true } });
      const receipt = { id: row.id, title: row.ten };
      await tx.nhat_ky_hoat_dong.create({ data: {
        company_id: session.companyId, account_id: session.userId, ten_dang_nhap: session.username, ho_ten: session.fullName,
        phan_he: "DOCUMENTS", doi_tuong_id: `tai_lieu:${row.id}`, hanh_dong: "CREATE", mo_ta: "Tạo báo cáo tuần từ bản Excel đã lưu.",
        du_lieu_moi: { tai_lieu_nguon_id: source.id, phien_ban_nguon_id: source.revision || null, sha256_nguon: source.sha,
          tu_ngay: proposal.targetStart, den_ngay: proposal.targetEnd, thu_muc_id: latest.folderId, khu_vuc: latest.area.key },
      } });
      await tx.tin_nhan_ai.update({ where: { id: current.messageId }, data: { du_lieu_kem_theo: { ...current.metadata, libraryResult: receipt } } });
      return { receipt, stored: true };
    }, { timeout: 20000 });
    if (!result.stored) await discardDocument(key);
    revalidatePath("/documents");
    revalidatePath("/asset-management");
    return { success: true, ...result.receipt };
  } catch (error) {
    // If commit acknowledgement was lost, its document still owns the blob.
    if (storageKey) {
      try {
        const saved = await db.tai_lieu.findUnique({ where: { khoa_luu_tru: storageKey }, select: { id: true } });
        if (!saved) await discardDocument(storageKey);
      } catch { /* Keep until the DB and private store are reachable again. */ }
    }
    return { success: false, message: message(error) };
  }
}
