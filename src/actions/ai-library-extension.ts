"use server";
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getSession, type SessionUser } from "@/lib/auth";
import { currentAccountActor } from "@/lib/rbac-server";
import { ChatMetadataSchema } from "@/lib/ai-chat";
import { assertChatSources } from "@/lib/ai-chat-server";
import { documentAreas, documentReadScope } from "@/lib/document-library";
import * as library from "@/lib/document-library-mutations";
import { generatedSource } from "@/lib/ai-library-extension-server";
import { readAttachmentBytes } from "@/lib/ai-attachment-storage";
import { libraryActions, libraryLabels } from "@/lib/ai-library-extension";

const id = z.number().int().positive().max(2147483647);
const context = z
  .object({
    conversationId: id,
    requestId: z.string().uuid(),
    fileId: id.optional(),
  })
  .strict();
const payload = z
  .object({
    action: z.enum(libraryActions),
    fileId: id.optional(),
    documentId: id.optional(),
    sourceName: z.string().optional(),
    name: z.string().optional(),
    area: z.string().optional(),
    folder: id.nullable().optional(),
    version: z.string().datetime().optional(),
  })
  .strict();
const fields = z
  .object({
    name: z.string().trim().max(255),
    area: z.string().max(32),
    folder: id.nullable(),
  })
  .strict();
class LibraryRequestError extends Error {}
type Context = z.infer<typeof context>;

// Store only destination IDs in the private attachment summary. Names and links are
// always resolved from the current library permissions when the panel is reopened.
function savedIds(summary: Prisma.JsonValue) {
  if (!summary || typeof summary !== "object" || Array.isArray(summary))
    return [];
  return z.array(id).safeParse(summary.libraryDocumentIds).data ?? [];
}
async function load(tx: Prisma.TransactionClient, s: SessionUser, p: Context) {
  const actor = { ...s, ...(await currentAccountActor(tx, s)) };
  const owner = {
    company_id: s.companyId,
    account_id: s.userId,
    id: p.conversationId,
    trang_thai: "DANG_MO" as const,
  };
  if (!(await tx.hoi_thoai_ai.count({ where: owner })))
    throw new LibraryRequestError("Mở lại cuộc chat để thực hiện thao tác.");
  const rows = await tx.tin_nhan_ai.findMany({
    where: { hoi_thoai_id: p.conversationId, company_id: s.companyId },
    select: {
      id: true,
      ma_yeu_cau: true,
      vai_tro: true,
      trang_thai: true,
      du_lieu_kem_theo: true,
    },
  });
  await assertChatSources(tx, actor, rows);
  const row = rows.find(
    (m) =>
      m.vai_tro === "TRO_LY" &&
      m.trang_thai === "HOAN_TAT" &&
      m.ma_yeu_cau === p.requestId,
  );
  const meta = ChatMetadataSchema.safeParse(row?.du_lieu_kem_theo).data;
  const stored = meta?.extensionCard;
  const data =
    stored?.domain === "library" && !p.fileId
      ? payload.parse(stored.data)
      : p.fileId
        ? ({ action: "save" as const, fileId: p.fileId } as z.infer<
            typeof payload
          >)
        : null;
  if (!data)
    throw new LibraryRequestError("Đề xuất thư viện không còn khả dụng.");
  const result = !p.fileId ? meta?.extensionResult : undefined;
  const file =
    data.action === "save" && data.fileId
      ? await generatedSource(tx, actor, p.conversationId, data.fileId)
      : null;
  const areas = documentAreas(actor).filter(
    (area) => area.write && (data.action !== "move" || area.key === data.area),
  );
  if (!areas.length)
    throw new LibraryRequestError("Bạn chưa có quyền ghi trong khu vực này.");
  return {
    actor,
    data,
    areas,
    result,
    file,
    messageId: !p.fileId ? row?.id : undefined,
    meta,
  };
}
export async function loadLibraryExtension(input: unknown) {
  try {
    const s = await getSession();
    if (!s) throw new LibraryRequestError("Vui lòng đăng nhập lại.");
    const { x, savedCopies } = await db.$transaction(async (tx) => {
      const x = await load(tx, s, context.parse(input));
      const ids = x.file ? savedIds(x.file.tom_tat) : [];
      const savedCopies = ids.length
        ? await tx.tai_lieu.findMany({
            where: { ...documentReadScope(x.actor), id: { in: ids } },
            select: { id: true, ten: true, khu_vuc: true },
            orderBy: { id: "desc" },
          })
        : [];
      return { x, savedCopies };
    });
    return {
      success: true as const,
      data: x.data,
      sourceName: x.file?.ten_tep ?? x.data.sourceName ?? "",
      areas: x.areas,
      result: x.result,
      savedCopies: savedCopies.map((doc) => ({
        id: doc.id,
        name: doc.ten,
        area:
          documentAreas(x.actor).find((area) => area.key === doc.khu_vuc)
            ?.label ?? "",
      })),
    };
  } catch (e) {
    return {
      success: false as const,
      message:
        e instanceof LibraryRequestError
          ? e.message
          : "Quyền hoặc tệp nguồn đã thay đổi. Mở lại cuộc chat và thử lại.",
    };
  }
}
function uploadUuid(parts: (number | string | null)[]) {
  const hex = createHash("sha256").update(JSON.stringify(parts)).digest("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    "5" + hex.slice(13, 16),
    "8" + hex.slice(17, 20),
    hex.slice(20, 32),
  ].join("-");
}
export async function confirmLibraryExtension(input: unknown, values: unknown) {
  try {
    const p = context.parse(input),
      v = fields.parse(values),
      s = await getSession();
    if (!s) throw new LibraryRequestError("Vui lòng đăng nhập lại.");
    const info = await db.$transaction((tx) => load(tx, s, p));
    if (info.result) return { success: true as const, ...info.result };
    const data = info.data;
    const destination = ["save", "folder", "copy", "move"].includes(
      data.action,
    );
    if (destination && !info.areas.some((a) => a.key === v.area))
      throw new LibraryRequestError("Chọn khu vực bạn được phép ghi.");
    const form = new FormData();
    form.set("area", v.area);
    if (v.folder) form.set("folder", String(v.folder));
    form.set("name", v.name);
    form.set("base", v.name);
    form.set("title", v.name);
    const uuid = info.file
      ? uploadUuid([
          "chat-file",
          s.companyId,
          s.userId,
          info.file.id,
          v.area,
          v.folder,
          v.name,
        ])
      : p.requestId;
    form.set("requestId", uuid);
    if (info.file) {
      const bytes = await readAttachmentBytes(info.file.khoa_luu_tru);
      if (bytes.length !== info.file.dung_luong)
        throw new LibraryRequestError(
          "Dung lượng tệp gốc không khớp. Hãy mở lại tệp trong chat.",
        );
      form.set("file", new File([new Uint8Array(bytes)], info.file.ten_tep));
    }
    let receipt: { id?: number; message: string } | undefined;
    let detail = "";
    // The native mutation and the receipt share the transaction. Lock this company's writers
    // before reading the chat so a double click cannot confirm two different destinations.
    const run: library.LibraryTransaction = (fn) =>
      db
        .$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM chung.cong_ty WHERE id=${s.companyId} FOR UPDATE`;
          await tx.$queryRaw`SELECT id FROM ai.hoi_thoai_ai WHERE id=${p.conversationId} AND account_id=${s.userId} AND company_id=${s.companyId} FOR UPDATE`;
          const current = await load(tx, s, p);
          if (current.result) {
            receipt = current.result;
            throw new LibraryRequestError("Đã xử lý.");
          }
          if (data.documentId && data.action === "copy") {
            await tx.$queryRaw`SELECT id FROM chung.tai_lieu WHERE id=${data.documentId} AND company_id=${s.companyId} FOR UPDATE`;
            if (
              !(await tx.tai_lieu.count({
                where: {
                  ...documentReadScope(current.actor),
                  id: data.documentId,
                  updated_at: new Date(data.version!),
                },
              }))
            ) {
              detail = "Tài liệu nguồn đã thay đổi. Hãy lập lại đề xuất.";
              throw new LibraryRequestError(detail);
            }
          }
          if (
            info.file &&
            info.file.khoa_luu_tru !== current.file?.khoa_luu_tru
          )
            throw new LibraryRequestError("Tệp nguồn đã thay đổi.");
          if (
            data.action === "save" &&
            (await tx.tai_lieu.count({
              where: {
                company_id: s.companyId,
                khu_vuc: v.area,
                thu_muc_id: v.folder,
                deleted_at: null,
                ten: { equals: v.name, mode: "insensitive" },
                NOT: { nguoi_tao_id: s.userId, ma_yeu_cau: uuid },
              },
            }))
          ) {
            detail = "Đã có tài liệu cùng tên. Chọn tên hoặc thư mục khác.";
            throw new LibraryRequestError(detail);
          }
          const value = await fn(tx);
          const created = ["save", "copy"].includes(data.action)
            ? await tx.tai_lieu.findUniqueOrThrow({
                where: {
                  company_id_nguoi_tao_id_ma_yeu_cau: {
                    company_id: s.companyId,
                    nguoi_tao_id: s.userId,
                    ma_yeu_cau: uuid,
                  },
                },
                select: { id: true },
              })
            : null;
          if (current.file && created) {
            const summary = current.file.tom_tat;
            const siblings = savedIds(summary);
            if (
              summary &&
              typeof summary === "object" &&
              !Array.isArray(summary) &&
              !siblings.includes(created.id)
            )
              await tx.tep_dinh_kem_ai.update({
                where: { id: current.file.id },
                data: {
                  tom_tat: {
                    ...summary,
                    libraryDocumentIds: [...siblings, created.id],
                  } as Prisma.InputJsonObject,
                },
              });
          }
          const id = created?.id ?? data.documentId;
          const message =
            data.action === "save"
              ? "Đã lưu tài liệu vào thư viện."
              : `Đã hoàn tất: ${libraryLabels[data.action].toLocaleLowerCase("vi")}.`;
          const result = { ...(id && { id }), message };
          if (current.messageId && current.meta)
            await tx.tin_nhan_ai.update({
              where: { id: current.messageId },
              data: {
                du_lieu_kem_theo: {
                  ...current.meta,
                  extensionResult: result,
                } as Prisma.InputJsonValue,
              },
            });
          return { value, result };
        })
        .then((out) => {
          receipt = out.result;
          return out.value;
        });
    const did = data.documentId!,
      version = data.version!;
    const actions = {
      save: () => library.uploadDocument(form, run),
      folder: () => library.createDocumentFolder(form, run),
      rename: () => library.renameDocument(did, version, v.name, run),
      copy: () => library.copyDocument(did, form, run),
      move: () => library.moveLibraryDocument(did, version, form, run),
      remove: () => library.removeDocument(did, version, run),
      restore: () => library.restoreDocument(did, version, run),
    };
    const response = await actions[data.action]();
    if (!receipt)
      return { success: false as const, message: detail || response.message };
    return { success: true as const, ...receipt };
  } catch (e) {
    return {
      success: false as const,
      message:
        e instanceof LibraryRequestError
          ? e.message
          : "Chưa xác nhận được thao tác. Kiểm tra quyền và tệp trong thư viện.",
    };
  }
}
