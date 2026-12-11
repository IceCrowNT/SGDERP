import type { Prisma } from "@prisma/client";
import { db } from "./db";
import type { SessionUser } from "./auth";
import type { ChatTrace } from "./ai-chat";
import type {
  ExtensionCard,
  ExtensionContext,
  ExtensionResponse,
} from "./ai-extension";
import { documentAreas, documentReadScope } from "./document-library";
import { currentAccountActor } from "./rbac-server";
import { attachmentView } from "./ai-attachment-storage";
import {
  canUse,
  libraryLabels,
  libraryOperation,
  trashSearch,
} from "./ai-library-extension";

const denied = "Tài liệu không còn trong phạm vi bạn được phép thao tác.";
export async function generatedSource(
  tx: Prisma.TransactionClient,
  s: SessionUser,
  conversationId: number,
  fileId: number,
) {
  const file = await tx.tep_dinh_kem_ai.findFirst({
    where: {
      id: fileId,
      company_id: s.companyId,
      account_id: s.userId,
      hoi_thoai_id: conversationId,
      hoi_thoai: { account_id: s.userId, trang_thai: "DANG_MO" },
      tin_nhan: { vai_tro: "TRO_LY" },
    },
  });
  if (!file || !attachmentView(file).generated)
    throw Error("Chọn tệp kết quả của trợ lý trong cuộc chat đang mở.");
  if (
    !/\.(docx|xlsx|pdf|png|jpe?g)$/i.test(file.ten_tep) ||
    file.dung_luong > 10 * 1024 * 1024
  )
    throw Error("Thư viện nhận Word, Excel, PDF, PNG hoặc JPEG tối đa 10 MiB.");
  return file;
}
export async function execute(
  name: string,
  input: unknown,
  ctx: ExtensionContext,
): Promise<ExtensionResponse> {
  const { session: s, job } = ctx;
  const trace: ChatTrace = { tool: name, filters: {}, references: [] };
  if (!canUse(s, job, name)) throw Error(denied);
  if (name === "search_removed_library_documents") {
    const p = trashSearch.parse(input);
    const rows = await db.tai_lieu.findMany({
      where: {
        ...documentReadScope(s, true),
        ten: { contains: p.search, mode: "insensitive" },
      },
      select: { id: true, ten: true },
      orderBy: [{ deleted_at: "desc" }, { id: "desc" }],
      take: 20,
      skip: (p.page - 1) * 20,
    });
    trace.extensionRefs = rows.map((row) => ({
      kind: "libraryEntry",
      id: row.id,
    }));
    return { trace, output: rows };
  }
  const p = libraryOperation.parse(input);
  const data: ExtensionCard["data"] = { action: p.action };
  if (p.name) data.name = p.name;
  if (p.action === "save") {
    const file = await generatedSource(db, s, ctx.conversationId, p.fileId!);
    data.fileId = file.id;
    data.sourceName = file.ten_tep;
    trace.references = [{ kind: "files", ids: [file.id] }];
  } else if (p.documentId) {
    const row = await db.tai_lieu.findFirst({
      where: {
        ...documentReadScope(s, p.action === "restore"),
        id: p.documentId,
      },
      select: {
        id: true,
        khu_vuc: true,
        thu_muc_id: true,
        ten: true,
        updated_at: true,
      },
    });
    const area = documentAreas(s).find((a) => a.key === row?.khu_vuc);
    if (
      !row ||
      !area ||
      (p.action === "remove" || p.action === "restore"
        ? !area.remove
        : p.action !== "copy" && !area.write)
    )
      throw Error(denied);
    Object.assign(data, {
      documentId: row.id,
      sourceName: row.ten,
      area: row.khu_vuc,
      folder: row.thu_muc_id,
      version: row.updated_at.toISOString(),
    });
    trace.extensionRefs = [{ kind: "libraryEntry", id: row.id }];
  }
  const title = libraryLabels[p.action];
  return {
    trace,
    card: { domain: "library", title, data },
    output: { awaitingConfirmation: true, action: title },
  };
}
export async function assertAccess(
  tx: Prisma.TransactionClient,
  s: SessionUser,
  trace: ChatTrace,
) {
  const current = { ...s, ...(await currentAccountActor(tx, s)) };
  if (!canUse(current, "GENERAL", trace.tool)) throw Error(denied);
  const ids =
    trace.extensionRefs
      ?.filter((ref) => ref.kind === "libraryEntry")
      .map((ref) => ref.id) ?? [];
  if (!ids.length) return;
  const count = await tx.tai_lieu.count({
    where: {
      id: { in: ids },
      OR: [documentReadScope(current), documentReadScope(current, true)],
    },
  });
  if (count !== new Set(ids).size) throw Error(denied);
}
