import { createHash, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { hop_dong, Prisma } from "@prisma/client";
import type { SessionUser } from "@/lib/auth";
import { contractWordAnchorError, versionFileName } from "@/lib/contract";
import { contractScopes } from "./contract-access";
import { currentAccountActor } from "./rbac-server";
import { contractActions } from "./role-catalog";
import { db } from "@/lib/db";
import {
  assertContractOfficeClosed, ContractFileError, contractWordType, editableContract, firstContractFileName,
  firstVersionTurn, getContractFilePair, insertContractFile, readContractBytes, withPreparedContractFile, type PreparedContractFile,
} from "@/lib/contract-files";
import { applyContractPdfSuggestions, ContractPdfSuggestionError } from "@/lib/contract-pdf-suggestion";
import { applyReviewedWordSuggestions, ContractWordSuggestionError } from "@/lib/contract-word-suggestion";
import type { WordParagraphs } from "@/lib/contract-negotiation-anchors";
import { activeLegalWord } from "./contract-legal-state";
import { mandatoryChange, negotiationStage, type StoredAnchor } from "@/lib/contract-suggestions";
import { storedContractAnchorSchema } from "@/lib/validations/contract";

type Tx = Prisma.TransactionClient;
type RecordState = Pick<hop_dong, "company_id" | "id" | "so_phien_ban_hien_tai" | "dot_xu_ly" | "tep_lam_viec_id" | "trang_thai">;
type ReviewRequest = { negotiate?:boolean; final?: {turnId?:number}; id: number; revision: number; step: "BO_SUNG" | "THUONG_THAO" };
const changed = "Danh sách chỉnh sửa hoặc văn bản đã thay đổi. Hãy mở lại hợp đồng.";

// Không nhận danh sách ID, câu thay thế hay vị trí do người lập gửi lên.
export async function reviewedContent(tx: Tx, h: RecordState, editingTurnId?: number) {
  const scope = { company_id: h.company_id, hop_dong_id: h.id };
  const version = await tx.phien_ban_hop_dong.findFirstOrThrow({
    where: { ...scope, so_phien_ban: h.so_phien_ban_hien_tai },
    select: {
      id: true, tep_nguon: true, tep_pdf: true, danh_sach_luot_xu_ly:firstVersionTurn,
      danh_sach_y_kien: {
        where: { parent_id: null, trang_thai: { not: "DA_XOA" } }, orderBy: { id: "asc" },
        select: { id: true, tep_id: true, luot_xu_ly_id:true, luot_xu_ly:{select:{vai_tro:true,dot_xu_ly:true}}, vi_tri: true, noi_dung: true },
      },
    },
  });
  // Việc cấp/đối chiếu Word luôn dùng mốc trước khi nộp. Chỉ kiểm tra
  // đề xuất mới trên nháp riêng khi chính người xử lý đang viết ý kiến.
  const handed = await activeLegalWord(tx,h,version.id,editingTurnId ? [editingTurnId] : []);
  // Bản người lập vừa tải lên chưa có số phiên bản. Chỉ ghép các
  // chỉnh sửa trên đúng PDF làm việc và trong chính lượt thương thảo.
  const author = h.trang_thai === "THUONG_THAO" && editingTurnId && !handed && h.tep_lam_viec_id
    ? await getContractFilePair(tx,h.id,h.company_id,h.tep_lam_viec_id) : undefined;
  const pdf = author?.pdf ?? handed?.pdf ?? version.tep_pdf;
  const chain = handed?.chain ?? [];
  const activePdfs = new Set([version.tep_pdf.id,pdf.id,...chain.map(item => item.pdfId)]);
  const all = version.danh_sach_y_kien.flatMap(c => {
    if (author && c.luot_xu_ly_id !== editingTurnId) return [];
    // Ghi chú của nháp đã thay, gỡ hoặc chuyển giao giữ nguyên trên PDF cũ.
    if (!c.tep_id || !activePdfs.has(c.tep_id)) return [];
    if (!c.vi_tri || typeof c.vi_tri !== "object" || !("suggestion" in c.vi_tri)) return [];
    const parsed = storedContractAnchorSchema.safeParse(c.vi_tri);
    if (!parsed.success) throw new ContractFileError("Không đọc được vị trí chỉnh sửa #" + c.id + ". Chưa thay đổi văn bản.");
    if (!mandatoryChange(parsed.data, h.dot_xu_ly)) return [];
    return [{pdfId:c.tep_id, turnId:c.luot_xu_ly_id,
      role:c.luot_xu_ly?.dot_xu_ly === h.dot_xu_ly ? c.luot_xu_ly.vai_tro : undefined, edit:{ id: c.id, anchor: parsed.data, replacement: c.noi_dung }}];
  });
  // Mỗi lượt tải lên đã kế thừa các sửa đổi trên PDF ngay trước nó.
  // Chỉ kết xuất phần mới nhất, nhưng xác nhận từng nhóm theo đúng cặp tệp.
  const onPdf = (id:number) => all.filter(e => e.pdfId === id).map(e => e.edit);
  const edits = onPdf(pdf.id);
  const included = chain.map((item,i) => ({
    before:chain[i-1]?.sourceId ?? version.tep_nguon.id,
    after:item.issuedId,
    edits:onPdf(chain[i-1]?.pdfId ?? version.tep_pdf.id),
  }));
  // Tách nguồn đặt tên khỏi nội dung dùng để kiểm tra mốc Word đã cấp.
  const naming = {firstStep:version.danh_sach_luot_xu_ly[0]?.buoc, previousRole:chain.at(-1)?.role,
    edits:all.filter(e=>e.pdfId === pdf.id).map(({turnId,role})=>({turnId,role}))};
  return { naming, versionId: version.id, source: author?.source ?? handed?.source ?? version.tep_nguon, pdf, edits, included };
}

type Content = Awaited<ReturnType<typeof reviewedContent>>;

export function reviewStamp(content: Content) {
  return createHash("sha256").update(JSON.stringify([
    content.versionId, content.source.id, content.pdf.id, content.edits,
  ])).digest("hex");
}

// Thử trên bản sao trong bộ nhớ khi người duyệt còn có thể sửa câu vừa nhập.
// Nếu có người khác ghi thêm trong lúc thử, yêu cầu kiểm tra lại cả nhóm.
export async function checkReviewEdit(h: RecordState, anchor: StoredAnchor, replacement: string, turnId:number, editId?: number) {
  const current = await reviewedContent(db, h, turnId);
  // Khi sửa lại, thử câu mới trên đúng vùng cũ. Mọi chỉnh sửa khác vẫn tham gia kiểm tra chồng vùng.
  const edits = current.edits.slice();
  if (editId !== undefined) {
    const index = edits.findIndex(e => e.id === editId);
    if (index < 0) throw new ContractFileError(changed);
    edits[index] = { ...edits[index], replacement };
  } else {
    edits.push({ id: 0, anchor, replacement });
  }
  await renderContractChanges({ ...current, edits }, "THUONG_THAO");
  return async (tx: Tx, row: RecordState) => {
    if (row.so_phien_ban_hien_tai !== h.so_phien_ban_hien_tai || row.dot_xu_ly !== h.dot_xu_ly ||
        !isDeepStrictEqual(current, await reviewedContent(tx, row, turnId))) throw new ContractFileError(changed);
  };
}

async function reviewSource(tx: Tx, h: RecordState, content: Content) {
  if (!content.edits.length) return;
  const draft = await tx.tep_hop_dong.findFirstOrThrow({
    where: { company_id: h.company_id, hop_dong_id: h.id, id: h.tep_lam_viec_id ?? -1 },
    select: { id: true, sha256: true, loai_mime: true },
  });
  const stage = negotiationStage(content.source, draft, h.dot_xu_ly, content.edits);
  // Không dựng lại lần nữa nếu chính nháp 4.3 đã áp dụng đầy đủ.
  if (stage === "seal") return;
  if (stage === "external")
    throw new ContractFileError("Bản làm việc đã thay đổi ngoài các chỉnh sửa thẩm định. Cần đối chiếu lại hồ sơ trước khi tiếp tục.");
  if (stage !== "decide") return;
  return { ...content, sourceVersion: h.so_phien_ban_hien_tai, before: draft.id, round: h.dot_xu_ly };
}

type Snapshot = NonNullable<Awaited<ReturnType<typeof reviewSource>>>;
export type PreparedReview = { snapshot: Snapshot; file: PreparedContractFile; comparison?:Prisma.InputJsonObject; used?: boolean };

export async function renderContractChanges(snapshot: Pick<Content, "versionId" | "source" | "pdf" | "edits">, step: ReviewRequest["step"], paragraphs?: WordParagraphs) {
  const { source, pdf, edits } = snapshot;
  const bytes = await readContractBytes(source);
  const region = edits.find(e => !e.anchor.quote);
  if (region) throw new ContractFileError(
    "Chỉnh sửa #" + region.id + " ở trang " + region.anchor.page + " chỉ có vùng khoanh, thiếu đoạn chữ gốc. Chưa áp dụng chỉnh sửa nào.",
  );
  try {
    return source.loai_mime === contractWordType
      ? await applyReviewedWordSuggestions(bytes, await readContractBytes(pdf), edits, paragraphs)
      : await applyContractPdfSuggestions(bytes, edits, step);
  } catch (error) {
    if (!(error instanceof ContractPdfSuggestionError || error instanceof ContractWordSuggestionError)) throw error;
    const item = edits[error.changeIndex];
    if (error.message.startsWith(contractWordAnchorError)) {
      if (!item?.id) throw new ContractFileError(error.message);
      throw new ContractFileError(`Chỉnh sửa #${item.id} ở trang ${item.anchor.page}. ${contractWordAnchorError} Tệp hiện tại được giữ nguyên.`);
    }
    const prefix = item?.id ? "Chỉnh sửa #" + item.id + " ở trang " + item.anchor.page + ". " : "";
    if (edits.at(-1)?.id === 0)
      throw new ContractFileError(prefix + error.message + " Hãy kiểm tra lại đoạn chọn hoặc ghi ý kiến để trao đổi.");
    throw new ContractFileError(prefix + error.message + " Tệp và phiên bản hiện tại được giữ nguyên.");
  }
}

// Chuyển Word, đọc PDF và ghi kho riêng ngoài giao dịch. Đường gửi lặp
// vẫn vào giao dịch chính để kiểm tra ma_yeu_cau và trả đúng bản đã chốt.
export async function withReviewCopy<T>(
  session: SessionUser, request: ReviewRequest, persist: (copy?: PreparedReview) => Promise<T>,
) {
  const readSnapshot = async (tx: Tx, actor: SessionUser) => {
    if (request.final) {
      const {pendingTurnIds} = await contractScopes(tx,actor,request.id);
      const {turnId} = request.final;
      if (turnId && !pendingTurnIds.has(turnId)) return;
      const turn = await tx.luot_xu_ly_hop_dong.findFirst({
        where: { id: turnId ?? { in:[...pendingTurnIds] }, company_id: session.companyId, hop_dong_id:request.id,
          hop_dong:{phien_ban_ghi:request.revision},
          ...(turnId ? {buoc:"THAM_DINH_LAI", OR:[
            {vai_tro:"PHAP_CHE",pham_vi_tham_dinh_lai:"PHAP_CHE"},
            {vai_tro:"TRUONG_PHONG_KE_TOAN",pham_vi_tham_dinh_lai:{in:["KE_TOAN","CA_HAI"]}},
          ]} : {buoc:"TRUONG_PHONG_KE_TOAN"}),
        }, select:{id:true,hop_dong:true,ban_tham_dinh:true},
      });
      if (!turn) return;
      const h = turn.hop_dong;
      const content = await reviewedContent(tx,h,turn.id);
      // Bản riêng chỉ được bàn giao trong giao dịch đóng phiếu bên dưới.
      const draft = turn.ban_tham_dinh && content.included.length ? content.source.id : h.tep_lam_viec_id;
      return reviewSource(tx,{...h,tep_lam_viec_id:draft},content);
    }
    const row = await tx.hop_dong.findFirst({
      where: { id: request.id, company_id: session.companyId, tai_khoan_lap_id: session.userId,
        phien_ban_ghi: request.revision, trang_thai: request.step },
      select: { id: true },
    });
    if (!row) return;
    const { row: current } = await editableContract(tx, session, row.id, false, "resolution");
    if (current.phien_ban_ghi !== request.revision || current.trang_thai !== request.step) return;
    if (!current.tep_lam_viec_id) throw new ContractFileError(changed);
    await assertContractOfficeClosed(current.id, current.tep_lam_viec_id);
    const turn = request.negotiate ? await tx.luot_xu_ly_hop_dong.findFirstOrThrow({
      where:{company_id:current.company_id,hop_dong_id:current.id,buoc:"THUONG_THAO",dot_xu_ly:current.dot_xu_ly,
        trang_thai:"CHO_XU_LY",ket_thuc_luc:null,tai_khoan_nhan_id:session.userId,nhan_su_nhan_id:session.employeeId!},
      select:{id:true},
    }) : null;
    return reviewSource(tx, current, await reviewedContent(tx,current,turn?.id));
  };
  const snapshot = await db.$transaction(tx => readSnapshot(tx, session));
  if (!snapshot) return persist();
  const word = snapshot.source.loai_mime === contractWordType;
  const original = await firstContractFileName(db, session.companyId, request.id);
  const step = request.negotiate ? "THAM_DINH_LAI" : request.step === "BO_SUNG" ? "TRINH_DUYET" : "THUONG_THAO";
  const name = versionFileName(original, snapshot.sourceVersion + 1, step, snapshot.source.loai_mime);
  const bytes = await renderContractChanges(snapshot, request.step);
  // Chỉ kiểm tra lại các quyền và mốc nguồn khi cần hỏi AI về định dạng.
  const access = { user: session, check: async (tx: Tx) => {
    const actor = await currentAccountActor(tx, session);
    if (!actor.isActiveEmployee || actor.employeeId !== session.employeeId) throw new ContractFileError(changed);
    const current = await readSnapshot(tx, { ...session, ...actor, contractActions: contractActions(actor.grants) });
    if (!isDeepStrictEqual(current, snapshot)) throw new ContractFileError(changed);
  } };
  const result = await withPreparedContractFile({ name, bytes, access }, async (file,preview) => {
    const comparison = request.negotiate && word && preview
      ? await (await import("./contract-negotiation-comparison")).prepareWordComparison(session,request.id,bytes,preview)
      : undefined;
    const copy: PreparedReview = { snapshot, file, comparison };
    const value = await persist(copy);
    return { value, duplicate: !copy.used };
  });
  return result.value;
}

async function confirmBatch(tx:Tx,user:SessionUser,h:hop_dong,versionId:number,
  edits:Content["edits"],before:number,after:number) {
  const now = new Date();
  const batchSize = edits.length;
  for (const { id, anchor } of edits) {
    await tx.y_kien_hop_dong.update({
      where: { id, company_id: h.company_id, hop_dong_id: h.id, phien_ban_id: versionId },
      data: {
        vi_tri: { ...anchor, suggestion: { reason: anchor.suggestion!.reason, resolution: {
          status: "accepted", round: h.dot_xu_ly, before, after,
          ...(batchSize > 1 && { batchSize }),
        } } },
        trang_thai: "DA_XU_LY", tai_khoan_xac_nhan_id: user.userId, xac_nhan_luc: now,
      },
    });
  }
}

export async function commitReviewCopy(
  tx: Tx, user: SessionUser, h: hop_dong, prepared?: PreparedReview, authorTurnId?:number,
) {
  const content = await reviewedContent(tx,h,authorTurnId);
  const current = await reviewSource(tx,h,content);
  if (content.source.id === h.tep_lam_viec_id) {
    for (const {edits,before,after} of content.included)
      await confirmBatch(tx,user,h,content.versionId,edits,before,after);
  }
  if (!current && !prepared) return h;
  if (!prepared || !current || !isDeepStrictEqual(current, prepared.snapshot)) throw new ContractFileError(changed);
  if (prepared.file.mime !== current.source.loai_mime || prepared.file.source.sha256 === current.source.sha256)
    throw new ContractFileError("Không xác nhận được thay đổi trên tệp mới.");
  const next = await insertContractFile(tx, user, h.id, randomUUID(), prepared.file, prepared.comparison);
  prepared.used = true;
  await confirmBatch(tx,user,h,current.versionId,current.edits,current.source.id,next.id);
  await tx.nhat_ky_hoat_dong.create({ data: {
    company_id: user.companyId, account_id: user.userId, ten_dang_nhap: user.username, ho_ten: user.fullName,
    phan_he: "CONTRACT", hanh_dong: "UPDATE", doi_tuong_id: String(h.id), ten_doi_tuong: h.ma,
    mo_ta: authorTurnId ? "Gộp chỉnh sửa của người lập khi gửi thẩm định lại" : "Gộp toàn bộ chỉnh sửa thẩm định",
    du_lieu_moi: { ban: h.so_phien_ban_hien_tai, dot: h.dot_xu_ly, tep_truoc: current.before,
      tep_sau: next.id, y_kien: current.edits.map(e => e.id) },
  } });
  return tx.hop_dong.update({
    where: { id: h.id, company_id: h.company_id, phien_ban_ghi: h.phien_ban_ghi },
    data: { tep_lam_viec_id: next.id },
  });
}
