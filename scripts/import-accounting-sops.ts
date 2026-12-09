import { loadEnvConfig } from "@next/env";
import { PrismaClient, type Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import ExcelJS from "exceljs";
import { z } from "zod";

const headers = [
  "Mã NV", "Phân loại", "Tên Nghiệp Vụ", "Mã SOP", "Biểu mẫu", "SLA",
  "File Import", "TK Nợ", "TK Có", "Checklist KT", "Lưu ý & Hồ sơ bắt buộc",
];
const sheetName = "02_CSDL_Nghiep_Vu_SOP";
// Băm theo nội dung 32 dòng đã đối chiếu để nhận đúng danh mục, kể cả khi Excel lưu lại tệp.
const sourceDigest = "c28a8175249f57ae62383f93c4beecb4fc7b5db62e7403c453859608b6b84c8b";
const auditKey = {
  phan_he: "ACCOUNTING_SOP",
  hanh_dong: "IMPORT",
  doi_tuong_id: "danh-muc-32-sop-20261207",
};
const auditReceipt = z.object({
  sha256_noi_dung: z.literal(sourceDigest),
  danh_sach: z.array(z.object({ id: z.number().int().positive(), ma: z.string() })).length(32),
  da_phat_hanh: z.boolean().optional(),
});
const publicationKey = { ...auditKey, hanh_dong: "PUBLISH_IMPORT" };
// Thứ tự này đưa mẫu đích vào sử dụng trước khi tạo liên kết đến nó.
const groups = {
  THU_HOI: [5],
  CHI_BO_SUNG: [6],
  HOAN_UNG: [3, 4],
  TAM_UNG: [1, 2],
  THANH_TOAN: [7, 12, 13, 14, 21, 23, 24, 25, 26, 27, 28, 29],
  NGHIEP_VU_KHAC: [8, 9, 10, 11, 15, 16, 17, 18, 19, 20, 22, 30, 31, 32],
} as const;
const orderedCodes = Object.entries(groups).flatMap(([type, numbers]) =>
  numbers.map(number => ({ code: `SD-NV${String(number).padStart(2, "0")}`, type })),
);
const settlementByAdvance = new Map([["SD-NV01", "SD-NV04"], ["SD-NV02", "SD-NV03"]]);

async function readCatalog(fileName: string) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(fileName);
  const sheet = workbook.getWorksheet(sheetName);
  if (!sheet) throw new Error(`Thiếu sheet ${sheetName}.`);
  if (sheet.getRow(1).actualCellCount !== headers.length) throw new Error("Thiếu tiêu đề cột danh mục SOP.");
  const rawRows: string[][] = [];
  sheet.eachRow((row, index) => {
    if (row.actualCellCount !== headers.length) {
      throw new Error(`Dòng ${index} phải có đủ ${headers.length} cột của danh mục gốc.`);
    }
    const values = headers.map((heading, col) => {
      const value = row.getCell(col + 1).value;
      if (typeof value !== "string" || value.trim() === "") {
        throw new Error(`Dòng ${index}, cột “${heading}” thiếu giá trị văn bản.`);
      }
      return value;
    });
    if (index === 1) {
      if (!isDeepStrictEqual(values, headers)) throw new Error("Tiêu đề cột khác bản xuất danh mục 32 mẫu.");
    } else {
      rawRows.push(values);
    }
  });
  rawRows.sort((a, b) => a[0].localeCompare(b[0]));
  const digest = createHash("sha256").update(JSON.stringify(rawRows)).digest("hex");
  if (rawRows.length !== 32 || digest !== sourceDigest) {
    throw new Error("Nội dung không khớp 32 nghiệp vụ trong bản xuất SOP đã đối chiếu ngày 07/12/2026.");
  }
  const byCode = new Map(rawRows.map(row => [row[0], row]));
  if (new Set(orderedCodes.map(row => row.code)).size !== 32 || orderedCodes.length !== 32) {
    throw new Error("Bảng phân loại cần đủ 32 mã nguồn khác nhau.");
  }
  return orderedCodes.map(({ code, type }) => {
    const source = byCode.get(code);
    if (!source) throw new Error(`Mã chưa đối chiếu: ${code}.`);
    const [ma, nhom, ten, sop, forms, sla, omega, no, co, kiem_tra, luu_y] = source;
    return {
      ma, ten, nhom, loai_nghiep_vu: type,
      chung_tu_can_nop: forms.split("|").map(value => value.trim()),
      kiem_tra, luu_y,
      tham_chieu_nguon: { "Mã SOP": sop, "SLA": sla, "File Import": omega, "TK Nợ": no, "TK Có": co },
    };
  });
}

function linkedForms(code: string, ids: Map<string, number>) {
  const idFor = (target: string) => {
    const id = ids.get(target);
    if (!id) throw new Error(`Chưa có ${target} để liên kết ${code}.`);
    return id;
  };
  const settlementCode = settlementByAdvance.get(code);
  const isSettlement = code === "SD-NV03" || code === "SD-NV04";
  return {
    sop_hoan_ung_id: settlementCode ? idFor(settlementCode) : null,
    sop_thu_hoi_id: isSettlement ? idFor("SD-NV05") : null,
    sop_chi_bo_sung_id: isSettlement ? idFor("SD-NV06") : null,
  };
}

async function main() {
  const args = z.tuple([
    z.coerce.number().int().positive(), z.string().min(1),
  ]).rest(z.enum(["--check-source", "--verify", "--publish-existing"])).safeParse(process.argv.slice(2));
  if (!args.success || args.data.length > 3) {
    throw new Error("Cú pháp: npx tsx scripts/import-accounting-sops.ts <company-id> <workbook.xlsx> [--check-source | --verify | --publish-existing]");
  }
  const [companyId, fileName, mode] = args.data;
  const catalog = await readCatalog(fileName);
  if (mode === "--check-source") {
    const counts = new Map<string, number>();
    for (const row of catalog) counts.set(row.loai_nghiep_vu, (counts.get(row.loai_nghiep_vu) ?? 0) + 1);
    console.log(`Tệp nguồn khớp ${catalog.length} nghiệp vụ.`, Object.fromEntries(counts));
    return;
  }
  loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");
  const db = new PrismaClient();
  try {
    const result = await db.$transaction(async tx => {
      // Khóa theo công ty để hai lần chạy không cùng nhận là lần nhập đầu tiên.
      const company = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM chung.cong_ty WHERE id = ${companyId} FOR UPDATE`;
      if (!company.length) throw new Error(`Không tìm thấy công ty ${companyId}.`);
      const receipt = await tx.nhat_ky_hoat_dong.findFirst({
        where: { company_id: companyId, ...auditKey }, select: { du_lieu_moi: true },
      });
      if (receipt) {
        const previous = auditReceipt.safeParse(receipt.du_lieu_moi);
        if (!previous.success) throw new Error("Nhật ký nhập SOP không đủ dữ liệu để đối chiếu.");
        const idByCode = new Map(previous.data.danh_sach.map(row => [row.ma, row.id]));
        const stored = await tx.sop_ke_toan.findMany({
          where: { company_id: companyId, id: { in: [...idByCode.values()] } },
        });
        const byId = new Map(stored.map(row => [row.id, row]));
        const records = catalog.map(expected => {
          const id = idByCode.get(expected.ma);
          const row = id === undefined ? undefined : byId.get(id);
          if (!row || row.ma !== expected.ma) {
            throw new Error(`Hồ sơ nhập trước không khớp mã ${expected.ma}. Cần đối chiếu dữ liệu trước khi nhập lại.`);
          }
          return { expected, row };
        });
        if (mode === "--verify") {
          const differences: string[] = [];
          for (const { expected, row } of records) {
            for (const field of Object.keys(expected) as (keyof typeof expected)[]) {
              if (!isDeepStrictEqual(row[field], expected[field])) differences.push(`${expected.ma}.${field}`);
            }
            if (row.trang_thai !== "DA_PHAT_HANH") differences.push(`${expected.ma}.trang_thai`);
            for (const [field, value] of Object.entries(linkedForms(row.ma, idByCode))) {
              if (row[field as keyof typeof row] !== value) differences.push(`${expected.ma}.${field}`);
            }
          }
          if (differences.length) throw new Error(`Các trường khác bộ SOP đã phân loại: ${differences.join(", ")}.`);
          return "Đã đối chiếu đủ 32 mẫu với nguồn, trạng thái và liên kết.";
        }
        if (mode === "--publish-existing") {
          if (previous.data.da_phat_hanh || await tx.nhat_ky_hoat_dong.count({ where: { company_id: companyId, ...publicationKey } })) {
            return "Lô 32 SOP đã được phát hành. Giữ nguyên các phiên bản và chỉnh sửa hiện tại.";
          }
          const otherVersions = await tx.sop_ke_toan.count({ where: {
            company_id: companyId, ma: { in: catalog.map(row => row.ma) }, phien_ban: { not: 1 },
          } });
          if (otherVersions) throw new Error("Có phiên bản khác trong lô nguồn. Cần đối chiếu trước khi phát hành.");
          const changed: Prisma.InputJsonObject[] = [];
          for (const { expected, row } of records) {
            if (row.phien_ban !== 1 || row.trang_thai !== "NHAP" || row.ten !== expected.ten || row.nhom !== expected.nhom
              || (row.loai_nghiep_vu !== "CHUA_PHAN_LOAI" && row.loai_nghiep_vu !== expected.loai_nghiep_vu)
              || row.sop_hoan_ung_id || row.sop_thu_hoi_id || row.sop_chi_bo_sung_id
              || row.cho_phep_hoan_tung_phan || !isDeepStrictEqual(row.cac_buoc_xu_ly, [])) {
              throw new Error(`${row.ma} có cấu hình riêng. Cần đối chiếu trước khi phát hành.`);
            }
            const data = { loai_nghiep_vu: expected.loai_nghiep_vu, trang_thai: "DA_PHAT_HANH", ...linkedForms(row.ma, idByCode) };
            const saved = await tx.sop_ke_toan.updateMany({ where: {
              id: row.id, company_id: companyId, updated_at: row.updated_at, trang_thai: "NHAP",
            }, data });
            if (saved.count !== 1) throw new Error(`${row.ma} vừa thay đổi. Hãy đối chiếu và chạy lại.`);
            changed.push({ id: row.id, ma: row.ma, loai_truoc: row.loai_nghiep_vu, ...data });
          }
          await tx.nhat_ky_hoat_dong.create({ data: {
            ...publicationKey, company_id: companyId, ten_dang_nhap: "system", ho_ten: "Hệ thống",
            ten_doi_tuong: "Danh mục 32 SOP kế toán", mo_ta: "Phân loại và phát hành 32 mẫu nháp đã nhập.",
            du_lieu_moi: { sha256_noi_dung: sourceDigest, danh_sach: changed },
          } });
          return `Đã phân loại, liên kết và phát hành ${changed.length} mẫu của công ty ${companyId}.`;
        }
        return "32 mẫu đã được nhập trước đó. Giữ nguyên dữ liệu hiện tại.";
      }
      if (mode === "--verify" || mode === "--publish-existing") throw new Error("Chưa có nhật ký nhập 32 mẫu cho công ty này.");
      const existing = await tx.sop_ke_toan.findMany({
        where: { company_id: companyId, ma: { in: catalog.map(row => row.ma) } },
        select: { ma: true }, orderBy: { ma: "asc" },
      });
      if (existing.length) throw new Error(`Đã có mã SOP trùng khi chưa có nhật ký nhập: ${existing.map(row => row.ma).join(", ")}.`);
      const imported: { id: number; ma: string }[] = [];
      const ids = new Map<string, number>();
      for (const row of catalog) {
        const saved = await tx.sop_ke_toan.create({
          data: { ...row, company_id: companyId, trang_thai: "DA_PHAT_HANH", ...linkedForms(row.ma, ids) },
          select: { id: true, ma: true },
        });
        ids.set(saved.ma, saved.id);
        imported.push(saved);
      }
      await tx.nhat_ky_hoat_dong.create({ data: {
        ...auditKey, company_id: companyId, ten_dang_nhap: "system", ho_ten: "Hệ thống",
        ten_doi_tuong: "Danh mục 32 SOP kế toán", mo_ta: "Nhập và phát hành 32 SOP từ bản xuất danh mục ngày 07/12/2026.",
        du_lieu_moi: { sha256_noi_dung: sourceDigest, danh_sach: imported, da_phat_hanh: true },
      } });
      return `Đã nhập ${imported.length} mẫu SOP vào công ty ${companyId}.`;
    });
    console.log(result);
  } finally {
    await db.$disconnect();
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : "Không nhập được danh mục SOP.");
  process.exitCode = 1;
});
