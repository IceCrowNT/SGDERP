"use server";

import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { revalidatePath } from "next/cache";
import { PDFDocument } from "pdf-lib";
import type { hop_dong, Prisma } from "@prisma/client";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { currentAccountActor } from "@/lib/rbac-server";
import { contractScopes } from "@/lib/contract-access";
import { wordSelectionText } from "@/lib/contract-word-suggestion";
import { activeLegalWord, readLegalWordState } from '@/lib/contract-legal-state';
import { reviewedContent, reviewStamp, checkReviewEdit, commitReviewCopy, withReviewCopy, type PreparedReview } from "@/lib/contract-review-copy";
import { readNegotiationStage } from "@/lib/contract-suggestions";
import { contractActions } from "@/lib/role-catalog";
import {
  contractSubmissionIssue,
  internalApprovalPath,
  missingInternalRecipient,
  usesKhdtApproval,
  authorCanReceive,
  ContractReviewError,
  expertReview,
  internalReview,
  legalAssignmentState,
  legalRecipients,
  managerLabels,
  nextExpertStep,
  reviewRole,
} from "@/lib/contract-approval";
import {
  assertContractOfficeClosed,
  ContractFileError,
  contractWordType,
  getContractFilePair,
  readContractBytes,
} from "@/lib/contract-files";
import {
  contractAnchorSchema,
  contractAssignmentSchema,
  contractNegotiationSchema,
  negotiationChangesSchema,
  wordComparisonSchema,
  isWordComparison,
  contractTurnSchema,
  contractCommentSchema,
  contractCommentVisibilitySchema,
  storedContractAnchorSchema,
  contractReviewSchema,
  contractSubmitSchema,
} from "@/lib/validations/contract";
import {
  finalRecipients,
  assertRoundVotes,
  roundVoteFields,
  usesTurnDecision,
  needsReassessment,
  reassessmentRecipients,
  reviewScope,
} from "@/lib/contract-negotiation";
import type { DeadlineSource } from "@/lib/contract-deadlines-server";
import { audit, key, openRole, openStep, outcome, setStep, type Actor, type Round } from "@/lib/contract-turns";
import { rolesInScope, type ContractSaveResult, type ContractScope } from "@/lib/contract";

type Tx = Prisma.TransactionClient;
type Submit = z.infer<typeof contractSubmitSchema>;
type Decision = z.infer<typeof contractReviewSchema>;
type Assignment = z.infer<typeof contractAssignmentSchema>;
type Comment = z.infer<typeof contractCommentSchema>;
type CommentVisibility = z.infer<typeof contractCommentVisibilitySchema>;
type Negotiation = z.infer<typeof contractNegotiationSchema>;
type TurnDecision = z.infer<typeof contractTurnSchema>;
const stale = "Hồ sơ hoặc lượt xử lý đã thay đổi. Hãy mở lại hợp đồng.";

const selectionSchema = z.object({
  id: z.number().int().positive().max(2147483647),
  version: z.number().int().positive().max(2147483647),
  anchor: contractAnchorSchema,
}).strict();

// Chọn cặp Word/PDF theo lượt đã xác minh, không nhận ID tệp từ trình duyệt.
export async function getContractWordSelection(input: z.infer<typeof selectionSchema>): Promise<string | null> {
  const parsed = selectionSchema.safeParse(input);
  if (!parsed.success || !parsed.data.anchor.quote) return null;
  const user = await getSession();
  if (!user) return null;
  const { id, version, anchor } = parsed.data;
  try {
    const pair = await db.$transaction(async tx => {
      const { all, pendingTurnIds } = await contractScopes(tx, user, id);
      const versionRow = await tx.phien_ban_hop_dong.findFirst({
        where: {
          company_id: user.companyId, hop_dong_id: id, so_phien_ban: version,
          hop_dong: { AND: [all], so_phien_ban_hien_tai: version },
          tep_nguon: { loai_mime: contractWordType },
        },
        select: { id:true, hop_dong:{select:{id:true,company_id:true,dot_xu_ly:true,trang_thai:true,tep_lam_viec_id:true}}, tep_nguon: true, tep_pdf: true },
      });
      if (!versionRow) return null;
      const handed = await activeLegalWord(tx, versionRow.hop_dong, versionRow.id, [...pendingTurnIds]);
      if (!handed && versionRow.hop_dong.trang_thai==="THUONG_THAO" && pendingTurnIds.size && versionRow.hop_dong.tep_lam_viec_id) {
        const pair=await getContractFilePair(tx,id,user.companyId,versionRow.hop_dong.tep_lam_viec_id);
        return {tep_nguon:pair.source,tep_pdf:pair.pdf};
      }
      return handed ? {tep_nguon:handed.source,tep_pdf:handed.pdf} : versionRow;
    });
    if (!pair) return null;
    const [source, pdf] = await Promise.all([readContractBytes(pair.tep_nguon), readContractBytes(pair.tep_pdf)]);
    return await wordSelectionText(source, pdf, anchor);
  } catch {
    // Nếu chưa ghép được, vẫn cho nhập ngay trên trích đoạn PDF.
    return null;
  }
}

async function mutate(
  id: number,
  operation: (tx: Tx, user: Actor, h: hop_dong, copy?: PreparedReview) => Promise<number | { id: number; pdfId: number } | {id:number; updatedAt:string}>,
  review?: { negotiate?:boolean; final?: {turnId?:number}; revision: number; step: "BO_SUNG" | "THUONG_THAO" } | { edit: Comment | CommentVisibility },
): Promise<ContractSaveResult> {
  const session = await getSession();
  if (!session?.employeeId || !session.isActiveEmployee)
    return { success: false, error: "Tài khoản cần gắn với nhân sự đang làm việc." };
  try {
    const verifyEdit = review && "edit" in review
      ? await prepareReviewerEdit({ ...session, employeeId: session.employeeId }, review.edit)
      : undefined;
    const persist = (copy?: PreparedReview) => db.$transaction(
      async (tx) => {
        // Cùng thứ tự khóa với thao tác lưu tệp. Không nhận phòng, người duyệt hay bản trình từ trình duyệt.
        await tx.$queryRaw`SELECT id FROM chung.tai_khoan WHERE id=${session.userId} AND company_id=${session.companyId} FOR NO KEY UPDATE`;
        await tx.$queryRaw`SELECT id FROM hop_dong.hop_dong WHERE id=${id} AND company_id=${session.companyId} FOR UPDATE`;
        const actor = await currentAccountActor(tx, session);
        if (!actor.isActiveEmployee || !actor.employeeId || actor.employeeId !== session.employeeId)
          throw new ContractReviewError("Tài khoản đã thay đổi. Hãy đăng nhập lại.");
        const user = {
          ...session,
          employeeId: actor.employeeId,
          departmentId: actor.departmentId,
          contractActions: contractActions(actor.grants),
        };
        const scopes = await contractScopes(tx, user, id);
        const h = await tx.hop_dong.findFirst({ where: { id, AND: [scopes.all] } });
        if (!h) throw new ContractReviewError("Không tìm thấy hợp đồng hoặc bạn không còn quyền xem.");
        if (internalReview(h.trang_thai) || expertReview(h.trang_thai) || usesTurnDecision(h.trang_thai)) {
          await tx.$queryRaw`SELECT id FROM hop_dong.luot_xu_ly_hop_dong
            WHERE company_id=${h.company_id} AND hop_dong_id=${id} AND dot_xu_ly=${h.dot_xu_ly}
              AND buoc=${h.trang_thai} AND trang_thai IN ('CHO_NHOM','CHO_XU_LY') ORDER BY id FOR UPDATE`;
        }
        await verifyEdit?.(tx, h);
        return operation(tx, user, h, copy);
      },
      { timeout: 15000 },
    );
    const result = review && "step" in review ? await withReviewCopy(session, { id, ...review }, persist) : await persist();
    revalidatePath("/contracts");
    revalidatePath(`/contracts/${id}`);
    revalidatePath("/");
    return typeof result === "number" ? { success: true, id: result } : { success: true, ...result };
  } catch (e) {
    if (e instanceof ContractReviewError || e instanceof ContractFileError)
      return { success: false, error: e.message };
    return { success: false, error: "Không thể ghi nhận thao tác. Hãy kiểm tra quyền và tải lại hồ sơ." };
  }
}

async function alreadyProcessed(
  tx: Tx,
  user: Actor,
  h: hop_dong,
  input: Submit | Decision | Assignment | Negotiation | TurnDecision,
) {
  const previous = await tx.luot_xu_ly_hop_dong.findFirst({
    where: { company_id: h.company_id, tai_khoan_thuc_hien_id: user.userId, ma_yeu_cau: input.requestId },
    select: {
      id: true,
      hop_dong_id: true,
      nhan_su_thuc_hien_id: true,
      quyet_dinh: true,
      ly_do: true,
      pham_vi_tham_dinh_lai: true,
      dot_xu_ly: true,
      phien_ban_id: true,
      buoc: true,
      vai_tro: true,
    },
  });
  if (!previous) return false;
  const expected =
    "decision" in input
      ? {
          approve: ["DONG_Y"],
          return: ["turnId" in input ? "YEU_CAU_SUA" : "TRA_BO_SUNG"],
          reassess: ["GUI_THAM_DINH_LAI"],
          seal: ["CHOT_THUONG_THAO"],
          final: ["XAC_NHAN_ON_DINH"],
          assign: ["GIAO_VIEC", "GIAO_LAI"],
          recall: ["THU_HOI"],
        }[input.decision]
      : ["TRINH"];
  if (
    previous.hop_dong_id !== h.id ||
    ("turnId" in input && previous.id !== input.turnId) ||
    ("scope" in input && previous.pham_vi_tham_dinh_lai !== input.scope) ||
    ("decision" in input &&
      input.decision === "approve" &&
      usesTurnDecision(previous.buoc) !== "turnId" in input) ||
    previous.nhan_su_thuc_hien_id !== user.employeeId ||
    !expected.includes(previous.quyet_dinh ?? "") ||
    previous.ly_do !== (input.note || null)
  )
    throw new ContractReviewError("Mã yêu cầu đã được dùng cho thao tác khác.");
  if ("decision" in input && input.decision === "assign") {
    const target = await tx.luot_xu_ly_hop_dong.findFirst({
      where: {
        ...key(h),
        id: { gt: previous.id },
        dot_xu_ly: previous.dot_xu_ly,
        phien_ban_id: previous.phien_ban_id,
        buoc: previous.buoc,
        vai_tro: previous.vai_tro,
        trang_thai: { not: "DONG_NHOM" },
      },
      orderBy: { id: "asc" },
      select: { tai_khoan_nhan_id: true, nhan_su_nhan_id: true },
    });
    if (target?.tai_khoan_nhan_id !== input.accountId || target.nhan_su_nhan_id !== input.employeeId)
      throw new ContractReviewError("Mã yêu cầu đã được dùng để giao cho người khác.");
  }
  return true;
}

async function getTurn(tx: Tx, user: Actor, h: hop_dong, turnId?: number) {
  const role = reviewRole(h.trang_thai);
  if ((!role && !usesTurnDecision(h.trang_thai)) || h.trang_thai === "CHO_KY_NHAY")
    throw new ContractReviewError(stale);
  const scopes = await contractScopes(tx, user, h.id);
  if (!scopes.pendingIds.has(h.id) || (turnId !== undefined && !scopes.pendingTurnIds.has(turnId)))
    throw new ContractReviewError("Bạn không còn phụ trách lượt này.");
  const turn = await tx.luot_xu_ly_hop_dong.findFirst({
    where: {
      ...key(h),
      id: turnId ?? { in: [...scopes.pendingTurnIds] },
      dot_xu_ly: h.dot_xu_ly,
      phien_ban: { so_phien_ban: h.so_phien_ban_hien_tai },
      buoc: h.trang_thai,
      vai_tro: role,
      trang_thai: { in: ["CHO_XU_LY", "CHO_NHOM"] },
      ket_thuc_luc: null,
      tai_khoan_nhan_id: user.userId,
      nhan_su_nhan_id: user.employeeId,
    },
    orderBy: { id: "asc" },
    select: { id: true, phien_ban_id: true, vai_tro: true, trang_thai: true, pham_vi_tham_dinh_lai: true, ban_tham_dinh:true },
  });
  if (!turn) throw new ContractReviewError(stale);
  return turn;
}

async function closeGroup(tx: Tx, round: Round, step: string, role: string) {
  await tx.luot_xu_ly_hop_dong.updateMany({
    where: { ...round, buoc: step, vai_tro: role, trang_thai: "CHO_NHOM", ket_thuc_luc: null },
    data: { trang_thai: "DONG_NHOM", ket_thuc_luc: new Date(), ly_do: "Đã có người xử lý lượt chung." },
  });
}

async function advance(
  tx: Tx,
  user: Actor,
  h: hop_dong,
  round: Round,
  version: number,
  legalCount: number,
  after?: string,
) {
  const managers = await internalApprovalPath(tx, h);
  const index = after ? managers.findIndex((m) => m.role === after) : -1;
  if (after && index < 0) throw new ContractReviewError(stale);
  for (const m of managers.slice(index + 1)) {
    if (!m.recipients.length) throw new ContractReviewError(missingInternalRecipient(m.role));
    if (!m.auto) return openStep(tx, user, h, round, version, m.step, m.role, m.recipients, m.shared);
    // Tự duyệt chỉ thuộc cấp do chính người lập phụ trách. Không gửi chuông chờ cho lượt này.
    const reason = "Người lập là " + managerLabels[m.role] + " phụ trách.";
    await tx.luot_xu_ly_hop_dong.create({
      data: {
        ...round,
        buoc: m.step,
        vai_tro: m.role,
        tai_khoan_giao_id: user.userId,
        tai_khoan_nhan_id: h.tai_khoan_lap_id,
        nhan_su_nhan_id: h.nhan_su_lap_id,
        ...outcome({ ...user, userId: h.tai_khoan_lap_id, employeeId: h.nhan_su_lap_id }, "TU_DUYET", randomUUID(), reason),
      },
    });
    await audit(tx, user, h, "AUTO_APPROVE", reason, {
      buoc: m.step,
      dot: round.dot_xu_ly,
      ban: version,
      nguoi_lap: h.tai_khoan_lap_id,
    });
  }
  const recipients = await legalRecipients(tx, h.company_id);
  if (!recipients.length)
    throw new ContractReviewError("Chưa có người tiếp nhận Pháp chế. Cần cả quyền thẩm định và giao việc.");
  if (recipients.length !== legalCount)
    throw new ContractReviewError("Danh sách người nhận Pháp chế đã thay đổi. Hãy tải lại để kiểm tra.");
  return openStep(tx, user, h, round, version, "THAM_DINH_PHAP_CHE", "PHAP_CHE", recipients);
}

function snapshot(h: hop_dong) {
  const day = (v: Date | null) => v?.toISOString().slice(0, 10) ?? "";
  return {
    title: h.ten,
    number: h.so_hop_dong ?? "",
    type: h.loai_hop_dong ?? "",
    partner: h.ten_doi_tac ?? "",
    taxCode: h.ma_so_thue_doi_tac ?? "",
    amount: h.gia_tri?.toFixed() ?? "",
    currency: h.tien_te ?? "",
    signedOn: day(h.ngay_ky),
    validFrom: day(h.ngay_hieu_luc),
    validTo: day(h.ngay_het_han),
  };
}

async function presentationVersion(tx: Tx, user: Actor, h: hop_dong, note?: string, final = false) {
  const issue = contractSubmissionIssue(h);
  if (issue || !h.tep_lam_viec_id) throw new ContractReviewError(issue ?? stale);
  await assertContractOfficeClosed(h.id, h.tep_lam_viec_id);
  const { source, pdf } = await getContractFilePair(tx, h.id, h.company_id, h.tep_lam_viec_id);
  const current = h.so_phien_ban_hien_tai
    ? await tx.phien_ban_hop_dong.findFirstOrThrow({
        where: { ...key(h), so_phien_ban: h.so_phien_ban_hien_tai },
        select: {
          id: true, so_phien_ban: true, tep_pdf_id: true, tep_nguon_id:true, tep_nguon: { select: { sha256: true } },
        },
      })
    : null;
  // Đổi tên tệp hoặc giải trình trên cùng nội dung chỉ mở đợt mới. Bản chốt cũ giữ nguyên.
  if (source.thay_doi_thuong_thao && current?.tep_nguon_id !== source.id) {
    const schema = isWordComparison(source.thay_doi_thuong_thao) ? wordComparisonSchema : negotiationChangesSchema;
    const manifest = schema.safeParse(source.thay_doi_thuong_thao);
    if (!manifest.success || !current || manifest.data.baseVersion !== current.so_phien_ban ||
        manifest.data.baseVersionId !== current.id || manifest.data.baseSourceId !== current.tep_nguon_id ||
        manifest.data.basePdfId !== current.tep_pdf_id)
      throw new ContractReviewError("Bản nháp không khớp với bản đã chốt. Hãy kiểm tra lại trước khi trình.");
  }
  if (final && current?.tep_nguon.sha256 !== source.sha256)
    throw new ContractReviewError("Văn bản đã thay đổi. Hãy gửi thẩm định lại trước khi đồng duyệt.");
  return current?.tep_nguon.sha256 === source.sha256
    ? current
    : await tx.phien_ban_hop_dong.create({
        data: {
          ...key(h),
          so_phien_ban: h.so_phien_ban_hien_tai + 1,
          tep_nguon_id: source.id,
          tep_pdf_id: pdf.id,
          thong_tin_chot: snapshot(h),
          tom_tat_thay_doi: note || null,
          tai_khoan_chot_id: user.userId,
          nhan_su_chot_id: user.employeeId,
        },
        select: { id: true, so_phien_ban: true, tep_pdf_id: true },
      });
}

export async function submitContract(input: Submit): Promise<ContractSaveResult> {
  const parsed = contractSubmitSchema.safeParse(input);
  if (!parsed.success)
    return {
      success: false,
      error: "Kiểm tra thông tin trình duyệt.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  const v = parsed.data;
  return mutate(v.id, async (tx, user, h, copy) => {
    if (
      !user.contractActions?.includes("CREATE") ||
      !user.departmentId ||
      h.nhan_su_lap_id !== user.employeeId ||
      h.tai_khoan_lap_id !== user.userId
    )
      throw new ContractReviewError("Chỉ người lập còn quyền lập hợp đồng mới được trình.");
    if (await alreadyProcessed(tx, user, h, v)) return h.id;
    if (
      h.phien_ban_ghi !== v.revision ||
      h.phien_ban_chot_muc_1_id ||
      !["NHAP", "BO_SUNG"].includes(h.trang_thai)
    )
      throw new ContractReviewError(stale);
    if (h.trang_thai === "BO_SUNG") h = await commitReviewCopy(tx, user, h, copy);
    const version = await presentationVersion(tx, user, h, v.note);
    if (h.trang_thai === "BO_SUNG") {
      const turn = await getTurn(tx, user, h);
      await tx.luot_xu_ly_hop_dong.update({
        where: { id: turn.id },
        data: outcome(user, "BO_SUNG_XONG", randomUUID()),
      });
    }
    const round = { ...key(h), phien_ban_id: version.id, dot_xu_ly: h.dot_xu_ly + 1 };
    await tx.luot_xu_ly_hop_dong.create({
      data: {
        ...round,
        buoc: "TRINH_DUYET",
        vai_tro: "NGUOI_LAP",
        tai_khoan_nhan_id: user.userId,
        nhan_su_nhan_id: user.employeeId,
        ...outcome(user, "TRINH", v.requestId, v.note),
      },
    });
    await advance(tx, user, h, round, version.so_phien_ban, v.legalRecipientCount);
    await audit(tx, user, h, "SUBMIT", "Trình duyệt hợp đồng", {
      dot: round.dot_xu_ly,
      ban: version.so_phien_ban,
    });
    return h.id;
  }, { revision: v.revision, step: "BO_SUNG" });
}

export async function assignContractReview(input: Assignment): Promise<ContractSaveResult> {
  const parsed = contractAssignmentSchema.safeParse(input);
  if (!parsed.success)
    return { success: false, error: "Kiểm tra lại người nhận và nội dung giao thẩm định." };
  const v = parsed.data;
  return mutate(v.id, async (tx, user, h) => {
    if (await alreadyProcessed(tx, user, h, v)) return h.id;
    if (h.phien_ban_ghi !== v.revision || !!h.phien_ban_chot_muc_1_id !== (h.trang_thai === "THAM_DINH_LAI"))
      throw new ContractReviewError(stale);
    const { turn, canRecall, legalCandidates } = await legalAssignmentState(tx, user, h);
    if (!turn || (v.decision === "recall" && !canRecall))
      throw new ContractReviewError("Bạn không còn quyền giao hoặc thu hồi lượt thẩm định này.");
    const target =
      v.decision === "recall"
        ? { accountId: user.userId, employeeId: user.employeeId }
        : legalCandidates.find((c) => c.accountId === v.accountId && c.employeeId === v.employeeId);
    if (!target)
      throw new ContractReviewError("Người được giao không còn đủ điều kiện thẩm định. Hãy chọn lại.");
    const action = v.decision === "recall" ? "THU_HOI" : canRecall ? "GIAO_LAI" : "GIAO_VIEC";
    const round = { ...key(h), phien_ban_id: turn.phien_ban_id, dot_xu_ly: h.dot_xu_ly };
    await tx.luot_xu_ly_hop_dong.update({
      where: { id: turn.id, trang_thai: turn.trang_thai, ket_thuc_luc: null },
      data: { ...outcome(user, action, v.requestId, v.note), trang_thai: "DA_CHUYEN_GIAO" },
    });
    await closeGroup(tx, round, h.trang_thai, "PHAP_CHE");
    const recipients = [{ account: target.accountId, employee: target.employeeId }];
    if (h.trang_thai === "THAM_DINH_LAI") {
      const scope = reviewScope(turn.pham_vi_tham_dinh_lai);
      if (!scope) throw new ContractReviewError(stale);
      await openRole(tx, user, round, h.trang_thai, "PHAP_CHE", recipients, false, scope, { reuse: turn.han_xu_ly_id });
      await advanceReviewRound(tx, user, h, round, scope, [target.accountId]);
    } else {
      await openStep(
        tx,
        user,
        h,
        round,
        h.so_phien_ban_hien_tai,
        "THAM_DINH_PHAP_CHE",
        "PHAP_CHE",
        recipients,
        false,
        { reuse: turn.han_xu_ly_id },
      );
    }
    await audit(
      tx,
      user,
      h,
      action === "THU_HOI" ? "RECALL" : "ASSIGN",
      {
        GIAO_VIEC: "Giao thẩm định Pháp chế",
        GIAO_LAI: "Giao lại thẩm định Pháp chế",
        THU_HOI: "Thu hồi lượt thẩm định Pháp chế",
      }[action],
      {
        luot: turn.id,
        dot: h.dot_xu_ly,
        ban: h.so_phien_ban_hien_tai,
        quyet_dinh: action,
        tai_khoan_nhan: target.accountId,
        nhan_su_nhan: target.employeeId,
      },
    );
    return h.id;
  });
}

// Chỉ kết luận của chính người nhận trong cùng đợt, cùng bản mới được tính.
// Không lấy kết quả của đợt trước khi người lập chỉ giải trình và giữ nguyên tệp.
async function assertLevelOne(tx: Tx, h: hop_dong, round: Round) {
  const org = await tx.phong_ban.findUniqueOrThrow({
    where: { id: h.department_id, company_id: h.company_id },
    select: { parent_id: true },
  });
  const turns = await tx.luot_xu_ly_hop_dong.findMany({
    where: { ...round, trang_thai: { in: ["DA_XU_LY", "CHO_XU_LY", "CHO_NHOM"] } },
    select: {
      buoc: true,
      vai_tro: true,
      trang_thai: true,
      quyet_dinh: true,
      tai_khoan_nhan_id: true,
      nhan_su_nhan_id: true,
      tai_khoan_thuc_hien_id: true,
      nhan_su_thuc_hien_id: true,
    },
  });
  const valid = turns.filter(
    (t) =>
      t.trang_thai === "DA_XU_LY" &&
      t.tai_khoan_thuc_hien_id === t.tai_khoan_nhan_id &&
      t.nhan_su_thuc_hien_id === t.nhan_su_nhan_id,
  );
  const approved = (step: string) =>
    valid.find(
      (t) =>
        t.buoc === step &&
        t.vai_tro === reviewRole(step) &&
        (t.quyet_dinh === "DONG_Y" ||
          (internalReview(step) && step !== "CHO_DUYET_BQLDA" &&
            t.quyet_dinh === "TU_DUYET" &&
            t.tai_khoan_nhan_id === h.tai_khoan_lap_id &&
            t.nhan_su_nhan_id === h.nhan_su_lap_id)),
    );
  const chief = approved("KE_TOAN_TRUONG");
  const head = approved("TRUONG_PHONG_KE_TOAN");
  const internalApproved = (await usesKhdtApproval(tx, h))
    ? approved("CHO_DUYET_KHDT") && approved("CHO_DUYET_BQLDA")
    : (org.parent_id === null || approved("CHO_TRUONG_BO_PHAN")) && approved("CHO_TRUONG_PHONG");
  if (
    h.phien_ban_chot_muc_1_id ||
    turns.some((t) => t.trang_thai !== "DA_XU_LY") ||
    !valid.some(
      (t) =>
        t.buoc === "TRINH_DUYET" &&
        t.vai_tro === "NGUOI_LAP" &&
        t.quyet_dinh === "TRINH" &&
        t.tai_khoan_nhan_id === h.tai_khoan_lap_id &&
        t.nhan_su_nhan_id === h.nhan_su_lap_id,
    ) ||
    !internalApproved ||
    !approved("THAM_DINH_PHAP_CHE") ||
    !chief ||
    !head
  )
    throw new ContractReviewError("Chưa đủ kết luận thẩm định cho cùng phiên bản và đợt trình.");
}

// Cả hai vòng đều bàn giao đúng bản sạch của người kết luận. Bản trình
// và bản Word có dấu sửa vẫn ở nguyên lượt đã tạo ra chúng.
async function handOffLegalWord(tx: Tx, h: hop_dong, turn: Awaited<ReturnType<typeof getTurn>>) {
  const state = readLegalWordState(turn.ban_tham_dinh);
  if (!state?.draft) return;
  if (turn.vai_tro !== "PHAP_CHE" || !["THAM_DINH_PHAP_CHE", "THAM_DINH_LAI"].includes(h.trang_thai))
    throw new ContractReviewError(stale);
  if (state.issued.stamp !== reviewStamp(await reviewedContent(tx, h)))
    throw new ContractReviewError("Có chỉnh sửa mới từ khi tải Word. Hãy lưu nháp về máy, gỡ nháp và tải Word mới để đối chiếu.");
  const pair = await getContractFilePair(tx, h.id, h.company_id, state.draft.sourceId);
  if (pair.pdf.id !== state.draft.pdfId) throw new ContractReviewError(stale);
  await tx.hop_dong.update({
    where: { id: h.id, company_id: h.company_id, phien_ban_ghi: h.phien_ban_ghi },
    data: { tep_lam_viec_id: pair.source.id },
  });
  return pair.source.id;
}

// Chỉ tạo phiên bản khi nội dung khác. Bản Word đã bàn giao có sẵn PDF
// được dùng nguyên cặp nếu không còn chỉnh sửa nào cần áp dụng.
async function finishReview(tx:Tx, user:Actor, h:hop_dong, round:Round, copy?:PreparedReview) {
  const current = await tx.hop_dong.findFirstOrThrow({where:{id:h.id, company_id:h.company_id}});
  const merged = await commitReviewCopy(tx,user,current,copy);
  const version = await presentationVersion(tx,user,merged,"Tự động chốt sau thẩm định");
  if (version.id !== round.phien_ban_id)
    await audit(tx,user,h,"UPDATE","Tự động chốt bản đi thương thảo",{
      dot:h.dot_xu_ly,tu_ban_id:round.phien_ban_id,den_ban_id:version.id,
    });
  await handBack(tx,user,{...merged,so_phien_ban_hien_tai:version.so_phien_ban},
    {...round,phien_ban_id:version.id},"THUONG_THAO");
}

export async function reviewContract(input: Decision): Promise<ContractSaveResult> {
  const parsed = contractReviewSchema.safeParse(input);
  if (!parsed.success)
    return {
      success: false,
      error: "Kiểm tra quyết định và lý do trả bổ sung.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  const v = parsed.data;
  return mutate(v.id, async (tx, user, h, copy) => {
    if (await alreadyProcessed(tx, user, h, v)) return h.id;
    const expert = expertReview(h.trang_thai);
    if (
      h.phien_ban_ghi !== v.revision ||
      h.phien_ban_chot_muc_1_id ||
      !(expert || internalReview(h.trang_thai))
    )
      throw new ContractReviewError(stale);
    const turn = await getTurn(tx, user, h);
    const round = { ...key(h), phien_ban_id: turn.phien_ban_id, dot_xu_ly: h.dot_xu_ly };
    const approve = v.decision === "approve";
    const legalFileId = await handOffLegalWord(tx, h, turn);
    await tx.luot_xu_ly_hop_dong.update({
      where: { id: turn.id },
      data: outcome(user, approve ? "DONG_Y" : "TRA_BO_SUNG", v.requestId, v.note),
    });
    if (turn.trang_thai === "CHO_NHOM") await closeGroup(tx, round, h.trang_thai, turn.vai_tro);
    const levelOne = approve && h.trang_thai === "TRUONG_PHONG_KE_TOAN";
    if (approve && expert) {
      const next = await nextExpertStep(tx, h);
      if (!next.recipients.length) throw new ContractReviewError(next.issue);
      if (v.nextRecipientCount !== next.recipients.length)
        throw new ContractReviewError("Danh sách người nhận bước tiếp theo đã thay đổi. Hãy tải lại hợp đồng.");
      if (levelOne) await assertLevelOne(tx, h, round);
      const role = reviewRole(next.step);
      if (!role) throw new ContractReviewError(stale);
      if (levelOne) await finishReview(tx,user,h,round,copy);
      else await openStep(tx, user, h, round, h.so_phien_ban_hien_tai, next.step, role, next.recipients);
    } else if (approve) {
      await advance(tx, user, h, round, h.so_phien_ban_hien_tai, v.legalRecipientCount, turn.vai_tro);
    } else {
      if (!(await authorCanReceive(tx, h)))
        throw new ContractReviewError("Tài khoản người lập không còn đủ điều kiện nhận bổ sung.");
      await openStep(tx, user, h, round, h.so_phien_ban_hien_tai, "BO_SUNG", "NGUOI_LAP", [
        { account: h.tai_khoan_lap_id, employee: h.nhan_su_lap_id },
      ]);
    }
    await audit(
      tx,
      user,
      h,
      levelOne ? "LEVEL_ONE" : approve ? "APPROVE" : "RETURN",
      levelOne
        ? "Duyệt thẩm định"
        : !approve
          ? "Trả hợp đồng bổ sung"
          : expert
            ? "Hoàn tất thẩm định hợp đồng"
            : "Duyệt nội bộ hợp đồng",
      {
        luot: turn.id,
        dot: round.dot_xu_ly,
        ban: h.so_phien_ban_hien_tai,
        ...(legalFileId && { tep_phap_che: legalFileId }),
        buoc: h.trang_thai,
        vai_tro: turn.vai_tro,
      },
    );
    return h.id;
  }, v.decision === "approve" ? {revision:v.revision,step:"THUONG_THAO",final:{}} : undefined);
}

async function openReassessment(
  tx: Tx,
  user: Actor,
  h: hop_dong,
  round: Round,
  scope: ContractScope,
  role: ReturnType<typeof rolesInScope>[number],
) {
  const { recipients, shared } = await reassessmentRecipients(tx, h, role);
  await openRole(tx, user, round, "THAM_DINH_LAI", role, recipients, shared, scope);
  return recipients.map((r) => r.account);
}

export async function negotiateContract(input: Negotiation): Promise<ContractSaveResult> {
  const parsed = contractNegotiationSchema.safeParse(input);
  if (!parsed.success)
    return { success: false, error: "Kiểm tra lại phạm vi thẩm định và ghi chú thương thảo." };
  const v = parsed.data;
  return mutate(v.id, async (tx, user, h, copy) => {
    if (
      h.tai_khoan_lap_id !== user.userId ||
      h.nhan_su_lap_id !== user.employeeId ||
      !user.contractActions?.includes("CREATE") ||
      !user.departmentId
    )
      throw new ContractReviewError("Chỉ người lập còn quyền lập hợp đồng mới được gửi bản thương thảo.");
    if (await alreadyProcessed(tx, user, h, v)) {
      if (v.decision !== "seal") return h.id;
      const prior = await tx.luot_xu_ly_hop_dong.findFirstOrThrow({
        where: { ...key(h), tai_khoan_thuc_hien_id: user.userId, ma_yeu_cau: v.requestId },
        select: { phien_ban: { select: { so_phien_ban: true } } },
      });
      const saved = await tx.phien_ban_hop_dong.findFirstOrThrow({
        where: { ...key(h), so_phien_ban: prior.phien_ban!.so_phien_ban + 1 },
        select: { tep_pdf_id: true },
      });
      return { id: h.id, pdfId: saved.tep_pdf_id };
    }
    if (h.trang_thai !== "THUONG_THAO" || !h.phien_ban_chot_muc_1_id || h.phien_ban_ghi !== v.revision)
      throw new ContractReviewError(stale);
    const turn = await getTurn(tx, user, h);
    const stage = await readNegotiationStage(tx, h);
    if (v.decision === "seal") {
      if (stage !== "decide" && stage !== "seal") throw new ContractReviewError("Không có chỉnh sửa cần xác nhận.");
      h = await commitReviewCopy(tx, user, h, copy);
      const version = await presentationVersion(tx, user, h, v.note || "Bản đi thương thảo sau khi áp dụng toàn bộ chỉnh sửa");
      if (version.id === turn.phien_ban_id) throw new ContractReviewError(stale);
      await tx.luot_xu_ly_hop_dong.update({
        where: { id: turn.id, trang_thai: "CHO_XU_LY", ket_thuc_luc: null },
        data: outcome(user, "CHOT_THUONG_THAO", v.requestId, v.note),
      });
      // Chỉ đổi bản và lượt của người lập. Không khởi động một đợt duyệt hay phát chuông cho chính mình.
      const round = { ...key(h), phien_ban_id: version.id, dot_xu_ly: h.dot_xu_ly };
      await openRole(tx, user, round, "THUONG_THAO", "NGUOI_LAP", [
        { account: user.userId, employee: user.employeeId },
      ], false);
      await setStep(tx, h, round, version.so_phien_ban, "THUONG_THAO", [user.userId], []);
      await audit(tx, user, h, "UPDATE", "Xác nhận chỉnh sửa và xuất PDF đi thương thảo", {
        luot: turn.id, dot: h.dot_xu_ly, tu_ban_id: turn.phien_ban_id, den_ban_id: version.id,
      });
      return { id: h.id, pdfId: version.tep_pdf_id };
    }
    if (stage === "decide" || stage === "seal")
      throw new ContractReviewError("Hãy xác nhận toàn bộ chỉnh sửa và xuất PDF trước khi chuyển bước.");
    const final = v.decision === "final";
    // Chỉ mở lại thẩm định cho bản khác hoặc khi đợt hiện tại đã bị trả về yêu cầu sửa.
    const hasEdits = (await reviewedContent(tx,h,turn.id)).edits.length > 0;
    const mustReassess = stage === "external" || hasEdits || await needsReassessment(tx, h);
    if (final && mustReassess)
      throw new ContractReviewError(stage === "external" || hasEdits
        ? "Văn bản đã thay đổi. Hãy gửi thẩm định lại trước khi đồng duyệt."
        : "Hồ sơ có yêu cầu sửa. Hãy gửi thẩm định lại trước khi đồng duyệt.");
    if (!final && !mustReassess)
      throw new ContractReviewError("Bản thương thảo chưa thay đổi. Hãy chuyển duyệt đồng thời hoặc tải bản sau thương thảo đã sửa.");

    if (!final && (hasEdits || copy)) h = await commitReviewCopy(tx,user,h,copy,turn.id);
    const version = await presentationVersion(tx, user, h, v.note, final);
    const round = { ...key(h), phien_ban_id: version.id, dot_xu_ly: h.dot_xu_ly + 1 };
    const scope = final ? null : v.scope;
    const step = final ? "DUYET_DONG_THOI" : "THAM_DINH_LAI";
    await tx.luot_xu_ly_hop_dong.update({
      where: { id: turn.id, trang_thai: "CHO_XU_LY", ket_thuc_luc: null },
      data: {
        ...outcome(user, final ? "XAC_NHAN_ON_DINH" : "GUI_THAM_DINH_LAI", v.requestId, v.note),
        pham_vi_tham_dinh_lai: scope,
      },
    });

    const pending: number[] = [];
    if (scope) {
      // Mỗi cấp chỉ nhận việc, chuông và hạn khi đến lượt.
      pending.push(...await openReassessment(tx, user, h, round, scope, rolesInScope(scope)[0]));
    } else {
      let common: DeadlineSource | undefined;
      for (const person of await finalRecipients(tx, h)) {
        if (person.role === "TRUONG_PHONG" && person.auto) {
          const reason = "Người lập là Trưởng phòng phụ trách.";
          await tx.luot_xu_ly_hop_dong.create({
            data: {
              ...round,
              buoc: step,
              vai_tro: person.role,
              tai_khoan_giao_id: user.userId,
              tai_khoan_nhan_id: person.account,
              nhan_su_nhan_id: person.employee,
              ...outcome(user, "TU_DUYET", randomUUID(), reason),
            },
          });
          await audit(tx, user, h, "AUTO_APPROVE", reason, {
            buoc: step,
            vai_tro: person.role,
            dot: round.dot_xu_ly,
            ban: version.so_phien_ban,
          });
        } else {
          const deadlineId = await openRole(tx, user, round, step, person.role, [person], false, undefined, common);
          common = { reuse: deadlineId };
          pending.push(person.account);
        }
      }
    }
    await setStep(tx, h, round, version.so_phien_ban, step, pending);
    await audit(
      tx,
      user,
      h,
      final ? "SUBMIT_FINAL" : "REASSESS",
      final ? "Xác nhận bản thương thảo và gửi đồng duyệt" : "Gửi thẩm định lại hợp đồng",
      {
        luot: turn.id,
        dot: round.dot_xu_ly,
        ban: version.so_phien_ban,
        pham_vi: scope,
      },
    );
    return h.id;
  }, v.decision !== "final" ? { revision: v.revision, step: "THUONG_THAO", negotiate:v.decision !== "seal" } : undefined);
}

async function handBack(tx: Tx, user: Actor, h: hop_dong, round: Round, step: "THUONG_THAO" | "CHO_KY_NHAY") {
  if (!(await authorCanReceive(tx, h)))
    throw new ContractReviewError("Người lập không còn đủ điều kiện nhận lại hợp đồng.");
  await openStep(tx, user, h, round, h.so_phien_ban_hien_tai, step, "NGUOI_LAP", [
    { account: h.tai_khoan_lap_id, employee: h.nhan_su_lap_id },
  ]);
}

async function advanceReviewRound(
  tx: Tx,
  user: Actor,
  h: hop_dong,
  round: Round,
  scope: ContractScope | null,
  newlyAssigned: number[],
  copy?: PreparedReview,
) {
  const step = scope ? "THAM_DINH_LAI" : "DUYET_DONG_THOI";
  const turns = await tx.luot_xu_ly_hop_dong.findMany({
    where: { ...round, buoc: step, trang_thai: { in: ["CHO_XU_LY", "CHO_NHOM", "DA_XU_LY"] } },
    select: roundVoteFields,
  });
  const pending = turns.filter((t) => t.trang_thai !== "DA_XU_LY").map((t) => t.tai_khoan_nhan_id);
  if (pending.length) return setStep(tx, h, round, h.so_phien_ban_hien_tai, step, pending, newlyAssigned);

  // Tìm cấp tiếp theo trên đúng đợt và bản. Không tạo trùng phiếu đã mở
  // ở các hồ sơ trước khi chuyển sang thẩm định lại tuần tự.
  if (scope) {
    const next = rolesInScope(scope).find(role => !turns.some(t => t.vai_tro === role));
    if (next) {
      const recipients = await openReassessment(tx, user, h, round, scope, next);
      return setStep(tx, h, round, h.so_phien_ban_hien_tai, step, recipients);
    }
  }
  assertRoundVotes(h, turns, scope);
  return scope ? finishReview(tx,user,h,round,copy) : handBack(tx, user, h, round, "CHO_KY_NHAY");
}

export async function decideContractTurn(input: TurnDecision): Promise<ContractSaveResult> {
  const parsed = contractTurnSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Kiểm tra lại phiếu duyệt và lý do trả hồ sơ." };
  const v = parsed.data;
  return mutate(v.id, async (tx, user, h, copy) => {
    if (await alreadyProcessed(tx, user, h, v)) return h.id;
    // Chỉ đồng duyệt mới chấp nhận phiếu khác vừa hoàn thành. Thẩm định
    // lại phải kết luận đúng nháp đang xem, kể cả khi vừa thay hoặc gỡ Word.
    if (!h.phien_ban_chot_muc_1_id || !usesTurnDecision(h.trang_thai) ||
        (h.trang_thai === "THAM_DINH_LAI" ? v.revision !== h.phien_ban_ghi : v.revision > h.phien_ban_ghi))
      throw new ContractReviewError(stale);
    const turn = await getTurn(tx, user, h, v.turnId);
    const scope = reviewScope(turn.pham_vi_tham_dinh_lai);
    if (
      h.trang_thai === "THAM_DINH_LAI"
        ? !scope || !rolesInScope(scope).some((role) => role === turn.vai_tro)
        : turn.pham_vi_tham_dinh_lai !== null || turn.trang_thai !== "CHO_XU_LY"
    )
      throw new ContractReviewError(stale);

    const round = { ...key(h), phien_ban_id: turn.phien_ban_id, dot_xu_ly: h.dot_xu_ly };
    const approve = v.decision === "approve";
    const legalFileId = scope ? await handOffLegalWord(tx, h, turn) : undefined;
    await tx.luot_xu_ly_hop_dong.update({
      where: { id: turn.id, trang_thai: turn.trang_thai, ket_thuc_luc: null },
      data: outcome(user, approve ? "DONG_Y" : "YEU_CAU_SUA", v.requestId, approve && !scope ? undefined : v.note),
    });
    if (turn.trang_thai === "CHO_NHOM") await closeGroup(tx, round, h.trang_thai, turn.vai_tro);
    if (!approve) {
      for (const status of ["CHO_XU_LY", "CHO_NHOM"]) {
        await tx.luot_xu_ly_hop_dong.updateMany({
          where: { ...round, buoc: h.trang_thai, trang_thai: status, ket_thuc_luc: null },
          data: {
            trang_thai: status === "CHO_NHOM" ? "DONG_NHOM" : "DA_HUY",
            ly_do: scope ? "Dừng đợt do có yêu cầu sửa." : "Dừng đợt do có phiếu từ chối.",
            ket_thuc_luc: new Date(),
          },
        });
      }
      await handBack(tx, user, h, round, "THUONG_THAO");
    } else {
      await advanceReviewRound(tx, user, h, round, scope, [], copy);
    }
    await audit(
      tx,
      user,
      h,
      approve ? "APPROVE" : "REQUEST_CHANGE",
      !approve ? (scope ? "Yêu cầu sửa bản thương thảo" : "Từ chối duyệt hợp đồng")
        : scope ? "Đồng ý thẩm định lại" : "Đồng duyệt hợp đồng",
      {
        luot: turn.id,
        dot: round.dot_xu_ly,
        ban: h.so_phien_ban_hien_tai,
        buoc: h.trang_thai,
        vai_tro: turn.vai_tro,
        pham_vi: scope,
        ...(legalFileId && { tep_phap_che: legalFileId }),
      },
    );
    return h.id;
  }, v.decision === "approve" ? {revision:v.revision,step:"THUONG_THAO",final:{turnId:v.turnId}} : undefined);
}

async function commentPair(tx:Tx,h:hop_dong,turn:Awaited<ReturnType<typeof getTurn>>) {
  const handed = await activeLegalWord(tx,h,turn.phien_ban_id,[turn.id]);
  if (handed || h.trang_thai!=="THUONG_THAO" || !h.tep_lam_viec_id) return handed;
  return getContractFilePair(tx,h.id,h.company_id,h.tep_lam_viec_id);
}

const editableReview = (h: hop_dong) =>
  h.trang_thai === "THUONG_THAO" || internalReview(h.trang_thai) || expertReview(h.trang_thai) || h.trang_thai === "THAM_DINH_LAI";

function assertCommentAllowed(h: hop_dong) {
  if (h.trang_thai === "DUYET_DONG_THOI")
    throw new ContractReviewError("Bản duyệt đồng thời chỉ để đọc. Bạn có thể duyệt hoặc từ chối.");
}

// Chỉ tác giả ở đúng lượt còn mở mới được sửa, xóa hoặc hoàn tác.
// Người kiêm hai cấp không thể dùng lượt tiếp theo để thay đổi ý kiến cũ.
async function ownNote(tx: Tx, user: Actor, h: hop_dong, edit: NonNullable<Comment["edit"]>, restore = false) {
  assertCommentAllowed(h);
  const note = await tx.y_kien_hop_dong.findFirst({
    where: {
      ...key(h), id: edit.commentId, parent_id: null, trang_thai: restore ? "DA_XOA" : "MO",
      tai_khoan_tao_id: user.userId, nhan_su_tao_id: user.employeeId,
      phien_ban: { so_phien_ban: h.so_phien_ban_hien_tai },
    },
    select: {
      id: true, luot_xu_ly_id: true, phien_ban_id: true, tep_id: true, vi_tri: true, noi_dung: true, updated_at: true,
      phien_ban: { select: { tep_pdf_id: true } },
    },
  });
  if (!note?.luot_xu_ly_id) throw new ContractReviewError("Chỉ được thay đổi ý kiến của mình trong lượt đang mở.");
  const turn = await getTurn(tx, user, h, note.luot_xu_ly_id);
  const handed = await commentPair(tx,h,turn);
  if (note.phien_ban_id !== turn.phien_ban_id || (note.tep_id ?? note.phien_ban.tep_pdf_id) !== (handed?.pdf.id ?? note.phien_ban.tep_pdf_id))
    throw new ContractReviewError("Ý kiến không thuộc bản đang xử lý.");
  const anchor = storedContractAnchorSchema.safeParse(note.vi_tri).data;
  if (anchor?.suggestion?.resolution || (note.vi_tri && !anchor))
    throw new ContractReviewError("Không thể thay đổi ý kiến đã chốt hoặc không còn xác định được vị trí.");
  if (note.updated_at.toISOString() !== edit.updatedAt)
    throw new ContractReviewError("Ý kiến đã được cập nhật. Hãy mở lại để xem nội dung mới nhất.");
  return { note, anchor, turn };
}

async function reviewerNote(tx: Tx, user: Actor, h: hop_dong, v: Comment) {
  if (!v.edit || !editableReview(h)) throw new ContractReviewError(stale);
  const { note, anchor, turn } = await ownNote(tx, user, h, v.edit);
  if (!anchor?.suggestion || !anchor.quote || !isDeepStrictEqual(v.anchor, { page: anchor.page, quote: anchor.quote, rects: anchor.rects }))
    throw new ContractReviewError("Không thể đổi vùng gốc hoặc sửa lại chỉnh sửa đã chốt.");
  return { note, anchor, turn };
}

async function prepareReviewerEdit(user: Actor, v: Comment | CommentVisibility) {
  const h = await db.hop_dong.findFirst({
    where: { id: v.id, company_id: user.companyId, phien_ban_ghi: v.revision, so_phien_ban_hien_tai: v.version },
  });
  if (!h) throw new ContractReviewError(stale);
  assertCommentAllowed(h);
  if ("action" in v) {
    // Sau khi xóa, người khác có thể đã dùng vùng này. Dựng thử ngoài giao dịch
    // và đối chiếu lại danh sách chỉnh sửa sau khi khóa như lúc ghi đề xuất mới.
    const { note, anchor, turn } = await ownNote(db, user, h, v, true);
    if (!anchor?.suggestion) return;
    return checkReviewEdit(h, anchor, note.noi_dung, turn.id);
  }
  if (!editableReview(h) || !v.anchor?.quote || !v.suggestion) throw new ContractReviewError(stale);
  const turn = v.edit ? (await reviewerNote(db, user, h, v)).turn : await getTurn(db, user, h);
  // Giữ đúng phạm vi của trình sửa Word. Nháp ERP cũ và PDF vẫn
  // được xử lý bởi công cụ thương thảo riêng của chúng.
  if (h.trang_thai === "THUONG_THAO") {
    const stage = await readNegotiationStage(db,h);
    const source = await db.tep_hop_dong.findFirst({
      where:{...key(h),id:h.tep_lam_viec_id ?? -1,loai_mime:contractWordType},
      select:{thay_doi_thuong_thao:true},
    });
    if (!source || !(stage === "ready" || (stage === "external" && isWordComparison(source.thay_doi_thuong_thao))))
      throw new ContractReviewError(stale);
  }
  return checkReviewEdit(h, v.anchor, v.suggestion.replacement, turn.id, v.edit?.commentId);
}

export async function changeContractCommentVisibility(input: CommentVisibility): Promise<ContractSaveResult> {
  const parsed = contractCommentVisibilitySchema.safeParse(input);
  if (!parsed.success) return {
    success: false, error: "Kiểm tra ý kiến và phiên bản.", fieldErrors: parsed.error.flatten().fieldErrors,
  };
  const v = parsed.data;
  const restore = v.action === "restore";
  return mutate(v.id, async (tx, user, h) => {
    if (h.phien_ban_ghi !== v.revision || h.so_phien_ban_hien_tai !== v.version)
      throw new ContractReviewError(stale);
    const { note, turn } = await ownNote(tx, user, h, v, restore);
    const saved = await tx.y_kien_hop_dong.update({
      where: { ...key(h), id: note.id, updated_at: note.updated_at },
      data: { trang_thai: restore ? "MO" : "DA_XOA" },
      select: { updated_at: true },
    });
    await audit(tx, user, h, restore ? "KHOI_PHUC_Y_KIEN" : "XOA_Y_KIEN", restore ? "Hoàn tác xóa ý kiến" : "Xóa ý kiến hợp đồng", {
      y_kien: note.id, ban: v.version, dot: h.dot_xu_ly, luot: turn.id,
    });
    return { id: note.id, updatedAt: saved.updated_at.toISOString() };
  }, restore ? { edit: v } : undefined);
}

export async function commentContract(input: Comment): Promise<ContractSaveResult> {
  const parsed = contractCommentSchema.safeParse(input);
  if (!parsed.success)
    return {
      success: false,
      error: "Kiểm tra ý kiến và vùng đánh dấu.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  const v = parsed.data;
  return mutate(v.id, async (tx, user, h) => {
    assertCommentAllowed(h);
    if (h.phien_ban_ghi !== v.revision || h.so_phien_ban_hien_tai !== v.version)
      throw new ContractReviewError(stale);
    if (v.edit) {
      if (!v.suggestion) throw new ContractReviewError(stale);
      const { note, anchor } = await reviewerNote(tx, user, h, v);
      await tx.y_kien_hop_dong.update({
        where: { ...key(h), id: note.id, updated_at: note.updated_at },
        data: {
          noi_dung: v.suggestion.replacement,
          vi_tri: { ...anchor, suggestion: { reason: v.suggestion.reason } },
        },
      });
      await audit(tx, user, h, "UPDATE", "Cập nhật chỉnh sửa thẩm định", {
        y_kien: note.id, ban: v.version, dot: h.dot_xu_ly, luot: note.luot_xu_ly_id,
      });
      return note.id;
    }
    const turn = await getTurn(tx, user, h);
    if (v.suggestion && !editableReview(h))
      throw new ContractReviewError("Chỉ người đang duyệt hoặc thẩm định mới được đề xuất sửa.");
    const version = await tx.phien_ban_hop_dong.findFirstOrThrow({
      where: { ...key(h), id: turn.phien_ban_id },
      select: {
        tep_pdf_id: true,
        tep_pdf: { select: { sha256: true, khoa_luu_tru: true, kich_thuoc: true } },
      },
    });
    const handed = await commentPair(tx,h,turn);
    if (v.anchor) {
      const pdf = await PDFDocument.load(await readContractBytes(handed?.pdf ?? version.tep_pdf), { updateMetadata: false });
      if (v.anchor.page > pdf.getPageCount())
        throw new ContractReviewError("Trang đánh dấu không có trong bản trình.");
    }
    const parent = v.parentId ? await tx.y_kien_hop_dong.findFirst({
      where: { ...key(h), id:v.parentId, phien_ban_id:turn.phien_ban_id, parent_id:null, trang_thai:{not:"DA_XOA"} },
      select: { tep_id:true },
    }) : null;
    if (v.parentId && (!parent || (parent.tep_id ?? version.tep_pdf_id) !== (handed?.pdf.id ?? version.tep_pdf_id)))
      throw new ContractReviewError("Không tìm thấy ý kiến gốc trên bản đang xử lý.");
    const comment = await tx.y_kien_hop_dong.create({
      data: {
        ...key(h),
        phien_ban_id: turn.phien_ban_id,
        tep_id: parent?.tep_id ?? handed?.pdf.id ?? version.tep_pdf_id,
        luot_xu_ly_id: turn.id,
        parent_id: v.parentId,
        tai_khoan_tao_id: user.userId,
        nhan_su_tao_id: user.employeeId,
        noi_dung: v.suggestion?.replacement ?? v.body!,
        vi_tri: v.suggestion ? { ...v.anchor, suggestion: { reason: v.suggestion.reason } } : v.anchor,
        trang_thai: v.parentId ? "PHAN_HOI" : "MO",
      },
      select: { id: true },
    });
    await audit(
      tx,
      user,
      h,
      "COMMENT",
      v.suggestion ? "Đề xuất sửa điều khoản hợp đồng" : "Ghi ý kiến trên bản hợp đồng",
      {
        y_kien: comment.id,
        ban: v.version,
        luot: turn.id,
      },
    );
    return comment.id;
  }, v.suggestion ? { edit: v } : undefined);
}
