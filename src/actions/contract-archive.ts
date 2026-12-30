"use server";

import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { getSession } from "@/lib/auth";
import type { ContractSaveResult, ContractStatus } from "@/lib/contract";
import { contractScopes, isContractCreator } from "@/lib/contract-access";
import { openScanDeadline } from "@/lib/contract-deadlines-server";
import { ContractReviewError, recipientsByGrant } from "@/lib/contract-approval";
import {
  archiveFiles, archiveSteps, archiveTurns, creatorScanAccess, encodeReport, invalidReport, readReport, reportKey,
  type ArchiveFiles,
} from "@/lib/contract-archive";
import { registerUpdate } from "@/lib/contract-register";
import { trackComparison } from "@/lib/contract-compare-marker";
import { compareContractPdfs } from "@/lib/contract-compare";
import { ContractCompareError } from "@/lib/contract-compare-types";
import { ContractFileError, readContractBytes, validateNewContractFile, withStoredFiles } from "@/lib/contract-files";
import { notifyContractDifferences } from "@/lib/contract-notices";
import { audit, key, openRole, openStep, outcome, setStep, syncPendingNotices, type Actor } from "@/lib/contract-turns";
import { db } from "@/lib/db";
import { currentAccountActor } from "@/lib/rbac-server";
import { contractActions } from "@/lib/role-catalog";
import { safeAttachmentName } from "@/lib/shared/attachment";
import { contractArchiveSchema, contractCompareSchema, contractScanSchema } from "@/lib/validations/contract";

type Tx = Prisma.TransactionClient;
type CompareInput = z.infer<typeof contractCompareSchema>;
type ArchiveInput = z.infer<typeof contractArchiveSchema>;
type ScanInput = Omit<z.infer<typeof contractScanSchema>, "file">;
type Saved = { usedAi?: boolean; duplicate: boolean; pdfId?: number; revision?: number };
const stale = "Hồ sơ, lượt nhận hoặc bản quét đã thay đổi. Hãy mở lại hợp đồng.";
const denied = "Bạn không còn quyền xử lý bước này của hợp đồng.";
const fail = (message: string): never => { throw new ContractReviewError(message); };

async function run<T extends ScanInput>(
  parsed: z.SafeParseReturnType<unknown, T>, handle: (actor: Actor, input: T) => Promise<Saved>,
): Promise<ContractSaveResult & { usedAi?: boolean }> {
  if (!parsed.success) return {
    success: false, error: "Kiểm tra lại thông tin nhận và lưu bản ký.",
    fieldErrors: parsed.error.flatten().fieldErrors,
  };
  const session = await getSession();
  if (!session?.employeeId || !session.isActiveEmployee) return { success: false, error: denied };
  try {
    const { pdfId, revision, usedAi } = await handle({ ...session, employeeId: session.employeeId }, parsed.data);
    revalidatePath("/contracts");
    revalidatePath("/contracts/" + parsed.data.id);
    revalidatePath("/");
    return { success: true, id: parsed.data.id, pdfId, revision, ...(usedAi !== undefined && { usedAi }) };
  } catch (e) {
    if (e instanceof ContractReviewError || e instanceof ContractFileError || e instanceof ContractCompareError)
      return { success: false, error: e.message };
    return { success: false, error: "Không thể xử lý bản ký. Hãy kiểm tra quyền, tệp và thử lại." };
  }
}

function locked<T>(user: Actor, id: number, work: (tx: Tx) => Promise<T>) {
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM chung.tai_khoan WHERE id=${user.userId} AND company_id=${user.companyId} FOR NO KEY UPDATE`;
    await tx.$queryRaw`SELECT id FROM hop_dong.hop_dong WHERE id=${id} AND company_id=${user.companyId} FOR UPDATE`;
    return work(tx);
  }, { timeout: 15000 });
}

const codes = { assign: "GIAO_NHAP", hold: "CHO_KIEM_TRA", archive: "XAC_NHAN_LUU", cancel: "HUY",
  upload: "NHAP_BAN_QUET", compare: "DOI_CHIEU", error: "LOI_DOI_CHIEU" } as const;

// Sau mỗi lần rời giao dịch (đọc PDF, OCR, gọi AI) kiểm tra lại đúng người nhận và bản ký.
// Mã thao tác đã ghi chỉ trả lại kết quả trước, không mở lại lượt hay phát thêm chuông.
async function state(tx: Tx, user: Actor, input: ScanInput, action: keyof typeof codes, scanHash?: string) {
  const actor = await currentAccountActor(tx, user);
  if (!actor.isActiveEmployee || actor.employeeId !== user.employeeId) return fail(denied);
  const rights = contractActions(actor.grants);
  const upload = action === "upload" || action === "compare";
  const current = { ...user, contractActions: rights };
  const scopes = await contractScopes(tx, current, input.id);
  const h = await tx.hop_dong.findFirst({
    where: { id: input.id, company_id: user.companyId, AND: [scopes.all] },
  });
  if (!h) return fail(denied);
  const creator = upload && isContractCreator(current, h);
  if (!rights.includes("ARCHIVE") && !(upload && rights.includes("UPLOAD_SCAN")) && !creator) return fail(denied);
  const round = { ...key(h), dot_xu_ly: h.dot_xu_ly, phien_ban_id: input.versionId };
  const prior = await tx.luot_xu_ly_hop_dong.findFirst({
    where: { company_id: user.companyId, tai_khoan_thuc_hien_id: user.userId, ma_yeu_cau: input.requestId },
  });
  if (prior) {
    if (prior.nhan_su_thuc_hien_id !== user.employeeId || prior.quyet_dinh !== codes[action] ||
        prior.hop_dong_id !== h.id || prior.phien_ban_id !== input.versionId || prior.dot_xu_ly !== h.dot_xu_ly)
      return fail(stale);
    if (action !== "upload") return { duplicate: true as const };
    const file = await tx.tep_hop_dong.findFirst({
      where: { ...key(h), phien_ban_da_duyet_id: input.versionId, ma_yeu_cau: input.requestId,
        loai_tep: "BAN_KY", tai_khoan_tao_id: user.userId, sha256: scanHash },
    });
    if (!file) return fail(stale);
    return { duplicate: true as const, pdfId: file.id, revision: input.revision + 1 };
  }
  if (!archiveSteps.includes(h.trang_thai) || h.phien_ban_ghi !== input.revision) return fail(stale);
  const step = h.trang_thai as ContractStatus;
  const turns = await archiveTurns(tx, round, step, scopes.pendingTurnIds);
  const mine = upload ? turns.uploader : turns.clerk;
  if ((!mine && !creator) || !turns.clerks.length) return fail(denied);
  const issued = await tx.luot_xu_ly_hop_dong.findFirst({
    where: { ...round, buoc: "CHO_KY_NHAY", trang_thai: "DA_XU_LY", quyet_dinh: "KY_NHAY", vai_tro: "NGUOI_LAP",
      phien_ban: { so_phien_ban: h.so_phien_ban_hien_tai } },
    select: { ma_yeu_cau: true, phien_ban: { select: { _count: { select: { danh_sach_tep_kem: true } } } } },
  });
  const files = await archiveFiles(tx, round);
  if (!mine) {
    const blocked = action === "upload" && step === "CHO_LUU_TRU" &&
      files.scan?.tai_khoan_tao_id === user.userId && !!files.report && (await readReport(files)).blocked;
    const access = creatorScanAccess(step, files, user.userId, blocked);
    if (!(action === "upload" ? access.canUpload : access.canCompare)) return fail(denied);
  }
  if (!issued?.ma_yeu_cau || issued.ma_yeu_cau !== files.prints[0]?.ma_yeu_cau ||
      files.prints.length !== 1 + issued.phien_ban._count.danh_sach_tep_kem) return fail(invalidReport);
  return { duplicate: false as const, h, round, turns, files, step, mine };
}
type Active = Extract<Awaited<ReturnType<typeof state>>, { duplicate: false }>;

// Các lần giao, quét lại và đối chiếu là hoạt động có lịch sử, không phải phiếu kết luận của Văn thư.
async function record(tx: Tx, user: Actor, s: Active, requestId: string, action: "assign" | "upload" | "compare" | "error") {
  await tx.luot_xu_ly_hop_dong.create({
    data: { ...s.round, buoc: s.step, vai_tro: s.mine?.vai_tro ?? "NGUOI_LAP", tai_khoan_nhan_id: user.userId,
      nhan_su_nhan_id: user.employeeId, ...outcome(user, codes[action], requestId), trang_thai: "DA_CHUYEN_GIAO" },
  });
}

async function closeDelegate(tx: Tx, s: Active) {
  if (!s.turns.delegate) return;
  await tx.luot_xu_ly_hop_dong.update({
    where: { ...s.round, id: s.turns.delegate.id, trang_thai: "CHO_XU_LY" },
    data: { trang_thai: "DA_HUY", ket_thuc_luc: new Date(), quyet_dinh: "KET_THUC_NHAP" },
  });
}

async function refreshClerks(tx: Tx, s: Active, uploaded?: {id:number; created_at:Date}) {
  const compared = !uploaded;
  const next = s.step === "CHO_XAC_NHAN_LAI" ? s.step : compared ? "CHO_LUU_TRU" : "CHO_BAN_QUET";
  const clerks = { ...s.round, id: { in: s.turns.clerks.map(c => c.id) } };
  if (uploaded) {
    const deadlineId = await openScanDeadline(tx, s.round, next, uploaded);
    await tx.luot_xu_ly_hop_dong.updateMany({
      where: clerks, data: { buoc: next, han_xu_ly_id: deadlineId },
    });
  } else if (next !== s.step) {
    // Khóa ngoại ghép có cả bước. Chuyển cùng hạn trong giao dịch đã khóa hồ sơ,
    // giữ nguyên mốc tải, cấu hình và các lần nhắc khi AI trả kết quả.
    const deadlineId = s.turns.clerks[0].han_xu_ly_id;
    await tx.luot_xu_ly_hop_dong.updateMany({ where: clerks, data: { buoc: next, han_xu_ly_id: null } });
    if (deadlineId) {
      await tx.han_xu_ly_hop_dong.update({
        where: { ...s.round, id: deadlineId, buoc: s.step }, data: { buoc: next },
      });
      await tx.luot_xu_ly_hop_dong.updateMany({ where: clerks, data: { han_xu_ly_id: deadlineId } });
    }
  }
  const pending = s.turns.clerks.map(c => c.tai_khoan_nhan_id);
  const notify = [...pending];
  if (compared || s.turns.clerk) await closeDelegate(tx, s);
  else if (s.turns.delegate) {
    pending.push(s.turns.delegate.tai_khoan_nhan_id);
    if (next !== s.step) await tx.luot_xu_ly_hop_dong.update({
      where: { id: s.turns.delegate.id }, data: { buoc: next },
    });
  }
  await setStep(tx, s.h, s.round, s.h.so_phien_ban_hien_tai, next, pending, notify);
}

export async function uploadContractScan(form: FormData): Promise<ContractSaveResult> {
  const input = form instanceof FormData && new Set(form.keys()).size === Array.from(form.keys()).length
    ? Object.fromEntries(form) : null;
  return run(contractScanSchema.safeParse(input), async (user, data) => {
    const bytes = Buffer.from(await data.file.arrayBuffer());
    const hash = createHash("sha256").update(bytes).digest("hex");
    const pre = await db.$transaction(tx => state(tx, user, data, "upload", hash));
    if (pre.duplicate) return pre;
    const name = safeAttachmentName(data.file.name);
    if (!(await validateNewContractFile(name, bytes)).pdf) return fail("Cần bản quét PDF.");
    return withStoredFiles(async store => {
      const stored = await store(bytes);
      return locked(user, data.id, async tx => {
        const s = await state(tx, user, data, "upload", hash);
        if (s.duplicate) return s;
        const scan = await tx.tep_hop_dong.create({
          data: { ...key(s.h), ...stored, phien_ban_da_duyet_id: data.versionId, ten_tep_goc: name,
            loai_tep: "BAN_KY", loai_mime: "application/pdf", tai_khoan_tao_id: user.userId, ma_yeu_cau: data.requestId },
        });
        await record(tx, user, s, data.requestId, "upload");
        await refreshClerks(tx, s, scan);
        await audit(tx, user, s.h, "NHAP_BAN_QUET", "Nhập bản quét để đối chiếu với bộ trình ký.", {
          versionId: data.versionId, round: s.h.dot_xu_ly, prints: s.files.prints.map(f => f.id),
          scanId: scan.id, sha256: scan.sha256, previousScanId: s.files.scan?.id ?? null,
        });
        return { duplicate: false, pdfId: scan.id, revision: data.revision + 1 };
      });
    });
  });
}

async function readBundle(files: ArchiveFiles) {
  if (!files.scan) return fail(invalidReport);
  const prints = [];
  for (const file of files.prints) prints.push({ id: file.id, bytes: await readContractBytes(file) });
  return { prints, scan: await readContractBytes(files.scan) };
}

async function compare(user: Actor, data: CompareInput) {
  const before = await db.$transaction(tx => state(tx, user, data, "compare"), { isolationLevel: "RepeatableRead" });
  if (before.duplicate) return before;
  if (before.files.scan?.id !== data.scanId || before.files.report) return fail(stale);
  const check = async (tx: Tx) => {
    const s = await state(tx, user, data, "compare");
    if (!s.duplicate && !isDeepStrictEqual(s.files, before.files)) return fail(stale);
    return s;
  };
  const tracker = trackComparison(user, data);
  try {
    const saved = await compareAndSave(user, data, before, check, tracker);
    return { ...saved, usedAi: tracker.ai };
  } finally {
    await tracker.close();
  }
}

async function compareAndSave(user: Actor, data: CompareInput, before: Active,
  check: (tx: Tx) => Promise<Active | {duplicate: true}>, tracker: ReturnType<typeof trackComparison>) {
  const comparison = await compareContractPdfs({
    progress: tracker.update,
    user, contractId: data.id, versionId: data.versionId, requestId: data.requestId,
    ...await readBundle(before.files),
    checkSource: async tx => { if ((await check(tx)).duplicate) fail(stale); },
  }).catch(async error => {
    // Chỉ báo lỗi cho đúng bộ còn chờ. Giữ lượt nhập để Kế toán cũng thử lại được.
    await locked(user, data.id, async tx => {
      const s = await check(tx);
      if (s.duplicate) return;
      const request = { company_id: user.companyId, account_id: user.userId, phan_he: "AI",
        doi_tuong_id: "ai:" + data.requestId };
      const latest = await tx.nhat_ky_hoat_dong.findFirst({
        where: { ...request, hanh_dong: { in: ["AI_REQUEST", "AI_DONE"] } },
        orderBy: { id: "desc" }, select: { hanh_dong: true },
      });
      // Một lần bấm lặp trong lúc đang chạy không được đánh dấu lần đầu là lỗi.
      if (latest?.hanh_dong === "AI_REQUEST") return;
      await record(tx, user, s, data.requestId, "error");
      const clerks = s.turns.clerks.map(t => t.tai_khoan_nhan_id);
      const assigned = s.turns.delegate ? [s.turns.delegate.tai_khoan_nhan_id] : [];
      await syncPendingNotices(tx, s.h, [...clerks, ...assigned], clerks);
      await audit(tx, user, s.h, codes.error, "Chưa nhận được báo cáo đối chiếu. Có thể thử lại.", {
        versionId: data.versionId, round: s.h.dot_xu_ly, scanId: data.scanId,
      });
    });
    throw error;
  });
  tracker.update({stage:"save", ai:tracker.ai});
  // Yêu cầu AI có thể kéo dài. Kiểm tra lại cả dữ liệu trong kho trước khi ghi.
  await readBundle(before.files);
  return withStoredFiles(async store => {
    const stored = await store(encodeReport(before.files, comparison));
    return locked(user, data.id, async tx => {
      const s = await check(tx);
      if (s.duplicate) return s;
      const scan = s.files.scan;
      if (!scan) return fail(stale);
      const report = await tx.tep_hop_dong.create({
        data: { ...key(s.h), ...stored, loai_tep: "BAO_CAO_DOI_CHIEU", phien_ban_da_duyet_id: data.versionId,
          loai_mime: "application/json", ten_tep_goc: "Đối chiếu · " + scan.ten_tep_goc.replace(/\.pdf$/i, "") + ".json",
          ma_yeu_cau: reportKey(scan), tai_khoan_tao_id: user.userId },
      });
      await record(tx, user, s, data.requestId, "compare");
      await refreshClerks(tx, s);
      const notices = comparison.hasDifferences
        ? await notifyContractDifferences(tx, s.h.id, data.versionId, s.h.dot_xu_ly, report.id) : null;
      await audit(tx, user, s.h, "DOI_CHIEU", "Đã đối chiếu bản quét với bộ trình ký.", {
        versionId: data.versionId, round: s.h.dot_xu_ly, scanId: scan.id, reportId: report.id,
        prints: s.files.prints.map(f => f.id), hasDifferences: comparison.hasDifferences,
        blocked: comparison.blocked, notifications: notices?.count ?? 0,
      });
      return { duplicate: false, revision: data.revision + 1 };
    });
  });
}

export async function compareContractScan(input: CompareInput): Promise<ContractSaveResult & { usedAi?: boolean }> {
  return run(contractCompareSchema.safeParse(input), compare);
}

async function assign(tx: Tx, user: Actor, s: Active, data: Extract<ArchiveInput, {decision:"assign"}>) {
  if (s.step === "CHO_XAC_NHAN_LAI" || (s.files.report && !(await readReport(s.files)).blocked))
    return fail("Hồ sơ này đã có báo cáo để Kế toán quyết định.");
  const [target] = await recipientsByGrant(tx, s.h.company_id, ["UPLOAD_SCAN"], data.accountId);
  if (!target || target.employee !== data.employeeId || target.account === user.userId ||
      target.account === s.turns.delegate?.tai_khoan_nhan_id) return fail("Chọn lại người được giao nhập bản quét.");
  await closeDelegate(tx, s);
  await record(tx, user, s, data.requestId, "assign");
  await openRole(tx, user, s.round, s.step, "NHAP_BAN_QUET", [target], false);
  await setStep(tx, s.h, s.round, s.h.so_phien_ban_hien_tai, s.step,
    [...s.turns.clerks.map(c => c.tai_khoan_nhan_id), target.account], [target.account]);
  await audit(tx, user, s.h, codes.assign, "Giao Kế toán nhập bản quét.", {
    versionId: data.versionId, round: s.h.dot_xu_ly, accountId: target.account, employeeId: target.employee,
  });
}

async function decide(user: Actor, data: ArchiveInput) {
  const pre = await db.$transaction(tx => state(tx, user, data, data.decision), { isolationLevel: "RepeatableRead" });
  if (pre.duplicate) return pre;
  if (data.decision !== "assign") {
    if (pre.files.scan?.id !== data.scanId || pre.files.report?.id !== data.reportId) return fail(stale);
    await readBundle(pre.files);
  }
  return locked(user, data.id, async tx => {
    const s = await state(tx, user, data, data.decision);
    if (s.duplicate) return s;
    if (!isDeepStrictEqual(pre.files, s.files)) return fail(stale);
    if (data.decision === "assign") {
      await assign(tx, user, s, data);
      return { duplicate: false };
    }
    const { h, round, step, mine } = s;
    if (!mine) return fail(denied);
    const report = await readReport(s.files);
    const { decision, reason } = data;
    if (step === "CHO_BAN_QUET" || (decision === "hold" && step !== "CHO_LUU_TRU") ||
        (decision === "cancel" && step !== "CHO_XAC_NHAN_LAI")) return fail(stale);
    if (decision === "archive" && report.blocked) return fail("Chưa đủ trang đọc được và đúng bộ. Hãy nhập lại bản quét.");
    const update = decision === "archive" ? await registerUpdate(tx,h,user,data) : undefined;
    const result = outcome(user, codes[decision], data.requestId, reason);
    await tx.luot_xu_ly_hop_dong.update({
      where: { ...round, id: mine.id, trang_thai: mine.trang_thai }, data: result,
    });
    await tx.luot_xu_ly_hop_dong.updateMany({
      where: { ...round, buoc: step, vai_tro: "VAN_THU", trang_thai: "CHO_NHOM" },
      data: { trang_thai: "DONG_NHOM", ket_thuc_luc: result.ket_thuc_luc, ly_do: "Kế toán đã xử lý." },
    });
    await closeDelegate(tx, s);
    if (decision === "hold") {
      await openStep(tx, user, h, round, h.so_phien_ban_hien_tai, "CHO_XAC_NHAN_LAI", "VAN_THU",
        [{ account: user.userId, employee: user.employeeId }], false);
    } else {
      await tx.han_xu_ly_hop_dong.updateMany({
        where: { ...round, buoc: step, ket_thuc_luc: null }, data: { ket_thuc_luc: result.ket_thuc_luc },
      });
      // Trạng thái hoàn thành và tệp chính thức luôn được ghi cùng lúc theo ràng buộc PC01.
      await tx.hop_dong.update({
        where: { id: h.id, company_id: h.company_id, phien_ban_ghi: data.revision },
        data: { phien_ban_ghi: { increment: 1 }, ...(decision === "archive" ? {
          trang_thai: "HOAN_THANH", tep_luu_tru_id: data.scanId, hoan_thanh_luc: result.ket_thuc_luc,
          ...update?.data,
        } : { trang_thai: "DA_HUY" }) },
      });
      await syncPendingNotices(tx, h, [], []);
    }
    const message = decision === "hold" ? "Kế toán giữ hồ sơ để kiểm tra lại." :
      decision === "archive" ? "Kế toán xác nhận đã nhận giấy và lưu bản ký." : "Kế toán hủy bộ hợp đồng.";
    await audit(tx, user, h, codes[decision], message, {
      versionId: data.versionId, round: h.dot_xu_ly, reportId: data.reportId, scanId: data.scanId,
      prints: s.files.prints.map(f => f.id), differences: report.hasDifferences,
      ...(decision === "archive" && data.locationId && { locationId: data.locationId }),
      ...(update && {fields:update.keys}), received: decision === "archive", employeeId: user.employeeId, turnId: mine.id,
    });
    return { duplicate: false };
  });
}

export async function decideContractArchive(input: ArchiveInput): Promise<ContractSaveResult> {
  return run(contractArchiveSchema.safeParse(input), decide);
}
