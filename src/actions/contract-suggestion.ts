"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import { getSession, type SessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import type { ContractSaveResult } from "@/lib/contract";
import {
  assertContractOfficeClosed,
  ContractFileError,
  editableContract,
  getContractFilePair,
  insertContractFile,
  readContractBytes,
  withPreparedContractFile,
  type PreparedContractFile,
} from "@/lib/contract-files";
import { acceptedWordChanges } from "@/lib/contract-suggestions";
import {
  applyContractWordSuggestions,
  ContractWordChoiceError,
  ContractWordSuggestionError,
} from "@/lib/contract-word-suggestion";
import { contractResolutionSchema, storedContractAnchorSchema } from "@/lib/validations/contract";

type Input = z.infer<typeof contractResolutionSchema>;
const stale = "Hồ sơ hoặc đề xuất đã thay đổi. Hãy mở lại hợp đồng.";

async function readProposals(tx: Prisma.TransactionClient, user: SessionUser, input: Input, lock: boolean) {
  const { row, actor } = await editableContract(tx, user, input.id, lock);
  if (
    !["BO_SUNG", "THUONG_THAO"].includes(row.trang_thai) ||
    !row.tep_lam_viec_id ||
    row.phien_ban_ghi !== input.revision ||
    row.so_phien_ban_hien_tai !== input.version
  )
    throw new ContractFileError(stale);
  const scope = { company_id: actor.companyId, hop_dong_id: row.id };
  const version = await tx.phien_ban_hop_dong.findFirst({
    where: { ...scope, so_phien_ban: input.version },
    select: {
      id: true,
      tep_pdf_id: true,
      tep_nguon: true,
      danh_sach_y_kien: {
        where: { parent_id: null },
        select: { id: true, tep_id: true, vi_tri: true, noi_dung: true, trang_thai: true },
      },
    },
  });
  if (!version) throw new ContractFileError(stale);
  const items = version.danh_sach_y_kien.map((c) => ({
    c,
    anchor: storedContractAnchorSchema.safeParse(c.vi_tri).data,
    replacement: c.noi_dung,
  }));
  const byId = new Map(items.map((item) => [item.c.id, item]));
  function select(id: number) {
    const item = byId.get(id);
    if (!item?.anchor?.suggestion || item.c.tep_id !== version?.tep_pdf_id)
      throw new ContractFileError("Không tìm thấy đề xuất trên bản đang xử lý.");
    const { suggestion, ...anchor } = item.anchor;
    const saved = suggestion.resolution;
    if (
      input.decision === "undo"
        ? !saved || saved.round !== row.dot_xu_ly || item.c.trang_thai !== "DA_XU_LY"
        : saved || item.c.trang_thai !== "MO"
    )
      throw new ContractFileError(stale);
    return {
      c: item.c,
      anchor,
      suggestion,
      saved,
      offset: input.positions?.find((p) => p.commentId === id)?.offset,
    };
  }
  let selected = ("commentIds" in input ? input.commentIds : [input.commentId]).map(select);
  const before = row.tep_lam_viec_id;
  const saved = selected[0].saved;
  if (input.decision === "accept" || saved?.status === "accepted") {
    await assertContractOfficeClosed(row.id, before);
  }
  if (saved?.status === "accepted") {
    if (saved.after !== before)
      throw new ContractFileError("Bản nháp đã đổi. Chỉ có thể hoàn tác lần nhận gần nhất.");
    // Mọi đề xuất cùng tạo ra một tệp phải được khôi phục cùng nhau.
    selected = items
      .filter(({ anchor }) => {
        const link = anchor?.suggestion?.resolution;
        return link?.status === "accepted" && link.after === before;
      })
      .map(({ c }) => select(c.id));
    if (
      selected.length !== (saved.batchSize ?? 1) ||
      selected.some(
        ({ saved: link }) =>
          link?.status !== "accepted" || link.before !== saved.before || link.batchSize !== saved.batchSize,
      )
    )
      throw new ContractFileError(stale);
  }
  return { row, actor, scope, before, version, items, selected };
}

// Không giữ khóa hồ sơ trong lúc dựng lại Word và kết xuất PDF. Khi ghi, kiểm tra lại
// người lập, lượt bổ sung hoặc thương thảo, bản trình, phiên lưu nháp và trạng thái ONLYOFFICE dưới khóa.
async function prepareChange(user: SessionUser, input: Input) {
  const { before, scope, items, row, version, selected } = await db.$transaction((tx) =>
    readProposals(tx, user, input, false),
  );
  const draft = await db.tep_hop_dong.findFirst({
    where: { ...scope, id: before },
    select: { id: true, loai_mime: true, sha256: true, ten_tep_goc: true },
  });
  const source = version.tep_nguon;
  const changes = acceptedWordChanges(source, draft, row.dot_xu_ly, items);
  if (!draft || !changes)
    throw new ContractFileError(
      "Cần nháp Word còn khớp bản trình. Hãy đối chiếu và sửa thủ công hoặc tải tệp thay thế.",
    );
  const prior = changes.length;
  for (const { c, anchor, offset } of selected) {
    if (!anchor.quote)
      throw new ContractFileError("Vùng khoanh chỉ xác định vị trí. Hãy đối chiếu và sửa bản nháp thủ công.");
    changes.push({ original: anchor.quote, replacement: c.noi_dung, offset });
  }
  try {
    const bytes = await applyContractWordSuggestions(await readContractBytes(source), changes);
    return { success: true as const, file: { name: draft.ten_tep_goc, bytes } };
  } catch (err) {
    if (!(err instanceof ContractWordSuggestionError)) throw err;
    const index = err.changeIndex - prior;
    const item = selected[index];
    const label = item && selected.length > 1
      ? `Đề xuất ${index + 1}/${selected.length} ở trang ${item.anchor.page}. ` : "";
    if (!(err instanceof ContractWordChoiceError)) {
      if (label) throw new ContractFileError(`Chưa lưu nhóm. ${label}${err.message}`);
      throw err;
    }
    if (!item)
      throw new ContractFileError(
        "Không xác định được vị trí đã nhận trước đó. Hãy đối chiếu bản nháp Word.",
      );
    return {
      success: false as const,
      error: label + err.message,
      choice: { commentId: item.c.id, choices: err.choices },
    };
  }
}

function commitDecision(user: SessionUser, input: Input, prepared?: PreparedContractFile) {
  return db.$transaction(
    async (tx) => {
      const { row, actor, scope, before, selected, version } = await readProposals(tx, user, input, true);
      const round = row.dot_xu_ly;
      const saved = selected[0].saved;
      let after = before;

      if (input.decision === "accept") {
        if (!prepared?.pdf) throw new ContractFileError("Thiếu bản xem trước sau khi nhận sửa.");
        const next = await insertContractFile(tx, actor, row.id, randomUUID(), prepared);
        after = next.id;
      } else if (saved?.status === "accepted") {
        // Khôi phục đúng cả Word lẫn PDF trước lần nhận. Không tìm rồi thay ngược câu chữ.
        const previous = await getContractFilePair(tx, row.id, actor.companyId, saved.before);
        after = previous.source.id;
      }
      const now = new Date();
      for (const { c, anchor, suggestion, offset } of selected) {
        const resolution =
          input.decision === "accept"
            ? {
                status: "accepted",
                round,
                before,
                after,
                ...(selected.length > 1 && { batchSize: selected.length }),
                ...(offset !== undefined && { offset }),
              }
            : input.decision === "keep"
              ? { status: "kept", round }
              : null;
        await tx.y_kien_hop_dong.update({
          where: { ...scope, id: c.id, phien_ban_id: version.id, trang_thai: c.trang_thai },
          data: {
            vi_tri: {
              ...anchor,
              suggestion: { reason: suggestion.reason, ...(resolution && { resolution }) },
            },
            trang_thai: resolution ? "DA_XU_LY" : "MO",
            tai_khoan_xac_nhan_id: resolution ? actor.userId : null,
            xac_nhan_luc: resolution ? now : null,
          },
        });
      }
      await tx.hop_dong.update({
        where: { id: row.id, company_id: actor.companyId, phien_ban_ghi: input.revision },
        data: { phien_ban_ghi: { increment: 1 }, tep_lam_viec_id: after },
      });
      const labels = {
        accept: "Nhận đề xuất sửa vào nháp Word",
        keep: "Giữ nguyên điều khoản",
        undo: "Hoàn tác xử lý đề xuất sửa",
      };
      await tx.nhat_ky_hoat_dong.create({
        data: {
          company_id: actor.companyId,
          account_id: actor.userId,
          ten_dang_nhap: actor.username,
          ho_ten: actor.fullName,
          phan_he: "CONTRACT",
          hanh_dong: "UPDATE",
          doi_tuong_id: String(row.id),
          ten_doi_tuong: row.ma,
          mo_ta: labels[input.decision],
          du_lieu_moi: {
            y_kien: selected.length === 1 ? selected[0].c.id : selected.map(({ c }) => c.id),
            ban: input.version,
            dot: round,
            tep_truoc: before,
            tep_sau: after,
          },
        },
      });
      return { duplicate: false };
    },
    { timeout: 15000 },
  );
}

export async function resolveContractSuggestion(input: Input): Promise<ContractSaveResult> {
  const parsed = contractResolutionSchema.safeParse(input);
  if (!parsed.success)
    return {
      success: false,
      error: "Kiểm tra lại đề xuất cần xử lý.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  const user = await getSession();
  if (!user) return { success: false, error: "Hãy đăng nhập lại để xử lý đề xuất." };
  const value = parsed.data;
  try {
    if (value.decision === "accept") {
      const result = await prepareChange(user, value);
      if (!result.success) return result;
      await withPreparedContractFile(result.file, (prepared) => commitDecision(user, value, prepared));
    } else {
      await commitDecision(user, value);
    }
    revalidatePath("/contracts");
    revalidatePath(`/contracts/${value.id}`);
    return { success: true, id: "commentIds" in value ? value.commentIds[0] : value.commentId };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof ContractFileError || err instanceof ContractWordSuggestionError
          ? err.message
          : "Chưa xử lý được đề xuất. Kiểm tra quyền và tải lại hồ sơ.",
    };
  }
}
