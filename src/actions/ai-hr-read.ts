"use server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { getSession, hasPermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { AI_LIMITS } from "@/lib/ai-config";
import {
  HrReadPage, HrLookup, HrEmployeeSearch, HrDepartmentSearch, HrReadRecord, HrAssigneeCheck, canUseHrReadTool,
} from "@/lib/ai-hr-read";
import type { AiJob } from "@/lib/validations/ai-governance";
import type { ChatTrace } from "@/lib/ai-chat";
import { locationPath, descendantIds } from "@/lib/location-tree";
import { isAvailableWorkLocation } from "@/lib/work-location";
import { createManagerResolver, loadManagerGraph } from "@/lib/employee-manager-resolution";
import { matchesDirectoryEntry } from "@/lib/employee-directory-search";
import { matchesSearchText } from "@/lib/search-text";
import { assigneeIssue } from "@/lib/workflow-access";
import { canAssignRoleGrants, currentAccountActor } from "@/lib/rbac-server";
import { getLocationOptions } from "./location";
import { getHrOverviewData } from "@/lib/hr-overview";
import { employeeGenderLabel } from "@/lib/employee-gender";

const pageSize = AI_LIMITS.hr.directoryPageRows;
const personLabel = { id: true, ho_ten: true, ma_nhan_su: true } as const;
const departmentLabel = { id: true, ten_phong_ban: true, ma_phong_ban: true } as const;
const directoryFields = {
  ...personLabel, chuc_vu: true, tinh_trang_lam_viec: true, phong_ban: { select: departmentLabel },
} as const;

function paged<T>(rows: T[], total: number, page: number) {
  return { rows, total, page, nextPage: page * pageSize < total ? page + 1 : null };
}

function windowOf<T>(rows: T[], page: number) {
  return paged(rows.slice((page - 1) * pageSize, page * pageSize), rows.length, page);
}

function references(trace: ChatTrace, kind: ChatTrace["references"][number]["kind"], ids: Array<number | null | undefined>) {
  const unique = [...new Set(ids.filter((id): id is number => id != null))];
  if (unique.length) trace.references.push({ kind, ids: unique });
}

type PersonLabel = { id: number; ho_ten: string; ma_nhan_su: string };
type DepartmentLabel = { id: number; ten_phong_ban: string; ma_phong_ban: string };
function employeeRef(p: PersonLabel | null) { return p && { id: p.id, code: p.ma_nhan_su }; }
function departmentRef(d: DepartmentLabel | null) { return d && { id: d.id, code: d.ma_phong_ban, name: d.ten_phong_ban }; }
function employeeLink(p: PersonLabel) { return { kind: "employee" as const, id: p.id, label: p.ho_ten }; }

function directoryResults(trace: ChatTrace, rows: Prisma.nhan_suGetPayload<{select: typeof directoryFields}>[]) {
  references(trace, "people", rows.map(r => r.id));
  references(trace, "departments", rows.map(r => r.phong_ban?.id));
  trace.results = rows.map(r => ({ id: r.id, label: (r.ho_ten + " · " + r.ma_nhan_su).slice(0, 160) }));
  return rows.map(r => ({
    ...employeeRef(r), position: r.chuc_vu, status: r.tinh_trang_lam_viec, department: departmentRef(r.phong_ban),
  }));
}

async function hrOverview(companyId: number, page: number, trace: ChatTrace) {
  const { totals, rows, departmentCount, unassigned } = await getHrOverviewData(companyId);
  const activeByBranch = windowOf(rows.map(r => ({ id: r.id, name: r.name, active: r.count })), page);
  references(trace, "departments", activeByBranch.rows.map(d => d.id));
  return { totals, departmentCount, activeByBranch, unassignedActive: unassigned };
}

async function searchEmployees(companyId: number, v: z.infer<typeof HrEmployeeSearch>, trace: ChatTrace) {
  const where: Prisma.nhan_suWhereInput = { company_id: companyId };
  if (v.status !== "ALL") where.tinh_trang_lam_viec = v.status;
  if (v.departmentId != null) {
    const departments = await db.phong_ban.findMany({ where: { company_id: companyId }, select: { id: true, parent_id: true } });
    if (!departments.some(d => d.id === v.departmentId)) return { error: "Không tìm thấy phòng ban trong công ty." };
    where.department_id = v.includeChildren ? { in: [...descendantIds(v.departmentId, departments)] } : v.departmentId;
    references(trace, "departments", [v.departmentId]);
  } else if (v.departmentId === null) where.department_id = null;

  const orderBy = [{ ma_nhan_su: "asc" }, { id: "asc" }] satisfies Prisma.nhan_suOrderByWithRelationInput[];
  if (!v.search) {
    const [rows, total] = await db.$transaction([
      db.nhan_su.findMany({ where, select: directoryFields, orderBy, skip: (v.page - 1) * pageSize, take: pageSize }),
      db.nhan_su.count({ where }),
    ]);
    return paged(directoryResults(trace, rows), total, v.page);
  }
  // Same accent-insensitive matching as the ERP directory. Only small directory fields are read.
  const candidates = await db.nhan_su.findMany({ where, select: directoryFields, orderBy });
  const result = windowOf(candidates.filter(r => matchesDirectoryEntry({
    kind: "people", name: r.ho_ten, code: r.ma_nhan_su, position: r.chuc_vu ?? "", department: r.phong_ban?.ten_phong_ban, departmentCode: r.phong_ban?.ma_phong_ban,
  }, v.search) || matchesSearchText([r.ho_ten, r.ma_nhan_su, r.chuc_vu, r.phong_ban?.ten_phong_ban].join(" "), v.search)), v.page);
  return { ...result, rows: directoryResults(trace, result.rows) };
}

async function employeeProfile(companyId: number, id: number, page: number, trace: ChatTrace) {
  const row = await db.nhan_su.findFirst({
    where: { company_id: companyId, id }, select: {
      ...directoryFields, ngay_vao_lam: true, updated_at: true, vi_tri_lam_viec_id: true,
      danh_sach_phong_phu_trach: { where: { company_id: companyId }, select: departmentLabel, orderBy: { id: "asc" }, take: pageSize, skip: (page - 1) * pageSize },
      _count: { select: { danh_sach_tai_khoan: { where: { company_id: companyId } }, danh_sach_phong_phu_trach: { where: { company_id: companyId } } } },
    },
  });
  if (!row) return { error: "Không tìm thấy hồ sơ trong công ty." };
  const graph = await loadManagerGraph(db, companyId);
  const direct = createManagerResolver(graph).resolve(id);
  const [manager, places] = await Promise.all([
    direct.managerId ? db.nhan_su.findFirst({ where: { company_id: companyId, id: direct.managerId }, select: personLabel }) : null,
    row.vi_tri_lam_viec_id ? db.vi_tri.findMany({ where: { company_id: companyId }, select: { id: true, parent_id: true, ten_vi_tri: true } }) : [],
  ]);
  references(trace, "people", [id, manager?.id]);
  references(trace, "departments", [row.phong_ban?.id, direct.departmentId, ...row.danh_sach_phong_phu_trach.map(d => d.id)]);
  references(trace, "locations", [row.vi_tri_lam_viec_id]);
  trace.hrLinks = [employeeLink(row)];
  if (manager) trace.hrLinks.push({ ...employeeLink(manager), label: ("Quản lý · " + manager.ho_ten).slice(0, 255) });
  return {
    id, code: row.ma_nhan_su, version: row.updated_at.toISOString(), position: row.chuc_vu, department: departmentRef(row.phong_ban),
    status: row.tinh_trang_lam_viec, employmentStartDate: row.ngay_vao_lam?.toISOString().slice(0, 10) ?? null,
    workLocation: row.vi_tri_lam_viec_id && { id: row.vi_tri_lam_viec_id, path: locationPath(row.vi_tri_lam_viec_id, places) },
    directManager: { ...direct, person: employeeRef(manager) },
    managedDepartments: paged(row.danh_sach_phong_phu_trach.map(departmentRef), row._count.danh_sach_phong_phu_trach, page),
    linkedAccountCount: row._count.danh_sach_tai_khoan, privateDetailsAvailableInErp: true,
  };
}

async function searchDepartments(companyId: number, v: z.infer<typeof HrDepartmentSearch>, trace: ChatTrace) {
  if (v.parentId != null) {
    const parent = await db.phong_ban.findFirst({ where: { id: v.parentId, company_id: companyId }, select: { id: true } });
    if (!parent) return { error: "Không tìm thấy phòng ban cấp trên trong công ty." };
    references(trace, "departments", [parent.id]);
  }
  const rows = await db.phong_ban.findMany({
    where: { company_id: companyId, parent_id: v.parentId }, select: {
      ...departmentLabel, parent_id: true, nguoi_phu_trach: { select: personLabel },
      _count: { select: { phong_ban_con: { where: { company_id: companyId } }, danh_sach_nhan_su: { where: { company_id: companyId } } } },
    }, orderBy: [{ ma_phong_ban: "asc" }, { id: "asc" }],
  });
  const result = windowOf(rows.filter(d => matchesDirectoryEntry({ kind: "departments", name: d.ten_phong_ban, code: d.ma_phong_ban }, v.search)
    || matchesSearchText(d.ten_phong_ban + " " + d.ma_phong_ban, v.search)), v.page);
  references(trace, "departments", result.rows.flatMap(d => [d.id, d.parent_id]));
  references(trace, "people", result.rows.map(d => d.nguoi_phu_trach?.id));
  trace.results = result.rows.map(d => ({ id: d.id, label: [d.ten_phong_ban, d.nguoi_phu_trach?.ho_ten].filter(Boolean).join(" · ").slice(0, 160) }));
  return { ...result, rows: result.rows.map(d => ({
    ...departmentRef(d), parentId: d.parent_id, head: employeeRef(d.nguoi_phu_trach),
    directEmployees: d._count.danh_sach_nhan_su, childDepartments: d._count.phong_ban_con,
  })) };
}

async function departmentProfile(companyId: number, id: number, page: number, trace: ChatTrace) {
  const row = await db.phong_ban.findFirst({
    where: { company_id: companyId, id }, select: {
      ...departmentLabel, mo_ta: true, parent_id: true, updated_at: true, nguoi_phu_trach: { select: personLabel },
      _count: { select: { danh_sach_nhan_su: { where: { company_id: companyId } }, phong_ban_con: { where: { company_id: companyId } } } },
      danh_sach_nhan_su: { where: { company_id: companyId }, select: directoryFields, orderBy: [{ ma_nhan_su: "asc" }, { id: "asc" }], skip: (page - 1) * pageSize, take: pageSize },
    },
  });
  if (!row) return { error: "Không tìm thấy phòng ban trong công ty." };
  const parent = row.parent_id ? await db.phong_ban.findFirst({ where: { company_id: companyId, id: row.parent_id }, select: departmentLabel }) : null;
  references(trace, "departments", [id, parent?.id]);
  references(trace, "people", [row.nguoi_phu_trach?.id]);
  trace.hrLinks = [{ kind: "department", id, label: row.ten_phong_ban }];
  if (row.nguoi_phu_trach) trace.hrLinks.push({ ...employeeLink(row.nguoi_phu_trach), label: ("Phụ trách · " + row.nguoi_phu_trach.ho_ten).slice(0, 255) });
  return {
    ...departmentRef(row), description: row.mo_ta, version: row.updated_at.toISOString(), parent: departmentRef(parent),
    head: employeeRef(row.nguoi_phu_trach), childDepartments: row._count.phong_ban_con,
    employees: paged(directoryResults(trace, row.danh_sach_nhan_su), row._count.danh_sach_nhan_su, page),
  };
}

export async function executeAiHrReadTool(name: string, input: unknown, job: AiJob = "GENERAL"): Promise<{ output: unknown; trace: ChatTrace }> {
  const trace: ChatTrace = { tool: name, filters: {}, references: [] };
  const fail = (error: string) => ({ trace, output: { error } });
  const session = await getSession();
  if (!session || !canUseHrReadTool(session, job, name)) return fail("Bạn chưa có quyền tra cứu dữ liệu nhân sự này.");
  const companyId = session.companyId;
  try {
    switch (name) {
      case "get_hr_overview": {
        const v = HrReadPage.parse(input);
        trace.filters = { page: v.page };
        return { trace, output: await hrOverview(companyId, v.page, trace) };
      }
      case "search_hr_employees": {
        const v = HrEmployeeSearch.parse(input);
        trace.filters = { page: v.page, search: v.search, status: v.status, includeChildren: v.includeChildren };
        if (v.departmentId !== undefined) trace.filters.departmentId = v.departmentId;
        return { trace, output: await searchEmployees(companyId, v, trace) };
      }
      case "search_hr_departments": {
        const v = HrDepartmentSearch.parse(input);
        trace.filters = { page: v.page, search: v.search };
        if (v.parentId !== undefined) trace.filters.parentId = v.parentId;
        return { trace, output: await searchDepartments(companyId, v, trace) };
      }
      case "get_hr_employee":
      case "get_hr_department": {
        const v = HrReadRecord.parse(input);
        trace.filters = v;
        const output = name === "get_hr_employee" ? await employeeProfile(companyId, v.id, v.page, trace)
          : await departmentProfile(companyId, v.id, v.page, trace);
        return { trace, output };
      }
      case "lookup_hr_work_locations": {
        const v = HrLookup.parse(input);
        trace.filters = v;
        const options = await getLocationOptions();
        if (!options.success) return fail(options.message);
        const rows = options.rows.filter(l => isAvailableWorkLocation(l.id, options.rows)).map(l => ({
          id: l.id, code: l.ma_vi_tri, name: l.ten_vi_tri, path: locationPath(l.id, options.rows),
        })).filter(r => matchesSearchText(r.path + " " + r.code, v.search));
        const result = windowOf(rows, v.page);
        references(trace, "locations", result.rows.map(r => r.id));
        return { trace, output: result };
      }
      case "lookup_hr_account_roles": {
        const v = HrLookup.parse(input);
        trace.filters = v;
        const [actor, roles] = await Promise.all([currentAccountActor(db, session), db.vai_tro.findMany({
          where: { company_id: companyId }, orderBy: [{ ma_vai_tro: "asc" }, { id: "asc" }],
          select: { id: true, ma_vai_tro: true, ten_vai_tro: true, danh_sach_quyen: { select: { quyen: { select: { phan_he: true, pham_vi: true, hanh_dong: true } } } } },
        })]);
        if (actor.permissions.HR !== "MANAGE" || actor.permissions.ACCOUNTS !== "MANAGE") return fail("Quyền quản lý nhân sự hoặc tài khoản đã thay đổi.");
        const rows = roles.filter(r => canAssignRoleGrants(actor, r.danh_sach_quyen) && matchesSearchText(r.ma_vai_tro + " " + r.ten_vai_tro, v.search))
          .map(r => ({ id: r.id, code: r.ma_vai_tro, name: r.ten_vai_tro }));
        const result = windowOf(rows, v.page);
        references(trace, "roles", result.rows.map(r => r.id));
        return { trace, output: result };
      }
      case "check_hr_workflow_assignee": {
        const v = HrAssigneeCheck.parse(input);
        trace.filters = v;
        const person = await db.nhan_su.findFirst({
          where: { company_id: companyId, id: v.id }, select: {
            ...personLabel, tinh_trang_lam_viec: true, _count: { select: { danh_sach_tai_khoan: { where: { company_id: companyId } } } },
          },
        });
        if (!person) return fail("Không tìm thấy hồ sơ trong công ty.");
        references(trace, "people", [person.id]);
        let reason = await assigneeIssue(db, companyId, v.id, v.kind);
        if (person.tinh_trang_lam_viec === "ACTIVE" && person._count.danh_sach_tai_khoan === 0) reason = "Hồ sơ nhân sự chưa liên kết tài khoản đăng nhập ERP.";
        return { trace, output: { ...employeeRef(person), kind: v.kind, eligible: reason === null, reason } };
      }
      default: return fail("Không có công cụ nhân sự này.");
    }
  } catch (error) {
    return fail(error instanceof z.ZodError ? "Tham số tra cứu nhân sự chưa hợp lệ." : "Không thể đọc dữ liệu nhân sự. Hãy thử lại.");
  }
}

// Chỉ giao diện ERP gọi khi người dùng mở thẻ cá nhân. Không đăng ký action này với model.
export async function getAiHrPrivateProfile(id: number) {
  const session = await getSession();
  if (!session || !hasPermission(session, "HR")) return { success: false as const, message: "Bạn chưa có quyền xem hồ sơ nhân sự." };
  if (!HrReadRecord.safeParse({ id }).success) return { success: false as const, message: "Mã hồ sơ chưa hợp lệ." };
  const row = await db.nhan_su.findFirst({
    where: { id, company_id: session.companyId },
    select: {
      ho_ten: true, ma_nhan_su: true, chuc_vu: true, thu_dien_tu: true, so_dien_thoai: true, dia_chi: true,
      gioi_tinh: true, ngay_sinh: true, ngay_vao_lam: true, ghi_chu: true, phong_ban: { select: { ten_phong_ban: true } },
      ...(hasPermission(session, "ACCOUNTS", "MANAGE") && { danh_sach_tai_khoan: {
        where: { company_id: session.companyId }, orderBy: { id: "asc" as const },
        select: { ten_dang_nhap: true, cho_phep_dang_nhap: true },
      } }),
    },
  });
  if (!row) return { success: false as const, message: "Không tìm thấy hồ sơ trong công ty." };
  const localDate = (d: Date | null) => d?.toLocaleDateString("vi-VN", { timeZone: "UTC" }) ?? null;
  const fields: { label: string; value: string | null }[] = [
    { label: "Chức vụ", value: row.chuc_vu }, { label: "Phòng ban", value: row.phong_ban?.ten_phong_ban ?? null },
    { label: "Giới tính", value: employeeGenderLabel(row.gioi_tinh) },
    { label: "Điện thoại", value: row.so_dien_thoai }, { label: "Email", value: row.thu_dien_tu },
    { label: "Địa chỉ", value: row.dia_chi }, { label: "Ngày sinh", value: localDate(row.ngay_sinh) },
    { label: "Ngày vào làm", value: localDate(row.ngay_vao_lam) }, { label: "Ghi chú", value: row.ghi_chu },
  ];
  if (row.danh_sach_tai_khoan) {
    fields.push({ label: "Tài khoản liên kết", value: row.danh_sach_tai_khoan.map(a =>
      a.ten_dang_nhap + (a.cho_phep_dang_nhap ? " (được đăng nhập)" : " (đã khóa)")).join(", ") || "Chưa có tài khoản" });
  }
  return { success: true as const, name: row.ho_ten, code: row.ma_nhan_su, fields, canManage: hasPermission(session, "HR", "MANAGE") };
}
