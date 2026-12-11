"use server";

import { z } from "zod";
import { Prisma } from "@prisma/client";
import { isDeepStrictEqual } from "node:util";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getSession, type SessionUser } from "@/lib/auth";
import type { AiJob } from "@/lib/validations/ai-governance";
import { ChatMetadataSchema, type ChatTrace } from "@/lib/ai-chat";
import { assertChatSources } from "@/lib/ai-chat-server";
import { CreateEmployeeSchema, UpdateEmployeeSchema } from "@/lib/validations/user";
import { CreateDepartmentSchema, UpdateDepartmentSchema } from "@/lib/validations/department";
import { assertAssignableRoles, currentActor } from "@/lib/rbac-server";
import { locationPath } from "@/lib/location-tree";
import { isAvailableWorkLocation, WorkLocationError } from "@/lib/work-location";
import { employeeGenderLabel } from "@/lib/employee-gender";
import {
  checkHrDepartmentDeletion,
  deleteHrDepartment,
  employeeInitialSecret,
  lockHr,
  writeHrDepartment,
  writeHrDirectManager,
  writeHrEmployee,
  writeHrWorkLocation,
} from "@/lib/hr-mutations";
import {
  AiHrDepartmentPatch,
  AiHrEmployeePatch,
  AiHrEmployeeAccountPatch,
  AiHrManagerChange,
  AiHrLocationChange,
  AiHrDeleteDepartment,
  AiHrProposalSchema,
  canUseHrWriteTool,
  type AiHrProposal,
  type AiHrResult,
} from "@/lib/ai-hr-write";

type Tx = Prisma.TransactionClient;
type Review = Pick<AiHrProposal, "title" | "label" | "changes" | "warning">;
type EmployeePatch = z.infer<typeof AiHrEmployeePatch>;
type DepartmentPatch = z.infer<typeof AiHrDepartmentPatch>;
const statuses = { ACTIVE: "Đang làm việc", LEFT: "Đã nghỉ việc", UNKNOWN: "Chưa xác nhận" };
const names = {
  employee: "prepare_hr_employee",
  account: "prepare_hr_employee_account",
  department: "prepare_hr_department",
  deleteDepartment: "prepare_hr_department_delete",
  manager: "prepare_hr_direct_manager",
  location: "prepare_hr_work_location",
} as const;
function explain(error: unknown) {
  if (error instanceof z.ZodError)
    return error.issues.map((i) => [i.path.join("."), i.message].filter(Boolean).join(" — ")).join(". ");
  if (error instanceof WorkLocationError || (error instanceof Error && error.constructor === Error))
    return error.message;
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") return "Tên đăng nhập hoặc mã hồ sơ đã được sử dụng.";
    if (error.code === "P2003") return "Hồ sơ còn dữ liệu liên kết. Hãy kiểm tra liên kết trước khi thực hiện.";
  }
  return "Không thể xử lý thay đổi nhân sự. Hãy tải lại hồ sơ và kiểm tra quyền.";
}
function checkVersion(id: number | undefined, version: string | undefined, row: { updated_at: Date } | null) {
  if (id && (!row || row.updated_at.toISOString() !== version))
    throw Error("Hồ sơ đã thay đổi hoặc không thuộc công ty. Hãy đọc lại hồ sơ và lập đề xuất mới.");
}
function add(review: Review, label: string, before?: string | null, after?: string | null) {
  if ((before || null) !== (after || null))
    review.changes.push({ label, before: before || null, after: after || null });
}
function ensureChanges(review: Review) {
  if (!review.changes.length) throw Error("Dữ liệu hiện tại đã khớp yêu cầu. Không có thay đổi cần lưu.");
}
async function departmentName(tx: Tx, company_id: number, id?: number | null) {
  if (!id) return null;
  const row = await tx.phong_ban.findFirst({
    where: { id, company_id },
    select: { ten_phong_ban: true, ma_phong_ban: true },
  });
  if (!row) throw Error("Phòng ban không thuộc danh mục công ty.");
  return `${row.ten_phong_ban} (${row.ma_phong_ban})`;
}
async function employeeLabel(tx: Tx, company_id: number, id?: number | null, active = false) {
  if (!id) return null;
  const row = await tx.nhan_su.findFirst({
    where: { id, company_id, ...(active && { tinh_trang_lam_viec: "ACTIVE" }) },
    select: { ho_ten: true, ma_nhan_su: true },
  });
  if (!row) throw Error("Không tìm thấy nhân sự phù hợp trong công ty.");
  return `${row.ho_ten} (${row.ma_nhan_su})`;
}
async function locationNames(tx: Tx, company_id: number, before?: number | null, after?: number | null) {
  const rows = await tx.vi_tri.findMany({
    where: { company_id },
    select: { id: true, parent_id: true, ten_vi_tri: true, loai_vi_tri: true, dang_su_dung: true },
  });
  if (after && after !== before && !isAvailableWorkLocation(after, rows))
    throw Error("Chọn phòng, khu vực hoặc chỗ ngồi đang được sử dụng trong công ty.");
  return [before ? locationPath(before, rows) : null, after ? locationPath(after, rows) : null] as const;
}
async function employeeForm(tx: Tx, session: SessionUser, v: EmployeePatch) {
  const row = v.id
    ? await tx.nhan_su.findFirst({
        where: { id: v.id, company_id: session.companyId },
        select: {
          ho_ten: true,
          gioi_tinh: true,
          ma_nhan_su: true,
          updated_at: true,
          chuc_vu: true,
          tinh_trang_lam_viec: true,
          department_id: true,
          vi_tri_lam_viec_id: true,
          thu_dien_tu: true,
          so_dien_thoai: true,
          ghi_chu: true,
          ngay_sinh: true,
          ngay_vao_lam: true,
        },
      })
    : null;
  checkVersion(v.id, v.version, row);
  const before = {
    fullName: row?.ho_ten,
    gender: row?.gioi_tinh,
    departmentId: row?.department_id,
    employmentStatus: row?.tinh_trang_lam_viec,
    position: row?.chuc_vu,
    phone: row?.so_dien_thoai,
    email: row?.thu_dien_tu,
    notes: row?.ghi_chu,
    dateOfBirth: row?.ngay_sinh?.toISOString().slice(0, 10),
    joinDate: row?.ngay_vao_lam?.toISOString().slice(0, 10),
  };
  const { version, ...patch } = v;
  const fields = { ...before, ...patch, locationVersion: version, confirmLocationMove: true };
  const form = v.id ? UpdateEmployeeSchema.parse(fields) : CreateEmployeeSchema.parse(fields);
  return { row, before, form };
}
async function departmentForm(tx: Tx, session: SessionUser, v: DepartmentPatch) {
  const row = v.id
    ? await tx.phong_ban.findFirst({
        where: { id: v.id, company_id: session.companyId },
        select: {
          ma_phong_ban: true,
          ten_phong_ban: true,
          mo_ta: true,
          parent_id: true,
          nguoi_phu_trach_id: true,
          updated_at: true,
        },
      })
    : null;
  checkVersion(v.id, v.version, row);
  const fields = {
    ...(v.id && { id: v.id }),
    name: v.name ?? row?.ten_phong_ban,
    code: v.code ?? row?.ma_phong_ban,
    description: v.description !== undefined ? v.description : row?.mo_ta,
    parentId: v.parentId !== undefined ? v.parentId : row?.parent_id,
    headEmployeeId: v.headEmployeeId !== undefined ? v.headEmployeeId : row?.nguoi_phu_trach_id,
  };
  const form = v.id ? UpdateDepartmentSchema.parse(fields) : CreateDepartmentSchema.parse(fields);
  return { row, form };
}

async function previewEmployee(
  tx: Tx,
  session: SessionUser,
  input: unknown,
  withAccount: boolean,
): Promise<AiHrProposal> {
  const values = withAccount ? AiHrEmployeeAccountPatch.parse(input) : AiHrEmployeePatch.parse(input);
  const { row, before, form } = await employeeForm(tx, session, values);
  const review: Review = {
    title: row ? `${row.ho_ten} (${row.ma_nhan_su})` : form.fullName,
    label: row ? "Cập nhật hồ sơ nhân sự" : "Tạo hồ sơ nhân sự",
    changes: [],
  };
  const profileFields = {
    fullName: "Họ tên",
    position: "Chức vụ",
    phone: "Số điện thoại",
    email: "Email",
    notes: "Ghi chú",
    dateOfBirth: "Ngày sinh",
    joinDate: "Ngày vào làm",
  };
  for (const key of Object.keys(profileFields) as (keyof typeof profileFields)[]) {
    if (values[key] !== undefined) add(review, profileFields[key], before[key], values[key]);
  }
  if (values.gender !== undefined)
    add(
      review,
      "Giới tính",
      before.gender ? employeeGenderLabel(before.gender) : null,
      values.gender ? employeeGenderLabel(values.gender) : null,
    );
  if (values.departmentId !== undefined && values.departmentId !== before.departmentId)
    add(
      review,
      "Phòng công tác",
      await departmentName(tx, session.companyId, before.departmentId),
      await departmentName(tx, session.companyId, values.departmentId),
    );
  if (values.employmentStatus)
    add(
      review,
      "Tình trạng làm việc",
      before.employmentStatus && statuses[before.employmentStatus],
      statuses[values.employmentStatus],
    );
  if (values.employmentStatus === "LEFT" && before.employmentStatus !== "LEFT")
    review.warning =
      "Khi ghi nhận nghỉ việc, ERP khóa các tài khoản đăng nhập đang mở và thu hồi phiên của nhân sự.";
  if (values.workLocationId !== undefined && values.workLocationId !== (row?.vi_tri_lam_viec_id ?? null)) {
    if (values.workLocationId && form.employmentStatus !== "ACTIVE")
      throw Error("Chỉ gán vị trí mới cho nhân sự đang làm việc.");
    add(
      review,
      "Vị trí làm việc",
      ...(await locationNames(tx, session.companyId, row?.vi_tri_lam_viec_id, values.workLocationId)),
    );
  }
  if (withAccount) {
    const account = AiHrEmployeeAccountPatch.parse(values);
    if (form.employmentStatus === "LEFT") throw Error("Không cấp tài khoản đăng nhập cho nhân sự đã nghỉ việc.");
    const roleIds = [...new Set(account.accountRoleIds ?? [])];
    if (!roleIds.length) {
      const fallback = await tx.vai_tro.findUnique({
        where: { company_id_ma_vai_tro: { company_id: session.companyId, ma_vai_tro: "DEFAULT" } },
        select: { id: true },
      });
      if (fallback) roleIds.push(fallback.id);
    }
    await assertAssignableRoles(tx, session, roleIds);
    const roles = roleIds.length
      ? await tx.vai_tro.findMany({
          where: { id: { in: roleIds }, company_id: session.companyId },
          select: { id: true, ma_vai_tro: true, ten_vai_tro: true },
        })
      : [];
    const roleText =
      roleIds
        .map((id) => {
          const r = roles.find((x) => x.id === id)!;
          return `${r.ten_vai_tro} (${r.ma_vai_tro})`;
        })
        .join(", ") || "Nhân viên cơ bản (DEFAULT)";
    const linked = values.id
      ? await tx.tai_khoan.count({ where: { company_id: session.companyId, employee_id: values.id } })
      : 0;
    add(review, "Số tài khoản liên kết", String(linked), String(linked + 1));
    if (linked)
      review.warning = `Hồ sơ đang có ${linked} tài khoản đăng nhập. Xác nhận sẽ cấp thêm một tài khoản mới cho nhân sự này.`;
    add(review, "Tên đăng nhập mới", null, account.accountUsername || "ERP tự cấp theo họ tên");
    add(review, "Vai trò tài khoản mới", null, roleText);
    review.label = row ? "Lưu và cấp tài khoản" : "Tạo hồ sơ và cấp tài khoản";
    return { kind: "account", values: account, ...review };
  }
  ensureChanges(review);
  return { kind: "employee", values, ...review };
}
async function buildProposal(tx: Tx, session: SessionUser, name: string, input: unknown): Promise<AiHrProposal> {
  if (name === names.employee || name === names.account)
    return previewEmployee(tx, session, input, name === names.account);
  if (name === names.department) {
    const v = AiHrDepartmentPatch.parse(input);
    const { row, form } = await departmentForm(tx, session, v);
    const review: Review = {
      title: row ? `${row.ten_phong_ban} (${row.ma_phong_ban})` : form.name,
      label: row ? "Cập nhật phòng ban" : "Tạo phòng ban",
      changes: [],
    };
    if (v.name !== undefined) add(review, "Tên phòng ban", row?.ten_phong_ban, v.name);
    if (v.code !== undefined) add(review, "Mã phòng ban", row?.ma_phong_ban, v.code);
    if (v.description !== undefined) add(review, "Mô tả", row?.mo_ta, v.description);
    if (v.parentId !== undefined && v.parentId !== (row?.parent_id ?? null))
      add(
        review,
        "Phòng cấp trên",
        await departmentName(tx, session.companyId, row?.parent_id),
        await departmentName(tx, session.companyId, v.parentId),
      );
    if (v.headEmployeeId !== undefined && v.headEmployeeId !== (row?.nguoi_phu_trach_id ?? null))
      add(
        review,
        "Người phụ trách",
        await employeeLabel(tx, session.companyId, row?.nguoi_phu_trach_id),
        await employeeLabel(tx, session.companyId, v.headEmployeeId, true),
      );
    ensureChanges(review);
    return { kind: "department", values: v, ...review };
  }
  if (name === names.deleteDepartment) {
    const v = AiHrDeleteDepartment.parse(input);
    const row = await checkHrDepartmentDeletion(tx, session, v.id);
    checkVersion(v.id, v.version, row);
    return {
      kind: "deleteDepartment",
      values: v,
      title: `${row.ten_phong_ban} (${row.ma_phong_ban})`,
      label: "Xóa phòng ban",
      changes: [{ label: "Phòng ban", before: row.ten_phong_ban, after: null }],
      warning: "Phòng ban này sẽ bị xóa khỏi cơ cấu tổ chức.",
    };
  }
  if (name !== names.location && name !== names.manager) throw Error("Công cụ nhân sự không hợp lệ.");
  const v = name === names.location ? AiHrLocationChange.parse(input) : AiHrManagerChange.parse(input);
  const row = await tx.nhan_su.findFirst({
    where: { id: v.id, company_id: session.companyId },
    select: {
      ho_ten: true,
      ma_nhan_su: true,
      updated_at: true,
      quan_ly_truc_tiep_id: true,
      vi_tri_lam_viec_id: true,
      tinh_trang_lam_viec: true,
    },
  });
  checkVersion(v.id, v.version, row);
  if (!row) throw Error("Không tìm thấy hồ sơ nhân sự.");
  const review: Review = { title: `${row.ho_ten} (${row.ma_nhan_su})`, label: "", changes: [] };
  if ("managerId" in v) {
    if (v.managerId === v.id) throw Error("Không thể chỉ định chính nhân sự làm quản lý trực tiếp.");
    review.label = v.managerId ? "Chỉ định quản lý trực tiếp" : "Dùng quản lý theo cơ cấu";
    const before = await employeeLabel(tx, session.companyId, row.quan_ly_truc_tiep_id);
    const after = await employeeLabel(tx, session.companyId, v.managerId, true);
    add(review, "Quản lý trực tiếp", before || "Theo cơ cấu phòng ban", after || "Theo cơ cấu phòng ban");
    ensureChanges(review);
    return { kind: "manager", values: v, ...review };
  }
  if (v.locationId && row.tinh_trang_lam_viec !== "ACTIVE")
    throw Error("Chỉ gán vị trí mới cho nhân sự đang làm việc.");
  review.label = v.locationId ? "Cập nhật vị trí làm việc" : "Bỏ gán vị trí làm việc";
  add(
    review,
    "Vị trí làm việc",
    ...(await locationNames(tx, session.companyId, row.vi_tri_lam_viec_id, v.locationId)),
  );
  ensureChanges(review);
  return { kind: "location", values: v, ...review };
}

async function proposalReferences(
  tx: Tx,
  session: SessionUser,
  proposal: AiHrProposal,
): Promise<ChatTrace["references"]> {
  const { values } = proposal;
  const refs = {
    people: new Set<number>(),
    departments: new Set<number>(),
    locations: new Set<number>(),
    roles: new Set<number>(),
  };
  if (proposal.kind === "department" || proposal.kind === "deleteDepartment") {
    if (values.id) refs.departments.add(values.id);
    if (proposal.kind === "department") {
      const old = values.id
        ? await tx.phong_ban.findFirst({
            where: { id: values.id, company_id: session.companyId },
            select: { parent_id: true, nguoi_phu_trach_id: true },
          })
        : null;
      if (proposal.values.parentId !== undefined && old?.parent_id) refs.departments.add(old.parent_id);
      if (proposal.values.headEmployeeId !== undefined && old?.nguoi_phu_trach_id)
        refs.people.add(old.nguoi_phu_trach_id);
    }
  } else if (values.id) {
    refs.people.add(values.id);
    const old = await tx.nhan_su.findFirst({
      where: { id: values.id, company_id: session.companyId },
      select: { quan_ly_truc_tiep_id: true, department_id: true, vi_tri_lam_viec_id: true },
    });
    if ("departmentId" in values && old?.department_id) refs.departments.add(old.department_id);
    if (("workLocationId" in values || "locationId" in values) && old?.vi_tri_lam_viec_id)
      refs.locations.add(old.vi_tri_lam_viec_id);
    if ("managerId" in values && old?.quan_ly_truc_tiep_id) refs.people.add(old.quan_ly_truc_tiep_id);
  }
  if ("managerId" in values && values.managerId) refs.people.add(values.managerId);
  if ("headEmployeeId" in values && values.headEmployeeId) refs.people.add(values.headEmployeeId);
  if ("parentId" in values && values.parentId) refs.departments.add(values.parentId);
  if ("departmentId" in values && values.departmentId) refs.departments.add(values.departmentId);
  if ("workLocationId" in values && values.workLocationId) refs.locations.add(values.workLocationId);
  if ("locationId" in values && values.locationId) refs.locations.add(values.locationId);
  if (proposal.kind === "account")
    for (const roleId of proposal.values.accountRoleIds ?? []) refs.roles.add(roleId);
  return (["people", "departments", "locations", "roles"] as const)
    .filter((kind) => refs[kind].size)
    .map((kind) => ({ kind, ids: [...refs[kind]] }));
}

export async function executeAiHrWriteTool(
  name: string,
  input: unknown,
  job: AiJob = "GENERAL",
): Promise<{ trace: ChatTrace; output: unknown; proposal?: AiHrProposal }> {
  const session = await getSession();
  const trace: ChatTrace = { tool: name, filters: {}, references: [] };
  if (!session || !canUseHrWriteTool(session, job, name))
    return { trace, output: { error: "Bạn chưa có quyền thực hiện thao tác nhân sự này." } };
  try {
    const proposal = await db.$transaction(async (tx) => {
      await currentActor(tx, session, "HR");
      const prepared = AiHrProposalSchema.parse(await buildProposal(tx, session, name, input));
      trace.references = await proposalReferences(tx, session, prepared);
      return prepared;
    });
    return { trace, output: { prepared: true, saved: false }, proposal };
  } catch (error) {
    return { trace, output: { error: explain(error) } };
  }
}

async function applyProposal(tx: Tx, session: SessionUser, proposal: AiHrProposal) {
  switch (proposal.kind) {
    case "employee":
    case "account": {
      const { form } = await employeeForm(tx, session, proposal.values);
      const secret = proposal.kind === "account" ? await employeeInitialSecret() : undefined;
      const saved = await writeHrEmployee(tx, session, form, secret);
      const message =
        proposal.kind === "account"
          ? "Đã lưu hồ sơ và cấp tài khoản đăng nhập."
          : form.employmentStatus === "LEFT"
            ? "Đã lưu hồ sơ nghỉ việc và khóa các tài khoản liên kết."
            : "Đã lưu hồ sơ nhân sự.";
      return { ...saved, message };
    }
    case "department": {
      const { form } = await departmentForm(tx, session, proposal.values);
      return { id: await writeHrDepartment(tx, session, form), message: "Đã lưu phòng ban." };
    }
    case "deleteDepartment":
      await deleteHrDepartment(tx, session, proposal.values.id);
      return { id: proposal.values.id, message: "Đã xóa phòng ban." };
    case "manager":
      await writeHrDirectManager(tx, session, proposal.values);
      return { id: proposal.values.id, message: "Đã cập nhật quản lý trực tiếp." };
    case "location":
      await writeHrWorkLocation(tx, session, {
        employeeId: proposal.values.id,
        locationId: proposal.values.locationId,
        version: proposal.values.version,
        confirmMove: true,
      });
      return {
        id: proposal.values.id,
        message: proposal.values.locationId ? "Đã cập nhật vị trí làm việc." : "Đã bỏ gán vị trí làm việc.",
      };
  }
}

export async function confirmAiHrProposal(
  input: unknown,
): Promise<
  | ({ success: true; credentials?: { username: string; password: string } } & AiHrResult)
  | { success: false; message: string }
> {
  const p = z
    .object({ conversationId: z.number().int().positive().max(2147483647), requestId: z.string().uuid() })
    .strict()
    .safeParse(input);
  const session = await getSession();
  if (!p.success || !session || session.permissions.HR !== "MANAGE")
    return { success: false, message: "Không có quyền xác nhận đề xuất nhân sự này." };
  try {
    const saved = await db.$transaction(
      async (tx) => {
        const actor = await lockHr(tx, session);
        // Serialize confirmation with archive/restore as well as competing HR edits.
        await tx.$queryRaw`SELECT id FROM ai.hoi_thoai_ai WHERE id=${p.data.conversationId} AND company_id=${session.companyId} AND account_id=${session.userId} FOR UPDATE`;
        const row = await tx.tin_nhan_ai.findFirst({
          where: {
            hoi_thoai_id: p.data.conversationId,
            ma_yeu_cau: p.data.requestId,
            company_id: session.companyId,
            vai_tro: "TRO_LY",
            trang_thai: "HOAN_TAT",
            hoi_thoai: { company_id: session.companyId, account_id: session.userId },
          },
          select: { id: true, du_lieu_kem_theo: true, hoi_thoai: { select: { trang_thai: true } } },
        });
        const metadata = ChatMetadataSchema.safeParse(row?.du_lieu_kem_theo).data;
        const proposal = metadata?.hrProposal;
        if (!row || !metadata || !proposal) throw Error("Không tìm thấy đề xuất nhân sự trong cuộc chat của bạn.");
        const sources = await tx.tin_nhan_ai.findMany({
          where: { hoi_thoai_id: p.data.conversationId, company_id: session.companyId },
          select: { vai_tro: true, trang_thai: true, du_lieu_kem_theo: true },
        });
        const current = { ...session, permissions: actor.permissions };
        if (!canUseHrWriteTool(current, "GENERAL", names[proposal.kind]))
          throw Error("Quyền xác nhận đề xuất nhân sự đã thay đổi.");
        await assertChatSources(tx, current, sources);
        if (metadata.hrResult) return metadata.hrResult;
        if (row.hoi_thoai.trang_thai !== "DANG_MO") throw Error("Khôi phục cuộc chat để xác nhận đề xuất.");
        const reviewed = AiHrProposalSchema.parse(
          await buildProposal(tx, current, names[proposal.kind], proposal.values),
        );
        if (!isDeepStrictEqual(reviewed, proposal))
          throw Error("Thông tin dùng trong đề xuất đã thay đổi. Hãy lập đề xuất mới để xem lại.");
        const result = await applyProposal(tx, current, proposal);
        // Only the winning confirmation receives the secret. Replay and history receive the receipt.
        await tx.tin_nhan_ai.update({
          where: { id: row.id },
          data: { du_lieu_kem_theo: { ...metadata, hrResult: { id: result.id, message: result.message } } },
        });
        return result;
      },
      { timeout: 20000 },
    );
    for (const path of [
      "/hr",
      "/employees",
      "/profile",
      "/departments",
      "/accounts",
      "/locations",
      "/office-3d",
      "/office-3d/hcns",
      "/",
    ])
      revalidatePath(path);
    revalidatePath("/tasks", "layout");
    return { success: true, ...saved };
  } catch (error) {
    return { success: false, message: explain(error) };
  }
}
