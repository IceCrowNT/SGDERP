"use server";

import { createHash, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { getSession, type SessionUser } from "@/lib/auth";
import { contractFileName, type NegotiationEdit } from "@/lib/contract";
import {
  assertContractOfficeClosed, ContractFileError, contractWordType, editableContract, firstContractFileName, getContractSource,
  insertContractFile, type PreparedContractFile, withPreparedContractFile,
} from "@/lib/contract-files";
import { renderContractChanges } from "@/lib/contract-review-copy";
import { locateNegotiationEdits, type WordParagraphs } from "@/lib/contract-negotiation-anchors";
import { ContractPdfSuggestionError } from "@/lib/contract-pdf-suggestion";
import { db } from "@/lib/db";
import { isWordComparison, maxSuggestions, negotiationChangesSchema, negotiationDraftSchema } from "@/lib/validations/contract";

type Request = z.infer<typeof negotiationDraftSchema>;
type Tx = Prisma.TransactionClient;
type Result = { success:true; changed:boolean; draft:boolean } | { success:false; error:string };
const stale = "Hợp đồng hoặc bản nháp vừa thay đổi. Hãy mở lại hồ sơ.";

// Giá trị thập phân qua JSONB có thể lệch ở chữ số cuối. Luôn dùng lại tọa độ đã lưu để dựng tệp.
function sameAnchor(a: NegotiationEdit["anchor"], b: NegotiationEdit["anchor"]) {
  const axes = ["x", "y", "width", "height"] as const;
  return a.page === b.page && a.quote === b.quote && a.rects.length === b.rects.length &&
    a.rects.every((rect, i) => axes.every(key => Math.abs(rect[key] - b.rects[i][key]) < 1e-9));
}

function updateEdits(current: NegotiationEdit[], input: Request) {
  if (input.action === "discard") return [];
  const item = current.find(edit => edit.id === input.editId);
  if (input.editId && !item) throw new ContractFileError(stale);
  if (input.action === "remove") return current.filter(edit => edit.id !== input.editId);
  const { anchor, replacement, reason } = input;
  if (item && !sameAnchor(item.anchor, anchor))
    throw new ContractFileError("Vị trí chỉnh sửa đã thay đổi. Hãy chọn lại mục trong danh sách thay đổi.");
  if (replacement === anchor.quote) return current.filter(edit => edit.id !== input.editId);
  if (item) return current.map(edit => edit.id === item.id ? { ...edit, replacement, reason } : edit);
  if (current.length >= maxSuggestions)
    throw new ContractFileError(`Mỗi bản nháp có tối đa ${maxSuggestions} chỉnh sửa. Với thay đổi lớn, hãy dùng tệp mới.`);
  return [...current, { id: randomUUID(), anchor, replacement, reason }];
}

// Chỉ nhận một thao tác. Máy chủ lấy lại toàn bộ các vị trí còn lại từ nháp hiện hành.
async function state(tx: Tx, user: SessionUser, input: Request, requestHash: string, lock: boolean) {
  const { row, actor, stage } = await editableContract(tx, user, input.id, lock, "negotiated");
  if (row.so_phien_ban_hien_tai !== input.version || !row.tep_lam_viec_id) throw new ContractFileError(stale);
  const working = await getContractSource(tx, row.id, actor.companyId, row.tep_lam_viec_id);
  // Khi đã trình, tệp từng là nháp trở thành mốc mới. Không mang các sửa đổi cũ sang lượt mới.
  const draft = stage === "external" && working.thay_doi_thuong_thao && !isWordComparison(working.thay_doi_thuong_thao)
    ? negotiationChangesSchema.parse(working.thay_doi_thuong_thao) : undefined;
  if (working.ma_yeu_cau === input.requestId && draft?.requestHash === requestHash)
    return { duplicate:true, draft:true } as const;
  // Bỏ mục cuối trả về tệp gốc nên không có tệp mới mang mã yêu cầu.
  if (stage === "ready" && row.phien_ban_ghi === input.revision + 1) {
    const reset = await tx.nhat_ky_hoat_dong.findFirst({
      where:{ company_id:actor.companyId, account_id:actor.userId, phan_he:"CONTRACT", hanh_dong:"UPDATE",
        doi_tuong_id:String(row.id), du_lieu_moi:{ path:["ma_bo_nhap"], equals:requestHash } },
      select:{ id:true },
    });
    if (reset) return { duplicate:true, draft:false } as const;
  }
  if (row.phien_ban_ghi !== input.revision || working.ma_yeu_cau === input.requestId)
    throw new ContractFileError(stale);
  if (stage === "external" && !draft && input.action !== "discard")
    throw new ContractFileError("Hãy bỏ tệp vừa tải lên trước khi sửa trên ERP.");
  if (lock) await assertContractOfficeClosed(row.id, working.id);
  const base = await tx.phien_ban_hop_dong.findFirstOrThrow({
    where: { hop_dong_id:row.id, company_id:actor.companyId, so_phien_ban:input.version },
    select: { id:true, tep_nguon:true, tep_pdf:true },
  });
  if (draft && (draft.baseVersion !== input.version || draft.baseVersionId !== base.id ||
      draft.baseSourceId !== base.tep_nguon.id || draft.basePdfId !== base.tep_pdf.id))
    throw new ContractFileError(stale);
  return { duplicate:false, row, actor, base, draft, stage } as const;
}

export async function saveNegotiationDraft(input: unknown): Promise<Result> {
  const parsed = negotiationDraftSchema.safeParse(input);
  if (!parsed.success) return { success:false, error:"Kiểm tra đoạn chữ đã chọn và nội dung thay thế." };
  const user = await getSession();
  if (!user?.employeeId || !user.isActiveEmployee) return { success:false, error:"Hãy đăng nhập lại." };
  const v = parsed.data;
  const requestHash = createHash("sha256").update(JSON.stringify(v)).digest("hex");
  try {
    const snapshot = await db.$transaction(tx => state(tx, user, v, requestHash, false), { isolationLevel:"RepeatableRead" });
    if (snapshot.duplicate) return { success:true, changed:true, draft:snapshot.draft };
    const { base, draft, row } = snapshot;
    const current = draft?.edits ?? [];
    const edits = updateEdits(current, v);
    const changed = v.action === "discard" ? snapshot.stage === "external" : !isDeepStrictEqual(current, edits);
    if (!changed) return { success:true, changed:false, draft:!!draft };

    const persist = (prepared?: PreparedContractFile, located: NegotiationEdit[] = []) => db.$transaction(async tx => {
      const checked = await state(tx, user, v, requestHash, true);
      if (checked.duplicate) return { duplicate:true };
      if (checked.row.tep_lam_viec_id !== row.tep_lam_viec_id || checked.base.id !== base.id ||
          checked.stage !== snapshot.stage) throw new ContractFileError(stale);
      const { actor } = checked;
      const source = prepared ? await insertContractFile(tx, actor, row.id, v.requestId, prepared, {
        baseVersion:v.version, baseVersionId:base.id, baseSourceId:base.tep_nguon.id,
        basePdfId:base.tep_pdf.id, requestHash, edits:located,
      }) : base.tep_nguon;
      await tx.hop_dong.update({
        where:{ id:row.id, company_id:actor.companyId, phien_ban_ghi:v.revision },
        data:{ tep_lam_viec_id:source.id, phien_ban_ghi:{ increment:1 } },
      });
      await tx.nhat_ky_hoat_dong.create({ data:{
        company_id:actor.companyId, account_id:actor.userId, ten_dang_nhap:actor.username, ho_ten:actor.fullName,
        phan_he:"CONTRACT", hanh_dong:"UPDATE", doi_tuong_id:String(row.id), ten_doi_tuong:row.ma,
        mo_ta:prepared ? "Lưu nháp sau thương thảo" : "Bỏ nháp sau thương thảo",
        du_lieu_cu:{ tep_id:row.tep_lam_viec_id },
        du_lieu_moi:{ tep_id:source.id, tu_ban_id:base.id, so_thay_doi:edits.length, phien_ban_ghi:v.revision + 1,
          ...(!prepared && { ma_bo_nhap:requestHash }) },
      } });
      return { duplicate:false };
    });

    if (edits.length) {
      // Tọa độ luôn thuộc PDF đã chốt, kể cả khi Word ở lần lưu trước đã dàn lại trang.
      const extension = base.tep_nguon.loai_mime === contractWordType ? "docx" : "pdf";
      const changes = edits.map(({id, anchor, replacement, reason}) => ({
        id, anchor, replacement, reason,
        ...(extension === "docx" && { bookmark:"SDG" + id.replaceAll("-", "") }),
      }));
      const paragraphs: WordParagraphs = new Map();
      const bytes = await renderContractChanges({
        versionId:base.id, source:base.tep_nguon, pdf:base.tep_pdf,
        edits:changes.map(({anchor, replacement, bookmark}, index) => ({id:index + 1, anchor, replacement, bookmark})),
      }, "THUONG_THAO", paragraphs);
      const original = await firstContractFileName(db, row.company_id, row.id);
      const name = contractFileName(original, v.version, "Nhap-sau-thuong-thao", extension);
      await withPreparedContractFile({ name, bytes, access: { user, check: async tx => {
        if ((await state(tx, user, v, requestHash, false)).duplicate) throw new ContractFileError(stale);
      } } },
        async (prepared, pdf) => {
          // Dàn lại một mục có thể làm dịch chuyển mọi mục phía sau. Xác minh lại cả nhóm ngoài giao dịch.
          let located: NegotiationEdit[];
          try {
            if (!pdf) throw Error();
            located = await locateNegotiationEdits(pdf, changes, paragraphs);
            negotiationChangesSchema.shape.edits.parse(located);
          } catch (error) {
            const item = error instanceof ContractPdfSuggestionError ? changes[error.changeIndex] : undefined;
            const where = item ? " ở trang " + item.anchor.page + " của bản gốc" : "";
            throw new ContractFileError("Chưa xác định được vị trí mới của đoạn sửa" + where +
              ". Hãy chọn lại cả câu cần sửa. Bản hiện tại được giữ nguyên.");
          }
          return persist(prepared, located);
        }, "negotiation");
    } else await persist();
    revalidatePath("/contracts");
    revalidatePath(`/contracts/${row.id}`);
    return { success:true, changed:true, draft:!!edits.length };
  } catch (error) {
    return { success:false, error:error instanceof ContractFileError ? error.message :
      "Không thể lưu nháp sau thương thảo. Hãy kiểm tra quyền và tải lại hồ sơ." };
  }
}
