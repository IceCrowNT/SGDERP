import ExcelJS from "exceljs";
import { z } from "zod";
import { getSession, hasPermission } from "@/lib/auth";
import { filterAnnualLeaveRows, leavePeriod, leaveTotals, validLeaveYear } from "@/lib/annual-leave";
import { getAnnualLeave } from "@/lib/annual-leave-server";

const filters = z.object({
  year: z.coerce.number().int().refine(year => validLeaveYear(year, leavePeriod().currentYear)),
  month: z.coerce.number().int().min(1).max(12),
  departmentId: z.coerce.number().int().positive().optional(),
  q: z.string().optional(),
  missing: z.literal("1").optional(),
});

export async function GET(request: Request) {
  const session = await getSession();
  if (!session || !hasPermission(session, "HR_LEAVE", "MANAGE"))
    return new Response(null, { status: session ? 403 : 401 });
  const params = filters.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!params.success) return new Response(null, { status: 400 });
  const { year, month, departmentId, q, missing } = params.data;
  const data = await getAnnualLeave(session, year);
  const rows = filterAnnualLeaveRows(data, { q, departmentId, missing: !!missing });
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("BC Nghỉ phép " + year, {
    views: [{ state: "frozen", xSplit: 2, ySplit: 3 }],
    pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:3" },
  });
  const widths = [6, 30, 28, 16, 13, ...Array(12).fill(6), 11, 11, 13, 13, 27];
  sheet.columns = widths.map(width => ({ width, style: { font: { name: "Times New Roman", size: 12 } } }));
  function band(text: string, height: number, color: string) {
    const row = sheet.addRow([text]);
    sheet.mergeCells(row.number, 1, row.number, widths.length);
    row.height = height;
    row.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: color } };
    row.getCell(1).font = { name: "Times New Roman", size: row.number === 1 ? 16 : 12, bold: row.number !== 2 };
    row.getCell(1).alignment = { vertical: "middle", horizontal: row.number === 1 ? "center" : "left", indent: 1 };
  }
  band("BÁO CÁO NGHỈ PHÉP ĐẾN HẾT THÁNG " + month + " NĂM " + year, 32, "FFE3EAF6");
  band("Phép năm dự kiến đến cuối năm. Đã dùng cộng các tháng có số liệu đến hết tháng " + month +
    ". Phần vượt phép tính là nghỉ không lương. Ô trống là chưa có số liệu hoặc ngoài kỳ.", 24, "FFF2F5FA");
  const header = sheet.addRow(["STT", "Họ và tên", "Chức danh", "Ngày vào làm", "Phép năm dự kiến",
    ...Array.from({ length: 12 }, (_, i) => "T" + (i + 1)), "Đã dùng", "Còn lại", "Không lương", "Mã NS", "Ghi chú"]);
  header.height = 44;
  header.eachCell(cell => {
    cell.font = { name: "Times New Roman", size: 12, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF33496C" } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  });
  let lastDepartment: number | null | undefined;
  rows.forEach((person, index) => {
    if (person.departmentId !== lastDepartment) {
      band(person.department, 23, "FFE3EAF6");
      lastDepartment = person.departmentId;
    }
    const months = person.months.map((value, i) => i < month ? value : null);
    const { used, remaining, unpaid } = leaveTotals(person.allowance, months);
    const note = [
      !person.startDate ? "Thiếu ngày vào làm" : person.allowance === null ? "Cần đối chiếu" : "",
      used === null ? "Chưa có số liệu nghỉ" : "",
    ].filter(Boolean).join(". ");
    const row = sheet.addRow([index + 1, person.name, person.position, person.startDate ? new Date(person.startDate) : null,
      person.allowance, ...months, used, remaining, unpaid, person.code, note]);
    row.height = 38;
    row.getCell(4).numFmt = "dd/mm/yyyy";
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      cell.alignment = { vertical: "middle", horizontal: [2, 3, 22].includes(col) ? "left" : "center", wrapText: true };
      cell.border = { bottom: { style: "thin", color: { argb: "FFDBE1EB" } } };
      if (col === 19 || col === 22 || (col === 20 && (unpaid ?? 0) > 0))
        cell.font = { name: "Times New Roman", size: 12, bold: col !== 22,
          color: { argb: col === 19 ? "FF156B4D" : "FFA44908" } };
    });
  });
  return new Response(new Uint8Array(await book.xlsx.writeBuffer()), { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": 'attachment; filename="Nghi-phep-' + year + '-T' + month + '.xlsx"',
    "Cache-Control": "private, no-store",
  } });
}
