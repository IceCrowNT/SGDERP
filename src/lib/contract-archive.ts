import { isDeepStrictEqual } from "node:util";
import type { Prisma, tep_hop_dong } from "@prisma/client";
import type { ContractArchive } from "./contract";
import { ContractReviewError, recipientsByGrant } from "./contract-approval";
import { ContractComparisonSchema, type ContractComparison } from "./contract-compare-types";
import { readContractBytes } from "./contract-files";
import { isLocationBranchActive, locationPath } from "./location-tree";
import type { Round } from "./contract-turns";
import { officeUploadId } from "./shared/onlyoffice";

type Tx = Prisma.TransactionClient;
export const archiveSteps = ["CHO_BAN_QUET", "CHO_LUU_TRU", "CHO_XAC_NHAN_LAI"];
export const invalidReport = "Báo cáo không khớp với bản quét và bộ trình ký. Hãy kiểm tra lại tệp.";
// Mỗi bản quét bất biến có tối đa một báo cáo. Mã liên kết được suy từ khóa kho riêng,
// người nhập không thể tự chọn báo cáo đi kèm hoặc dùng lại báo cáo của tệp khác.
export const reportKey = (scan: tep_hop_dong) => officeUploadId(scan.khoa_luu_tru, "pc01-compare");

export async function archiveFiles(tx: Tx, round: Round, reportId?: number) {
  const files = await tx.tep_hop_dong.findMany({
    where: {
      company_id: round.company_id, hop_dong_id: round.hop_dong_id, phien_ban_da_duyet_id: round.phien_ban_id,
      loai_tep: { in: ["KY_NHAY", "BAN_KY", "BAO_CAO_DOI_CHIEU"] },
    },
    orderBy: { id: "asc" },
  });
  const prints = files.filter(f => f.loai_tep === "KY_NHAY");
  const scans = files.filter(f => f.loai_tep === "BAN_KY");
  const reports = files.filter(f => f.loai_tep === "BAO_CAO_DOI_CHIEU").reverse();
  const selected = reportId === undefined ? undefined : reports.find(f => f.id === reportId);
  const scan = reportId === undefined ? scans.at(-1) : scans.find(f => reportKey(f) === selected?.ma_yeu_cau);
  const report = scan && reports.find(f => f.ma_yeu_cau === reportKey(scan));
  return { round, prints, scan, report, reports };
}

export type ArchiveFiles = Awaited<ReturnType<typeof archiveFiles>>;

// Quyền theo hồ sơ, dùng chung khi đọc và khi ghi. Không tạo lượt lưu trữ cho người lập.
export function creatorScanAccess(step: string, files: ArchiveFiles, creatorId?: number, blocked = false) {
  const own = !!creatorId && files.scan?.tai_khoan_tao_id === creatorId;
  return {
    canUpload: (!!creatorId && step === "CHO_BAN_QUET" && !files.scan) ||
      (own && step === "CHO_LUU_TRU" && blocked),
    canCompare: own && step === "CHO_BAN_QUET" && !files.report,
  };
}
function evidence({ round, scan, prints }: ArchiveFiles) {
  if (!scan || !prints.length) throw new ContractReviewError(invalidReport);
  const digest = (file: tep_hop_dong) => ({ id: file.id, sha256: file.sha256 });
  return { ...round, scan: digest(scan), prints: prints.map(digest) };
}

export function encodeReport(files: ArchiveFiles, comparison: ContractComparison) {
  return Buffer.from(JSON.stringify({ sources: evidence(files), comparison: ContractComparisonSchema.parse(comparison) }));
}

export async function readReport(files: ArchiveFiles) {
  if (!files.report) throw new ContractReviewError(invalidReport);
  const bytes = await readContractBytes(files.report);
  const data = JSON.parse(bytes.toString("utf8"));
  const parsed = ContractComparisonSchema.safeParse(data?.comparison);
  if (!parsed.success || !isDeepStrictEqual(data.sources, evidence(files)) ||
      !isDeepStrictEqual([...new Set(parsed.data.pages.flatMap(p => p.printId === null ? [] : [p.printId]))].sort((a,b) => a-b),
        files.prints.map(f => f.id))) throw new ContractReviewError(invalidReport);
  return parsed.data;
}

export async function archiveTurns(tx: Tx, round: Round, step: string, pending: ReadonlySet<number>) {
  const turns = await tx.luot_xu_ly_hop_dong.findMany({
    where: { ...round, buoc: step, ket_thuc_luc: null, trang_thai: { in: ["CHO_XU_LY", "CHO_NHOM"] } },
    select: { id: true, tai_khoan_nhan_id: true, nhan_su_nhan_id: true, vai_tro: true, trang_thai: true,
      han_xu_ly_id:true, nhan_su_nhan: { select: { ho_ten: true } } },
  });
  const clerks = turns.filter(t => t.vai_tro === "VAN_THU" &&
    t.trang_thai === (step === "CHO_XAC_NHAN_LAI" ? "CHO_XU_LY" : "CHO_NHOM"));
  const clerk = clerks.find(t => pending.has(t.id));
  const delegate = turns.find(t => t.vai_tro === "NHAP_BAN_QUET" && t.trang_thai === "CHO_XU_LY");
  return { clerks, clerk, delegate, uploader: clerk ?? (delegate && pending.has(delegate.id) ? delegate : undefined) };
}

export async function archiveLocations(tx: Tx, companyId: number) {
  const rows = await tx.vi_tri.findMany({
    where: { company_id: companyId },
    select: { id: true, parent_id: true, ten_vi_tri: true, ma_vi_tri: true, dang_su_dung: true },
    orderBy: { ten_vi_tri: "asc" },
  });
  return rows.filter(row => isLocationBranchActive(row.id, rows)).map(row => {
    const path = locationPath(row.id, rows);
    // Giữ tên và mã nếu đường dẫn vượt sức chứa của trường lưu bản giấy.
    const label = path.length <= 500 ? path : row.ten_vi_tri + " (" + row.ma_vi_tri + ")";
    return { id: row.id, label, description: row.ma_vi_tri };
  });
}

export async function archiveView(
  tx: Tx, round: Round, step: string, pending: ReadonlySet<number>, reportId?: number, creatorId?: number,
): Promise<ContractArchive | undefined> {
  const files = await archiveFiles(tx, round, reportId);
  const { scan, report } = files;
  if (!files.prints.length || (reportId !== undefined && !report)) return;
  const readOnly = reportId !== undefined || !archiveSteps.includes(step);
  const turns = await archiveTurns(tx, round, step, readOnly ? new Set() : pending);
  const decision = await tx.luot_xu_ly_hop_dong.findFirst({
    where: { ...round, vai_tro: "VAN_THU", trang_thai: "DA_XU_LY",
      quyet_dinh: { in: ["CHO_KIEM_TRA", "XAC_NHAN_LUU", "HUY"] } },
    orderBy: { id: "desc" },
    select: { ly_do: true, ket_thuc_luc: true, nhan_su_thuc_hien: { select: { ho_ten: true } } },
  });
  const uploader = scan && await tx.luot_xu_ly_hop_dong.findFirst({
    where: { ...round, tai_khoan_thuc_hien_id: scan.tai_khoan_tao_id, ma_yeu_cau: scan.ma_yeu_cau,
      quyet_dinh: "NHAP_BAN_QUET" },
    select: { nhan_su_thuc_hien: { select: { ho_ten: true } } },
  });
  let comparison: ContractComparison | null = null;
  let error: string | null = null;
  if (report) {
    try { comparison = await readReport(files); }
    catch { error = invalidReport; }
  }
  const canDecide = !!turns.clerk && !!comparison && step !== "CHO_BAN_QUET";
  const creator = creatorScanAccess(step, files, !readOnly && turns.clerks.length ? creatorId : undefined, comparison?.blocked);
  const canAssign = !!turns.clerk && step !== "CHO_XAC_NHAN_LAI" && (!comparison || comparison.blocked);
  const candidates: ContractArchive["candidates"] = [];
  if (canAssign) {
    const recipients = await recipientsByGrant(tx, round.company_id, ["UPLOAD_SCAN"]);
    const staff = await tx.nhan_su.findMany({
      where: { company_id: round.company_id, id: { in: recipients.map(r => r.employee) } },
      select: { id: true, ho_ten: true },
    });
    const names = new Map(staff.map(s => [s.id, s.ho_ten]));
    for (const { account, employee } of recipients) {
      const name = names.get(employee);
      if (name && account !== turns.clerk?.tai_khoan_nhan_id && account !== turns.delegate?.tai_khoan_nhan_id)
        candidates.push({ accountId: account, employeeId: employee, name });
    }
  }
  return {
    canUpload: !!turns.uploader || creator.canUpload, canAssign,
    canCompare: (!!turns.uploader && !!scan && !report) || creator.canCompare,
    canDecide, locations: canDecide && !comparison?.blocked ? await archiveLocations(tx, round.company_id) : [],
    canCancel: !!turns.clerk && !!comparison && step === "CHO_XAC_NHAN_LAI",
    candidates, assignedTo: turns.delegate?.nhan_su_nhan.ho_ten ?? null, readOnly,
    scan: scan ? { id: scan.id, name: scan.ten_tep_goc, size: scan.kich_thuoc,
      createdAt: scan.created_at.toISOString(), uploadedBy: uploader?.nhan_su_thuc_hien?.ho_ten ?? "" } : null,
    report: comparison, reportId: report?.id ?? null, error,
    reports: files.reports.map(f => ({ id: f.id, name: f.ten_tep_goc.replace(/\.json$/, ""), createdAt: f.created_at.toISOString() })),
    reason: decision?.ly_do ?? null, decidedBy: decision?.nhan_su_thuc_hien?.ho_ten ?? null,
    decidedAt: decision?.ket_thuc_luc?.toISOString() ?? null,
  };
}
