"use server";
import { ISO_WORKFLOW_MONTH } from "@/lib/workflow-period";
import { analyzeParallelGroups } from "@/lib/workflow-parallel";
import { currentAccountActor } from "@/lib/rbac-server";
import { workflowActions } from "@/lib/role-catalog";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import {
  completesParallelJoin, diagramChoices, diagramForLegacyTemplate, diagramPublicationIssues,
  diagramStepNodes, legacyStepNodeId, nextAssignmentTargets, readWorkflowDiagram, type DiagramNode, type WorkflowDiagram,
} from "@/lib/workflow-diagram";
import { isWorkflowQrSignatureEvent, requiresWorkflowQrSignature } from "@/lib/workflow-qr-signature";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getWorkflowOutputTemplate, hasWorkflowOutput } from "@/lib/workflow-document-storage";
import { getOrCreateWorkflowOutput, workflowRecordUrl } from "@/lib/workflow-output";
import { db } from "@/lib/db";
import { ChatMetadataSchema } from "@/lib/ai-chat";
import { assertChatSources } from "@/lib/ai-chat-server";
import { getSession, type SessionUser } from "@/lib/auth";
import {
  workflowActor,
  lockWorkflowChanges as lock,
  workflowRecordScope,
  canDesignWorkflowTemplates,
  workflowAccountWhere,
  assigneeIssue,
  canWorkflow,
} from "@/lib/workflow-access";
import {
  WorkflowDiagramTemplateSchema,
  WorkflowTemplateSchema,
  WorkflowTemplateCommandSchema,
  WorkflowDraftSchema,
  WorkflowCommandSchema,
  WorkflowFormAnswersSchema,
  type WorkflowCommandInput,
} from "@/lib/validations/workflow";

type Tx = Prisma.TransactionClient;
function failure(e: unknown) {
  if (e instanceof z.ZodError) return invalid(e);
  if (e instanceof Error && e.name.startsWith("PrismaClient"))
    return {
      success: false as const,
      message:
        "Không thể lưu. Dữ liệu đã thay đổi hoặc có liên kết không hợp lệ. Hãy tải lại.",
    };
  return {
    success: false as const,
    message: e instanceof Error ? e.message : "Không thể xử lý yêu cầu.",
  };
}
function invalid(e: z.ZodError) {
  const fieldErrors: Record<string, string[] | undefined> = e.flatten().fieldErrors;
  for (const issue of e.issues) {
    if (issue.path[0] === "formAnswers" && issue.path.length === 2)
      fieldErrors[issue.path.join(".")] = [issue.message];
  }
  return {
    success: false as const,
    message: e.issues.find(issue => issue.path[0] === "formAnswers" || issue.path[0] === "nextAssignments")?.message ?? "Kiểm tra các trường được đánh dấu.",
    fieldErrors,
  };
}
function checkedFormAnswers(node: DiagramNode | undefined, input: unknown, requireComplete: boolean) {
  const fields = node?.formFields ?? [];
  const answers = WorkflowFormAnswersSchema.parse(input ?? {});
  const issues: z.ZodIssue[] = [];
  if (Object.keys(answers).some(key => !fields.some(field => field.key === key))) {
    issues.push({ code: "custom", path: ["formAnswers"], message: "Biểu mẫu có trường ngoài cấu hình của bước." });
  }
  for (const field of fields) {
    const value = Object.hasOwn(answers, field.key) ? answers[field.key] : "";
    if (requireComplete && field.required && !value)
      issues.push({ code: "custom", path: ["formAnswers", field.key], message: `Vui lòng nhập “${field.label}”.` });
    if (field.type === "month" && value && !ISO_WORKFLOW_MONTH.test(value))
      issues.push({ code: "custom", path: ["formAnswers", field.key], message: `Chọn tháng và năm hợp lệ cho “${field.label}”.` });
    if (field.type === "text" && /[\r\n]/.test(value))
      issues.push({ code: "custom", path: ["formAnswers", field.key], message: `Nhập “${field.label}” trên một dòng.` });
  }
  if (issues.length) throw new z.ZodError(issues);
  return answers;
}
async function requireTemplateDesigner(tx: Tx, session: SessionUser) {
  const actor = await currentAccountActor(tx, session);
  if (!canDesignWorkflowTemplates(actor.permissions, workflowActions(actor.grants)))
    throw Error("Chỉ quản trị hệ thống có quyền quản lý quy trình mới được quản lý mẫu.");
}

function version(date: Date, expected?: string) {
  if (date.toISOString() !== expected)
    throw Error("Dữ liệu đã thay đổi. Tải lại trước khi thao tác.");
}
type WorkflowNotice =
  | { action: "MANAGE" }
  | { action: "VIEW" | "APPROVE" | "EXECUTE"; employeeIds: number[] };
const noticeKinds = {
  APPROVE: "BUOC_QUY_TRINH",
  EXECUTE: "BUOC_QUY_TRINH",
  MANAGE: "QUY_TRINH_TAM_DUNG",
  VIEW: "KET_QUA_QUY_TRINH",
} as const;

function stepNotice(employeeId: number, kind: "APPROVAL" | "TASK"): WorkflowNotice {
  return { action: kind === "APPROVAL" ? "APPROVE" : "EXECUTE", employeeIds: [employeeId] };
}

async function history(
  tx: Tx,
  s: SessionUser,
  id: number,
  action: string,
  stepId?: number,
  reason?: string,
  detail?: Prisma.InputJsonValue,
  notice?: WorkflowNotice,
) {
  const now = new Date();
  const event = await tx.lich_su_quy_trinh.create({
    select: { id: true },
    data: {
      created_at: now,
      updated_at: now,
      company_id: s.companyId,
      ho_so_quy_trinh_id: id,
      buoc_xu_ly_quy_trinh_id: stepId,
      tai_khoan_thao_tac_id: s.userId,
      nhan_su_thao_tac_id: s.employeeId,
      ten_nguoi_thao_tac_luc_do: s.fullName,
      hanh_dong: action,
      y_kien: reason,
      chi_tiet: detail,
    },
  });
  if (!notice) return;
  // Coordinators can resolve blocked steps even without a linked employee.
  const audience: Prisma.tai_khoanWhereInput = notice.action === "MANAGE"
    ? { OR: [{ employee_id: null }, { nhan_su: { tinh_trang_lam_viec: { not: "LEFT" } } }] }
    : {
        employee_id: { in: notice.employeeIds },
        nhan_su: { tinh_trang_lam_viec: notice.action === "VIEW" ? { not: "LEFT" } : "ACTIVE" },
      };
  const recipients = await tx.tai_khoan.findMany({
    where: { ...workflowAccountWhere(s.companyId, notice.action), ...audience },
    select: { id: true },
  });
  if (recipients.length) {
    await tx.thong_bao_cong_viec.createMany({
      data: recipients.map(account => ({
        company_id: s.companyId,
        ho_so_quy_trinh_id: id,
        lich_su_quy_trinh_id: event.id,
        tai_khoan_nhan_id: account.id,
        loai: noticeKinds[notice.action],
      })),
      skipDuplicates: true,
    });
  }
}
async function auditTemplate(
  tx: Tx,
  s: SessionUser,
  id: number,
  action: string,
  description?: string,
) {
  await tx.nhat_ky_hoat_dong.create({
    data: {
      company_id: s.companyId,
      account_id: s.userId,
      ten_dang_nhap: s.username,
      ho_ten: s.fullName,
      phan_he: "WORKFLOW",
      hanh_dong: action,
      doi_tuong_id: String(id),
      mo_ta: description ?? `${action} mẫu quy trình ${id}`,
    },
  });
}
function refresh() {
  revalidatePath("/workflows", "layout");
  revalidatePath("/");
}
const templateInclude = {
  phong_chu_quan: { select: { ten_phong_ban: true } },
  danh_sach_buoc: {
    orderBy: { thu_tu: "asc" as const },
    include: { nguoi_chi_dinh: { select: { ho_ten: true } } },
  },
};
function templateDto(
  t: Prisma.mau_quy_trinhGetPayload<{ include: typeof templateInclude }>,
) {
  return {
    id: t.id,
    code: t.ma,
    name: t.ten,
    description: t.mo_ta ?? "",
    ownerDepartmentId: t.phong_chu_quan_id,
    ownerDepartmentName: t.phong_chu_quan?.ten_phong_ban ?? null,
    revision: t.phien_ban,
    status: t.trang_thai,
    version: t.updated_at.toISOString(),
    diagram: readWorkflowDiagram(t.so_do),
    steps: t.danh_sach_buoc.map((b) => ({
      id: b.id,
      name: b.ten,
      instructions: b.huong_dan ?? "",
      kind: b.loai_buoc,
      assignment: b.cach_chon_nguoi,
      employeeId: b.nguoi_chi_dinh_id,
      employeeName: b.nguoi_chi_dinh?.ho_ten ?? "",
    })),
  };
}
export async function getWorkflowWorkspace() {
  const s = await getSession();
  if (!s || !canWorkflow(s.workflowActions))
    return {
      success: false as const,
      message:
        "Chưa có quyền quy trình. Người quản lý phân quyền cần cấp quyền tại Vai trò và phân quyền.",
    };
  const canDesign = canDesignWorkflowTemplates(s.permissions, s.workflowActions);
  const [templates, records, people, departments, outputLibrary] = await Promise.all([
    db.mau_quy_trinh.findMany({
      where: {
        company_id: s.companyId,
        ...(!canDesign ? { trang_thai: "PUBLISHED" as const } : {}),
      },
      include: {
        ...templateInclude,
        _count: canDesign && { select: { danh_sach_ho_so: true, danh_sach_muc_ke_hoach: true } },
      },
      orderBy: [{ ma: "asc" }, { phien_ban: "desc" }],
    }),
    db.ho_so_quy_trinh.findMany({
      where: workflowRecordScope(s),
      select: {
        id: true, ma: true, tieu_de: true, trang_thai: true, nguoi_gui_id: true,
        nguoi_gui: { select: { ho_ten: true } },
        danh_sach_buoc: {
          where: { trang_thai: { in: ["PENDING", "BLOCKED"] } },
          select: { trang_thai: true, nguoi_duoc_giao_id: true, buoc_mau: { select: { ten: true } } },
        },
      },
      orderBy: { updated_at: "desc" },
      take: 200,
    }),
    canWorkflow(s.workflowActions, "MANAGE")
      ? db.nhan_su.findMany({
          where: {
            company_id: s.companyId,
            tinh_trang_lam_viec: "ACTIVE",
          },
          select: { id: true, ho_ten: true, ma_nhan_su: true },
          orderBy: { ho_ten: "asc" },
        })
      : Promise.resolve([]),
    canDesign ? db.phong_ban.findMany({
      where: { company_id: s.companyId },
      select: { id: true, ten_phong_ban: true, ma_phong_ban: true },
      orderBy: [{ ten_phong_ban: "asc" }, { id: "asc" }],
    }) : [],
    getWorkflowOutputTemplate(s.companyId)
      .then(template => ({ outputTemplate: template && { fileName: template.fileName }, outputLibraryUnavailable: false }))
      .catch(() => ({ outputTemplate: null, outputLibraryUnavailable: true })),
  ]);
  return {
    success: true as const,
    ...outputLibrary,
    actions: s.workflowActions ?? [],
    employeeId: s.employeeId ?? null,
    canCreate: canWorkflow(s.workflowActions, "CREATE") && Boolean(s.isActiveEmployee && s.departmentId),
    canDesign,
    templates: templates.map(t => ({
      ...templateDto(t),
      canDelete: canDesign && t._count.danh_sach_ho_so === 0 && t._count.danh_sach_muc_ke_hoach === 0,
    })),
    departments: departments.map(d => ({ id: d.id, name: d.ten_phong_ban, code: d.ma_phong_ban })),
    people: people.map((p) => ({
      id: p.id,
      name: `${p.ho_ten} · ${p.ma_nhan_su}`,
    })),
    records: records.map((r) => ({
      id: r.id,
      code: r.ma,
      title: r.tieu_de,
      status: r.trang_thai,
      requesterId: r.nguoi_gui_id,
      requester: r.nguoi_gui.ho_ten,
      step: r.danh_sach_buoc.map(b => b.buoc_mau.ten).join(" · "),
      assigneeIds: r.danh_sach_buoc.map(b => b.nguoi_duoc_giao_id),
      blocked: r.danh_sach_buoc.some(b => b.trang_thai === "BLOCKED"),
    })),
  };
}
async function writeTemplate(tx: Tx, s: SessionUser, v: z.infer<typeof WorkflowDiagramTemplateSchema> | z.infer<typeof WorkflowTemplateSchema>) {
  await requireTemplateDesigner(tx, s);
  const old = v.id
    ? await tx.mau_quy_trinh.findFirst({
        where: { id: v.id, company_id: s.companyId },
      })
    : null;
  if (v.id && !old) throw Error("Không tìm thấy mẫu.");
  if (old) {
    version(old.updated_at, v.version);
    if (old.trang_thai !== "DRAFT")
      throw Error("Chỉ sửa mẫu nháp. Hãy tạo phiên bản mới.");
    if (old.ma !== v.code) throw Error("Mã mẫu không đổi.");
    if (old.so_do !== null && !("diagram" in v))
      throw Error("Tải lại trình thiết kế để lưu đầy đủ sơ đồ hiện có.");
  } else if (
    await tx.mau_quy_trinh.count({
      where: { company_id: s.companyId, ma: v.code },
    })
  )
    throw Error("Mã mẫu đã tồn tại. Dùng Tạo phiên bản mới.");
  if (v.ownerDepartmentId != null && !await tx.phong_ban.count({
    where: { id: v.ownerDepartmentId, company_id: s.companyId },
  })) throw Error("Chọn phòng chủ quản thuộc công ty.");
  // Mẫu tuần tự cũ không lưu ID khối. Chỉ chuyển sang sơ đồ khi cần giao người theo khối.
  const diagram = "diagram" in v ? v.diagram : v.steps.some(step => step.assignment === "PREVIOUS_ACTOR")
    ? diagramForLegacyTemplate(v.steps) : null;
  const legacySteps = !diagram && "steps" in v ? v.steps : [];
  for (const step of legacySteps)
    if (step.assignment === "SPECIFIC_EMPLOYEE") {
      if (
        !(await tx.nhan_su.count({
          where: {
            id: step.employeeId!,
            company_id: s.companyId,
            tinh_trang_lam_viec: "ACTIVE",
          },
        }))
      )
        throw Error("Người chỉ định phải đang làm việc và cùng công ty.");
    }
  const t = old
    ? await tx.mau_quy_trinh.update({
        where: { id: old.id },
        data: {
          ten: v.name, mo_ta: v.description,
          ...(v.ownerDepartmentId !== undefined && { phong_chu_quan_id: v.ownerDepartmentId }),
          ...(diagram && { so_do: diagram }),
        },
      })
    : await tx.mau_quy_trinh.create({
        data: {
          ma: v.code,
          ten: v.name,
          mo_ta: v.description,
          phong_chu_quan_id: v.ownerDepartmentId ?? null,
          ...(diagram && { so_do: diagram }),
          company_id: s.companyId,
          tai_khoan_tao_id: s.userId,
        },
      });
  await tx.buoc_mau_quy_trinh.deleteMany({
    where: { mau_quy_trinh_id: t.id, company_id: s.companyId },
  });
  if (legacySteps.length) await tx.buoc_mau_quy_trinh.createMany({
    data: legacySteps.map((b, i) => ({
      company_id: s.companyId,
      mau_quy_trinh_id: t.id,
      thu_tu: i + 1,
      ten: b.name,
      huong_dan: b.instructions,
      loai_buoc: b.kind,
      cach_chon_nguoi: b.assignment,
      nguoi_chi_dinh_id:
        b.assignment === "SPECIFIC_EMPLOYEE" ? b.employeeId : null,
    })),
  });
  await auditTemplate(tx, s, t.id, old ? "UPDATE" : "CREATE");
  return t.id;
}

export async function saveWorkflowTemplate(input: unknown) {
  const s = await getSession();
  if (!s) return failure(Error("Vui lòng đăng nhập."));
  const p = z.union([WorkflowDiagramTemplateSchema, WorkflowTemplateSchema]).safeParse(input);
  if (!p.success) return invalid(p.error);
  const v = p.data;
  try {
    const id = await db.$transaction(async tx => {
      await lock(tx, s);
      return writeTemplate(tx, s, v);
    }, { timeout: 15000 });
    refresh();
    return { success: true as const, message: "Đã lưu mẫu nháp.", id };
  } catch (e) {
    return failure(e);
  }
}
async function applyTemplateCommand(tx: Tx, s: SessionUser, v: z.infer<typeof WorkflowTemplateCommandSchema>, expectedPublishedRevision?: number | null) {
  await requireTemplateDesigner(tx, s);
  const t = await tx.mau_quy_trinh.findFirst({
    where: { id: v.id, company_id: s.companyId },
    include: templateInclude,
  });
  if (!t) throw Error("Không tìm thấy mẫu.");
  version(t.updated_at, v.version);
  if (v.command === "DELETE") {
    // Kiểm tra lại cả hai liên kết tại thời điểm xóa, kể cả hồ sơ nháp và đã hủy.
    const deleted = await tx.mau_quy_trinh.deleteMany({
      where: {
        id: t.id, company_id: s.companyId, updated_at: t.updated_at,
        danh_sach_ho_so: { none: {} },
        danh_sach_muc_ke_hoach: { none: {} },
      },
    });
    if (!deleted.count)
      throw Error("Không thể xóa. Phiên bản đã thay đổi hoặc đang được hồ sơ hay hạng mục kế hoạch năm tham chiếu. Hãy tải lại danh sách.");
    await auditTemplate(tx, s, t.id, "DELETE", `Xóa vĩnh viễn mẫu quy trình ${t.ma} · v${t.phien_ban} (${t.trang_thai})`);
    return t.id;
  }
  if (v.command === "PUBLISH" && expectedPublishedRevision !== undefined) {
    const active = await tx.mau_quy_trinh.findFirst({
      where: { company_id: s.companyId, ma: t.ma, trang_thai: "PUBLISHED" }, select: { phien_ban: true },
    });
    if ((active?.phien_ban ?? null) !== expectedPublishedRevision)
      throw Error("Phiên bản đang phát hành đã thay đổi. Hãy yêu cầu AI chuẩn bị lại để kiểm tra phiên bản sẽ được thay thế.");
  }
  if (v.command === "COPY") {
    const last = await tx.mau_quy_trinh.findFirst({
      where: { ma: t.ma, company_id: s.companyId },
      orderBy: { phien_ban: "desc" },
    });
    const copy = await tx.mau_quy_trinh.create({
      data: {
        ma: t.ma,
        ten: t.ten,
        mo_ta: t.mo_ta,
        phong_chu_quan_id: t.phong_chu_quan_id,
        so_do: readWorkflowDiagram(t.so_do) ?? Prisma.DbNull,
        phien_ban: last!.phien_ban + 1,
        company_id: s.companyId,
        tai_khoan_tao_id: s.userId,
      },
    });
    await tx.buoc_mau_quy_trinh.createMany({
      data: t.danh_sach_buoc.map((b) => ({
        mau_quy_trinh_id: copy.id,
        company_id: s.companyId,
        thu_tu: b.thu_tu,
        ten: b.ten,
        huong_dan: b.huong_dan,
        loai_buoc: b.loai_buoc,
        cach_chon_nguoi: b.cach_chon_nguoi,
        nguoi_chi_dinh_id: b.nguoi_chi_dinh_id,
      })),
    });
    await auditTemplate(tx, s, copy.id, "COPY");
    return copy.id;
  }
  if (v.command === "PUBLISH") {
    if (t.trang_thai !== "DRAFT") throw Error("Chỉ phát hành mẫu nháp.");
    const diagram = readWorkflowDiagram(t.so_do);
    let steps = t.danh_sach_buoc.map(b => ({
      ten: b.ten, huong_dan: b.huong_dan, loai_buoc: b.loai_buoc,
      cach_chon_nguoi: b.cach_chon_nguoi, nguoi_chi_dinh_id: b.nguoi_chi_dinh_id,
    }));
    if (diagram) {
      const [issue] = diagramPublicationIssues(diagram);
      if (issue) throw Error(issue);
      steps = diagramStepNodes(diagram).map(node => ({
        ten: node.name, huong_dan: node.instructions, loai_buoc: node.kind,
        cach_chon_nguoi: node.assignment, nguoi_chi_dinh_id: node.assignment === "SPECIFIC_EMPLOYEE" ? node.employeeId : null,
      }));
    }
    if (!steps.length) throw Error("Mẫu cần có bước xử lý.");
    for (const b of steps)
      if (b.cach_chon_nguoi === "SPECIFIC_EMPLOYEE") {
        const issue = await assigneeIssue(
          tx,
          s.companyId,
          b.nguoi_chi_dinh_id,
          b.loai_buoc,
        );
        if (issue) throw Error(`${b.ten}: ${issue}`);
      }
    if (diagram) {
      // A copied revision can still carry the preceding draft's materialized steps.
      await tx.buoc_mau_quy_trinh.deleteMany({ where: { company_id: s.companyId, mau_quy_trinh_id: t.id } });
      await tx.buoc_mau_quy_trinh.createMany({ data: steps.map((step, index) => ({
        ...step, company_id: s.companyId, mau_quy_trinh_id: t.id, thu_tu: index + 1,
      })) });
    }
    await tx.mau_quy_trinh.updateMany({
      where: {
        ma: t.ma,
        company_id: s.companyId,
        trang_thai: "PUBLISHED",
      },
      data: { trang_thai: "RETIRED" },
    });
    await tx.mau_quy_trinh.update({
      where: { id: t.id },
      data: { trang_thai: "PUBLISHED", thoi_diem_phat_hanh: new Date() },
    });
  } else {
    if (t.trang_thai !== "PUBLISHED")
      throw Error("Chỉ ngừng mẫu đang phát hành.");
    await tx.mau_quy_trinh.update({
      where: { id: t.id },
      data: { trang_thai: "RETIRED" },
    });
  }
  await auditTemplate(tx, s, t.id, v.command);
  return t.id;
}

export async function changeWorkflowTemplate(input: unknown) {
  const s = await getSession();
  if (!s) return failure(Error("Vui lòng đăng nhập."));
  const p = WorkflowTemplateCommandSchema.safeParse(input);
  if (!p.success) return invalid(p.error);
  const v = p.data;
  try {
    const id = await db.$transaction(async tx => {
      await lock(tx, s);
      return applyTemplateCommand(tx, s, v);
    }, { timeout: 15000 });
    refresh();
    return {
      success: true as const,
      message: v.command === "DELETE" ? "Đã xóa phiên bản mẫu quy trình." : "Đã cập nhật mẫu quy trình.",
      id,
    };
  } catch (e) {
    return failure(e);
  }
}
async function writeRecordDraft(tx: Tx, s: SessionUser, v: z.infer<typeof WorkflowDraftSchema>) {
  const actor = await workflowActor(tx, s, "CREATE");
  const person = actor.account.nhan_su;
  if (
    person?.tinh_trang_lam_viec !== "ACTIVE" ||
    !person.department_id
  )
    throw Error(
      "Cần hồ sơ nhân sự đang làm việc và có phòng ban để tạo yêu cầu.",
    );
  const template = await tx.mau_quy_trinh.findFirst({
    where: { id: v.templateId, company_id: s.companyId, trang_thai: "PUBLISHED" },
    select: { so_do: true },
  });
  if (!template) throw Error("Chọn mẫu đang phát hành.");
  const start = readWorkflowDiagram(template.so_do)?.nodes.find(node => node.kind === "START");
  if (!start?.formFields?.length && !v.content)
    throw new z.ZodError([{ code: "custom", path: ["content"], message: "Nhập nội dung yêu cầu." }]);
  const old = v.id
    ? await tx.ho_so_quy_trinh.findFirst({
        where: {
          id: v.id,
          company_id: s.companyId,
          nguoi_gui_id: person.id,
          trang_thai: "DRAFT",
        },
      })
    : null;
  if (v.id && !old) throw Error("Chỉ sửa hồ sơ nháp của mình.");
  if (old) version(old.updated_at, v.version);
  if (
    v.previousId &&
    (old ||
      !(await tx.ho_so_quy_trinh.count({
        where: {
          id: v.previousId,
          company_id: s.companyId,
          nguoi_gui_id: person.id,
          trang_thai: "REJECTED",
        },
      })))
  )
    throw Error("Chỉ lập lại hồ sơ bị từ chối của mình.");
  const startAnswers = checkedFormAnswers(start,
    v.formAnswers ?? (old?.mau_quy_trinh_id === v.templateId ? old.du_lieu_khoi_tao : null), false);
  const data = {
    tieu_de: v.title,
    noi_dung: v.content,
    du_lieu_khoi_tao: start?.formFields?.length ? startAnswers : Prisma.DbNull,
    mau_quy_trinh_id: v.templateId,
    phong_nguoi_gui_id: person.department_id,
  };
  const r = old
    ? await tx.ho_so_quy_trinh.update({
        where: { id: old.id },
        data: { ...data, updated_at: new Date(Math.max(Date.now(), old.updated_at.getTime() + 1)) },
      })
    : await tx.ho_so_quy_trinh.create({
        data: {
          ...data,
          company_id: s.companyId,
          nguoi_gui_id: person.id,
          tai_khoan_tao_id: s.userId,
          ho_so_truoc_id: v.previousId,
        },
      });
  await history(
    tx,
    { ...s, employeeId: person.id },
    r.id,
    old ? "DRAFT_UPDATED" : "DRAFT_CREATED",
  );
  return r.id;
}

export async function saveWorkflowDraft(input: unknown) {
  const s = await getSession();
  if (!s) return failure(Error("Vui lòng đăng nhập."));
  const p = WorkflowDraftSchema.safeParse(input);
  if (!p.success) return invalid(p.error);
  const v = p.data;
  try {
    const id = await db.$transaction(async tx => {
      await lock(tx, s);
      return writeRecordDraft(tx, s, v);
    });
    refresh();
    return { success: true as const, message: "Đã lưu hồ sơ nháp.", id };
  } catch (e) {
    return failure(e);
  }
}
const recordInclude = {
  mau: { include: templateInclude },
  danh_sach_tep: { orderBy: { id: "asc" as const }, select: { ma_yeu_cau: true, ten_tep_goc: true } },
  nguoi_gui: { select: { ho_ten: true } },
  phong_nguoi_gui: { select: { ten_phong_ban: true } },
  danh_sach_buoc: {
    include: { buoc_mau: true, nguoi_duoc_giao: { select: { ho_ten: true } } },
    orderBy: { buoc_mau: { thu_tu: "asc" as const } },
  },
  danh_sach_lich_su: {
    orderBy: [{ created_at: "asc" as const }, { id: "asc" as const }],
  },
};
async function assignmentPeople(companyId: number, kind: "TASK" | "APPROVAL") {
  const people = await db.nhan_su.findMany({
    where: {
      company_id: companyId, tinh_trang_lam_viec: "ACTIVE",
      danh_sach_tai_khoan: { some: workflowAccountWhere(companyId, kind === "TASK" ? "EXECUTE" : "APPROVE") },
    },
    select: {
      id: true, ho_ten: true, ma_nhan_su: true, department_id: true,
      phong_ban: { select: { ten_phong_ban: true } },
    },
    orderBy: [{ ho_ten: "asc" }, { id: "asc" }],
  });
  return people.map(p => ({
    id: p.id, name: `${p.ho_ten} · ${p.ma_nhan_su}`,
    departmentId: p.department_id, departmentName: p.phong_ban?.ten_phong_ban ?? null,
  }));
}

export async function getWorkflowDetail(input: unknown) {
  const s = await getSession();
  if (!s || !canWorkflow(s.workflowActions))
    return failure(Error("Không có quyền xem quy trình."));
  const p = z.number().int().positive().safeParse(input);
  if (!p.success) return failure(Error("Hồ sơ không hợp lệ."));
  const r = await db.ho_so_quy_trinh.findFirst({
    where: { ...workflowRecordScope(s), id: p.data },
    include: recordInclude,
  });
  if (!r)
    return failure(Error("Không tìm thấy hồ sơ hoặc không có quyền xem."));
  const template = templateDto(r.mau);
  // A storage outage must leave the decision and retry action accessible.
  const hasStoredOutput = r.trang_thai === "COMPLETED" && await hasWorkflowOutput(s.companyId, r.id).catch(() => true);
  const nodes = template.diagram ? diagramStepNodes(template.diagram) : [];
  const issues = new Map(await Promise.all(r.danh_sach_buoc.map(async b => [b.id,
    ["PENDING", "BLOCKED"].includes(b.trang_thai)
      ? b.ly_do_tam_dung ?? await assigneeIssue(db, s.companyId, b.nguoi_duoc_giao_id, b.buoc_mau.loai_buoc)
      : null] as const)));
  const rounds = await db.luot_song_song.findMany({
    where: { ho_so_quy_trinh_id: r.id, company_id: s.companyId },
    include: { danh_sach_nhanh: { orderBy: { id: "asc" } } }, orderBy: { id: "asc" },
  });
  const parallelRounds = rounds.map(round => ({
    id: round.id, splitId: round.nut_tach_id, joinId: round.nut_hop_id, closed: Boolean(round.ket_thuc_luc),
    branches: round.danh_sach_nhanh.map(branch => ({ id: branch.id, name: branch.ten, arrived: Boolean(branch.da_den_luc) })),
  }));
  // Chỉ người được phép chuyển bước mới thấy danh sách ứng viên cho những đích họ có thể mở.
  const targets = new Map<string, ReturnType<typeof nextAssignmentTargets>[number]>();
  const graph = template.diagram;
  if (graph && s.employeeId && s.isActiveEmployee && nodes.some(n => n.assignment === "PREVIOUS_ACTOR")) {
    const collect = (sourceId: string, branchId?: number | null) => {
      for (const edge of diagramChoices(graph, sourceId)) {
        for (const target of nextAssignmentTargets(graph, edge.id, completesParallelJoin(parallelRounds, branchId)))
          targets.set(target.id, target);
      }
    };
    if (r.trang_thai === "DRAFT" && template.status === "PUBLISHED" && s.departmentId &&
        r.nguoi_gui_id === s.employeeId && canWorkflow(s.workflowActions, "CREATE")) {
      const start = graph.nodes.find(n => n.kind === "START");
      if (start) collect(start.id);
    }
    if (r.trang_thai === "IN_PROGRESS") for (const b of r.danh_sach_buoc) {
      const source = nodes[b.buoc_mau.thu_tu - 1];
      if (source && b.trang_thai === "PENDING" && !issues.get(b.id) && b.nguoi_duoc_giao_id === s.employeeId &&
          canWorkflow(s.workflowActions, source.kind === "TASK" ? "EXECUTE" : "APPROVE"))
        collect(source.id, b.nhanh_song_song_id);
    }
  }
  const kinds = new Set([...targets.values()].map(t => t.kind));
  const eligible = new Map(await Promise.all([...kinds].map(async kind =>
    [kind, await assignmentPeople(s.companyId, kind)] as const)));
  return {
    success: true as const,
    record: {
      id: r.id,
      hasStoredOutput,
      attachments: r.danh_sach_tep.map(file => ({ id: file.ma_yeu_cau, name: file.ten_tep_goc })),
      code: r.ma,
      title: r.tieu_de,
      content: r.noi_dung,
      formAnswers: WorkflowFormAnswersSchema.parse(r.du_lieu_khoi_tao ?? {}),
      status: r.trang_thai,
      template,
      requesterId: r.nguoi_gui_id,
      requester: r.nguoi_gui.ho_ten,
      department: r.phong_nguoi_gui.ten_phong_ban,
      previousId: r.ho_so_truoc_id,
      version: r.updated_at.toISOString(),
      issue: null,
      parallelRounds,
      assignmentOptions: [...targets.values()].map(t => ({
        nodeId: t.id, name: t.name, kind: t.kind, people: eligible.get(t.kind) ?? [],
      })),
      steps: r.danh_sach_buoc.map((b) => ({
        id: b.id,
        nodeId: template.diagram ? nodes[b.buoc_mau.thu_tu - 1]?.id ?? null : legacyStepNodeId(b.buoc_mau.thu_tu),
        name: b.buoc_mau.ten,
        instructions: b.buoc_mau.huong_dan,
        version: b.updated_at.toISOString(),
        branchId: b.nhanh_song_song_id,
        issue: issues.get(b.id) ?? null,
        kind: b.buoc_mau.loai_buoc,
        status: b.trang_thai,
        employeeId: b.nguoi_duoc_giao_id,
        employeeName: b.nguoi_duoc_giao?.ho_ten,
        formAnswers: b.trang_thai === "PENDING" && s.isActiveEmployee && b.nguoi_duoc_giao_id === s.employeeId
          && canWorkflow(s.workflowActions, b.buoc_mau.loai_buoc === "APPROVAL" ? "APPROVE" : "EXECUTE")
          ? WorkflowFormAnswersSchema.parse(b.du_lieu_nhap ?? {}) : {},
      })),
      history: r.danh_sach_lich_su.map((h) => {
        const signed = isWorkflowQrSignatureEvent(h.hanh_dong, h.chi_tiet);
        return {
          id: h.id,
          stepId: h.buoc_xu_ly_quy_trinh_id,
          action: h.hanh_dong,
          actor: h.ten_nguoi_thao_tac_luc_do,
          actorEmployeeId: signed ? h.nhan_su_thao_tac_id : null,
          actorAccountId: signed ? h.tai_khoan_thao_tac_id : null,
          reason: h.y_kien,
          time: h.created_at.toISOString(),
          details: h.chi_tiet,
        };
      }),
    },
    actions: s.workflowActions ?? [],
    employeeId: s.employeeId ?? null,
    isActiveEmployee: Boolean(s.isActiveEmployee),
  };
}
async function resolveEmployee(
  tx: Tx,
  companyId: number,
  departmentId: number,
  requesterId: number,
  b: { cach_chon_nguoi: string; nguoi_chi_dinh_id: number | null },
  node?: DiagramNode,
) {
  const assignment = node?.assignment ?? b.cach_chon_nguoi;
  if (assignment === "REQUESTER") return requesterId;
  if (assignment === "SPECIFIC_EMPLOYEE") return node ? node.employeeId : b.nguoi_chi_dinh_id;
  if (assignment !== "REQUESTER_DEPARTMENT_HEAD") throw Error("Mẫu thiếu trường chọn nhân sự khi chạy.");
  return (
    (
      await tx.phong_ban.findFirst({
        where: { id: departmentId, company_id: companyId },
        select: { nguoi_phu_trach_id: true },
      })
    )?.nguoi_phu_trach_id ?? null
  );
}
type WorkflowRequest = Pick<
  Prisma.ho_so_quy_trinhGetPayload<object>,
  "id" | "phong_nguoi_gui_id" | "nguoi_gui_id" | "mau_quy_trinh_id"
>;
type TemplateStep = Prisma.buoc_mau_quy_trinhGetPayload<object>;

async function finishWorkflow(tx: Tx, s: SessionUser, request: WorkflowRequest, end?: DiagramNode, reason?: string) {
  if (await tx.luot_song_song.count({ where: { ho_so_quy_trinh_id: request.id, ket_thuc_luc: null } }) ||
      await tx.buoc_xu_ly_quy_trinh.count({ where: { ho_so_quy_trinh_id: request.id, trang_thai: { in: ["PENDING", "BLOCKED"] } } }))
    throw Error("Chưa hoàn thành các bước đang xử lý của hồ sơ.");
  const rejected = end?.endStatus === "REJECTED";
  await tx.ho_so_quy_trinh.update({
    where: { id: request.id },
    data: { trang_thai: rejected ? "REJECTED" : "COMPLETED", thoi_diem_ket_thuc: new Date() },
  });
  const result = end && { nodeId: end.id, nodeName: end.name, output: end.output };
  const outcome = { action: "VIEW", employeeIds: [request.nguoi_gui_id] } as const satisfies WorkflowNotice;
  if (rejected) {
    await history(tx, s, request.id, "REJECTED", undefined, reason, result, outcome);
    return;
  }
  await history(tx, s, request.id, "FINISHED", undefined, undefined, result, outcome);
}

type NextAssignment = NonNullable<WorkflowCommandInput["nextAssignments"]>[number];

function assignmentError(message: string): never {
  throw new z.ZodError([{ code: "custom", path: ["nextAssignments"], message }]);
}

async function assignStep(
  tx: Tx, s: SessionUser, request: WorkflowRequest, step: TemplateStep, node?: DiagramNode, branchId: number | null = null,
  selected?: NextAssignment,
) {
  // Mỗi lần quay lại đều lấy lựa chọn mới, không dùng người đã xử lý ở lượt cũ.
  const employeeId = selected?.employeeId ??
    await resolveEmployee(tx, s.companyId, request.phong_nguoi_gui_id, request.nguoi_gui_id, step, node);
  const issue = await assigneeIssue(tx, s.companyId, employeeId, step.loai_buoc, selected?.departmentId);
  if (selected && issue) assignmentError(`${step.ten}: ${issue} Vui lòng chọn lại người nhận.`);
  const previous = await tx.buoc_xu_ly_quy_trinh.findUnique({ where: { ho_so_quy_trinh_id_buoc_mau_quy_trinh_id: { ho_so_quy_trinh_id: request.id, buoc_mau_quy_trinh_id: step.id } } });
  const latestVisit = {
    nhanh_song_song_id: branchId,
    du_lieu_nhap: Prisma.DbNull,
    updated_at: new Date(Math.max(Date.now(), (previous?.updated_at.getTime() ?? 0) + 1)),
    nguoi_duoc_giao_id: employeeId,
    trang_thai: issue ? "BLOCKED" : "PENDING",
    ly_do_tam_dung: issue,
    thoi_diem_bat_dau: new Date(),
    thoi_diem_ket_thuc: null,
  } satisfies Prisma.buoc_xu_ly_quy_trinhUncheckedUpdateInput;
  const active = await tx.buoc_xu_ly_quy_trinh.upsert({
    where: { ho_so_quy_trinh_id_buoc_mau_quy_trinh_id: { ho_so_quy_trinh_id: request.id, buoc_mau_quy_trinh_id: step.id } },
    update: latestVisit,
    create: {
      company_id: s.companyId,
      ho_so_quy_trinh_id: request.id,
      mau_quy_trinh_id: request.mau_quy_trinh_id,
      buoc_mau_quy_trinh_id: step.id,
      ...latestVisit,
    },
  });
  const detail = node ? {
    employeeId, nodeId: node.id, nodeName: node.name, branchId,
    ...(selected && { assignment: node.assignment, departmentId: selected.departmentId }),
  } : { employeeId };
  const notice = employeeId && !issue ? stepNotice(employeeId, step.loai_buoc) : { action: "MANAGE" } as const;
  await history(tx, s, request.id, issue ? "BLOCKED" : "STEP_ASSIGNED", active.id, issue ?? undefined, detail, notice);
}

async function activateNext(tx: Tx, s: SessionUser, request: WorkflowRequest) {
  const next = await tx.buoc_xu_ly_quy_trinh.findFirst({
    where: { ho_so_quy_trinh_id: request.id, company_id: s.companyId, trang_thai: "WAITING" },
    include: { buoc_mau: true },
    orderBy: { buoc_mau: { thu_tu: "asc" } },
  });
  if (next) await assignStep(tx, s, request, next.buoc_mau);
  else await finishWorkflow(tx, s, request);
}

async function followEdge(
  tx: Tx, s: SessionUser, request: WorkflowRequest, graph: WorkflowDiagram, steps: TemplateStep[],
  source: DiagramNode, edgeId: string, assignments: Map<string, NextAssignment>,
  stepId?: number, reason?: string, branchId: number | null = null,
  formInput?: Prisma.JsonValue, qrSignatureConfirmed = false,
) {
  const edge = graph.edges.find(edge => edge.id === edgeId && edge.from === source.id);
  const target = graph.nodes.find(node => node.id === edge?.to);
  if (!edge || !target) throw Error("Đường nối đã chọn không đi ra từ bước hiện tại.");
  const sign = requiresWorkflowQrSignature(source, edge, target);
  if (sign !== qrSignatureConfirmed)
    throw Error(sign ? "Hãy chọn Ký xác nhận để gắn chữ ký QR cá nhân vào bước này." : "Thao tác này không nhận chữ ký QR.");
  if (edge.requiredNoteLabel && !reason?.trim()) {
    throw new z.ZodError([{ code: "custom", path: ["reason"], message: `Vui lòng nhập “${edge.requiredNoteLabel}”.` }]);
  }
  if (target.kind === "END" && target.endStatus === "REJECTED" && !reason)
    throw Error("Nhập lý do từ chối hồ sơ.");
  const requireComplete = !edge.skipRequiredFields && !(target.kind === "END" && target.endStatus === "REJECTED");
  const answers = stepId === undefined ? undefined : checkedFormAnswers(source, formInput, requireComplete);
  await history(tx, s, request.id, "EDGE_FOLLOWED", stepId, reason, {
    nodeId: source.id, nodeName: source.name, edgeId: edge.id, edgeLabel: edge.label, branchId,
    toNodeId: target.id, toNodeName: target.name, output: source.output,
    ...(sign && { qrSignature: true }),
    ...(edge.requiredNoteLabel && { requiredNoteLabel: edge.requiredNoteLabel }),
    ...(source.formFields?.length && answers && { formAnswers: answers }),
  });
  if (target.kind === "PARALLEL_SPLIT") {
    if (branchId !== null) throw Error("Chưa hỗ trợ nhóm song song lồng nhau.");
    const analysis = analyzeParallelGroups(graph);
    const group = analysis.groups.find(g => g.splitId === target.id);
    if (analysis.errors.length || !group) throw Error("Cấu trúc nhóm song song không hợp lệ.");
    const round = await tx.luot_song_song.create({ data: {
      company_id: s.companyId, ho_so_quy_trinh_id: request.id, nut_tach_id: target.id, nut_hop_id: group.joinId,
    } });
    await history(tx, s, request.id, "PARALLEL_STARTED", undefined, undefined, { nodeId: target.id, nodeName: target.name, roundId: round.id });
    for (const branch of group.branches) {
      const first = graph.edges.find(e => e.id === branch.edgeId)!;
      const name = first.label.trim() || graph.nodes.find(n => n.id === first.to)!.name;
      const row = await tx.nhanh_song_song.create({ data: {
        company_id: s.companyId, ho_so_quy_trinh_id: request.id, luot_song_song_id: round.id, canh_id: first.id, ten: name,
      } });
      await followEdge(tx, s, request, graph, steps, target, first.id, assignments, undefined, undefined, row.id);
    }
    return;
  }
  if (target.kind === "PARALLEL_JOIN") {
    if (!branchId) throw Error("Thiếu nhánh tại điểm chờ tất cả.");
    const branch = await tx.nhanh_song_song.findFirst({ where: { id: branchId, ho_so_quy_trinh_id: request.id, company_id: s.companyId }, include: { luot: true } });
    if (!branch || branch.da_den_luc || branch.luot.ket_thuc_luc || branch.luot.nut_hop_id !== target.id)
      throw Error("Nhánh đã hoàn thành hoặc không thuộc điểm hợp này.");
    await tx.nhanh_song_song.update({ where: { id: branch.id }, data: { da_den_luc: new Date() } });
    await history(tx, s, request.id, "PARALLEL_ARRIVED", stepId, undefined, { nodeId: target.id, nodeName: target.name, branchId, roundId: branch.luot_song_song_id });
    const remaining = await tx.nhanh_song_song.count({ where: { luot_song_song_id: branch.luot_song_song_id, da_den_luc: null } });
    if (!remaining) {
      await tx.luot_song_song.update({ where: { id: branch.luot_song_song_id }, data: { ket_thuc_luc: new Date() } });
      await history(tx, s, request.id, "PARALLEL_JOINED", undefined, undefined, { nodeId: target.id, nodeName: target.name, roundId: branch.luot_song_song_id });
      const next = graph.edges.filter(e => e.from === target.id);
      if (next.length !== 1) throw Error("Điểm chờ tất cả cần đúng một đường ra.");
      await followEdge(tx, s, request, graph, steps, target, next[0].id, assignments);
    }
    return;
  }
  if (branchId) {
    const branch = await tx.nhanh_song_song.findUnique({ where: { id: branchId }, include: { luot: true } });
    const group = analyzeParallelGroups(graph).groups.find(g => g.splitId === branch?.luot.nut_tach_id);
    if (!branch || branch.da_den_luc || branch.luot.ket_thuc_luc || !group?.branches.find(b => b.edgeId === branch.canh_id)?.nodeIds.has(target.id))
      throw Error("Đường đi phải ở trong nhánh và tới đúng điểm chờ tất cả.");
  }
  if (target.kind === "END") {
    await finishWorkflow(tx, s, request, target, reason);
    return;
  }
  const position = diagramStepNodes(graph).findIndex(node => node.id === target.id) + 1;
  const step = steps.find(step => step.thu_tu === position && step.loai_buoc === target.kind);
  if (!step) throw Error(`Thiếu bước xử lý cho khối “${target.name}” trên phiên bản mẫu này.`);
  const selected = assignments.get(target.id);
  if (target.assignment === "PREVIOUS_ACTOR") {
    if (!selected) assignmentError(`Chọn người xử lý bước “${target.name}” trước khi chuyển bước.`);
    assignments.delete(target.id);
  } else if (selected) {
    assignmentError(`Bước “${target.name}” đã có quy tắc phân công riêng.`);
  }
  await assignStep(tx, s, request, step, target, branchId, selected);
}

// Mỗi nhánh thực sự được mở lấy đúng một lựa chọn theo ID khối. Nếu còn dư,
// từ chối cả giao dịch để không gán nhầm sang đường khác hoặc lượt chưa đến.
function checkUnusedAssignments(assignments: Map<string, NextAssignment>) {
  if (assignments.size) assignmentError("Phân công không khớp với nhánh đã chọn. Vui lòng kiểm tra lại.");
}

async function applyRecordCommand(tx: Tx, s: SessionUser, v: z.infer<typeof WorkflowCommandSchema>) {
  await tx.$queryRaw`SELECT id FROM quy_trinh.ho_so_quy_trinh WHERE id=${v.id} AND company_id=${s.companyId} FOR UPDATE`;
  const actor = await workflowActor(tx, s, "VIEW");
  const person = actor.account.nhan_su;
  const current = {
    ...s,
    employeeId: person?.id ?? null,
    fullName: person?.ho_ten ?? actor.account.ten_hien_thi,
    workflowActions: actor.actions,
  };
  const r = await tx.ho_so_quy_trinh.findFirst({
    where: { ...workflowRecordScope(current), id: v.id },
    include: {
      mau: { include: { danh_sach_buoc: { orderBy: { thu_tu: "asc" } } } },
      danh_sach_buoc: { include: { buoc_mau: true } },
    },
  });
  if (!r)
    throw Error("Không tìm thấy hồ sơ hoặc không có quyền thao tác.");
  const requestedStep = r.danh_sach_buoc.find(b => b.id === v.stepId);
  const independentStep = requestedStep && (v.command === "SAVE_STEP_DRAFT"
    || (requestedStep.nhanh_song_song_id != null && ["FOLLOW_EDGE", "REASSIGN"].includes(v.command)));
  if (independentStep) version(requestedStep.updated_at, v.stepVersion);
  else version(r.updated_at, v.version);
  const graph = readWorkflowDiagram(r.mau.so_do);
  const assignments = new Map(v.nextAssignments?.map(a => [a.nodeId, a] as const));
  if (!graph) checkUnusedAssignments(assignments);
  const owns = person?.id === r.nguoi_gui_id;
  const requireAction = (action: "CREATE" | "APPROVE" | "EXECUTE") => {
    if (
      person?.tinh_trang_lam_viec !== "ACTIVE" ||
      !canWorkflow(actor.actions, action)
    )
      throw Error("Tài khoản cần đúng quyền và hồ sơ đang làm việc.");
  };
  if (v.command === "SUBMIT") {
    requireAction("CREATE");
    if (!owns || r.trang_thai !== "DRAFT")
      throw Error("Chỉ gửi hồ sơ nháp của mình.");
    if (r.mau.trang_thai !== "PUBLISHED")
      throw Error("Mẫu đã ngừng phát hành. Sửa nháp để chọn mẫu mới.");
    if (!person!.department_id)
      throw Error("Người gửi chưa có phòng ban.");
    const start = graph?.nodes.find(node => node.kind === "START");
    checkedFormAnswers(start, r.du_lieu_khoi_tao, true);
    // Linear templates preflight every assignee. A graph resolves the assignee when a path is entered.
    if (!graph) {
      for (const b of r.mau.danh_sach_buoc) {
        const employeeId = await resolveEmployee(
          tx,
          s.companyId,
          person!.department_id,
          r.nguoi_gui_id,
          b,
        );
        const issue = await assigneeIssue(
          tx,
          s.companyId,
          employeeId,
          b.loai_buoc,
        );
        if (issue) throw Error(`${b.ten}: ${issue}`);
      }
    }
    if (!r.mau.danh_sach_buoc.length) throw Error("Mẫu chưa có bước.");
    const sent = await tx.ho_so_quy_trinh.update({
      where: { id: r.id },
      data: {
        trang_thai: "IN_PROGRESS",
        phong_nguoi_gui_id: person!.department_id,
        thoi_diem_gui: new Date(),
      },
    });
    await history(tx, current, r.id, "SUBMITTED");
    if (graph) {
      const first = graph.edges.find(edge => edge.from === start?.id);
      if (!start || !first) throw Error("Sơ đồ thiếu đường nối từ điểm bắt đầu.");
      await followEdge(tx, current, sent, graph, r.mau.danh_sach_buoc, start, first.id, assignments);
      checkUnusedAssignments(assignments);
    } else {
      await tx.buoc_xu_ly_quy_trinh.createMany({
        data: r.mau.danh_sach_buoc.map((b) => ({
          company_id: s.companyId,
          ho_so_quy_trinh_id: r.id,
          mau_quy_trinh_id: r.mau_quy_trinh_id,
          buoc_mau_quy_trinh_id: b.id,
        })),
      });
      await activateNext(tx, current, sent);
    }
    // A graph can reach an ending directly from its opening route.
    return graph !== null && await tx.ho_so_quy_trinh.count({
      where: { id: r.id, company_id: s.companyId, trang_thai: "COMPLETED" },
    }) === 1;
  }
  if (v.command === "CANCEL") {
    if (r.trang_thai === "DRAFT") {
      requireAction("CREATE");
      if (!owns) throw Error("Chỉ hủy nháp của mình.");
    } else if (
      r.trang_thai !== "IN_PROGRESS" ||
      !canWorkflow(actor.actions, "MANAGE")
    )
      throw Error("Chỉ người điều phối được hủy hồ sơ đang xử lý.");
    await tx.buoc_xu_ly_quy_trinh.updateMany({
      where: {
        ho_so_quy_trinh_id: r.id,
        company_id: s.companyId,
        trang_thai: { in: ["WAITING", "PENDING", "BLOCKED"] },
      },
      data: { trang_thai: "CANCELLED", thoi_diem_ket_thuc: new Date() },
    });
    await tx.ho_so_quy_trinh.update({
      where: { id: r.id },
      data: { trang_thai: "CANCELLED", thoi_diem_ket_thuc: new Date() },
    });
    await tx.luot_song_song.updateMany({ where: { ho_so_quy_trinh_id: r.id, company_id: s.companyId, ket_thuc_luc: null }, data: { ket_thuc_luc: new Date() } });
    await history(
      tx,
      current,
      r.id,
      "CANCELLED",
      undefined,
      v.reason,
      undefined,
      r.trang_thai === "IN_PROGRESS" ? {
        action: "VIEW",
        employeeIds: [r.nguoi_gui_id, ...r.danh_sach_buoc.flatMap(b =>
          b.trang_thai === "PENDING" && b.nguoi_duoc_giao_id ? [b.nguoi_duoc_giao_id] : [],
        )],
      } : undefined,
    );
    return;
  }
  if (r.trang_thai !== "IN_PROGRESS")
    throw Error("Hồ sơ không ở trạng thái đang xử lý.");
  const step = r.danh_sach_buoc.find(
    (b) =>
      b.id === v.stepId &&
      ["PENDING", "BLOCKED"].includes(b.trang_thai),
  );
  if (!step) throw Error("Bước xử lý đã thay đổi hoặc chưa đến lượt.");
  if (v.command === "REASSIGN") {
    if (!canWorkflow(actor.actions, "MANAGE"))
      throw Error("Không có quyền điều phối.");
    const issue = await assigneeIssue(
      tx,
      s.companyId,
      v.employeeId!,
      step.buoc_mau.loai_buoc,
    );
    if (issue) throw Error(issue);
    await tx.buoc_xu_ly_quy_trinh.update({
      where: { id: step.id },
      data: {
        nguoi_duoc_giao_id: v.employeeId,
        trang_thai: "PENDING",
        ly_do_tam_dung: null,
        updated_at: new Date(Math.max(Date.now(), step.updated_at.getTime() + 1)),
        thoi_diem_bat_dau: step.thoi_diem_bat_dau ?? new Date(),
      },
    });
    await history(
      tx,
      current,
      r.id,
      "REASSIGNED",
      step.id,
      v.reason,
      {
        fromEmployeeId: step.nguoi_duoc_giao_id,
        toEmployeeId: v.employeeId!,
      },
      stepNotice(v.employeeId!, step.buoc_mau.loai_buoc),
    );
    await history(
      tx,
      current,
      r.id,
      "STEP_ASSIGNED",
      step.id,
      undefined,
      { employeeId: v.employeeId! },
    );
  } else {
    const approval = step.buoc_mau.loai_buoc === "APPROVAL";
    requireAction(approval ? "APPROVE" : "EXECUTE");
    if (step.trang_thai !== "PENDING" || step.nguoi_duoc_giao_id !== person!.id)
      throw Error("Không đúng người được giao hoặc bước đang tạm dừng.");
    if (Boolean(graph) !== (v.command === "FOLLOW_EDGE" || v.command === "SAVE_STEP_DRAFT"))
      throw Error("Chọn thao tác của bước hiện tại.");
    if (!graph && approval !== (v.command === "APPROVE" || v.command === "REJECT"))
      throw Error("Chọn thao tác của bước hiện tại.");
    const issue = await assigneeIssue(
      tx,
      s.companyId,
      person!.id,
      step.buoc_mau.loai_buoc,
    );
    if (issue) throw Error(issue);
    const source = graph ? diagramStepNodes(graph)[step.buoc_mau.thu_tu - 1] : undefined;
    if (graph && (!source || source.kind !== step.buoc_mau.loai_buoc))
      throw Error("Bước hiện tại không khớp với sơ đồ của phiên bản mẫu.");
    if ((source?.formFields?.length || v.qrSignatureConfirmed) && !independentStep) version(step.updated_at, v.stepVersion);
    const nextVersion = new Date(Math.max(Date.now(), step.updated_at.getTime() + 1));
    if (v.command === "SAVE_STEP_DRAFT") {
      if (!source?.formFields?.length) throw Error("Bước này không có biểu mẫu để lưu.");
      const draftAnswers = checkedFormAnswers(source, v.formAnswers, false);
      await tx.buoc_xu_ly_quy_trinh.update({
        where: { id: step.id }, data: { du_lieu_nhap: draftAnswers, updated_at: nextVersion },
      });
      return;
    }
    const status =
      v.command === "APPROVE"
        ? "APPROVED"
        : v.command === "REJECT"
          ? "REJECTED"
          : "COMPLETED";
    await tx.buoc_xu_ly_quy_trinh.update({
      where: { id: step.id },
      data: { trang_thai: status, thoi_diem_ket_thuc: new Date(), du_lieu_nhap: Prisma.DbNull, updated_at: nextVersion },
    });
    if (graph && source) {
      await followEdge(tx, current, r, graph, r.mau.danh_sach_buoc, source, v.edgeId!, assignments, step.id, v.reason, step.nhanh_song_song_id,
        v.formAnswers ?? step.du_lieu_nhap, v.qrSignatureConfirmed);
      checkUnusedAssignments(assignments);
    } else {
      await history(
        tx,
        current,
        r.id,
        v.command === "COMPLETE" ? "TASK_COMPLETED" : status,
        step.id,
        v.reason,
        undefined,
        v.command === "REJECT" ? { action: "VIEW", employeeIds: [r.nguoi_gui_id] } : undefined,
      );
      if (v.command === "REJECT") {
        await tx.buoc_xu_ly_quy_trinh.updateMany({
          where: {
            ho_so_quy_trinh_id: r.id,
            company_id: s.companyId,
            trang_thai: "WAITING",
          },
          data: { trang_thai: "CANCELLED", thoi_diem_ket_thuc: new Date() },
        });
        await tx.ho_so_quy_trinh.update({
          where: { id: r.id },
          data: { trang_thai: "REJECTED", thoi_diem_ket_thuc: new Date() },
        });
      } else await activateNext(tx, current, r);
    }
  }
  // Version changes on every successful decision or reassignment, including intermediate steps.
  const active = await tx.ho_so_quy_trinh.updateMany({
    where: {
      id: r.id,
      company_id: s.companyId,
      trang_thai: "IN_PROGRESS",
    },
    data: { updated_at: new Date(Math.max(Date.now(), r.updated_at.getTime() + 1)) },
  });
  return active.count === 0 && await tx.ho_so_quy_trinh.count({
    where: { id: r.id, company_id: s.companyId, trang_thai: "COMPLETED" },
  }) === 1;
}

async function workflowCommandMessage(s: SessionUser, id: number, completed: boolean | undefined) {
  let message = "Đã cập nhật hồ sơ.";
  if (completed) {
    try {
      // Only generate from committed decisions; an office file failure cannot undo the approval.
      const result = await getOrCreateWorkflowOutput(s, id, workflowRecordUrl(await headers(), id));
      if (result.status === "ready") message = "Đã hoàn tất hồ sơ và tạo phiếu Word.";
    } catch {
      message = "Hồ sơ đã hoàn tất. Chưa tạo được phiếu Word. Anh/chị có thể thử lại tại mục Kết quả xử lý.";
    }
  }
  return message;
}

export async function actOnWorkflow(input: unknown) {
  const s = await getSession();
  if (!s) return failure(Error("Vui lòng đăng nhập."));
  const p = WorkflowCommandSchema.safeParse(input);
  if (!p.success) return invalid(p.error);
  const v = p.data;
  try {
    const completed = await db.$transaction(async tx => {
      await lock(tx, s);
      return applyRecordCommand(tx, s, v);
    }, { timeout: 20000 });
    const message = v.command === "SAVE_STEP_DRAFT"
      ? "Đã lưu nháp biểu mẫu của bước."
      : await workflowCommandMessage(s, v.id, completed);
    refresh();
    return { success: true as const, message };
  } catch (e) {
    return failure(e);
  }
}

// The client selects a saved proposal. The server loads its original values and commits
// the receipt with the workflow change so a retry in another tab cannot repeat it.
export async function confirmAiWorkflowProposal(input: unknown) {
  const session = await getSession();
  if (!session) return failure(Error("Vui lòng đăng nhập."));
  const parsed = z.object({
    conversationId: z.number().int().positive().max(2147483647), requestId: z.string().uuid(),
  }).strict().safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const result = await db.$transaction(async tx => {
      await lock(tx, session);
      const row = await tx.tin_nhan_ai.findFirst({
        where: {
          hoi_thoai_id: parsed.data.conversationId, ma_yeu_cau: parsed.data.requestId,
          company_id: session.companyId, vai_tro: "TRO_LY", trang_thai: "HOAN_TAT",
          hoi_thoai: { account_id: session.userId, company_id: session.companyId },
        },
        select: { id: true, du_lieu_kem_theo: true, hoi_thoai: { select: { trang_thai: true } } },
      });
      const metadata = ChatMetadataSchema.safeParse(row?.du_lieu_kem_theo).data;
      const proposal = metadata?.workflowProposal;
      if (!row || !metadata || !proposal) throw Error("Không tìm thấy đề xuất quy trình trong cuộc chat của bạn.");
      // A proposal may use data from an earlier turn, even if the final tool only prepared a draft.
      const sources = await tx.tin_nhan_ai.findMany({
        where: { company_id: session.companyId, hoi_thoai_id: parsed.data.conversationId },
        select: { vai_tro: true, trang_thai: true, du_lieu_kem_theo: true },
      });
      const actor = await currentAccountActor(tx, session);
      await assertChatSources(tx, { ...session, permissions: actor.permissions }, sources);
      if (metadata.workflowResult) return { ...metadata.workflowResult, completed: false };
      if (row.hoi_thoai.trang_thai !== "DANG_MO") throw Error("Khôi phục cuộc chat để xác nhận đề xuất này.");

      let id: number, message: string, completed = false;
      switch (proposal.kind) {
        case "template":
          for (const step of diagramStepNodes(proposal.values.diagram)) {
            if (step.assignment !== "SPECIFIC_EMPLOYEE") continue;
            const issue = await assigneeIssue(tx, session.companyId, step.employeeId, step.kind);
            if (issue) throw Error(`${step.name}: ${issue}`);
          }
          id = await writeTemplate(tx, session, proposal.values);
          message = "Đã lưu mẫu quy trình ở trạng thái nháp.";
          break;
        case "publish":
          id = await applyTemplateCommand(tx, session, proposal.values, proposal.replacesRevision);
          message = "Đã phát hành mẫu quy trình.";
          break;
        case "record":
          id = await writeRecordDraft(tx, session, proposal.values);
          message = "Đã lưu hồ sơ nháp.";
          break;
        case "action":
          completed = Boolean(await applyRecordCommand(tx, session, proposal.values));
          id = proposal.values.id;
          message = completed ? "Đã hoàn tất hồ sơ." : `Đã thực hiện thao tác “${proposal.actionLabel}”.`;
          break;
      }
      await tx.tin_nhan_ai.update({
        where: { id: row.id }, data: { du_lieu_kem_theo: { ...metadata, workflowResult: { id, message } } },
      });
      return { id, message, completed };
    }, { timeout: 20000 });
    const message = result.completed ? await workflowCommandMessage(session, result.id, true) : result.message;
    refresh();
    return { success: true as const, id: result.id, message };
  } catch (error) {
    return failure(error);
  }
}
