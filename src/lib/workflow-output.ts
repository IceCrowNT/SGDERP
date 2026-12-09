import { db } from "@/lib/db";
import { getSession, type SessionUser } from "@/lib/auth";
import { canWorkflow, workflowRecordScope } from "@/lib/workflow-access";
import { getWorkflowWordVariant, readWorkflowOutput, readWorkflowOutputTemplate, storeWorkflowOutput } from "@/lib/workflow-document-storage";
import { readWorkflowDiagram } from "@/lib/workflow-diagram";
import { buildWorkflowRecordProgress, workflowAnswerEntries, workflowHistoryText } from "@/lib/workflow-record-progress";
import { WORKFLOW_STATUS } from "@/lib/workflow-labels";
import { hasCurrentWorkflowFooter, updateArchivedWorkflowFooter } from "@/lib/workflow-output-footer";
import { renderWorkflowOutputWord } from "@/lib/workflow-output-word";
import { workflowSignatureSlots } from "@/lib/workflow-signatures";

const displayTime = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short",
});

/** Only embed an ERP address when the browser and this request agree about the site. */
export function workflowRecordUrl(headers: Pick<Headers, "get">, id: number, requestUrl?: string) {
  const source = headers.get("origin") || headers.get("referer") || requestUrl;
  if (!source) return undefined;
  try {
    const url = new URL(source);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
        url.host !== (headers.get("host")?.toLowerCase() || (requestUrl && new URL(requestUrl).host))) return undefined;
    return new URL(`/workflows/${id}`, url.origin).href;
  } catch {
    return undefined;
  }
}

type OutputResult =
  | { status: "missing" | "unfinished" | "no-template" }
  | { status: "ready"; bytes: Buffer; fileName: string };

export async function getOrCreateWorkflowOutput(session: SessionUser, id: number, recordUrl?: string): Promise<OutputResult> {
  if (!canWorkflow(session.workflowActions)) return { status: "missing" };
  const where = { ...workflowRecordScope(session), id };
  const record = await db.ho_so_quy_trinh.findFirst({
    where, select: { ma: true, trang_thai: true },
  });
  if (!record) return { status: "missing" };
  if (record.trang_thai !== "COMPLETED") return { status: "unfinished" };
  const fileName = `Phieu-${record.ma}.docx`;
  if (!recordUrl) throw Error("Không xác định được địa chỉ ERP để tạo QR hồ sơ.");
  const forOrigin = async (source: Buffer): Promise<OutputResult> => ({
    status: "ready", fileName,
    bytes: await hasCurrentWorkflowFooter(source, recordUrl) ? source
      : await getWorkflowWordVariant(session.companyId, id, source, recordUrl, () => updateArchivedWorkflowFooter(source, recordUrl)),
  });
  const stored = await readWorkflowOutput(session.companyId, id);
  if (stored) return forOrigin(stored);
  const template = await readWorkflowOutputTemplate(session.companyId);
  if (!template) return { status: "no-template" };

  const r = await db.ho_so_quy_trinh.findFirst({
    where: { ...where, trang_thai: "COMPLETED" },
    select: {
      tieu_de: true, noi_dung: true, du_lieu_khoi_tao: true, created_at: true,
      mau: { select: { ten: true, phien_ban: true, so_do: true } },
      nguoi_gui: { select: { ho_ten: true } },
      phong_nguoi_gui: { select: { ten_phong_ban: true } },
      danh_sach_buoc: {
        orderBy: { buoc_mau: { thu_tu: "asc" } },
        select: { id: true, trang_thai: true, buoc_mau: { select: { ten: true } } },
      },
      danh_sach_lich_su: {
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        select: {
          hanh_dong: true, ten_nguoi_thao_tac_luc_do: true, nhan_su_thao_tac_id: true, tai_khoan_thao_tac_id: true,
          y_kien: true, created_at: true, chi_tiet: true, buoc_xu_ly_quy_trinh_id: true,
        },
      },
    },
  });
  if (!r) return { status: "missing" };
  const history = r.danh_sach_lich_su.map(h => ({
    action: h.hanh_dong, actor: h.ten_nguoi_thao_tac_luc_do, reason: h.y_kien,
    actorEmployeeId: h.nhan_su_thao_tac_id, actorAccountId: h.tai_khoan_thao_tac_id,
    time: h.created_at.toISOString(), details: h.chi_tiet, stepId: h.buoc_xu_ly_quy_trinh_id,
  }));
  const diagram = readWorkflowDiagram(r.mau.so_do);
  const formLines = (nodeId: string | null | undefined, answers: unknown) =>
    workflowAnswerEntries(diagram?.nodes.find(n => n.id === nodeId)?.formFields, answers)
      .map(({ label, value }) => `${label}: ${value}`);
  const { visits } = buildWorkflowRecordProgress({
    status: "COMPLETED", issue: null, history, template: { diagram },
    steps: r.danh_sach_buoc.map(b => ({ id: b.id, nodeId: null, name: b.buoc_mau.ten, status: b.trang_thai })),
  });
  const finished = history.findLast(event => event.action === "FINISHED");
  const resultNode = workflowHistoryText(finished, "nodeId");
  const decision = history.findLast(h => resultNode
    ? h.action === "EDGE_FOLLOWED" && workflowHistoryText(h, "toNodeId") === resultNode
    : h.action === "APPROVED" || h.action === "TASK_COMPLETED");
  const noteLabel = workflowHistoryText(decision, "requiredNoteLabel");
  const decisionNote = [noteLabel, decision?.reason].filter(Boolean).join(" – ");
  const result = [
    workflowHistoryText(finished, "nodeName") || WORKFLOW_STATUS.COMPLETED,
    decision?.reason ? decisionNote : null,
    workflowHistoryText(finished, "output"),
  ].filter(Boolean).join("\n");
  const bytes = await renderWorkflowOutputWord(template, {
    workflowName: `${r.mau.ten} · v${r.mau.phien_ban}`, code: record.ma,
    createdAt: displayTime.format(r.created_at), issuedAt: displayTime.format(new Date()),
    requester: history.find(h => h.action === "DRAFT_CREATED")?.actor || r.nguoi_gui.ho_ten,
    department: r.phong_nguoi_gui.ten_phong_ban, status: WORKFLOW_STATUS.COMPLETED,
    title: r.tieu_de, content: [r.noi_dung, ...formLines(diagram?.nodes.find(n => n.kind === "START")?.id, r.du_lieu_khoi_tao)].filter(Boolean).join("\n"), result, recordUrl,
    signatures: workflowSignatureSlots(diagram, history).map(({ label, signature }) => ({
      label, signer: signature && { employeeId: signature.employeeId, name: signature.name, at: displayTime.format(new Date(signature.time)) },
    })),
    steps: visits.map(v => ({
      name: v.name, actor: v.actor ?? "", at: v.time ? displayTime.format(new Date(v.time)) : "",
      result: [v.decision, v.note && [v.noteLabel, v.note].filter(Boolean).join(" – "), ...formLines(v.nodeId, v.formAnswers)].filter(Boolean).join("\n"),
    })),
  });
  return forOrigin(await storeWorkflowOutput(session.companyId, id, bytes));
}

export function workflowWordDownload(fileName: string, bytes: Buffer) {
  const encoded = encodeURIComponent(fileName).replace(/['()*]/g, c => "%" + c.charCodeAt(0).toString(16));
  return new Response(new Uint8Array(bytes), { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "Content-Disposition": "attachment; filename*=UTF-8''" + encoded,
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
  } });
}

export function workflowFileError(message: string, status: number) {
  return new Response(message, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function readWorkflowOutputForRequest(request: Request, id: string) {
  const session = await getSession();
  if (session && /^[1-9]\d{0,9}$/.test(id) && Number(id) <= 2147483647) {
    try {
      const recordId = Number(id);
      const result = await getOrCreateWorkflowOutput(session, recordId, workflowRecordUrl(request.headers, recordId, request.url));
      if (result.status === "ready") return { ...result, companyId: session.companyId, recordId };
      if (result.status === "unfinished") return workflowFileError("Phiếu đầu ra chỉ có khi hồ sơ đã hoàn tất.", 409);
      if (result.status === "no-template") return workflowFileError("Công ty chưa cấu hình mẫu phiếu đầu ra.", 404);
    } catch {
      return workflowFileError("Chưa tạo hoặc đọc được phiếu Word. Hãy thử tải lại.", 503);
    }
  }
  return workflowFileError("Không tìm thấy hồ sơ.", 404);
}
