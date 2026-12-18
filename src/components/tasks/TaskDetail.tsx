"use client";
import { useCallback, useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  ArrowLeft, Camera, CheckCheck, CircleX, ClipboardCheck, FilePenLine, Inbox, MoreHorizontal,
  Paperclip, RotateCcw, Send, UserRoundCog, UserRoundPlus, X, type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import {
  getSupportTask,
  getTaskOptions,
  mutateSupportTask,
  uploadTaskFile,
} from "@/actions/support-task";
import {
  TASK_STATUS,
  TASK_EVENTS,
  taskActionAvailability,
  isTaskPhoto,
  requiredPhotoMessage,
  TaskMutationSchema,
} from "@/lib/support-task";
import type { AiTaskCard } from "@/lib/ai-support-task";
import { cn } from "@/lib/utils";
import { taskDetailHref } from "@/lib/task-navigation";
import { returnLabel } from "@/lib/return-navigation";
import { Button, type ButtonTone } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Form,
  FormField,
  FormItem,
  FormControl,
  FormLabel,
  FormMessage,
  FormRequiredHint,
} from "@/components/ui/form";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { SheetTitle, SheetDescription } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Choice } from "./TaskCreate";
import { TaskProgress } from "./TaskProgress";
import { TaskEditForm, type TaskEditValues } from "./TaskEditForm";
import { useTaskDraft } from "./TaskDraftProvider";

type Data = Extract<
  Awaited<ReturnType<typeof getSupportTask>>,
  { success: true }
>;
type Options = Extract<
  Awaited<ReturnType<typeof getTaskOptions>>,
  { success: true }
>;
type Failure = {
  message: string;
  code?: string;
  reference?: string | null;
  recovery?: string;
};
type Operation = { payload: string; id: string; version: number };
type PendingUpload = {
  uploadId: string;
  version: number;
  name: string;
  size: number;
  type: string;
  lastModified: number;
  sha256: string;
};
type DetailDraft = {
  reason: string;
  evidence: number[];
  acceptance: string;
  assignee: string;
  reviewer: string;
  manager: string;
  side: string;
  edit: boolean;
  actionForm: string | null;
  editValues: TaskEditValues | null;
  editVersion: number | null;
  operation: Operation | null;
  actionError?: Failure | null;
  pendingUpload?: PendingUpload | null;
  fileError?: Failure | null;
};
type UploadBatch = {
  files: File[];
  index: number;
  version: number;
  recovery?: PendingUpload;
};
const operationPendingFailure: Failure = {
  message:
    "Kết quả lần gửi trước chưa được xác nhận. Kiểm tra lần gửi trước khi sửa tiếp.",
  code: "UNKNOWN_RESULT",
  recovery: "retry",
};
const uploadPendingFailure = (receipt: PendingUpload): Failure => ({
  message: `Kết quả tải tệp ${receipt.name} chưa được xác nhận. Chọn lại đúng tệp để kiểm tra lần tải trước.`,
  code: "UNKNOWN_RESULT",
  recovery: "retry",
});
const date = (d: Date | string | null) =>
  d
    ? new Intl.DateTimeFormat("vi-VN", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: "Asia/Ho_Chi_Minh",
      }).format(new Date(d))
    : "—";
const historyIcons = {
  TAO: Send, SUA: FilePenLine, NHAN: Inbox, CHUYEN_DICH: UserRoundPlus,
  DOI_NGUOI_NGHIEM_THU: UserRoundCog, DOI_QUAN_LY: UserRoundCog,
  THEM_TEP: Paperclip, BAO_XONG: ClipboardCheck, NGHIEM_THU: CheckCheck,
  YEU_CAU_BO_SUNG: RotateCcw, TU_CHOI_CA_NHAN: X, TU_CHOI_YEU_CAU: X, HUY: X,
};
const reasonLabels: Record<string, string> = {
  TU_CHOI_YEU_CAU: "Lý do từ chối",
  TU_CHOI_CA_NHAN: "Lý do không thể nhận việc",
  YEU_CAU_BO_SUNG: "Nội dung cần bổ sung",
  CHUYEN_DICH: "Ghi chú giao việc",
  BAN_GIAO: "Lý do bàn giao",
  DOI_NGUOI_NGHIEM_THU: "Lý do đổi người nghiệm thu",
  DOI_QUAN_LY: "Lý do bàn giao quản lý",
  HUY: "Lý do hủy việc",
};
type TaskButton = {
  label: string;
  tone?: ButtonTone;
  icon: LucideIcon;
};
const formActions: Record<string, TaskButton> = {
  TU_CHOI_YEU_CAU: { label: "Từ chối yêu cầu", tone: "danger", icon: X },
  TU_CHOI_CA_NHAN: { label: "Xác nhận không thể nhận", tone: "danger", icon: X },
  YEU_CAU_BO_SUNG: { label: "Gửi yêu cầu bổ sung", tone: "warning", icon: RotateCcw },
  CHUYEN_DICH: { label: "Giao việc", tone: "info", icon: UserRoundPlus },
  BAN_GIAO: { label: "Bàn giao công việc", tone: "info", icon: UserRoundPlus },
  DOI_NGUOI_NGHIEM_THU: { label: "Lưu người nghiệm thu", tone: "info", icon: UserRoundCog },
  DOI_QUAN_LY: { label: "Lưu quản lý thay thế", tone: "info", icon: UserRoundCog },
  HUY: { label: "Xác nhận hủy", tone: "danger", icon: CircleX },
};
const viewOnlyButtons: Data["buttons"] = {
  receive: false, personalDecline: false, work: false, accept: false,
  edit: false, manage: false, assign: false, handoff: false,
};
const infoMenuFocus = "[--button-action:var(--action-info)] focus:bg-action/10 focus:text-action";
const dangerMenuFocus = "[--button-action:var(--action-danger)] focus:bg-action/10 focus:text-action";
const changeLabels: Record<string, string> = {
  tieu_de: "Tiêu đề",
  noi_dung: "Nội dung",
  trang_thai: "Trạng thái",
  bat_dau_luc: "Bắt đầu",
  han_hoan_thanh: "Hạn hoàn thành",
  bao_xong_luc: "Báo xong",
  nghiem_thu_luc: "Nghiệm thu",
  dong_luc: "Đóng việc",
  nhan_luc: "Nhận việc",
  nguoi_duoc_yeu_cau_id: "Người được giao",
  nguoi_thuc_hien_id: "Người thực hiện",
  nguoi_nghiem_thu_id: "Người nghiệm thu",
  quan_ly_nguoi_yeu_cau_id: "Quản lý bên giao việc",
  quan_ly_ben_ho_tro_id: "Quản lý bên nhận việc",
  phong_ho_tro_id: "Phòng nhận việc",
};
function FailureNotice({
  failure,
  children,
}: {
  failure: Failure;
  children?: React.ReactNode;
}) {
  return (
    <div className="space-y-2 rounded-md border border-destructive/30 p-3 text-sm">
      <p role="alert" className="text-destructive">
        {failure.message}
      </p>
      {failure.reference && (
        <p className="text-xs text-muted-foreground">
          Mã hỗ trợ: {failure.reference}
        </p>
      )}
      {children}
    </div>
  );
}
export function TaskDetail({
  id,
  returnHref = "/tasks",
  standalone = false,
  embedded = false,
  inChat = false,
  readOnly = false,
  proposal,
  onLeaveGuard,
}: {
  id: number;
  returnHref?: string;
  standalone?: boolean;
  embedded?: boolean;
  inChat?: boolean;
  readOnly?: boolean;
  proposal?: AiTaskCard;
  onLeaveGuard?: (guard: () => boolean) => void;
}) {
  const [cached, cache] = useTaskDraft<DetailDraft>(`${readOnly ? "view" : "detail"}:${id}`);
  const initialProposal = useRef(readOnly ? undefined : proposal);
  const restoredDraft = useRef(Boolean(cached));
  const [reviewingProposal, setReviewingProposal] = useState(Boolean(proposal?.requestedAction && !readOnly));
  const [staleProposal, setStaleProposal] = useState(false);
  const [cancelReason, setCancelReason] = useState<string | null>(null);
  const primaryButtonRef = useRef<HTMLButtonElement>(null);
  const [data, setData] = useState<Data | null>(null),
    [options, setOptions] = useState<Options | null>(null),
    [loadError, setLoadError] = useState<Failure | null>(null),
    [optionsError, setOptionsError] = useState<Failure | null>(null),
    [actionError, setActionError] = useState<Failure | null>(
      cached?.actionError ??
        (cached?.operation ? operationPendingFailure : null),
    ),
    [fileError, setFileError] = useState<Failure | null>(
      cached?.fileError ?? null,
    ),
    [pending, start] = useTransition(),
    [activity, setActivity] = useState(""),
    [needsRefresh, setNeedsRefresh] = useState(false),
    [historyPage, setHistoryPage] = useState(1),
    [reason, setReason] = useState(cached?.reason ?? ""),
    [evidence, setEvidence] = useState<number[]>(cached?.evidence ?? []),
    [acceptance, setAcceptance] = useState(cached?.acceptance ?? "KHONG_CAN"),
    [assignee, setAssignee] = useState(cached?.assignee ?? ""),
    [reviewer, setReviewer] = useState(cached?.reviewer ?? ""),
    [manager, setManager] = useState(cached?.manager ?? ""),
    [side, setSide] = useState(cached?.side ?? "SUPPORT"),
    [edit, setEdit] = useState(cached?.edit ?? false),
    [editDirty, setEditDirty] = useState(false),
    [actionForm, setActionForm] = useState<string | null>(
      cached?.actionForm === "BAO_XONG" ? null : (cached?.actionForm ?? null),
    ),
    [editValues, setEditValues] = useState<TaskEditValues | null>(
      cached?.editValues ?? null,
    ),
    [editVersion, setEditVersion] = useState<number | null>(
      cached?.editVersion ?? null,
    ),
    [operation, setOperation] = useState<Operation | null>(
      cached?.operation ?? null,
    ),
    [pendingUpload, setPendingUpload] = useState<PendingUpload | null>(
      cached?.pendingUpload ?? null,
    ),
    [hasUploadBatch, setHasUploadBatch] = useState(false),
    [actionInstance, setActionInstance] = useState(0),
    [conflictReviewed, setConflictReviewed] = useState(false),
    [photoPreview, setPhotoPreview] = useState<Data["files"][number] | null>(null),
    [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const uploads = useRef(new Map<File, PendingUpload>()),
    cameraInput = useRef<HTMLInputElement>(null),
    fileInput = useRef<HTMLInputElement>(null),
    draftSnapshot = useRef<DetailDraft | null>(cached ?? null),
    uploadBatch = useRef<UploadBatch | null>(null),
    scroller = useRef<HTMLDivElement>(null),
    actionFailure = useRef<HTMLDivElement>(null);
  const dirty =
    editDirty ||
    Boolean(editValues) ||
    Boolean(operation) ||
    Boolean(pendingUpload) ||
    Boolean(reason.trim()) ||
    evidence.length > 0 ||
    Boolean(assignee || reviewer || manager) ||
    acceptance !== "KHONG_CAN";
  const canLeave = useCallback(() => {
    if (pending) {
      toast.info("Đang xử lý công việc. Vui lòng chờ kết quả.");
      return false;
    }
    return true;
  }, [pending]);
  useEffect(() => {
    const snapshot: DetailDraft = {
      reason,
      evidence,
      acceptance,
      assignee,
      reviewer,
      manager,
      side,
      edit,
      actionForm,
      editValues,
      editVersion,
      operation,
      actionError: actionError ?? (operation ? operationPendingFailure : null),
      pendingUpload,
      fileError:
        fileError ??
        (pendingUpload ? uploadPendingFailure(pendingUpload) : null),
    };
    draftSnapshot.current = snapshot;
    cache(dirty ? snapshot : undefined);
  }, [
    cache,
    dirty,
    reason,
    evidence,
    acceptance,
    assignee,
    reviewer,
    manager,
    side,
    edit,
    actionForm,
    editValues,
    editVersion,
    operation,
    actionError,
    pendingUpload,
    fileError,
  ]);
  useEffect(() => {
    onLeaveGuard?.(canLeave);
    return () => onLeaveGuard?.(() => true);
  }, [canLeave, onLeaveGuard]);
  useEffect(() => {
    if (!dirty && !pending) return;
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const navigate = (event: MouseEvent) => {
      const anchor = (event.target as Element)?.closest?.("a[href]");
      if (
        !(anchor instanceof HTMLAnchorElement) ||
        anchor.target === "_blank" ||
        anchor.hasAttribute("download") ||
        anchor.pathname.startsWith("/media/") ||
        anchor.href === location.href
      )
        return;
      if (!canLeave()) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", navigate, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", navigate, true);
    };
  }, [dirty, pending, canLeave]);
  useEffect(() => {
    let active = true;
    Promise.all([getSupportTask(id, historyPage), getTaskOptions()])
      .then(([r, o]) => {
        if (!active) return;
        if (r.success) {
          setData(r);
          setLoadError(null);
          setNeedsRefresh(false);
          const suggested = initialProposal.current;
          initialProposal.current = undefined;
          if (suggested?.requestedAction) {
            const action = suggested.requestedAction;
            if (suggested.version !== r.task.version || !taskActionAvailability(r.buttons)[action]) {
              setStaleProposal(true);
            } else if (restoredDraft.current) {
              // Leave the participant's unsubmitted form available when a chat card is reopened.
              setReviewingProposal(false);
            } else if (action === "SUA") {
              setEditVersion(r.task.version);
              setEdit(true);
            } else if (action in formActions) {
              setActionForm(action);
              setReason(suggested.reason ?? "");
            }
          }
        } else {
          setLoadError(r);
          if (r.code === "FORBIDDEN" || r.code === "UNAUTHENTICATED")
            setData(null);
        }
        if (o.success) {
          setOptions(o);
          setOptionsError(null);
        } else setOptionsError(o);
      })
      .catch(() => {
        if (active)
          setLoadError({
            message: "Chưa tải được công việc. Hãy thử lại.",
            code: "LOAD_FAILED",
            recovery: "retry",
          });
      });
    return () => {
      active = false;
    };
  }, [id, historyPage]);
  const mayRefreshTicket = useEffectEvent(() =>
    !pending && !dirty && !edit && !actionForm && !reviewingProposal
    && !actionError && !loadError && !needsRefresh,
  );
  // Another participant can move the ticket while its panel stays open.
  useEffect(() => {
    if (!inChat) return;
    let active = true, refreshing = false;
    async function sync() {
      if (document.hidden || refreshing || !mayRefreshTicket()) return;
      refreshing = true;
      try {
        const result = await getSupportTask(id, historyPage);
        if (!active || !mayRefreshTicket()) return;
        if (result.success) {
          setData(previous => !previous || previous.task.version <= result.task.version ? result : previous);
        } else {
          setLoadError(result);
          if (result.code === "FORBIDDEN" || result.code === "UNAUTHENTICATED") setData(null);
        }
      } catch {
        // A background failure should leave the current form intact; the next sync retries.
      } finally { refreshing = false; }
    }
    const timer = window.setInterval(sync, 30000);
    const reopen = (event: Event) => { if ((event as CustomEvent<number>).detail === id) void sync(); };
    window.addEventListener("sdg:open-task-notification", reopen);
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("sdg:open-task-notification", reopen);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [inChat, id, historyPage]);
  useEffect(() => {
    if (actionError && actionError.code !== "VALIDATION")
      actionFailure.current?.focus({ preventScroll: true });
  }, [actionError]);
  useEffect(() => {
    if (actionForm)
      document
        .getElementById(`task-action-${id}`)
        ?.scrollIntoView({ block: "nearest" });
  }, [actionForm, id]);
  const updateActionDraft = useCallback((values: ActionValues) => {
    setReason(values.reason);
    setAssignee(values.assignee === null ? "" : String(values.assignee));
    setReviewer(values.reviewer === null ? "" : String(values.reviewer));
    setManager(values.manager === null ? "" : String(values.manager));
    setSide(values.side);
  }, []);
  async function reload() {
    try {
      const [r, o] = await Promise.all([
        getSupportTask(id, historyPage),
        getTaskOptions(),
      ]);
      if (r.success) {
        setData(r);
        setLoadError(null);
        setNeedsRefresh(false);
      } else {
        setLoadError(r);
        if (r.code === "FORBIDDEN" || r.code === "UNAUTHENTICATED")
          setData(null);
      }
      if (o.success) {
        setOptions(o);
        setOptionsError(null);
      } else setOptionsError(o);
      return r.success;
    } catch {
      setLoadError({
        message: "Chưa tải được công việc. Hãy thử lại.",
        code: "LOAD_FAILED",
        recovery: "retry",
      });
      return false;
    }
  }
  function refresh() {
    start(async () => {
      setActivity("Đang tải…");
      await reload();
      setActivity("");
    });
  }
  function clearDraft() {
    setReviewingProposal(false);
    draftSnapshot.current = null;
    setActionInstance((value) => value + 1);
    setOperation(null);
    setEditValues(null);
    setEditVersion(null);
    setReason("");
    setEvidence([]);
    setEdit(false);
    setEditDirty(false);
    setActionForm(null);
    setCancelReason(null);
    setAssignee("");
    setReviewer("");
    setManager("");
    setAcceptance("KHONG_CAN");
    setActionError(null);
    setConflictReviewed(false);
    cache(undefined);
  }
  function sendOperation(nextOperation: Operation) {
    const body = JSON.parse(nextOperation.payload) as {
      id: number;
      action: string;
      addAcceptance?: string;
    };
    const snapshot: DetailDraft = {
      reason,
      evidence,
      acceptance,
      assignee,
      reviewer,
      manager,
      side,
      edit,
      actionForm,
      editValues,
      editVersion,
      pendingUpload,
      fileError,
      ...draftSnapshot.current,
      operation: nextOperation,
      actionError: operationPendingFailure,
    };
    draftSnapshot.current = snapshot;
    cache(snapshot);
    start(async () => {
      setActivity("Đang lưu…");
      setActionError(null);
      setConflictReviewed(false);
      try {
        const r = await mutateSupportTask({
          ...body,
          version: nextOperation.version,
          operationId: nextOperation.id,
        });
        if (!r.success) {
          setActionError(r);
          await reload();
          return;
        }
        clearDraft();
        setNeedsRefresh(true);
        const messages: Record<string, string> = {
          NHAN: "Đã nhận việc",
          BAO_XONG:
            data?.task.che_do_nghiem_thu !== "KHONG_CAN" ||
            (body.addAcceptance && body.addAcceptance !== "KHONG_CAN")
              ? "Đã gửi nghiệm thu"
              : "Đã hoàn thành công việc",
          NGHIEM_THU: "Đã nghiệm thu và hoàn thành công việc",
          YEU_CAU_BO_SUNG: "Đã yêu cầu bổ sung",
          CHUYEN_DICH: data?.task.trang_thai === "CHO_NHAN" && data.task.nguoi_duoc_yeu_cau_id
            ? "Đã đổi người nhận" : "Đã giao việc cho nhân viên",
          BAN_GIAO: "Đã bàn giao, chờ người mới nhận việc",
          TU_CHOI_CA_NHAN:
            "Đã ghi nhận không thể hỗ trợ; yêu cầu vẫn chờ phòng phân công",
          TU_CHOI_YEU_CAU: "Đã từ chối yêu cầu",
          HUY: "Đã hủy công việc",
          SUA: "Đã lưu thay đổi",
          DOI_NGUOI_NGHIEM_THU: "Đã đổi người nghiệm thu",
          DOI_QUAN_LY: "Đã bàn giao quản lý",
        };
        window.dispatchEvent(new Event("sdg:notifications-updated"));
        toast.success(messages[body.action] ?? "Đã lưu thay đổi");
        await reload();
      } catch {
        setActionError({
          message:
            "Chưa xác nhận được kết quả. Thử lại để kiểm tra; phần đang nhập vẫn được giữ.",
          code: "UNKNOWN_RESULT",
          recovery: "retry",
        });
      } finally {
        setActivity("");
      }
    });
  }
  function act(action: string, extra: object = {}) {
    if (!data || pending || needsRefresh) return;
    const immediate = action === "NHAN" || action === "NGHIEM_THU";
    const body = { id, action, reason: immediate ? "" : reason, ...extra },
      payload = JSON.stringify(body);
    const nextOperation =
      operation?.payload === payload
        ? operation
        : {
            payload,
            id: crypto.randomUUID(),
            version:
              action === "SUA"
                ? (editVersion ?? data.task.version)
                : data.task.version,
          };
    setOperation(nextOperation);
    sendOperation(nextOperation);
  }
  function runUpload(batch: UploadBatch) {
    start(async () => {
      setActivity("Đang tải tệp…");
      setFileError(null);
      try {
        for (; batch.index < batch.files.length; batch.index++) {
          const file = batch.files[batch.index];
          let receipt = uploads.current.get(file);
          if (!receipt) {
            const sha256 = Array.from(
              new Uint8Array(
                await crypto.subtle.digest("SHA-256", await file.arrayBuffer()),
              ),
            )
              .map((byte) => byte.toString(16).padStart(2, "0"))
              .join("");
            const recovering = batch.index === 0 ? batch.recovery : undefined;
            if (
              recovering &&
              (recovering.name !== file.name ||
                recovering.size !== file.size ||
                recovering.type !== file.type ||
                recovering.lastModified !== file.lastModified ||
                recovering.sha256 !== sha256)
            ) {
              setFileError({
                message: `Chọn lại đúng tệp ${recovering.name} đã gửi để kiểm tra kết quả.`,
                code: "UNKNOWN_RESULT",
                recovery: "retry",
              });
              uploadBatch.current = null;
              setHasUploadBatch(false);
              return;
            }
            receipt = recovering ?? {
              uploadId: crypto.randomUUID(),
              version: batch.version,
              name: file.name,
              size: file.size,
              type: file.type,
              lastModified: file.lastModified,
              sha256,
            };
            uploads.current.set(file, receipt);
          }
          const snapshot: DetailDraft = {
            reason,
            evidence,
            acceptance,
            assignee,
            reviewer,
            manager,
            side,
            edit,
            actionForm,
            editValues,
            editVersion,
            operation,
            actionError,
            ...draftSnapshot.current,
            pendingUpload: receipt,
            fileError: uploadPendingFailure(receipt),
          };
          draftSnapshot.current = snapshot;
          cache(snapshot);
          setPendingUpload(receipt);
          const form = new FormData();
          form.set("id", String(id));
          form.set("version", String(receipt.version));
          form.set("uploadId", receipt.uploadId);
          form.set("file", file);
          const r = await uploadTaskFile(form);
          if (!r.success) {
            setFileError({ ...r, message: `${file.name}: ${r.message}` });
            if (r.recovery !== "retry") setPendingUpload(null);
            await reload();
            return;
          }
          const previousVersion = receipt.version;
          setEditVersion((base) =>
            base === previousVersion && r.version === previousVersion + 1
              ? r.version
              : base,
          );
          batch.version = r.version;
          if (draftSnapshot.current) {
            const previous = draftSnapshot.current;
            draftSnapshot.current = {
              ...previous,
              pendingUpload: null,
              fileError: null,
              editVersion:
                previous.editVersion === previousVersion &&
                r.version === previousVersion + 1
                  ? r.version
                  : previous.editVersion,
              evidence: data?.buttons.work
                ? [...new Set([...previous.evidence, r.fileId])]
                : previous.evidence,
            };
            cache(draftSnapshot.current);
          }
          setPendingUpload(null);
          uploads.current.delete(file);
          if (data?.buttons.work)
            setEvidence((old) => [...new Set([...old, r.fileId])]);
        }
        uploadBatch.current = null;
        setHasUploadBatch(false);
        await reload();
      } catch {
        const remaining = batch.files.length - batch.index - 1;
        setFileError({
          message: `Chưa xác nhận được kết quả tải tệp ${batch.files[batch.index]?.name ?? ""}. Kiểm tra lại trước khi gửi công việc.${remaining > 0 ? ` Còn ${remaining} tệp chưa tải.` : ""}`,
          code: "UNKNOWN_RESULT",
          recovery: "retry",
        });
      } finally {
        setActivity("");
      }
    });
  }
  function uploadSelection(input: HTMLInputElement, version: number) {
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (!files.length) return;
    if (
      files.length > 5 ||
      files.some(
        (file) => !file.size || file.size > 10 * 1024 * 1024,
      )
    ) {
      setFileError({
        message:
          "Chọn tối đa 5 tệp, mỗi tệp từ 1 byte đến 10 MiB.",
        code: pendingUpload ? "UNKNOWN_RESULT" : "VALIDATION",
        recovery: pendingUpload ? "retry" : "none",
      });
      return;
    }
    if (pendingUpload && files.length !== 1) {
      setFileError({
        message: `Chọn lại riêng tệp ${pendingUpload.name} để kiểm tra lần tải trước.`,
        code: "UNKNOWN_RESULT",
        recovery: "retry",
      });
      return;
    }
    const batch: UploadBatch = {
      files,
      index: 0,
      version,
      recovery: pendingUpload ?? undefined,
    };
    uploadBatch.current = batch;
    setHasUploadBatch(true);
    runUpload(batch);
  }
  const title = (text: string) =>
    embedded ? (
      <>
        <SheetTitle className="min-w-0 break-words text-xl">{text}</SheetTitle>
        <SheetDescription className="sr-only">
          Nội dung và xử lý công việc
        </SheetDescription>
      </>
    ) : inChat ? (
      <h3 className="min-w-0 break-words text-lg font-semibold">{text}</h3>
    ) : (
      <h1 className="min-w-0 break-words text-xl font-semibold">{text}</h1>
    );
  const backLink = standalone && (
    <Link
      href={returnHref}
      className="inline-flex min-h-10 items-center gap-2 rounded-md text-sm text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ArrowLeft aria-hidden="true" className="size-4" />
      {returnLabel(returnHref)}
    </Link>
  );
  if (!data)
    return (
      <div className="space-y-3 pr-12 [&_[data-slot=button]]:min-h-10 [&_[data-slot=button]]:min-w-10">
        {backLink}
        {title(loadError ? "Chưa tải được công việc" : "Đang tải công việc")}
        {loadError ? (
          <FailureNotice failure={loadError} />
        ) : (
          <Skeleton className="h-48 w-full" />
        )}
        {loadError?.recovery === "sign_in" ? (
          <Button variant="outline" asChild>
            <Link href="/login">Đăng nhập lại</Link>
          </Button>
        ) : loadError && loadError.recovery !== "none" ? (
          <Button variant="outline" onClick={refresh} disabled={pending}>
            Thử lại
          </Button>
        ) : null}
      </div>
    );
  const t = data.task,
    b = readOnly || staleProposal ? viewOnlyButtons : data.buttons,
    people = options?.people ?? [];
  const queue = t.trang_thai === "CHO_NHAN" && t.loai_dich_nhan === "PHONG_BAN"
    ? options?.departments.find((department) => department.id === t.phong_ho_tro_id)
    : undefined;
  const participantNames = new Map(
    people.map((person) => [person.id, person.name]),
  );
  for (const person of [
    ...data.historyRecipients,
    t.nguoi_yeu_cau,
    t.nguoi_duoc_yeu_cau,
    t.nguoi_thuc_hien,
    t.nguoi_nghiem_thu,
    t.quan_ly_nguoi_yeu_cau,
    t.quan_ly_ben_ho_tro,
  ])
    if (person) participantNames.set(person.id, person.ho_ten);
  const waitingForRecipient = t.trang_thai === "CHO_NHAN" && t.nguoi_duoc_yeu_cau_id !== null;
  const assignmentLabel = waitingForRecipient ? "Đổi người nhận"
    : t.trang_thai === "TU_CHOI" ? "Phân công lại" : "Giao việc";
  const effectiveAction = edit
    ? null
    : (actionForm ?? (b.assign && !waitingForRecipient ? "CHUYEN_DICH" : null));
  const allowed: Record<string, boolean> = taskActionAvailability(b);
  const formButton = effectiveAction ? formActions[effectiveAction] : undefined;
  const formTitle = effectiveAction === "CHUYEN_DICH" ? assignmentLabel : formButton?.label ?? "";
  const changingRecipient = effectiveAction === "CHUYEN_DICH" && waitingForRecipient;
  const reasonLabel = changingRecipient ? "Lý do đổi người nhận" : reasonLabels[effectiveAction ?? ""];
  const actionAllowed = effectiveAction ? allowed[effectiveAction] : true;
  const completion = b.work && !edit && !effectiveAction;
  const missingPhoto = completion && t.yeu_cau_anh_ket_qua && !data.files.some(f =>
    evidence.includes(f.id) && f.mine && f.loai_tep === "BANG_CHUNG" && !f.su_kien_bao_xong_id && isTaskPhoto(f.mime_type)
  );
  const editId = `task-edit-${id}`,
    actionId = `task-action-${id}`;
  function discard() {
    if (dirty && !window.confirm("Bỏ phần chỉnh sửa chưa gửi?")) return;
    clearDraft();
  }
  function showEdit() {
    if (dirty && !window.confirm("Bỏ phần đang nhập để sửa nội dung?")) return;
    clearDraft();
    setEditVersion(t.version);
    setEdit(true);
    scroller.current?.scrollTo({ top: 0 });
  }
  function openAction(action: string) {
    if (dirty && !window.confirm("Bỏ phần đang nhập để chuyển thao tác?"))
      return;
    clearDraft();
    setActionForm(action);
  }
  function submitAction(values: ActionValues) {
    if (!effectiveAction || !actionAllowed) return;
    if (effectiveAction === "HUY") {
      setCancelReason(values.reason);
      return;
    }
    const extra =
      effectiveAction === "CHUYEN_DICH"
        ? { targetType: "CA_NHAN", targetId: values.assignee }
        : effectiveAction === "BAN_GIAO"
          ? { personId: values.assignee }
          : effectiveAction === "DOI_NGUOI_NGHIEM_THU"
            ? { personId: values.reviewer }
            : effectiveAction === "DOI_QUAN_LY"
              ? { personId: values.manager, managerSide: values.side }
              : {};
    act(effectiveAction, { reason: values.reason, ...extra });
  }
  const assignments = people.filter(
    (p) =>
      p.departmentId === t.phong_ho_tro_id &&
      p.canReceive &&
      (p.id === t.nguoi_yeu_cau_id || p.id !== t.nguoi_nghiem_thu_id) &&
      (!changingRecipient || p.id !== t.nguoi_duoc_yeu_cau_id) &&
      (effectiveAction !== "BAN_GIAO" || p.id !== t.nguoi_thuc_hien_id),
  );
  function value(key: string, v: unknown) {
    if (v == null) return "Chưa có";
    if (key === "trang_thai")
      return TASK_STATUS[v as keyof typeof TASK_STATUS] ?? String(v);
    if (key === "phong_ho_tro_id")
      return (
        options?.departments.find((d) => d.id === v)?.name ?? "Phòng đã lưu"
      );
    if (key.endsWith("_id"))
      return participantNames.get(Number(v)) ?? "Nhân sự đã lưu";
    if (key.endsWith("_luc") || key === "han_hoan_thanh")
      return date(String(v));
    return String(v);
  }
  const descriptionLong =
    t.noi_dung.length > 500 || t.noi_dung.split("\n").length > 6;
  function getPrimaryButton(): TaskButton | undefined {
    if (edit) return b.edit ? { label: "Lưu thay đổi", icon: FilePenLine } : undefined;
    if (effectiveAction) return actionAllowed && formButton ? { ...formButton, label: formTitle } : undefined;
    if (b.receive) return { label: "Nhận việc", tone: "info", icon: Inbox };
    if (b.work) {
      const requiresReview = t.che_do_nghiem_thu !== "KHONG_CAN" || acceptance !== "KHONG_CAN";
      return requiresReview
        ? { label: "Gửi nghiệm thu", tone: "info", icon: Send }
        : { label: "Báo xong", tone: "positive", icon: ClipboardCheck };
    }
    if (b.accept) return { label: "Nghiệm thu và đóng", tone: "positive", icon: CheckCheck };
  }
  const primaryButton = getPrimaryButton();
  const conflict = actionError?.code === "CONFLICT";
  const operationRetry = Boolean(
    operation && actionError?.recovery === "retry",
  );
  const blocked =
    pending ||
    needsRefresh ||
    operationRetry ||
    Boolean(loadError) ||
    Boolean(optionsError) ||
    Boolean(pendingUpload) ||
    fileError?.recovery === "retry";
  const canUpload = completion || (b.edit && !effectiveAction);
  const uploadBlocked =
    pending ||
    needsRefresh ||
    operationRetry ||
    Boolean(loadError) ||
    Boolean(optionsError);
  const reviewers = people.filter(
    (p) =>
      p.canAccept &&
      (p.id === t.nguoi_yeu_cau_id || (p.id !== t.nguoi_thuc_hien_id && p.id !== t.nguoi_duoc_yeu_cau_id)) &&
      [
        t.nguoi_yeu_cau_id,
        people.find((x) => x.id === t.nguoi_yeu_cau_id)?.managerId,
      ].includes(p.id),
  );
  return (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col [&_[data-slot=button]]:min-h-10 [&_[data-slot=button]]:min-w-10",
        standalone && "h-[calc(100dvh-8rem)] min-h-80",
      )}
    >
      <header className="shrink-0 space-y-3 border-b pb-3">
        {backLink}
        <div
          className={cn(
            "flex items-start justify-between gap-2",
            embedded && "pr-12",
          )}
        >
          {title(t.tieu_de)}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Thao tác khác"
                disabled={pending}
                className="min-h-10 min-w-10"
              >
                <MoreHorizontal aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="max-w-[calc(100vw-2rem)] [&_[role=menuitem]]:min-h-10"
            >
              {!standalone && (
                <DropdownMenuItem asChild>
                  <Link
                    href={taskDetailHref(id, returnHref)}
                  >
                    Mở trang chi tiết
                  </Link>
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                onSelect={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      new URL(`/tasks/${id}`, location.origin).href,
                    );
                    toast.success("Đã sao chép liên kết");
                  } catch {
                    toast.error(
                      "Chưa sao chép được liên kết. Hãy mở trang chi tiết và sao chép địa chỉ.",
                    );
                  }
                }}
              >
                Sao chép liên kết
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={refresh}>Tải lại</DropdownMenuItem>
              {(b.edit || b.handoff || b.personalDecline || b.manage) && (
                <DropdownMenuSeparator />
              )}
              {b.edit && !edit && (
                <DropdownMenuItem disabled={blocked} onSelect={showEdit}>
                  Sửa nội dung và hạn hoàn thành
                </DropdownMenuItem>
              )}
              {b.assign && waitingForRecipient && (
                <DropdownMenuItem
                  className={infoMenuFocus}
                  disabled={blocked}
                  onSelect={() => openAction("CHUYEN_DICH")}
                >
                  <UserRoundPlus aria-hidden className="text-(color:--action-info)" /> Đổi người nhận
                </DropdownMenuItem>
              )}
              {b.handoff && (
                <DropdownMenuItem
                  className={infoMenuFocus}
                  disabled={blocked}
                  onSelect={() => openAction("BAN_GIAO")}
                >
                  <UserRoundPlus aria-hidden className="text-(color:--action-info)" /> Bàn giao người thực hiện
                </DropdownMenuItem>
              )}
              {b.personalDecline && (
                <DropdownMenuItem
                  className={dangerMenuFocus}
                  disabled={blocked}
                  onSelect={() => openAction("TU_CHOI_CA_NHAN")}
                >
                  <X aria-hidden className="text-(color:--action-danger)" /> Không thể nhận việc
                </DropdownMenuItem>
              )}
              {b.manage && (
                <>
                  {b.assign && (
                    <DropdownMenuItem
                      className={dangerMenuFocus}
                      disabled={blocked}
                      onSelect={() => openAction("TU_CHOI_YEU_CAU")}
                    >
                      <X aria-hidden className="text-(color:--action-danger)" /> Phòng từ chối yêu cầu
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    className={infoMenuFocus}
                    disabled={blocked}
                    onSelect={() => openAction("DOI_NGUOI_NGHIEM_THU")}
                  >
                    <UserRoundCog aria-hidden className="text-(color:--action-info)" /> Đổi người nghiệm thu
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className={infoMenuFocus}
                    disabled={blocked}
                    onSelect={() => openAction("DOI_QUAN_LY")}
                  >
                    <UserRoundCog aria-hidden className="text-(color:--action-info)" /> Bàn giao quản lý
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className={cn(dangerMenuFocus, "text-action")}
                    disabled={blocked}
                    onSelect={() => openAction("HUY")}
                  >
                    <CircleX aria-hidden className="text-(color:--action-danger)" /> Hủy công việc
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <TaskProgress
          task={t}
          assignedByDepartment={data.assignedByDepartment}
          departmentHead={queue?.canReceive && queue.managerId ? participantNames.get(queue.managerId) ?? null : null}
        />
      </header>
      <div
        ref={scroller}
        className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain py-4 pr-1"
      >
        {staleProposal && <div role="status" className="space-y-2 rounded-md border p-3 text-sm">
          <p>Công việc đã thay đổi từ lúc AI đề xuất. Hãy kiểm tra tiến trình mới nhất.</p>
          <Button variant="outline" onClick={() => { setStaleProposal(false); setReviewingProposal(false); }}>Xem thao tác hiện tại</Button>
        </div>}
        {loadError && (
          <FailureNotice failure={loadError}>
            <Button variant="outline" onClick={refresh} disabled={pending}>
              Thử lại
            </Button>
          </FailureNotice>
        )}
        {optionsError && (
          <FailureNotice failure={optionsError}>
            <Button variant="outline" onClick={refresh} disabled={pending}>
              Tải lại người và phòng
            </Button>
          </FailureNotice>
        )}
        {t.trang_thai === "CAN_BO_SUNG" && data.latestSupplement && (
          <section
            className="space-y-1 rounded-md border p-3"
            aria-label="Yêu cầu bổ sung"
          >
            <h2 className="text-sm font-semibold">Nội dung cần bổ sung</h2>
            <p className="whitespace-pre-wrap break-words text-sm">
              {data.latestSupplement.ly_do}
            </p>
            <p className="text-xs text-muted-foreground">
              {data.latestSupplement.nhan_su_thao_tac?.ho_ten} ·{" "}
              {date(data.latestSupplement.created_at)}
            </p>
          </section>
        )}
        <dl className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm">
          {t.muc_do === "KHAN" && (
            <div className="rounded bg-destructive/10 px-2 font-medium text-destructive">
              <dt className="sr-only">Mức độ</dt>
              <dd>Khẩn</dd>
            </div>
          )}
          <div>
            <dt className="inline text-muted-foreground">Người giao việc: </dt>
            <dd className="inline break-words">{t.nguoi_yeu_cau.ho_ten}</dd>
          </div>
          {t.han_hoan_thanh && (
            <div>
              <dt className="inline text-muted-foreground">Hạn hoàn thành: </dt>
              <dd className="inline">{date(t.han_hoan_thanh)}</dd>
            </div>
          )}
        </dl>
        {edit ? (
          <TaskEditForm
            formId={editId}
            hideActions
            initial={
              editValues ?? {
                title: t.tieu_de,
                description: t.noi_dung,
                deadline: t.han_hoan_thanh?.toISOString() ?? null,
              }
            }
            startedAt={t.bat_dau_luc.toISOString()}
            pending={blocked || !b.edit}
            onSave={(v) => act("SUA", v)}
            onCancel={discard}
            onDirtyChange={setEditDirty}
            onValuesChange={setEditValues}
            restoredDirty={Boolean(editValues)}
          />
        ) : (
          <section className="space-y-2" aria-label="Nội dung công việc">
            <p
              className={cn(
                "whitespace-pre-wrap break-words text-sm",
                descriptionLong && !descriptionExpanded && "line-clamp-6",
              )}
            >
              {t.noi_dung}
            </p>
            {descriptionLong && (
              <Button
                variant="ghost"
                aria-expanded={descriptionExpanded}
                onClick={() => setDescriptionExpanded((v) => !v)}
              >
                {descriptionExpanded
                  ? "Thu gọn nội dung"
                  : "Xem toàn bộ nội dung"}
              </Button>
            )}
          </section>
        )}
        {conflictReviewed && edit && (
          <details className="rounded-lg border p-3" open>
            <summary className="min-h-10 cursor-pointer text-sm font-medium">
              Bản đang lưu
            </summary>
            <dl className="space-y-2 text-sm">
              <div>
                <dt className="text-muted-foreground">Tiêu đề</dt>
                <dd className="break-words">{t.tieu_de}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Nội dung</dt>
                <dd className="whitespace-pre-wrap break-words">
                  {t.noi_dung}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Bắt đầu</dt>
                <dd>{date(t.bat_dau_luc)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Hạn hoàn thành</dt>
                <dd>{date(t.han_hoan_thanh)}</dd>
              </div>
            </dl>
          </details>
        )}
        {effectiveAction && (
          <section className="space-y-2">
            {!actionAllowed && (
              <p role="alert" className="text-sm text-destructive">
                Thao tác này không còn khả dụng ở trạng thái hiện tại. Phần đang
                nhập vẫn được giữ.
              </p>
            )}
            <TaskActionForm
              key={`${effectiveAction}:${actionInstance}`}
              id={actionId}
              action={effectiveAction}
              title={formTitle}
              reasonLabel={reasonLabel}
              initial={{
                reason,
                assignee: assignee ? Number(assignee) : null,
                reviewer: reviewer ? Number(reviewer) : null,
                manager: manager ? Number(manager) : null,
                side: side === "REQUESTER" ? "REQUESTER" : "SUPPORT",
              }}
              disabled={blocked || !actionAllowed}
              assignments={assignments}
              reviewers={reviewers}
              managers={people.filter((person) => person.canView)}
              onChange={updateActionDraft}
              onSubmit={submitAction}
            />
          </section>
        )}
        <section className="space-y-3" aria-label="Tệp và bằng chứng">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-medium">
              Tệp và bằng chứng
              {data.files.length ? ` (${data.files.length})` : ""}
            </h2>
            {canUpload && <div className="flex flex-wrap gap-2">
              {completion && !pendingUpload && (
                <Button variant="outline" disabled={uploadBlocked} onClick={() => cameraInput.current?.click()}>
                  <Camera aria-hidden /> Chụp ảnh kết quả
                </Button>
              )}
              <Button
                variant="outline"
                disabled={uploadBlocked}
                onClick={() => fileInput.current?.click()}
              >
                {pendingUpload ? "Chọn lại tệp" : completion && t.yeu_cau_anh_ket_qua ? "Chọn ảnh hoặc tệp có sẵn" : "Thêm tệp"}
              </Button>
            </div>}
          </div>
          {t.yeu_cau_anh_ket_qua && (
            <p className="text-sm font-medium">Ảnh kết quả <span className="text-destructive" aria-hidden>*</span>
              <span className="ml-1 text-muted-foreground">Bắt buộc khi báo xong</span>
            </p>
          )}
          {t.bao_xong_luc && (
            <p className="text-sm text-muted-foreground">
              Báo xong lúc {date(t.bao_xong_luc)}
            </p>
          )}
          {data.files.length ? (
            <ul className="space-y-2">
              {data.files.map((f) => {
                const selectable =
                  completion &&
                  f.loai_tep === "BANG_CHUNG" &&
                  !f.su_kien_bao_xong_id &&
                  f.mine;
                const photo = isTaskPhoto(f.mime_type);
                const url = `/media/task-files/${f.id}`;
                return (
                  <li
                    key={f.id}
                    className="flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-sm"
                  >
                    {selectable && (
                      <label className="flex min-h-10 min-w-10 items-center justify-center">
                        <Checkbox
                          checked={evidence.includes(f.id)}
                          disabled={blocked}
                          onCheckedChange={(checked) =>
                            setEvidence((old) =>
                              checked
                                ? [...new Set([...old, f.id])]
                                : old.filter((v) => v !== f.id),
                            )
                          }
                          aria-label={`Gửi bằng chứng ${f.ten_goc}`}
                        />
                      </label>
                    )}
                    {photo && (
                      <button type="button" onClick={() => setPhotoPreview(f)} aria-label={`Xem ảnh ${f.ten_goc}`}
                        className="shrink-0 overflow-hidden rounded-md border focus-visible:ring-2 focus-visible:ring-ring">
                        {/* Private evidence is served directly from the permission-checked media route. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={`${url}?view=1`} alt="" loading="lazy" className="size-14 object-cover" />
                      </button>
                    )}
                    <div className="min-w-0 flex-1">
                      <a
                        href={photo ? `${url}?view=1` : url}
                        onClick={photo ? event => {
                          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                          event.preventDefault();
                          setPhotoPreview(f);
                        } : undefined}
                        className="inline-flex min-h-10 items-center break-words text-primary underline"
                      >
                        {f.ten_goc}
                      </a>
                      <p className="text-xs text-muted-foreground">
                        {f.su_kien_bao_xong_id
                          ? `Đã gửi báo xong · Lần ${f.su_kien_bao_xong?.lan_bao_xong}`
                          : f.loai_tep === "MO_TA"
                            ? "Tệp mô tả"
                            : selectable
                              ? evidence.includes(f.id)
                                ? "Sẽ gửi cùng lần báo xong này"
                                : "Không gửi trong lần này"
                              : "Chưa gửi báo xong"}
                      </p>
                    </div>
                    {photo && (
                      <a
                        className="inline-flex min-h-10 items-center text-primary underline"
                        download
                        href={url}
                      >
                        Tải bản gốc
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              Chưa có tệp đính kèm.
            </p>
          )}
          {canUpload && (
            <div className="space-y-2">
              {completion && (
                <Input ref={cameraInput} type="file" accept="image/jpeg,image/png" capture="environment"
                  aria-label="Chụp bằng camera sau" className="hidden" disabled={uploadBlocked}
                  onChange={event => uploadSelection(event.currentTarget, t.version)} />
              )}
              <Label className="sr-only" htmlFor={`task-file-${id}`}>
                {b.work ? "Thêm bằng chứng" : "Thêm tệp mô tả"}
              </Label>
              <Input
                id={`task-file-${id}`}
                ref={fileInput}
                tabIndex={-1}
                type="file"
                multiple
                accept=".png,.jpg,.jpeg,.pdf,.docx,.xlsx"
                disabled={uploadBlocked}
                className="hidden"
                onChange={event => uploadSelection(event.currentTarget, t.version)}
              />
              <p className="text-xs text-muted-foreground">
                Ảnh, PDF, Word, Excel · tối đa 5 tệp/lần, 10 MiB/tệp.
              </p>
            </div>
          )}
          {fileError && (
            <FailureNotice failure={fileError}>
              {fileError.recovery === "retry" && hasUploadBatch && (
                <Button
                  variant="outline"
                  disabled={pending}
                  onClick={() => {
                    if (uploadBatch.current) runUpload(uploadBatch.current);
                  }}
                >
                  Thử tải lại
                </Button>
              )}
              {fileError.recovery === "retry" &&
                !hasUploadBatch &&
                pendingUpload && (
                  <p className="text-xs text-muted-foreground">
                    Chọn lại tệp {pendingUpload.name} để kiểm tra lần tải trước.
                    Nội dung công việc vẫn được giữ.
                  </p>
                )}
              {fileError.recovery === "reload" && (
                <Button variant="outline" disabled={pending} onClick={refresh}>
                  Kiểm tra tệp đã lưu
                </Button>
              )}
            </FailureNotice>
          )}
          {completion && (
            <fieldset disabled={blocked} className="space-y-2 border-t pt-3">
              {t.che_do_nghiem_thu === "KHONG_CAN" ? (
                <Choice
                  label="Nghiệm thu"
                  value={acceptance}
                  onChange={setAcceptance}
                  options={{
                    KHONG_CAN: "Không cần",
                    NGUOI_YEU_CAU: "Người giao việc nghiệm thu",
                    QUAN_LY: "Quản lý của người giao việc nghiệm thu",
                  }}
                />
              ) : (
                <p className="text-sm">
                  Nghiệm thu:{" "}
                  <strong>
                    {t.nguoi_nghiem_thu?.ho_ten ?? "Người đã được chỉ định"}
                  </strong>
                </p>
              )}
            </fieldset>
          )}
          {!completion && t.trang_thai !== "CHO_NGHIEM_THU" && t.nguoi_nghiem_thu && (
            <p className="text-sm">
              Người nghiệm thu: <strong>{t.nguoi_nghiem_thu.ho_ten}</strong>
            </p>
          )}
        </section>
        <details className="rounded-lg border">
          <summary className="min-h-10 cursor-pointer p-3 text-sm font-medium">
            Thông tin thêm
          </summary>
          <dl className="grid gap-3 px-3 pb-3 text-sm sm:grid-cols-2">
            {[
              ["Phòng nhận việc", t.phong_ho_tro.ten_phong_ban],
              ["Người xử lý", t.nguoi_thuc_hien?.ho_ten ?? t.nguoi_duoc_yeu_cau?.ho_ten ?? "Chưa có người nhận"],
              ...(t.nguoi_nghiem_thu ? [["Người nghiệm thu", t.nguoi_nghiem_thu.ho_ten]] : []),
              ...(!t.han_hoan_thanh ? [["Hạn hoàn thành", "Không đặt hạn"]] : []),
              ["Bắt đầu", date(t.bat_dau_luc)],
              ["Nhận việc", date(t.nhan_luc)],
              ["Báo xong", date(t.bao_xong_luc)],
              ["Nghiệm thu", date(t.nghiem_thu_luc)],
              ["Đóng việc", date(t.dong_luc)],
              [
                "Quản lý bên giao việc",
                t.quan_ly_nguoi_yeu_cau?.ho_ten ?? "Chưa xác định",
              ],
              [
                "Quản lý bên nhận việc",
                t.quan_ly_ben_ho_tro?.ho_ten ?? "Chưa xác định",
              ],
            ].map(([label, v]) => (
              <div key={label}>
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="break-words">{v}</dd>
              </div>
            ))}
            {t.bao_xong_luc && (
              <div>
                <dt className="text-muted-foreground">
                  Từ bắt đầu đến báo xong
                </dt>
                <dd>
                  {(
                    (new Date(t.bao_xong_luc).getTime() -
                      new Date(t.bat_dau_luc).getTime()) /
                    3600000
                  ).toLocaleString("vi-VN", { maximumFractionDigits: 2 })}{" "}
                  giờ
                </dd>
              </div>
            )}
          </dl>
        </details>
        <details className="rounded-lg border">
          <summary className="min-h-10 cursor-pointer p-3 text-sm font-medium">
            Lịch sử xử lý
          </summary>
          <div className="space-y-3 px-3 pb-3">
            <ol aria-label="Dòng thời gian xử lý" className="space-y-0">
              {data.history.map((event) => {
                const before = (event.du_lieu_truoc ?? {}) as Record<
                    string,
                    unknown
                  >,
                  after = (event.du_lieu_sau ?? {}) as Record<string, unknown>;
                const Icon = historyIcons[event.hanh_dong];
                const recipient = event.hanh_dong === "CHUYEN_DICH" && typeof after.nguoi_duoc_yeu_cau_id === "number"
                  ? participantNames.get(after.nguoi_duoc_yeu_cau_id)
                  : undefined;
                let eventLabel = TASK_EVENTS[event.hanh_dong];
                if (after.ban_giao === true) {
                  eventLabel = recipient ? `Bàn giao công việc cho ${recipient}` : "Bàn giao công việc";
                } else if (recipient) {
                  if (before.trang_thai === "TU_CHOI") eventLabel = `Phân công lại cho ${recipient}`;
                  else if (before.nguoi_duoc_yeu_cau_id) eventLabel = `Đổi người nhận sang ${recipient}`;
                  else eventLabel = `Giao việc cho ${recipient}`;
                }
                return (
                  <li
                    key={event.id}
                    className="relative min-w-0 space-y-1 pb-4 pl-10 text-sm before:absolute before:bottom-0 before:left-[13px] before:top-7 before:border-l-2 before:border-border last:pb-0 last:before:hidden"
                  >
                    <span aria-hidden="true" className="absolute left-0 top-0 grid size-7 place-items-center rounded-full border bg-muted text-foreground">
                      <Icon className="size-3.5" />
                    </span>
                    <p className="font-medium">
                      {eventLabel}
                      {event.lan_bao_xong ? ` · Lần ${event.lan_bao_xong}` : ""}
                    </p>
                    <p className="text-muted-foreground">
                      {event.nhan_su_thao_tac.ho_ten} ·{" "}
                      <time dateTime={new Date(event.created_at).toISOString()}>{date(event.created_at)}</time>
                    </p>
                    {event.ly_do && (
                      <p className="whitespace-pre-wrap break-words">
                        {event.ly_do}
                      </p>
                    )}
                    {event.hanh_dong !== "TAO" && (
                      <details>
                        <summary className="min-h-10 cursor-pointer py-2 text-muted-foreground">
                          Nội dung thay đổi
                        </summary>
                        <ul className="space-y-1 py-2">
                          {Object.entries(changeLabels)
                            .filter(
                              ([key]) =>
                                key in after &&
                                JSON.stringify(before[key]) !==
                                  JSON.stringify(after[key]),
                            )
                            .map(([key, label]) => (
                              <li
                                key={key}
                                className="whitespace-pre-wrap break-words"
                              >
                                {label}: {value(key, before[key])} →{" "}
                                {value(key, after[key])}
                              </li>
                            ))}
                          {event.hanh_dong === "THEM_TEP" && (
                            <li>
                              Thêm tệp:{" "}
                              {String(
                                (after.file as { name?: string })?.name ??
                                  "Tệp đính kèm",
                              )}
                            </li>
                          )}
                        </ul>
                      </details>
                    )}
                  </li>
                );
              })}
            </ol>
            {data.historyPages > 1 && (
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  disabled={pending || historyPage === 1}
                  onClick={() => setHistoryPage((p) => p - 1)}
                >
                  Mới hơn
                </Button>
                <Button
                  variant="outline"
                  disabled={pending || historyPage >= data.historyPages}
                  onClick={() => setHistoryPage((p) => p + 1)}
                >
                  Cũ hơn
                </Button>
              </div>
            )}
          </div>
        </details>
      </div>
      {!readOnly && !staleProposal && <footer
        className="shrink-0 space-y-3 border-t bg-background pt-3"
        aria-label="Thao tác công việc"
      >
        {actionError && (
          <div ref={actionFailure} tabIndex={-1} className="outline-none">
            <FailureNotice failure={actionError}>
              {operationRetry && (
                <p className="text-xs text-muted-foreground">
                  Kiểm tra kết quả lần gửi trước khi sửa tiếp. Thao tác này giữ
                  nguyên nội dung đã gửi.
                </p>
              )}
              {conflict && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    disabled={pending}
                    onClick={() =>
                      start(async () => {
                        if (await reload()) {
                          setConflictReviewed(true);
                          scroller.current?.scrollTo({ top: 0 });
                        }
                      })
                    }
                  >
                    Xem cập nhật
                  </Button>
                  {conflictReviewed &&
                    operation &&
                    data.task.version > operation.version && (
                      <Button
                        variant="outline"
                        disabled={pending}
                        onClick={() => {
                          if (
                            !window.confirm(
                              "Giữ phần đang nhập và dùng bản công việc hiện tại? Hãy kiểm tra người xử lý và trạng thái trước khi gửi lại.",
                            )
                          )
                            return;
                          setEditVersion(data.task.version);
                          setOperation(null);
                          setActionError(null);
                          setConflictReviewed(false);
                        }}
                      >
                        Dùng bản mới
                      </Button>
                    )}
                </div>
              )}
              {actionError.recovery === "sign_in" && (
                <Link
                  href="/login"
                  className="inline-flex min-h-10 items-center text-primary underline"
                >
                  Đăng nhập lại
                </Link>
              )}
            </FailureNotice>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span role="status" className="text-xs text-muted-foreground">
            {pending
              ? activity || "Đang xử lý…"
              : missingPhoto
                ? requiredPhotoMessage
              : dirty
                ? "Chưa gửi"
                : ""}
          </span>
          <div className="ml-auto flex flex-wrap gap-2">
            {(edit || actionForm) && (
              <Button
                variant="ghost"
                tone="neutral"
                disabled={pending || operationRetry || Boolean(pendingUpload)}
                onClick={discard}
              >
                {edit ? "Bỏ chỉnh sửa" : "Bỏ thao tác"}
              </Button>
            )}
            {!edit && !effectiveAction && b.receive && (
              <Button
                variant="ghost"
                tone="danger"
                disabled={blocked}
                onClick={() => openAction("TU_CHOI_YEU_CAU")}
              >
                <X aria-hidden /> Từ chối yêu cầu
              </Button>
            )}
            {!edit && !effectiveAction && b.accept && (
              <Button
                variant="outline"
                tone="warning"
                disabled={blocked}
                onClick={() => openAction("YEU_CAU_BO_SUNG")}
              >
                <RotateCcw aria-hidden /> Yêu cầu bổ sung
              </Button>
            )}
            {operationRetry ? (
              <Button
                tone="info"
                disabled={pending || needsRefresh}
                onClick={() => {
                  if (operation) sendOperation(operation);
                }}
              >
                Kiểm tra lần gửi
              </Button>
            ) : (
              primaryButton && (
                <Button
                  ref={primaryButtonRef}
                  type={edit || effectiveAction ? "submit" : "button"}
                  form={edit ? editId : effectiveAction ? actionId : undefined}
                  tone={primaryButton.tone}
                  variant={effectiveAction === "HUY" || primaryButton.tone === "warning" ? "outline" : "default"}
                  disabled={blocked || conflict || missingPhoto || (edit && !b.edit)}
                  onClick={() => {
                    if (edit || effectiveAction) return;
                    if (b.receive) act("NHAN");
                    else if (b.work)
                      act("BAO_XONG", {
                        evidenceIds: evidence,
                        ...(t.che_do_nghiem_thu === "KHONG_CAN"
                          ? { addAcceptance: acceptance }
                          : {}),
                      });
                    else if (b.accept) act("NGHIEM_THU");
                  }}
                >
                  <primaryButton.icon aria-hidden />
                  {pending ? activity || "Đang xử lý…" : primaryButton.label}
                </Button>
              )
            )}
          </div>
        </div>
      </footer>}
      <Dialog open={Boolean(photoPreview)} onOpenChange={open => { if (!open) setPhotoPreview(null); }}>
        {photoPreview && <DialogContent className="w-[95vw] sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle className="break-all pr-6">{photoPreview.ten_goc}</DialogTitle>
            <DialogDescription>{photoPreview.su_kien_bao_xong
              ? `Ảnh kết quả · Lần báo xong ${photoPreview.su_kien_bao_xong.lan_bao_xong}`
              : photoPreview.loai_tep === "MO_TA" ? "Ảnh mô tả công việc" : "Ảnh kết quả công việc"}</DialogDescription>
          </DialogHeader>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/media/task-files/${photoPreview.id}?view=1`} alt={photoPreview.ten_goc} className="mx-auto max-h-[70dvh] max-w-full object-contain" />
        </DialogContent>}
      </Dialog>
      <Dialog open={cancelReason !== null && effectiveAction === "HUY" && actionAllowed} onOpenChange={open => {
        if (!open) setCancelReason(null);
      }}>
        <DialogContent showCloseButton={false} onCloseAutoFocus={event => {
          event.preventDefault();
          primaryButtonRef.current?.focus();
        }}>
          <DialogHeader>
            <DialogTitle>Hủy công việc này?</DialogTitle>
            <DialogDescription>Lịch sử và tệp của công việc sẽ được giữ.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild><Button type="button" variant="ghost" tone="neutral">Quay lại</Button></DialogClose>
            <Button type="button" tone="danger" disabled={blocked} onClick={() => {
              if (cancelReason === null) return;
              act("HUY", { reason: cancelReason });
              setCancelReason(null);
            }}>
              <CircleX aria-hidden /> Hủy công việc
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const actionFields = z.object({
  reason: TaskMutationSchema.shape.reason.removeDefault(),
  assignee: TaskMutationSchema.shape.targetId.unwrap().nullable(),
  reviewer: TaskMutationSchema.shape.personId.unwrap().nullable(),
  manager: TaskMutationSchema.shape.personId.unwrap().nullable(),
  side: TaskMutationSchema.shape.managerSide.unwrap(),
});
type ActionValues = z.infer<typeof actionFields>;
type ActionPerson = {
  id: number;
  name: string;
  code?: string;
  department?: string;
};
function TaskActionForm({
  id,
  action,
  title,
  reasonLabel,
  initial,
  disabled,
  assignments,
  reviewers,
  managers,
  onChange,
  onSubmit,
}: {
  id: string;
  action: string;
  title: string;
  reasonLabel: string;
  initial: ActionValues;
  disabled: boolean;
  assignments: ActionPerson[];
  reviewers: ActionPerson[];
  managers: ActionPerson[];
  onChange: (values: ActionValues) => void;
  onSubmit: (values: ActionValues) => void;
}) {
  const schema = actionFields.superRefine((value, ctx) => {
    const issue = (path: keyof ActionValues, message: string) =>
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
    if (!value.reason.trim())
      issue(
        "reason",
        `Nhập ${(reasonLabel ?? "lý do").toLowerCase()}.`,
      );
    if (
      (action === "CHUYEN_DICH" || action === "BAN_GIAO") &&
      value.assignee === null
    )
      issue("assignee", "Chọn nhân viên được giao.");
    if (action === "DOI_NGUOI_NGHIEM_THU" && value.reviewer === null)
      issue("reviewer", "Chọn người nghiệm thu thay thế.");
    if (action === "DOI_QUAN_LY" && value.manager === null)
      issue("manager", "Chọn quản lý thay thế.");
  });
  const form = useForm<ActionValues>({
    resolver: zodResolver(schema),
    defaultValues: initial,
  });
  const values = useWatch({ control: form.control });
  useEffect(() => {
    onChange(form.getValues());
  }, [values, form, onChange]);
  function personField(
    name: "assignee" | "reviewer" | "manager",
    label: string,
    choices: ActionPerson[],
  ) {
    return (
      <FormField
        control={form.control}
        name={name}
        render={({ field }) => (
          <FormItem>
            <FormLabel required>{label}</FormLabel>
            <FormControl>
              <SearchableSelect
                label={label}
                ref={field.ref}
                onBlur={field.onBlur}
                value={field.value === null ? "" : String(field.value)}
                onValueChange={(value) =>
                  field.onChange(value ? Number(value) : null)
                }
                options={choices.map((person) => ({
                  value: String(person.id),
                  label: person.name,
                  description: person.department ?? person.code,
                }))}
              />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    );
  }
  return (
    <Form {...form}>
      <form
        id={id}
        noValidate
        onSubmit={form.handleSubmit(onSubmit)}
        className="space-y-3 rounded-lg border p-3"
      >
        <h2 className="font-medium">{title}</h2>
        <FormRequiredHint />
        <fieldset disabled={disabled} className="space-y-3">
          {action === "TU_CHOI_CA_NHAN" && (
            <p className="text-sm text-muted-foreground">
              Yêu cầu vẫn chờ quản lý phân công.
            </p>
          )}
          {(action === "CHUYEN_DICH" || action === "BAN_GIAO") && (
            <>
              {personField("assignee", "Nhân viên được giao", assignments)}
              <p className="text-xs text-muted-foreground">
                {assignments.length
                  ? "Người được giao cần xác nhận nhận việc."
                  : "Chưa có nhân viên trong phòng đủ điều kiện nhận việc."}
              </p>
            </>
          )}
          {action === "DOI_NGUOI_NGHIEM_THU" && (
            <>
              {personField("reviewer", "Người nghiệm thu thay thế", reviewers)}
              <p className="text-xs text-muted-foreground">
                Người giao việc hoặc quản lý hiện hành có quyền nghiệm thu.
              </p>
            </>
          )}
          {action === "DOI_QUAN_LY" && (
            <>
              <FormField
                control={form.control}
                name="side"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Quản lý cần bàn giao</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger
                          ref={field.ref}
                          onBlur={field.onBlur}
                          className="min-h-10 w-full"
                        >
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="REQUESTER" className="min-h-10">
                          Bên giao việc
                        </SelectItem>
                        <SelectItem value="SUPPORT" className="min-h-10">
                          Bên nhận việc
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              {personField("manager", "Quản lý thay thế", managers)}
            </>
          )}
          <FormField
            control={form.control}
            name="reason"
            render={({ field }) => (
              <FormItem>
                <FormLabel required>{reasonLabel}</FormLabel>
                <FormControl>
                  <Textarea {...field} maxLength={2000} className="text-base" />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </fieldset>
      </form>
    </Form>
  );
}
