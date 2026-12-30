"use server";

import { createHash, randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession, type SessionUser } from "@/lib/auth";
import { contractVersionInfo, reviewOrigin } from "@/lib/contract-version";
import type { ContractSaveResult, LegalWordRequest } from "@/lib/contract";
import { contractScopes } from "@/lib/contract-access";
import {
  clearTurnDrafts, ContractFileError, contractFileLimit, contractWordType, findContractPdf, firstContractFileName, getContractSource,
  insertContractFile, insertContractPdf, readContractBytes, renderWordPdf, withPreparedContractFile,
  type PreparedContractFile,
} from "@/lib/contract-files";
import { legalWordStateSchema, legalWordTurn, reviewWordRole, readLegalWordState, type LegalWordState } from "@/lib/contract-legal-state";
import { compareLegalWord, prepareIssuedLegalWord, processLegalWordUpload } from "@/lib/contract-legal-word";
import { renderContractChanges, reviewedContent, reviewStamp } from "@/lib/contract-review-copy";
import { audit } from "@/lib/contract-turns";
import { db } from "@/lib/db";
import { currentAccountActor } from "@/lib/rbac-server";
import { contractActions } from "@/lib/role-catalog";

type Tx = Prisma.TransactionClient;
type Operation = "issue" | "upload" | "discard";
type Prepared = {
  stamp: string;
  file: PreparedContractFile;
  submitted?: PreparedContractFile;
  issuedPdf?: NonNullable<PreparedContractFile["pdf"]>;
  hasTrackedChanges?: boolean;
  comparison?: NonNullable<LegalWordState["draft"]>["comparison"];
};
const id = z.number().int().positive().max(2147483647);
const requestSchema = z.object({ id, revision: id, version: id, turnId: id, requestId: z.string().uuid() }).strict();
const fileError = "Chọn một tệp DOCX có nội dung, tối đa 10 MiB.";
const uploadSchema = z.object({
  overwrite:z.literal("true").optional(),
  file: z.instanceof(File, { message: fileError }).refine(
    f => f.size > 0 && f.size <= contractFileLimit && /\.docx$/i.test(f.name), fileError,
  ),
}).strict();
const stale = "Hồ sơ hoặc lượt thẩm định đã thay đổi. Hãy mở lại hợp đồng.";
const reissue = "Nội dung đã thay đổi. Hãy tải lại Word để sửa từ bản mới nhất.";
const unchanged = "Tệp trùng với bản đã trình. Hãy tải lên bản đã sửa hoặc tiếp tục thẩm định trên ERP.";

function submittedId(draft: LegalWordState["draft"]) {
  return draft?.submittedSourceId ?? draft?.sourceId;
}

async function activeTurn(tx: Tx, session: SessionUser, input: LegalWordRequest, lock = true) {
  // Cùng thứ tự khóa với thao tác chuyển bước và giao lại. Quyền xem hồ sơ
  // không thay thế được quyền xử lý đúng lượt chung hoặc lượt đích danh.
  if (lock) {
    await tx.$queryRaw`SELECT id FROM chung.tai_khoan WHERE id=${session.userId} AND company_id=${session.companyId} FOR NO KEY UPDATE`;
    await tx.$queryRaw`SELECT id FROM hop_dong.hop_dong WHERE id=${input.id} AND company_id=${session.companyId} FOR UPDATE`;
  }
  const actor = await currentAccountActor(tx, session);
  if (!actor.employeeId || !actor.isActiveEmployee || actor.employeeId !== session.employeeId)
    throw new ContractFileError("Tài khoản đã thay đổi. Hãy đăng nhập lại.");
  const user = { ...session, employeeId: actor.employeeId, departmentId: actor.departmentId, contractActions: contractActions(actor.grants) };
  const scopes = await contractScopes(tx, user, input.id);
  if (!scopes.pendingTurnIds.has(input.turnId)) throw new ContractFileError(stale);
  const turn = await tx.luot_xu_ly_hop_dong.findFirst({
    where: {
      company_id: user.companyId, hop_dong_id: input.id, id: input.turnId,
      ...legalWordTurn,
      hop_dong: { so_phien_ban_hien_tai: input.version },
      phien_ban: { tep_nguon: { loai_mime: contractWordType } },
    },
    select: { vai_tro:true, hop_dong: true, phien_ban_id: true, ban_tham_dinh: true },
  });
  if (!turn) throw new ContractFileError(stale);
  return { role: turn.vai_tro, h: turn.hop_dong, user, versionId: turn.phien_ban_id, state: readLegalWordState(turn.ban_tham_dinh) };
}

const done = (revision: number, fileId?: number, duplicate = false) =>
  ({ kind: "done" as const, revision, fileId, duplicate });

async function processWord(
  session: SessionUser, input: LegalWordRequest, operation: Operation, upload?: { name: string; bytes: Buffer; overwrite:boolean },
) {
  const digest = upload && createHash("sha256").update(upload.bytes).digest("hex");
  const run = (prepared?: Prepared) => db.$transaction(async tx => {
    const { h, user, versionId, state, role } = await activeTurn(tx, session, input);
    const label = reviewWordRole(role);
    const scope = { company_id: h.company_id, hop_dong_id: h.id };
    if (upload) {
      const prior = await tx.tep_hop_dong.findFirst({
        where: { ...scope, ma_yeu_cau: input.requestId },
        select: { id: true, sha256: true, tai_khoan_tao_id: true },
      });
      if (prior) {
        // Hai tệp nộp có thể cho cùng nội dung sau Accept All. Đối chiếu
        // đúng tệp đã gửi nhưng chỉ trả về ID bản làm việc đã xử lý.
        if (!state?.draft || prior.id !== submittedId(state.draft) ||
            prior.tai_khoan_tao_id !== user.userId || prior.sha256 !== digest)
          throw new ContractFileError("Mã yêu cầu đã dùng cho tệp khác. Hãy tải lại hồ sơ.");
        return done(h.phien_ban_ghi, state.draft.sourceId, true);
      }
    }
    if (h.phien_ban_ghi !== input.revision) throw new ContractFileError(stale);

    async function save(next: LegalWordState, message: string, fileId?: number) {
      await tx.luot_xu_ly_hop_dong.update({
        where: { ...scope, id: input.turnId, ket_thuc_luc: null },
        data: { ban_tham_dinh: legalWordStateSchema.parse(next) },
      });
      // Cấp bản đầu không chiếm lượt. Khi cấp lại từ mốc mới, tăng số
      // lần ghi để cửa sổ đang mở với mốc cũ không tải nhầm bản lên.
      const bump = operation !== "issue" || !!state;
      if (bump) {
        await tx.hop_dong.update({
          where: { id: h.id, company_id: h.company_id, phien_ban_ghi: input.revision },
          data: { phien_ban_ghi: { increment: 1 } },
        });
      }
      await audit(tx, user, h, "UPDATE", message, {
        luot: input.turnId, dot: h.dot_xu_ly, phien_ban_id: versionId,
        tep_cap: next.issued.sourceId, nhap_truoc: state?.draft?.sourceId ?? null, nhap_sau: next.draft?.sourceId ?? null,
        tep_nop_truoc: submittedId(state?.draft) ?? null, tep_nop_sau: submittedId(next.draft) ?? null,
      });
      return done(input.revision + (bump ? 1 : 0), fileId);
    }

    if (operation === "discard") {
      if (!state?.draft) return done(h.phien_ban_ghi, undefined, true);
      // Vẫn gỡ được nháp cũ khi phát sinh chỉnh sửa mới sau lúc tải Word.
      return save({ issued: state.issued, previous:state.previous }, "Gỡ bản Word nháp của " + label);
    }

    const content = await reviewedContent(tx, h);
    if (content.versionId !== versionId) throw new ContractFileError(stale);
    const stamp = reviewStamp(content);
    const own = new Set((await tx.y_kien_hop_dong.findMany({
      where:{...scope,luot_xu_ly_id:input.turnId,tai_khoan_tao_id:user.userId,nhan_su_tao_id:user.employeeId},
      select:{id:true},
    })).map(n=>n.id));
    const priorStamp = reviewStamp({...content,edits:content.edits.filter(e=>!own.has(e.id))});
    if (state?.draft && state.issued.stamp !== stamp)
      throw new ContractFileError("Có chỉnh sửa mới trên ERP. Hãy giữ bản nháp trên máy rồi gỡ nháp để tải Word mới.");
    if (prepared && stamp !== prepared.stamp) throw new ContractFileError(reissue);
    if (operation === "issue") {
      const origin = reviewOrigin(content.naming.previousRole, content.naming.edits, input.turnId);
      // Với lượt cũ, chỉ cấp lại bản bật theo dõi khi chưa có nháp.
      // Nháp đang dùng phải giữ đúng mốc đã cấp để đối chiếu.
      if (state?.issued.stamp === stamp && (state.issued.trackChanges || state.draft))
        return done(h.phien_ban_ghi, state.issued.sourceId, true);
      if (!prepared) return { kind: "issue" as const, content, stamp, role, origin,
        original: await firstContractFileName(tx, h.company_id, h.id) };
      // Giữ mốc Word để đối chiếu. Chỉ dựng PDF mốc khi nhận lại tệp
      // và các chỉnh sửa đã gộp khiến PDF trình không còn khớp.
      const issued = await insertContractFile(tx,user,h.id,randomUUID(),prepared.file);
      return save({ issued: { origin, sourceId:issued.id,pdfId:content.pdf.id,stamp,priorStamp,trackChanges:true,
        includesOwnEdits:stamp !== priorStamp,
        ...(content.edits.length && {pendingPreview:true}) },previous:state?.previous },
        "Cấp bản Word để " + label + " sửa trên máy",issued.id);
    }

    if (!state) throw new ContractFileError("Hãy chọn Tệp → Tải Word trước khi tải bản đã sửa lên.");
    if (state.draft && !upload?.overwrite)
      throw new ContractFileError("Hãy xác nhận ghi đè bản Word nháp.");
    if (state.issued.stamp !== stamp && !(upload?.overwrite && (state.issued.priorStamp ?? state.issued.stamp) === priorStamp))
      throw new ContractFileError(reissue);
    // Bản trùng từng byte với bản đã trình sẽ không thể chốt thành
    // phiên bản mới. Mốc tải xuống có thể đã bao gồm các sửa đổi của cấp trước.
    if (digest === content.source.sha256 || prepared?.file.source.sha256 === content.source.sha256)
      throw new ContractFileError(unchanged);
    if (!prepared) {
      const source = await getContractSource(tx, h.id, h.company_id, state.issued.sourceId);
      const pdf = state.issued.pdfId === content.pdf.id ? content.pdf :
        await findContractPdf(tx, h.id, h.company_id, source.khoa_luu_tru);
      if (source.loai_mime !== contractWordType || pdf?.id !== state.issued.pdfId) throw new ContractFileError(stale);
      // Nếu chưa có đề xuất ERP thì bản cấp chỉ khác cờ theo dõi của Word.
      if (!content.edits.length && source.sha256 === digest) throw new ContractFileError(unchanged);
      return { kind: "upload" as const, pendingPreview:state.issued.pendingPreview, base: { source, pdf, versionId, version: input.version }, stamp };
    }
    const { comparison } = prepared;
    if (!comparison || comparison.baseSourceId !== state.issued.sourceId || comparison.basePdfId !== state.issued.pdfId)
      throw new ContractFileError(reissue);
    const issued = {...state.issued,stamp:priorStamp,priorStamp};
    // Sau khi gỡ nháp, không cấp lại tệp từng chứa chỉnh sửa của chính
    // người nộp đã bị ghi đè. Vẫn giữ mốc này để so sánh các lần thay nháp.
    if (state.issued.stamp !== priorStamp) delete issued.trackChanges;
    if (issued.pendingPreview) {
      if (!prepared.issuedPdf) throw new ContractFileError(stale);
      const original = await getContractSource(tx,h.id,h.company_id,issued.sourceId);
      const pdf = await insertContractPdf(tx,original,prepared.issuedPdf);
      issued.pdfId=pdf.id;
      delete issued.pendingPreview;
      comparison.basePdfId=pdf.id;
    }
    // Mã yêu cầu gắn với tệp nộp. Khi đã là bản sạch, dùng chung một tệp.
    const submitted = prepared.submitted &&
      await insertContractFile(tx, user, input.id, input.requestId, prepared.submitted);
    const pair = await insertPair(tx, user, input, prepared.file, submitted ? randomUUID() : input.requestId);
    const previous = state.draft ? [state.draft, ...(state.previous ?? [])] : state.previous;
    await clearTurnDrafts(tx,user,h.id,input.turnId,!!upload?.overwrite,
      state.draft ? [content.pdf.id,state.draft.pdfId] : [content.pdf.id]);
    return save({ issued, previous, draft: { ...pair, ...(submitted && { submittedSourceId: submitted.id }),
      hasTrackedChanges:prepared.hasTrackedChanges, comparison } },
      state.draft ? "Thay bản Word nháp của " + label : "Tải bản Word nháp của " + label, pair.sourceId);
  }, { timeout: 15000 });

  // Kết xuất và đối chiếu ngoài giao dịch. Sau đó khóa và kiểm tra lại
  // đúng mốc đã dùng, tránh ghi nháp nếu người khác đã chuyển bước.
  const job = await run();
  if (job.kind === "done") return job;
  const persist = async (prepared: Omit<Prepared, "stamp">) => {
    const result = await run({ ...prepared, stamp: job.stamp });
    if (result.kind !== "done") throw new ContractFileError(stale);
    return result;
  };
  if (job.kind === "issue") {
    const { content } = job;
    const {wordName:name} = contractVersionInfo({original:job.original, version:input.version,
      firstStep:content.naming.firstStep, review:{...job.origin,
        ownRole:content.naming.edits.some(edit=>edit.turnId === input.turnId) ? job.role : undefined}});
    // Bản cấp gồm cả đề xuất đã lưu của người tải. Chỉ bật theo dõi sau khi gộp.
    const bytes = await prepareIssuedLegalWord(content.edits.length
      ? await renderContractChanges(content, "THUONG_THAO")
      : await readContractBytes(content.source));
    return withPreparedContractFile({name,bytes},file=>persist({file}),"draftWord");
  }
  if (!upload) throw new ContractFileError(fileError);
  const { bytes, hasTrackedChanges } = await processLegalWordUpload(upload.bytes);
  const access = { user:session, check: async (tx: Tx) => {
    const { h } = await activeTurn(tx, session, input, false);
    if (h.phien_ban_ghi !== input.revision) throw new ContractFileError(stale);
  } };
  return withPreparedContractFile({ name: upload.name, bytes, access }, async (file, preview, store) => {
    if (!file.pdf || !preview || file.mime !== contractWordType) throw new ContractFileError(fileError);
    const before = job.pendingPreview ? await renderWordPdf(await readContractBytes(job.base.source), access) : undefined;
    const comparison = await compareLegalWord(job.base, bytes, preview, before?.bytes);
    const submitted = bytes.equals(upload.bytes) ? undefined
      : { ...file, source: await store(upload.bytes), pdf: null };
    return persist({ file, comparison, submitted, hasTrackedChanges, issuedPdf:before && await store(before.bytes, before.warning) });
  });
}

async function insertPair(tx: Tx, user: SessionUser, input: LegalWordRequest, file: PreparedContractFile, requestId = input.requestId) {
  const source = await insertContractFile(tx, user, input.id, requestId, file);
  const pdf = await findContractPdf(tx, input.id, user.companyId, source.khoa_luu_tru);
  if (!pdf) throw new ContractFileError("Không lưu được PDF của bản Word.");
  return { sourceId: source.id, pdfId: pdf.id };
}

async function perform(input: LegalWordRequest, operation: Operation, form?: FormData): Promise<ContractSaveResult> {
  const request = requestSchema.safeParse(input);
  if (!request.success) return { success: false, error: stale, fieldErrors: request.error.flatten().fieldErrors };
  const session = await getSession();
  if (!session?.employeeId || !session.isActiveEmployee)
    return { success: false, error: "Tài khoản cần gắn với nhân sự đang làm việc." };
  try {
    let upload;
    if (operation === "upload") {
      const data = form instanceof FormData && Array.from(form.keys()).length === new Set(form.keys()).size ? Object.fromEntries(form) : {};
      const parsed = uploadSchema.safeParse(data);
      if (!parsed.success) return { success: false, error: fileError, fieldErrors: parsed.error.flatten().fieldErrors };
      const { file } = parsed.data;
      upload = { overwrite:parsed.data.overwrite === "true", name: file.name, bytes: Buffer.from(await file.arrayBuffer()) };
    }
    const { fileId, revision } = await processWord(session, request.data, operation, upload);
    revalidatePath("/contracts");
    revalidatePath(`/contracts/${request.data.id}`);
    revalidatePath("/");
    return { success: true, id: request.data.id, revision, fileId };
  } catch (error) {
    return { success: false, error: error instanceof ContractFileError ? error.message
      : "Không thể xử lý tệp Word. Hãy kiểm tra tệp và tải lại hồ sơ." };
  }
}

export async function issueLegalWord(input: LegalWordRequest): Promise<ContractSaveResult> {
  return perform(input, "issue");
}

export async function uploadLegalWord(input: LegalWordRequest, form: FormData): Promise<ContractSaveResult> {
  return perform(input, "upload", form);
}

export async function discardLegalWord(input: LegalWordRequest): Promise<ContractSaveResult> {
  return perform(input, "discard");
}
