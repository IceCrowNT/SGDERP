import type { Prisma } from "@prisma/client";
import { randomBytes } from "node:crypto";
import * as bcrypt from "bcryptjs";
import type { SessionUser } from "./auth";
import type { CreateEmployeeInput, UpdateEmployeeInput } from "./validations/user";
import type { CreateDepartmentInput, UpdateDepartmentInput } from "./validations/department";
import { allocateUsername, defaultRole } from "./account-defaults";
import { currentActor, assertAssignableRoles, administratorWhere } from "./rbac-server";
import { loadManagerGraph, assertNoNewManagerCycles } from "./employee-manager-resolution";
import { assertWorkLocationChange, isAvailableWorkLocation, WorkLocationError } from "./work-location";
import { locationPath } from "./location-tree";

type Tx = Prisma.TransactionClient;
export async function employeeInitialSecret(custom?: string) {
  const password = custom || randomBytes(15).toString("base64url");
  return { password, hash: await bcrypt.hash(password, 10) };
}

// All changes to the HR hierarchy and account links use the same lock ordering.
export async function lockHr(tx: Tx, session: SessionUser, permission: "HR" | "HR_LEAVE" = "HR") {
  await tx.$queryRaw`SELECT id FROM chung.cong_ty WHERE id = ${session.companyId} FOR UPDATE`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(260126, ${session.companyId}::int)`;
  return currentActor(tx, session, permission);
}

export async function writeHrEmployee(
  tx: Tx,
  session: SessionUser,
  v: CreateEmployeeInput | UpdateEmployeeInput,
  secret?: Awaited<ReturnType<typeof employeeInitialSecret>>,
) {
  const id = "id" in v ? v.id : undefined;
  let credentials: { username: string; password: string } | undefined;
  const roleIds = [...new Set(v.accountRoleIds ?? [])];
  if (secret) {
    if (!roleIds.length) roleIds.push(await defaultRole(tx, session.companyId));
    await assertAssignableRoles(tx, session, roleIds);
  }
  if (
    v.departmentId &&
    !(await tx.phong_ban.findFirst({
      where: {
        id: v.departmentId,
        company_id: session.companyId,
      },
    }))
  )
    throw Error("Phòng ban không hợp lệ.");
  const previous = id
    ? await tx.nhan_su.findFirst({
        where: { id: id, company_id: session.companyId },
      })
    : null;
  if (id && !previous) throw Error("Không tìm thấy nhân sự.");
  const locationChanged =
    v.workLocationId !== undefined && v.workLocationId !== (previous?.vi_tri_lam_viec_id ?? null);
  if (locationChanged && previous)
    assertWorkLocationChange({
      currentId: previous.vi_tri_lam_viec_id,
      targetId: v.workLocationId!,
      currentVersion: previous.updated_at.toISOString(),
      expectedVersion: v.locationVersion,
      status: v.employmentStatus,
      confirmMove: v.confirmLocationMove,
    });
  if (locationChanged && v.workLocationId !== null) {
    if (v.employmentStatus !== "ACTIVE") throw Error("Chỉ gán vị trí mới cho nhân sự đang làm việc.");
    const locations = await tx.vi_tri.findMany({
      where: { company_id: session.companyId },
      select: {
        id: true,
        parent_id: true,
        ten_vi_tri: true,
        loai_vi_tri: true,
        dang_su_dung: true,
      },
    });
    if (!isAvailableWorkLocation(v.workLocationId!, locations))
      throw Error("Chọn phòng, khu vực hoặc chỗ ngồi còn sử dụng trong công ty.");
  }
  if (previous && previous.department_id !== v.departmentId) {
    const graph = await loadManagerGraph(tx, session.companyId);
    assertNoNewManagerCycles(graph, {
      ...graph,
      people: graph.people.map((p) => (p.id === previous.id ? { ...p, department_id: v.departmentId } : p)),
    });
  }
  const data = {
    // Biểu mẫu cũ hoặc công cụ chỉ sửa trường khác không được xóa giới tính đã có.
    ...(v.gender !== undefined ? { gioi_tinh: v.gender } : {}),
    ...(v.workLocationId !== undefined ? { vi_tri_lam_viec_id: v.workLocationId } : {}),
    ho_ten: v.fullName,
    chuc_vu: v.position || null,
    ghi_chu: v.notes || null,
    department_id: v.departmentId,
    so_dien_thoai: v.phone || null,
    thu_dien_tu: v.email || null,
    ngay_sinh: v.dateOfBirth ? new Date(v.dateOfBirth) : null,
    ngay_vao_lam: v.joinDate ? new Date(v.joinDate) : null,
    tinh_trang_lam_viec: v.employmentStatus,
  };
  const person = id
    ? await tx.nhan_su.update({ where: { id: id }, data })
    : await tx.nhan_su.create({
        data: { ...data, company_id: session.companyId },
      });
  if (secret) {
    const generatedUsername = await allocateUsername(tx, person.ho_ten, person.id);
    const account = await tx.tai_khoan.create({
      data: {
        company_id: session.companyId,
        employee_id: person.id,
        ten_dang_nhap: v.accountUsername || generatedUsername,
        bat_buoc_doi_mat_khau: true,
        ten_hien_thi: person.ho_ten,
        mat_khau_bam: secret.hash,
        danh_sach_vai_tro: {
          create: roleIds.map((roleId, i) => ({
            role_id: roleId,
            la_vai_tro_chinh: i === 0,
          })),
        },
      },
    });
    credentials = {
      username: account.ten_dang_nhap,
      password: secret.password,
    };
    await tx.nhat_ky_hoat_dong.create({
      data: {
        company_id: session.companyId,
        account_id: session.userId,
        ten_dang_nhap: session.username,
        ho_ten: session.fullName,
        hanh_dong: "CREATE",
        phan_he: "AUTH",
        doi_tuong_id: String(account.id),
        ten_doi_tuong: account.ten_dang_nhap,
        mo_ta: "Cấp tài khoản từ hồ sơ nhân sự.",
        du_lieu_moi: { employeeId: person.id, roleIds },
      },
    });
  }
  if (v.employmentStatus === "LEFT") {
    const accounts = await tx.tai_khoan.findMany({
      where: {
        company_id: session.companyId,
        employee_id: person.id,
        cho_phep_dang_nhap: true,
      },
      select: { id: true, ten_dang_nhap: true },
    });
    if (accounts.length) {
      const ids = accounts.map((a) => a.id);
      const adminWhere = administratorWhere(session.companyId);
      // The person is already LEFT here; only inspect permission links for affected admins.
      const closingAdmin = await tx.tai_khoan.count({
        where: { id: { in: ids }, AND: adminWhere.AND },
      });
      if (
        closingAdmin &&
        !(await tx.tai_khoan.count({
          where: { ...adminWhere, id: { notIn: ids } },
        }))
      )
        throw Error(
          "Phải giữ ít nhất một tài khoản quản trị hoạt động. Hãy bàn giao quyền quản trị trước khi ghi nhận nghỉ việc.",
        );
      await tx.tai_khoan.updateMany({
        where: {
          id: { in: ids },
          company_id: session.companyId,
        },
        data: {
          cho_phep_dang_nhap: false,
          phien_ban_dang_nhap: { increment: 1 },
        },
      });
      await tx.nhat_ky_hoat_dong.createMany({
        data: accounts.map((a) => ({
          company_id: session.companyId,
          account_id: session.userId,
          ten_dang_nhap: session.username,
          ho_ten: session.fullName,
          hanh_dong: "UPDATE",
          phan_he: "AUTH",
          doi_tuong_id: String(a.id),
          ten_doi_tuong: a.ten_dang_nhap,
          mo_ta: `Tự khóa tài khoản khi nhân sự ${person.ma_nhan_su} nghỉ việc; thu hồi phiên đăng nhập.`,
          du_lieu_cu: { cho_phep_dang_nhap: true },
          du_lieu_moi: {
            cho_phep_dang_nhap: false,
            employeeId: person.id,
          },
        })),
      });
    }
  }
  await tx.nhat_ky_hoat_dong.create({
    data: {
      account_id: session.userId,
      ten_dang_nhap: session.username,
      ho_ten: session.fullName,
      company_id: session.companyId,
      hanh_dong: id ? "UPDATE" : "CREATE",
      phan_he: "HR",
      doi_tuong_id: String(person.id),
      ten_doi_tuong: person.ho_ten,
      mo_ta: `${id ? "Cập nhật" : "Tạo"} hồ sơ nhân sự${v.employmentStatus === "LEFT" ? "; tự khóa tài khoản liên kết" : ""}.`,
      du_lieu_cu: previous ? JSON.parse(JSON.stringify(previous)) : undefined,
      du_lieu_moi: JSON.parse(JSON.stringify(person)),
    },
  });
  return { id: person.id, credentials };
}

export async function writeHrWorkLocation(
  tx: Tx,
  session: SessionUser,
  v: { employeeId: number; locationId: number | null; version: string; confirmMove?: boolean },
) {
  const person = await tx.nhan_su.findFirst({
    where: { id: v.employeeId, company_id: session.companyId },
    select: { id: true, ho_ten: true, vi_tri_lam_viec_id: true, tinh_trang_lam_viec: true, updated_at: true },
  });
  if (!person) throw new WorkLocationError("Không tìm thấy nhân sự.", "INVALID");
  assertWorkLocationChange({
    currentId: person.vi_tri_lam_viec_id,
    targetId: v.locationId,
    currentVersion: person.updated_at.toISOString(),
    expectedVersion: v.version,
    status: person.tinh_trang_lam_viec,
    confirmMove: v.confirmMove,
  });
  if (person.vi_tri_lam_viec_id === v.locationId) return;
  const locations = await tx.vi_tri.findMany({
    where: { company_id: session.companyId },
    select: { id: true, parent_id: true, ten_vi_tri: true, loai_vi_tri: true, dang_su_dung: true },
  });
  if (v.locationId !== null && !isAvailableWorkLocation(v.locationId, locations))
    throw new WorkLocationError("Chọn phòng, khu vực hoặc chỗ ngồi còn sử dụng trong công ty.", "INVALID");
  const from =
    person.vi_tri_lam_viec_id === null
      ? "Chưa xác định vị trí"
      : locationPath(person.vi_tri_lam_viec_id, locations);
  const to = v.locationId === null ? "Chưa xác định vị trí" : locationPath(v.locationId, locations);
  await tx.nhan_su.update({ where: { id: person.id }, data: { vi_tri_lam_viec_id: v.locationId } });
  await tx.nhat_ky_hoat_dong.create({
    data: {
      company_id: session.companyId,
      account_id: session.userId,
      ten_dang_nhap: session.username,
      ho_ten: session.fullName,
      phan_he: "HR",
      hanh_dong: "UPDATE",
      doi_tuong_id: String(person.id),
      ten_doi_tuong: person.ho_ten,
      mo_ta: `Đổi vị trí làm việc: ${from} → ${to}.`,
      du_lieu_cu: { vi_tri_lam_viec_id: person.vi_tri_lam_viec_id, vi_tri: from },
      du_lieu_moi: { vi_tri_lam_viec_id: v.locationId, vi_tri: to },
    },
  });
}

export async function writeHrDepartment(
  tx: Tx,
  session: SessionUser,
  values: CreateDepartmentInput | UpdateDepartmentInput,
) {
  const id = "id" in values ? values.id : undefined;
  const previous = id ? await tx.phong_ban.findFirst({ where: { id: id, company_id: session.companyId } }) : null;
  if (id && !previous) throw Error("Phòng ban không tồn tại.");
  const parentId = values.parentId ?? null;
  if (parentId !== null) {
    const departments = await tx.phong_ban.findMany({
      where: { company_id: session.companyId },
      select: { id: true, parent_id: true },
    });
    const parents = new Map(departments.map((d) => [d.id, d.parent_id]));
    if (!parents.has(parentId)) throw Error("Phòng ban cấp trên không hợp lệ.");
    const visited = new Set<number>();
    let current: number | null = parentId;
    while (current !== null) {
      if (current === id || visited.has(current))
        throw Error("Không thể chọn chính phòng ban hoặc đơn vị con làm cấp trên.");
      if (!parents.has(current)) throw Error("Cây phòng ban cấp trên không hợp lệ.");
      visited.add(current);
      current = parents.get(current) ?? null;
    }
  }
  const headId =
    values.headEmployeeId === undefined ? (previous?.nguoi_phu_trach_id ?? null) : values.headEmployeeId;
  if (headId !== null) {
    const head = await tx.nhan_su.findFirst({ where: { id: headId, company_id: session.companyId } });
    if (!head || (head.tinh_trang_lam_viec !== "ACTIVE" && headId !== previous?.nguoi_phu_trach_id))
      throw Error("Chọn người phụ trách đang làm việc trong cùng công ty.");
  }
  if (previous && (previous.nguoi_phu_trach_id !== headId || previous.parent_id !== parentId)) {
    const graph = await loadManagerGraph(tx, session.companyId);
    assertNoNewManagerCycles(graph, {
      ...graph,
      departments: graph.departments.map((d) =>
        d.id === previous.id ? { ...d, nguoi_phu_trach_id: headId, parent_id: parentId } : d,
      ),
    });
  }
  const data = {
    nguoi_phu_trach_id: headId,
    ten_phong_ban: values.name,
    ma_phong_ban: values.code,
    mo_ta: values.description || null,
    parent_id: parentId,
  };
  const department = id
    ? await tx.phong_ban.update({ where: { id: id, company_id: session.companyId }, data })
    : await tx.phong_ban.create({ data: { ...data, company_id: session.companyId } });
  const snapshot = (d: typeof department) => ({
    id: d.id,
    name: d.ten_phong_ban,
    code: d.ma_phong_ban,
    description: d.mo_ta,
    parentId: d.parent_id,
    headEmployeeId: d.nguoi_phu_trach_id,
  });
  await tx.nhat_ky_hoat_dong.create({
    data: {
      company_id: session.companyId,
      account_id: session.userId,
      ten_dang_nhap: session.username,
      ho_ten: session.fullName,
      hanh_dong: id ? "UPDATE" : "CREATE",
      phan_he: "DEPARTMENT",
      doi_tuong_id: String(department.id),
      ten_doi_tuong: department.ten_phong_ban,
      mo_ta: `${id ? "Cập nhật" : "Tạo"} phòng ban "${department.ten_phong_ban}" (${department.ma_phong_ban})`,
      du_lieu_cu: previous ? snapshot(previous) : undefined,
      du_lieu_moi: snapshot(department),
    },
  });
  return department.id;
}

export async function checkHrDepartmentDeletion(tx: Tx, session: SessionUser, id: number) {
  const department = await tx.phong_ban.findFirst({
    where: { id: id, company_id: session.companyId },
    include: { _count: { select: { danh_sach_nhan_su: true, phong_ban_con: true } } },
  });
  if (!department) throw Error("Phòng ban không tồn tại.");
  if (
    (await tx.mat_hang_vat_tu.count({ where: { company_id: session.companyId, phong_quan_ly_id: id } })) ||
    (await tx.giao_dich_vat_tu.count({ where: { company_id: session.companyId, phong_ban_nhan_id: id } }))
  )
    throw Error("Phòng ban có mặt hàng hoặc lịch sử nhận vật tư; cần giữ liên kết, không thể xóa.");
  if (await tx.tai_san.count({ where: { company_id: session.companyId, phong_quan_ly_id: id } }))
    throw Error("Phòng ban còn quản lý tài sản. Hãy đổi đơn vị quản lý trong hồ sơ tài sản trước.");
  if (department._count.phong_ban_con || department._count.danh_sach_nhan_su)
    throw Error("Không thể xóa phòng ban đang có đơn vị con hoặc nhân sự. Hãy chuyển các dữ liệu này trước.");
  return department;
}

export async function deleteHrDepartment(tx: Tx, session: SessionUser, id: number) {
  // Block new FK references until the emptiness check and deletion commit.
  await tx.$queryRaw`SELECT id FROM chung.phong_ban WHERE id = ${id} AND company_id = ${session.companyId} FOR UPDATE`;
  const department = await checkHrDepartmentDeletion(tx, session, id);
  await tx.phong_ban.delete({ where: { id: id, company_id: session.companyId } });
  await tx.nhat_ky_hoat_dong.create({
    data: {
      company_id: session.companyId,
      account_id: session.userId,
      ten_dang_nhap: session.username,
      ho_ten: session.fullName,
      hanh_dong: "DELETE",
      phan_he: "DEPARTMENT",
      doi_tuong_id: String(id),
      ten_doi_tuong: department.ten_phong_ban,
      mo_ta: `Xóa phòng ban "${department.ten_phong_ban}" (${department.ma_phong_ban})`,
      du_lieu_cu: {
        id,
        code: department.ma_phong_ban,
        name: department.ten_phong_ban,
        description: department.mo_ta,
        parentId: department.parent_id,
      },
    },
  });
}

export async function writeHrDirectManager(
  tx: Tx,
  s: SessionUser,
  v: { id: number; managerId: number | null; version: string },
) {
  const person = await tx.nhan_su.findFirst({
    where: { id: v.id, company_id: s.companyId },
  });
  if (!person || person.updated_at.toISOString() !== v.version)
    throw Error("Hồ sơ đã thay đổi. Mở lại phần quản lý trực tiếp.");
  if (person.quan_ly_truc_tiep_id === v.managerId) return;
  const graph = await loadManagerGraph(tx, s.companyId);
  if (v.managerId !== null) {
    const target = graph.people.find((x) => x.id === v.managerId);
    if (!target || target.tinh_trang_lam_viec !== "ACTIVE")
      throw Error("Chọn quản lý đang làm việc trong công ty.");
  }
  assertNoNewManagerCycles(graph, {
    ...graph,
    people: graph.people.map((p) => (p.id === person.id ? { ...p, quan_ly_truc_tiep_id: v.managerId } : p)),
  });
  await tx.nhan_su.update({
    where: { id: person.id },
    data: { quan_ly_truc_tiep_id: v.managerId },
  });
  await tx.nhat_ky_hoat_dong.create({
    data: {
      company_id: s.companyId,
      account_id: s.userId,
      ten_dang_nhap: s.username,
      ho_ten: s.fullName,
      phan_he: "HR",
      hanh_dong: "UPDATE",
      doi_tuong_id: String(person.id),
      ten_doi_tuong: person.ho_ten,
      mo_ta: v.managerId === null ? "Dùng quản lý theo cơ cấu phòng ban" : "Chỉ định quản lý trực tiếp riêng",
      du_lieu_cu: { quan_ly_truc_tiep_id: person.quan_ly_truc_tiep_id },
      du_lieu_moi: { quan_ly_truc_tiep_id: v.managerId },
    },
  });
}
