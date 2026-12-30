"use server";

import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { z } from "zod";
import { getSession } from "@/lib/auth";
import { contractFileName, type ContractSaveResult } from "@/lib/contract";
import { ContractReviewError, recipientsByGrant } from "@/lib/contract-approval";
import { ContractFileError, contractWordType, firstContractFileName, readContractBytes, readPreviewWarning, renderWordPdf, withStoredFiles } from "@/lib/contract-files";
import { assertRoundVotes, roundVoteFields } from "@/lib/contract-negotiation";
import { ContractPdfQrError } from "@/lib/contract-pdf-qr";
import { renderContractSignPdf } from "@/lib/contract-sign-pdf";
import { audit, key, openStep, outcome, submittedVersionName, versionTurnFields, type Actor } from "@/lib/contract-turns";
import { db } from "@/lib/db";
import { currentActor } from "@/lib/rbac-server";
import { requestOrigin } from "@/lib/shared/request-origin";
import { contractSignSchema } from "@/lib/validations/contract";

type Input = z.infer<typeof contractSignSchema>;
type Tx = Prisma.TransactionClient;
const stale = "Hồ sơ hoặc lượt ký nháy đã thay đổi. Hãy mở lại hợp đồng.";
const pdf = "application/pdf";

// Đọc lại cùng các điều kiện sau khi dựng xong toàn bộ PDF. Không dùng tên người ký,
// đường dẫn tệp, danh sách người nhận hoặc kết quả duyệt do trình duyệt cung cấp.
async function signingState(tx: Tx, user: Actor, input: Input) {
  const actor = await currentActor(tx, user, "CONTRACT", "CREATE");
  if (!actor.isActiveEmployee || actor.employeeId !== user.employeeId)
    throw new ContractReviewError("Tài khoản người lập đã thay đổi. Hãy đăng nhập lại.");
  const h = await tx.hop_dong.findFirst({
    where: {
      id: input.id, company_id: user.companyId, tai_khoan_lap_id: user.userId, nhan_su_lap_id: user.employeeId,
    },
    include: {
      nhan_su_lap: { select: { ho_ten: true } },
      phien_ban_chot_muc_1: { select: { so_phien_ban: true } },
      danh_sach_luot_xu_ly: versionTurnFields,
    },
  });
  if (!h) throw new ContractReviewError("Chỉ người lập hợp đồng được ký nháy.");
  const record = key(h);
  const prior = await tx.luot_xu_ly_hop_dong.findFirst({
    where: { company_id: user.companyId, tai_khoan_thuc_hien_id: user.userId, ma_yeu_cau: input.requestId },
  });
  if (prior) {
    if (prior.hop_dong_id !== h.id || prior.phien_ban_id !== input.versionId || prior.buoc !== "CHO_KY_NHAY" ||
        prior.quyet_dinh !== "KY_NHAY" || prior.nhan_su_thuc_hien_id !== user.employeeId)
      throw new ContractReviewError(stale);
    const issued = await tx.tep_hop_dong.findFirst({
      where: { ...record, loai_tep: "KY_NHAY", phien_ban_da_duyet_id: input.versionId, ma_yeu_cau: input.requestId },
      select: { id: true },
    });
    if (!issued) throw new ContractReviewError(stale);
    return { duplicate: true as const, pdfId: issued.id };
  }
  if (h.trang_thai !== "CHO_KY_NHAY" || !h.phien_ban_chot_muc_1_id || h.phien_ban_ghi !== input.revision)
    throw new ContractReviewError(stale);
  const round = { ...record, phien_ban_id: input.versionId, dot_xu_ly: h.dot_xu_ly };
  const turn = await tx.luot_xu_ly_hop_dong.findFirst({
    where: {
      ...round, buoc: "CHO_KY_NHAY", vai_tro: "NGUOI_LAP", trang_thai: "CHO_XU_LY", ket_thuc_luc: null,
      tai_khoan_nhan_id: user.userId, nhan_su_nhan_id: user.employeeId,
    },
    select: { id: true },
  });
  if (!turn) throw new ContractReviewError(stale);
  const votes = await tx.luot_xu_ly_hop_dong.findMany({
    where: { ...round, buoc: "DUYET_DONG_THOI", trang_thai: { in: ["CHO_XU_LY", "CHO_NHOM", "DA_XU_LY"] } },
    select: roundVoteFields,
  });
  assertRoundVotes(h, votes, null);
  const version = await tx.phien_ban_hop_dong.findFirst({
    where: {
      ...record, id: input.versionId, so_phien_ban: h.so_phien_ban_hien_tai,
      danh_sach_tep_sau_duyet: { none: { loai_tep: "KY_NHAY" } },
    },
    select: {
      tep_pdf: true,
      danh_sach_tep_kem: { where: { loai_tep: { in: ["PHU_LUC", "CHUNG_TU"] } }, orderBy: { id: "asc" } },
    },
  });
  if (!version || version.tep_pdf.loai_mime !== pdf) throw new ContractReviewError(stale);
  const recipients = await recipientsByGrant(tx, h.company_id, ["ARCHIVE"]);
  if (!recipients.length) throw new ContractReviewError("Chưa có tài khoản Kế toán đủ quyền nhận bản ký nháy.");
  if (recipients.length !== input.recipientCount)
    throw new ContractReviewError("Danh sách người nhận đã thay đổi. Mở lại hợp đồng để kiểm tra trước khi ký nháy.");
  return {
    duplicate: false as const, h, turn, round, recipients, original: await firstContractFileName(tx, h.company_id, h.id),
    files: [version.tep_pdf, ...version.danh_sach_tep_kem],
  };
}

async function issue(user: Actor, input: Input, origin: string) {
  const state = await db.$transaction(tx => signingState(tx, user, input), { isolationLevel: "RepeatableRead" });
  if (state.duplicate) return state;
  // Dành ID trước để QR trỏ thẳng đến đúng tệp. Chỉ ghi nhận bộ in khi tất cả các trang đều thành công.
  const ids = await db.$queryRaw<{ id: number }[]>`
    SELECT nextval(pg_get_serial_sequence('hop_dong.tep_hop_dong','id'))::int AS id
    FROM generate_series(1, ${state.files.length}::int)`;
  const signedAt = new Date();
  const label = submittedVersionName(state.h);
  return withStoredFiles(async store => {
    const prints: Prisma.tep_hop_dongCreateManyInput[] = [];
    for (const [index, file] of state.files.entries()) {
      if (file.loai_mime !== pdf && file.loai_mime !== contractWordType)
        throw new ContractFileError("Tài liệu kèm cần ở định dạng PDF hoặc Word (.docx) để trình ký.");
      const bytes = await readContractBytes(file);
      // Tệp chính đã có PDF được duyệt. Chỉ chuyển Word kèm chưa có PDF trước khi đóng QR.
      const printable = file.loai_mime === pdf
        ? { bytes, warning: await readPreviewWarning(file.khoa_luu_tru) }
        : await renderWordPdf(bytes, { user, check: async tx => {
          if ((await signingState(tx, user, input)).duplicate) throw new ContractReviewError(stale);
        } });
      const rendered = await renderContractSignPdf(printable.bytes, {
        origin, contractId: input.id, versionId: input.versionId, fileId: ids[index].id,
        employeeId: user.employeeId, employeeName: state.h.nhan_su_lap.ho_ten,
        signedAt, versionName: label,
      });
      const suffix = index ? "-" + index + "-" + file.ten_tep_goc.replace(/\.[^.]+$/, "").slice(0, 160) : "";
      prints.push({
        ...key(state.h), ...await store(rendered, printable.warning), id: ids[index].id, loai_tep: "KY_NHAY",
        phien_ban_da_duyet_id: input.versionId, loai_mime: pdf, tai_khoan_tao_id: user.userId,
        ten_tep_goc: index ? state.h.ma + "-trinh-ky-dot-" + state.h.dot_xu_ly + suffix + ".pdf"
          : contractFileName(state.original, state.h.so_phien_ban_hien_tai, "Trinh-ky", "pdf"),
        ma_yeu_cau: index ? randomUUID() : input.requestId,
      });
    }
    return db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM chung.tai_khoan WHERE id=${user.userId} AND company_id=${user.companyId} FOR NO KEY UPDATE`;
      await tx.$queryRaw`SELECT id FROM hop_dong.hop_dong WHERE id=${input.id} AND company_id=${user.companyId} FOR UPDATE`;
      const current = await signingState(tx, user, input);
      if (current.duplicate) return current;
      if (!isDeepStrictEqual(current, state)) throw new ContractReviewError(stale);
      const { h, turn, round, recipients } = current;
      await tx.tep_hop_dong.createMany({ data: prints });
      await tx.luot_xu_ly_hop_dong.update({
        where: { id: turn.id, ...round, trang_thai: "CHO_XU_LY" },
        data: { ...outcome(user, "KY_NHAY", input.requestId), ket_thuc_luc: signedAt },
      });
      await openStep(tx, user, h, round, h.so_phien_ban_hien_tai, "CHO_BAN_QUET", "VAN_THU", recipients, true);
      await audit(tx, user, h, "KY_NHAY", "Ký nháy " + label.toLowerCase() + " và bàn giao bản số cho Kế toán.", {
        versionId: input.versionId, round: h.dot_xu_ly, employeeId: user.employeeId, signedAt: signedAt.toISOString(),
        files: state.files.map((file, i) => ({ sourceId: file.id, pdfId: ids[i].id, sha256: prints[i].sha256 })),
        recipients: recipients.map(r => r.account),
      });
      return { duplicate: false, pdfId: ids[0].id };
    }, { timeout: 15000 });
  });
}

export async function signContract(input: Input): Promise<ContractSaveResult> {
  const parsed = contractSignSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Kiểm tra lại phiên bản trình ký và người nhận." };
  const session = await getSession();
  if (!session?.employeeId || !session.isActiveEmployee)
    return { success: false, error: "Cần tài khoản người lập đang làm việc." };
  const origin = requestOrigin(await headers());
  if (!origin) return { success: false, error: "Không xác định được địa chỉ ERP để tạo QR." };
  try {
    const { pdfId } = await issue({ ...session, employeeId: session.employeeId }, parsed.data, origin);
    revalidatePath("/contracts");
    revalidatePath("/contracts/" + parsed.data.id);
    revalidatePath("/");
    return { success: true, id: parsed.data.id, pdfId };
  } catch (error) {
    if (error instanceof ContractFileError || error instanceof ContractReviewError || error instanceof ContractPdfQrError)
      return { success: false, error: error.message };
    return { success: false, error: "Không thể ký nháy. Hãy kiểm tra quyền và tải lại hồ sơ." };
  }
}
