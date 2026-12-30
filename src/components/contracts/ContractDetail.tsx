"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Popover as PopoverPrimitive } from "radix-ui";
import { changeContractCommentVisibility, commentContract, getContractWordSelection, negotiateContract } from "@/actions/contract-review";
import { saveNegotiationDraft } from "@/actions/contract-negotiation-draft";
import { createRequestId } from "@/lib/request-id";
import { Archive, ArrowLeft, ArrowUp, CircleStop, Clock3, Download, FileText, FileUp, QrCode, RotateCcw, Send, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger } from "@/components/ui/select";
import { archiveHasWarnings, CONTRACT_STATUS, contractVersionName, contractWordAnchorError, contractWordType, type ContractAnchor, type ContractComment, type ContractDetailData, type NegotiationEdit } from "@/lib/contract";
import { contractVersionPath } from "@/lib/contract-link";
import { returnLabel } from "@/lib/return-navigation";
import { contractSuggestionText } from "@/lib/validations/contract";
import { cn } from "@/lib/utils";
import { ContractActionDialog, type ContractAction } from "./ContractActionDialog";
import { ContractApprovalBar } from "./ContractApprovalBar";
import { assessmentStep } from "./ContractAssessment";
import { ContractAi } from "./ContractAi";
import { ContractArchivePanel } from "./ContractArchivePanel";
import { useScanComparison } from "./useScanComparison";
import { ContractComparison } from "./ContractComparison";
import { ContractDraftDialog } from "./ContractDraftDialog";
import { ContractFilePicker } from "./ContractFilePicker";
import { useContractAttachments } from "./ContractAttachments";
import { useLegalWordMenu } from "./ContractLegalWordMenu";
import { ContractLifecycleMenu } from "./ContractLifecycleMenu";
import { ContractNegotiation, DiscardNegotiationDialog, type NegotiationTools } from "./ContractNegotiation";
import { ContractChangeHistory, ContractNegotiationChanges, type ChangeAction } from "./ContractNegotiationChanges";
import { contractChangeGroups, type ChangeOrigin } from "./contract-change-groups";
import { ContractPdf, type CommentFocus, type ReadingPosition, type SuggestionDraft } from "./ContractPdf";
import { ContractPreviewSync, readContractPdfWarning, useContractPreview } from "./ContractPreviewSync";
import { ContractReviewPanel } from "./ContractReviewPanel";
import { ContractSigning } from "./ContractSigning";
import { formatDeadline } from "@/lib/contract-deadlines";
import { ContractStatusBadge } from "./ContractStatusBadge";
import { inactiveContractStep } from "./contract-progress";
import { detailHref, formatAmount, formatContractDate, multiLineSelection, reviewDocumentName, reviewWordCopies, reviewWordEntries } from "./contract-view";

type Props = { data: ContractDetailData };
type DetailProps = Props & {qrVersion?: number; qrPrintId?: number};
type Selection = {version:number; printId?:number; legal?:"draft" | "issued" | "submitted"; reviewPdfId?:number};

function scrollToContractTop() {
  const instant = window.matchMedia("(prefers-reduced-motion: reduce)").matches || window.scrollY > 3 * window.innerHeight;
  window.scrollTo({top: 0, behavior: instant ? "instant" : "smooth"});
}

export function ContractDetail({ data, qrVersion, qrPrintId }: DetailProps) {
  // Giữ yêu cầu đọc tệp khi chuyển từ bản đã trình sang bản bổ sung.
  const [autoRead, setAutoRead] = useState<number>();
  // Khi nhập tệp rồi đối chiếu liên tiếp, giữ chỉ báo đang xử lý qua lần tải lại dữ liệu giữa hai thao tác.
  const step = data.archive && !["HOAN_THANH","DA_HUY"].includes(data.status) ? "archive" : data.status;
  // Đổi tệp từ QR tạo lại Workspace. Lựa chọn tab chỉ phụ thuộc hồ sơ và bước xử lý.
  // Lần lưu đầu chuyển sang nháp, vẫn giữ vị trí đọc và chế độ sửa trên bản gốc.
  const stage = data.negotiationDraft && data.negotiationDraft.source !== "word" ? "ready" : data.phase4?.stage;
  // Đổi tệp cả khi đã có bản Word bên ngoài. Không dùng lại vị trí đánh dấu của lần tải trước.
  const scope = [data.id, step, data.round, data.version, stage, data.hasSupplementFile,
    stage === "external" ? data.workingFile?.id : undefined, data.legalWord?.draft?.pdfId].join("/");
  const [choice, setChoice] = useState<{scope: string; tab: string}>();
  return <Workspace key={[scope, qrVersion, qrPrintId].join("/")}
    selectedTab={choice?.scope === scope ? choice.tab : undefined} setTab={tab => setChoice({scope, tab})}
    data={data} qrVersion={qrVersion} qrPrintId={qrPrintId} autoRead={autoRead} setAutoRead={setAutoRead} />;
}

function Workspace({ data, qrVersion, qrPrintId, autoRead, setAutoRead, selectedTab, setTab }: DetailProps & {
  autoRead?: number; setAutoRead: (fileId?: number) => void;
  selectedTab?: string; setTab: (tab: string) => void;
}) {
  const router = useRouter();
  const { id, revision, title, number, type, partner, taxCode, amount, currency, signedOn, validFrom, validTo } = data;
  const negotiating = data.status === "THUONG_THAO" && data.canNegotiate;
  const stage = data.phase4?.stage;
  const confirming = negotiating && (stage === "decide" || stage === "seal");
  // Khi xác nhận, chỉ đối chiếu bản đã trình cùng các chỉnh sửa của người thẩm định.
  const initialDraft = data.status === "NHAP" || data.status === "DA_CAT";
  const draft = initialDraft || (data.status === "BO_SUNG" && data.hasSupplementFile)
    || (negotiating && stage === "external");
  const currentVersion = draft ? 0 : data.version;
  // Cùng số V nhưng bản đã duyệt, bản trình ký và từng tệp kèm theo có nội dung PDF riêng.
  const prints = data.signing?.files ?? [];
  const mainPrintId = prints[0]?.id;
  const {scan, report, reportId} = data.archive ?? {};
  const comparison = useScanComparison(id);
  const defaultFileId = data.status === "HOAN_THANH" && scan ? scan.id : mainPrintId;
  const [selected, setSelected] = useState<Selection>({version: qrVersion ?? currentVersion, printId: qrVersion ? qrPrintId : defaultFileId});
  const version = selected.version || currentVersion;
  const print = scan && scan.id === selected.printId ? scan : prints.find(f => f.id === selected.printId);
  const [reportView, setReportView] = useState<{id:number;open:boolean}>();
  const showingReport = !!(report && scan && reportId && !qrVersion && (reportView?.id === reportId
    ? reportView.open : data.status === "CHO_LUU_TRU" || data.status === "CHO_XAC_NHAN_LAI"));
  const [editingDraft, setEditingDraft] = useState(false);
  const negotiationInput = useRef<HTMLInputElement>(null);
  const [inspectingVersion, setInspectingVersion] = useState<number>();
  const [discard, setDiscard] = useState<{edit?:NegotiationEdit; revision:number}>();
  const header = useRef<HTMLElement>(null);
  const [showTop, setShowTop] = useState(false);
  useEffect(() => {
    if (!header.current) return;
    const offset = 4 * parseFloat(getComputedStyle(document.documentElement).fontSize);
    const observer = new IntersectionObserver(([entry]) => {
      setShowTop(entry.boundingClientRect.bottom <= offset);
    }, {rootMargin: `-${offset}px 0px 0px`});
    observer.observe(header.current);
    return () => observer.disconnect();
  }, []);
  const [action, setAction] = useState<ContractAction>();
  const replying = action?.type === "comment" ? action.parent : undefined;
  const [replyLocked, setReplyLocked] = useState(false);
  const [focus, setFocus] = useState<CommentFocus>();
  // Thu khung ngay tại chỗ. Chỉ lần chọn mới tạo focus mới và đưa PDF tới đoạn cần xem.
  const [collapsedFocus, setCollapsedFocus] = useState<CommentFocus>();
  const collapsed = collapsedFocus === focus;
  const collapseInline = () => setCollapsedFocus(focus);
  const saving = useRef(false);
  const [working, setWorking] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const busy = working || refreshing;
  const [exportError, setExportError] = useState<{revision: number; message: string}>();
  const exportRequest = useRef<{revision: number; requestId: string} | null>(null);
  const [writing, setWriting] = useState<SuggestionDraft>();
  const [zooms, setZooms] = useState<Record<number, number>>({});
  const positions = useRef<Record<string, ReadingPosition>>({});
  const getPosition = useCallback((key: string) => positions.current[key], []);
  const rememberPosition = useCallback((key: string, point: ReadingPosition) => { positions.current[key] = point; }, []);
  const preview = useContractPreview(data);
  const previewReason = preview.status === "ready" ? null
    : preview.status === "pending" ? "Chờ bản PDF mới để tiếp tục trình duyệt."
    : preview.status === "stale" ? "Tải lại hồ sơ để xem nháp mới trước khi trình."
    : "Hãy thử tạo lại bản PDF trước khi trình duyệt.";
  const previewBlocked = draft && (data.canEdit || negotiating) && previewReason;
  const reload = () => startRefresh(() => router.refresh());
  const attachments = useContractAttachments({data, busy, setWorking, onSaved:reload});
  // QR luôn trỏ tới bản đã trình. Khi lưu bản nháp mới từ QR, mở hồ sơ để xem đúng bản vừa lưu.
  const showSavedDraft = useCallback(() => {
    if (qrVersion) router.replace(detailHref(id, data.backHref), {scroll:false});
  }, [qrVersion, router, id, data.backHref]);
  const submitted = data.versions.find(v => v.version === version);
  // Mỗi lượt thẩm định có một cặp PDF trước/sau riêng dù cùng số phiên bản.
  const currentLegal = version === data.version ? data.legalWord : undefined;
  const latestWord = currentLegal ?? submitted?.legalWord;
  const reviewCopies = reviewWordCopies(latestWord);
  const legalWord = selected.reviewPdfId
    ? reviewCopies.find(word => word.draft?.pdfId === selected.reviewPdfId) : latestWord;
  const legalView = !print && !qrVersion && legalWord?.draft && inspectingVersion === undefined
    ? selected.legal ?? (currentLegal?.draft ? "draft" : "submitted") : "submitted";
  const legalFile = legalView === "submitted" ? undefined : legalWord?.[legalView];
  const file = print ? {...print, mime:"application/pdf"} : legalFile ?? submitted ?? data.workingFile;
  const previewId = print?.id ?? legalFile?.pdfId ?? submitted?.pdfId ?? data.workingFile?.id;
  const sourceId = print?.id ?? legalFile?.sourceId ?? submitted?.sourceId ?? data.workingFile?.id;
  const editable = data.canEdit && version === currentVersion && (data.status === "NHAP" || data.status === "BO_SUNG");
  const viewingDraft = negotiating && stage === "external" && !version;
  // Nháp thương thảo dùng số 0 trong bộ chọn, nhưng ý kiến thuộc lượt của bản đã trình.
  const draftPdfId = negotiating && stage === "external" ? data.workingFile?.pdfId : undefined;
  const comments = print ? [] : data.comments.filter(c => viewingDraft
    ? !!draftPdfId && c.pdfId === draftPdfId && c.version === data.version
    : c.version === version && (!draftPdfId || c.pdfId !== draftPdfId) &&
      (!latestWord?.draft || (c.pdfId ?? submitted?.pdfId) === previewId));
  const currentCopy = currentLegal?.draft ? legalView === "draft" && legalWord === currentLegal : !legalFile;
  const viewingOther = version !== currentVersion || (!!mainPrintId && !print) ||
    !currentCopy;
  const fromQr = !editingDraft && qrVersion === version && qrPrintId === print?.id;
  const readingOldQr = fromQr && viewingOther;
  const latest = version > 0 && version === data.version && !readingOldQr && !print && inspectingVersion === undefined && currentCopy;
  const legacyDraft = !!data.negotiationDraft && data.negotiationDraft.source !== "word";
  const negotiationFile = negotiating && !viewingOther && !print && inspectingVersion === undefined &&
    (stage === "ready" || stage === "external");
  const negotiationWord = negotiationFile && !legacyDraft && file?.mime === contractWordType;
  const canComment = data.canComment && (negotiationWord || (latest && (!negotiating || !viewingOther)));
  const canSuggest = canComment && (data.canReview || negotiationWord);
  const canStart = negotiating && !readingOldQr && !print && ((stage === "ready" && !viewingOther && file?.mime !== contractWordType) ||
    (stage === "external" && data.negotiationDraft?.baseVersion === data.version && data.negotiationDraft.source !== "word"));
  const editingNegotiation = editingDraft && canStart && latest;
  const comparingDraft = viewingDraft || editingNegotiation || inspectingVersion === 0;
  const target = inspectingVersion ? data.versions.find(v => v.version === inspectingVersion) : submitted;
  const changeTitle = legalFile ? "Thay đổi của " + (legalWord?.role ?? "Pháp chế") : undefined;
  const changes = legalFile ? legalWord?.changes : comparingDraft ? data.negotiationDraft : target?.negotiationChanges;
  const activeId = focus && "changeId" in focus ? focus.changeId : undefined;
  const viewingOriginal = editingNegotiation || inspectingVersion !== undefined || legalView === "issued";
  const displayedChanges = !print && !viewingOriginal ? changes?.edits : undefined;
  const activeChange = activeId ? displayedChanges?.find(e => e.id === activeId) : undefined;
  const changeGroups = useMemo(() => contractChangeGroups(data, qrVersion), [data, qrVersion]);
  // Gửi thẩm định lại cùng tệp không tạo phiên bản mới. Lấy loại bản theo cùng quy tắc với danh sách phiên bản.
  const showChangesTab = !print && (changeGroups.length > 0 || !!legalFile || comparingDraft || !!changes ||
    (!!target && contractVersionName(data, target.version).startsWith("Bản sau thương thảo")));
  const autoTab = qrVersion ? "info" : legalFile ? "changes" : data.status === "BO_SUNG" || confirming ? "comments"
    : showChangesTab && (viewingDraft || data.status === "THAM_DINH_LAI") ? "changes" : draft ? "info" : "history";
  const tab = selectedTab === "changes" && !showChangesTab ? "info" : selectedTab ?? autoTab;
  const info = fromQr && submitted ? submitted.snapshot : data;
  const canUpload = editable && (data.status === "NHAP" ? !file : !data.mandatoryChanges && !currentLegal?.draft);

  const currentName = reviewDocumentName(data);
  const pendingName = stage === "external" ? "Bản sau thương thảo" : "Bản bổ sung";

  function canLeaveSuggestion(keepReply = false) {
    if (saving.current || busy) toast.info("Vui lòng đợi thao tác trước hoàn tất.");
    else if (writing) toast.info("Hãy lưu hoặc hủy chỉnh sửa đang viết trước khi chuyển sang thao tác khác.");
    else if (replying && !keepReply && replyLocked) {
      setTab("comments");
      setFocus({id:replying.id, target:"comment"});
      toast.info("Hãy gửi hoặc hủy phản hồi đang viết trước khi chuyển sang thao tác khác.");
    } else {
      if (replying && !keepReply) setAction(undefined);
      return true;
    }
    return false;
  }
  function choose(value: number, showComments = false, printId?: number, legal?: Selection["legal"], reviewPdfId?:number) {
    if (!canLeaveSuggestion()) return;
    setEditingDraft(false);
    setInspectingVersion(undefined);
    if (qrVersion && (value !== qrVersion || printId !== qrPrintId || (currentLegal?.draft && !legal))) {
      // Không để địa chỉ mã QR cũ trên thanh trình duyệt khi chuyển sang bản khác.
      const target = data.versions.find(item => item.version === value);
      const href = value === currentVersion && printId === defaultFileId ? detailHref(id, data.backHref)
        : target && contractVersionPath(id, target.id, printId ?? target.pdfId);
      if (href) {
        setTab(showComments ? "comments" : tab);
        startRefresh(() => router.replace(href, {scroll:false}));
      }
      return;
    }
    if (value === 0) preview.showNow();
    setSelected({version:value, printId, legal, reviewPdfId});
    setFocus(undefined);
    if (showComments) setTab("comments");
  }
  function openNegotiationEditor() {
    if (!canStart || !canLeaveSuggestion()) return;
    setEditingDraft(true);
    setSelected({version:data.version, printId:undefined});
    setInspectingVersion(undefined);
    if (viewingDraft && activeChange) {
      setWriting({anchor:activeChange.anchor, negotiationEdit:activeChange, negotiationRevision:revision});
      setFocus({id:0, target:"document", anchor:activeChange.anchor});
    } else setFocus(undefined);
    setTab("changes");
  }

  function locateChange(edit: NegotiationEdit, action: ChangeAction, origin?: ChangeOrigin) {
    const comparison = origin?.changes ?? changes;
    const fromLegal = origin ? origin.kind === "legal" : !!legalFile;
    const reviewPdfId = fromLegal ? origin?.draftPdfId ?? legalWord?.draft?.pdfId : undefined;
    const newVersion = origin?.version ?? (comparingDraft ? 0 : target?.version);
    if (!comparison || newVersion === undefined || !canLeaveSuggestion()) return;
    if (action === "view") {
      // Tọa độ trước khi dàn lại trang chỉ được dùng khi mở bản gốc.
      if (!newVersion) preview.showNow();
      setEditingDraft(false);
      setInspectingVersion(undefined);
      setSelected({version:newVersion, legal:fromLegal ? "draft" : "submitted", reviewPdfId});
      const anchor = edit.after?.[0];
      setFocus(anchor ? {id:0, target:"document", anchor, changeId:edit.id}
        : {id:0, target:"missing", changeId:edit.id});
    } else {
      if (fromLegal ? !legalWord?.issued : !data.versions.some(v => v.version === comparison.baseVersion)) {
        toast.error("Không tìm thấy bản gốc để đối chiếu.");
        return;
      }
      setEditingDraft(false);
      setInspectingVersion(fromLegal ? undefined : newVersion);
      setSelected(fromLegal ? {version:newVersion, legal:"issued", reviewPdfId} : {version:comparison.baseVersion});
      setFocus(edit.anchor.rects.length ? {id:0, target:"document", anchor:edit.anchor, changeId:edit.id}
        : {id:0, target:"missing", changeId:edit.id});
    }
    setTab("changes");
  }

  function discardDraftEdit() {
    if (writing?.negotiationEdit && writing.negotiationRevision !== undefined) {
      setDiscard({edit:writing.negotiationEdit, revision:writing.negotiationRevision});
    }
  }

  async function removeNegotiationChange() {
    if (!discard || saving.current || busy) return;
    saving.current = true;
    setWorking(true);
    try {
      const result = await saveNegotiationDraft({id, revision:discard.revision, version:data.version, requestId:createRequestId(),
        ...(discard.edit ? {action:"remove", editId:discard.edit.id} : {action:"discard"})});
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      setDiscard(undefined);
      setWriting(undefined);
      setFocus(undefined);
      if (!result.draft) {
        setSelected({version:data.version, printId:undefined});
        setEditingDraft(false);
        setTab("info");
      }
      toast.success(result.draft ? "Đã bỏ chỉnh sửa." : "Đã trở về bản đã chốt.");
      reload();
    } catch {
      toast.error("Chưa xác nhận được kết quả. Hãy tải lại hồ sơ để kiểm tra.");
    } finally {
      saving.current = false;
      setWorking(false);
    }
  }

  function read(id: number) {
    setTab("comments");
    setFocus({id, target: "comment"});
  }
  function locate(comment: ContractComment) {
    const item = data.versions.find(v => v.version === comment.version);
    if (!item) return;
    setEditingDraft(false);
    setInspectingVersion(undefined);
    const legal = (item.version === data.version ? data.legalWord : undefined) ?? item.legalWord;
    if (draftPdfId && comment.pdfId === draftPdfId) {
      preview.showNow();
      setSelected({version:0});
    } else if (legal?.draft) {
      const copy = reviewWordCopies(legal).find(word => word.draft?.pdfId === comment.pdfId);
      setSelected({version:comment.version, legal:copy ? "draft" : "submitted", reviewPdfId:copy?.draft?.pdfId});
    } else if (comment.anchor) setSelected({version:comment.version});
    if (!comment.anchor) {
      setFocus({id:comment.id, target:"top"});
      scrollToContractTop();
      return;
    }
    setFocus({id:comment.id, target:"document", anchor:comment.anchor});
  }
  function replyTo(parent: ContractComment) {
    if (!canComment || parent.parentId || parent.deleted || !comments.some(c => c.id === parent.id) ||
        !canLeaveSuggestion(replying?.id === parent.id)) return;
    setTab("comments");
    if (parent.anchor) locate(parent);
    else read(parent.id);
    setAction({type:"comment", parent});
  }
  async function changeComment(comment: ContractComment, restoreAt?: string) {
    if (saving.current || busy || !comment.canDelete || !comment.updatedAt) return;
    // Cho xóa ngay cả khi đang sửa lại chính đề xuất này. Giữ phần nhập của các mục khác.
    if (!restoreAt && replying?.id === comment.id && replyLocked && !canLeaveSuggestion()) return;
    saving.current = true;
    setWorking(true);
    const pending = toast.loading(restoreAt ? "Đang khôi phục ý kiến…" : "Đang xóa ý kiến…");
    try {
      const result = await changeContractCommentVisibility({
        id, revision, version:comment.version, commentId:comment.id,
        action:restoreAt ? "restore" : "delete", updatedAt:restoreAt ?? comment.updatedAt,
      });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      if (restoreAt) {
        toast.success("Đã khôi phục ý kiến.");
        return;
      }
      setWriting(current => current?.original?.id === comment.id ? undefined : current);
      setAction(current => current?.type === "comment" && current.parent?.id === comment.id ? undefined : current);
      setFocus(current => current?.id === comment.id ? undefined : current);
      toast.success("Đã xóa ý kiến.", {
        duration: 8000,
        action: result.updatedAt ? {label:"Hoàn tác", onClick:event => {
          if (saving.current) {
            event.preventDefault();
            toast.info("Hãy đợi thao tác đang lưu hoàn tất rồi bấm Hoàn tác.");
            return;
          }
          void changeComment(comment, result.updatedAt);
        }} : undefined,
      });
    } catch {
      toast.error("Chưa xác nhận được kết quả. Hãy tải lại hồ sơ để kiểm tra.");
    } finally {
      toast.dismiss(pending);
      saving.current = false;
      setWorking(false);
    }
  }
  function editSuggestion(comment: ContractComment) {
    if (!canSuggest || !comments.some(c => c.id === comment.id) || !comment.suggestion?.canEdit ||
        !comment.updatedAt || !comment.anchor?.quote || !canLeaveSuggestion()) return;
    // Giữ nguyên vị trí và mốc cập nhật tại lúc mở, kể cả khi dữ liệu hồ sơ được làm mới.
    setWriting({anchor: comment.anchor, original: {...comment, updatedAt:comment.updatedAt}});
    setTab("comments");
    locate(comment);
  }
  async function changeWriting(draft?: SuggestionDraft) {
    if (!draft) return setWriting(undefined);
    if (!canLeaveSuggestion()) return;
    const next = editingNegotiation ? {...draft, negotiationRevision:revision} : draft;
    const {anchor} = draft;
    if (file?.mime !== contractWordType || draft.original || draft.negotiationEdit || !anchor.quote)
      return setWriting(next);

    // Vẫn mở ô nhập ngay. Chỉ Word mới biết dòng nào trên PDF bắt đầu đoạn mới.
    const initial = {...next, anchor:{...anchor, quote:contractSuggestionText(anchor.quote)}};
    if (!multiLineSelection(anchor)) return setWriting(initial);
    const pending = {...initial, loadingQuote:true};
    setWriting(pending);
    const quote = await getContractWordSelection({id, version:data.version, anchor}).catch(() => null);
    // Không mở lại khung đã hủy hoặc cập nhật nhầm vùng vừa chọn sau đó.
    setWriting(current => current !== pending ? current : quote ? {...next, anchor:{...anchor, quote}} : initial);
  }
  async function saveSuggestion(anchor: ContractAnchor, replacement: string, reason: string) {
    if (saving.current || busy) return "Vui lòng đợi thao tác trước hoàn tất.";
    saving.current = true;
    setWorking(true);
    try {
      if (writing?.negotiationRevision !== undefined) {
        if (!editingNegotiation) return "Không còn quyền sửa nháp. Hãy tải lại hồ sơ.";
        if (!anchor.quote) return "Hãy bôi đen đoạn chữ trên bản gốc.";
        if (writing.negotiationEdit && replacement === anchor.quote) {
          discardDraftEdit();
          return;
        }
        const result = await saveNegotiationDraft({id, revision:writing.negotiationRevision, version:data.version, requestId:createRequestId(),
          action:"save", anchor, replacement, reason, editId:writing.negotiationEdit?.id});
        if (!result.success) return result.error;
        if (!result.draft) setEditingDraft(false);
        setTab(result.draft ? "changes" : "info");
        setFocus(undefined);
        toast.success(result.draft ? "Đã lưu bản nháp sau thương thảo." : "Đã trở về bản đã chốt.");
        if (result.changed) reload();
        return;
      }
      const original = writing?.original;
      const result = await commentContract({id, revision, version:data.version, anchor, suggestion:{replacement, reason},
        ...(original && {edit: {commentId:original.id, updatedAt:original.updatedAt}})});
      if (!result.success) {
        const message = result.fieldErrors?.suggestion?.[0] || result.fieldErrors?.edit?.[0] || result.error;
        if (!message.startsWith(contractWordAnchorError)) toast.error(message);
        return message;
      }
      setTab("comments");
      setFocus({id:result.id, target:"document", anchor});
      toast.success(original ? "Đã cập nhật chỉnh sửa." : "Đã gửi chỉnh sửa.");
    } catch {
      const message = "Chưa xác nhận được kết quả. Hãy kiểm tra lại hồ sơ trước khi thử lại.";
      toast.error(message);
      return message;
    } finally {
      saving.current = false;
      setWorking(false);
    }
  }

  async function exportPdf() {
    if (!confirming || viewingOther || data.submitBlockedReason || !canLeaveSuggestion()) return;
    saving.current = true;
    setWorking(true);
    setExportError(undefined);
    try {
      // Thử lại khi mạng ngắt vẫn dùng cùng mã yêu cầu trên đúng bản đang mở.
      if (exportRequest.current?.revision !== revision) exportRequest.current = { revision, requestId: createRequestId() };
      const result = await negotiateContract({ id, ...exportRequest.current, decision: "seal" });
      if (!result.success) {
        setExportError({revision, message:result.error});
        return;
      }
      // Tác vụ đã chốt và cập nhật hồ sơ. Không gửi lại khi chỉ bước tải tệp bị lỗi.
      try {
        if (!result.pdfId) throw new Error();
        const response = await fetch(`/api/contracts/${id}/files/${result.pdfId}`, {cache:"no-store"});
        if (!response.ok || !response.headers.get("content-type")?.startsWith("application/pdf")) throw new Error();
        const url = URL.createObjectURL(await response.blob());
        const link = document.createElement("a");
        link.href = url;
        const filename = response.headers.get("content-disposition")?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
        link.download = filename ? decodeURIComponent(filename) : data.code + ".pdf";
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        const warning = readContractPdfWarning(response.headers);
        if (warning) toast.warning(warning);
        else toast.success("Đã xuất PDF đi thương thảo.");
      } catch {
        toast.warning("Đã chốt bản đi thương thảo. Chọn Tệp → Tải PDF để tải lại.");
      }
    } catch {
      setExportError({revision, message:"Chưa xác nhận được kết quả. Hãy kiểm tra kết nối và thử lại."});
    } finally {
      saving.current = false;
      setWorking(false);
    }
  }

  function onAction(next: ContractAction) {
    if (canLeaveSuggestion()) setAction(next);
  }

  const stepData = previewBlocked ? {...data, submitBlockedReason:previewBlocked} : data;
  const multipleLegal = data.versions.filter(item => item.legalWord?.draft).length > 1;
  const versionOptions = data.versions.flatMap(item => {
    const v = item.version;
    const legal = (v === data.version ? data.legalWord : undefined) ?? item.legalWord;
    const versionName = item.label ?? contractVersionName(data, v);
    const current = !draft && !mainPrintId && v === data.version;
    const showing = !print && v === version;
    const entries = reviewWordEntries(qrVersion ? undefined : legal, item.pdfId);
    const choices = entries.map(({kind, reviewPdfId, pdfId, name}) => ({
      value:kind + "-" + v + "-" + reviewPdfId,
      label:multipleLegal && !name.startsWith(versionName + " · ") ? name + " · " + versionName : name,
      selected:showing && previewId === pdfId,
      current:current && kind === "draft" && pdfId === data.legalWord?.draft?.pdfId,
      version:v, kind, reviewPdfId,
    }));
    return [...choices, {
      value:"submitted-" + v, label:versionName, version:v, kind:"submitted" as const, reviewPdfId:undefined,
      selected:showing && (legalView === "submitted" || (legalView === "issued" && previewId === item.pdfId)),
      current:current && !data.legalWord?.draft,
    }];
  });
  const selectedOption = versionOptions.find(item => item.selected);
  const documentName = selectedOption?.label ?? contractVersionName(data, version);
  const fileTitle = file && <>
    <FileText aria-hidden className="size-5 shrink-0 text-transfer-ink" />
    <span className="hidden truncate @min-[6.5rem]/file:block">{legalFile ? documentName : file.name}</span>
  </>;
  function selectVersion(value:string) {
    const option = versionOptions.find(item => item.value === value);
    if (option) choose(option.version, false, undefined, option.kind, option.reviewPdfId);
  }
  const hasVersions = versionOptions.length > 0 && (draft || versionOptions.length > 1 || !!mainPrintId);
  const panelData = {...data,
    canComment:negotiating ? canComment : data.canComment && !readingOldQr && !print && !viewingOriginal && (!latestWord?.draft || latest),
    comments:viewingDraft || (qrVersion && latestWord?.draft) ? comments :
      draftPdfId ? data.comments.filter(c => c.pdfId !== draftPdfId) : data.comments,
  };
  const canDownloadPdf = submitted || preview.status === "ready";
  const canDownloadWord = file && file.mime !== "application/pdf";
  const mergeWord = canSuggest && file?.mime === contractWordType &&
    comments.some(c => !c.deleted && c.suggestion?.status === "open");
  // Khi bản chốt và bản thẩm định dùng chung ID tệp, gửi đúng lượt đang xem.
  const reviewTurn = legalFile && legalWord?.history?.turnId;
  const reviewQuery = reviewTurn ? "review=" + reviewTurn : "";
  const wordQuery = mergeWord ? "?merge=1&revision=" + revision : reviewQuery ? "?" + reviewQuery : "";
  const selectedPdf = reviewCopies.find(copy => copy.draft?.pdfId === previewId);
  const pdfTurn = legalFile && previewId !== submitted?.pdfId ? selectedPdf?.history?.turnId ?? reviewTurn : undefined;
  const pdfName = (legalFile && previewId === submitted?.pdfId ? submitted?.pdfName :
    selectedPdf?.draft?.pdfName ?? legalFile?.pdfName ?? (!print && submitted?.pdfName)) || file?.name.replace(/\.docx$/i, ".pdf");
  const negotiationUpload = negotiationFile && !editingNegotiation;
  const confirmOverwrite = viewingDraft || comments.some(c => c.canDelete && !c.deleted);
  const legalMenu = useLegalWordMenu({data, turnId:latest ? currentLegal?.turnId : undefined,
    busy, canStart:canLeaveSuggestion, setWorking,
    onSaved:uploaded => uploaded && qrVersion ? showSavedDraft() : reload()});
  const readFile = editable && sourceId && sourceId === data.workingFile?.id
    ? <ContractAi contract={data} fileId={sourceId} autoOpen={autoRead === sourceId} onOpen={() => setAutoRead(undefined)} />
    : null;
  const summary = [info.partner, info.amount && formatAmount(info.amount) + "\u00a0" + info.currency,
    !initialDraft && data.author, !initialDraft && data.department].filter(Boolean).join(" · ");
  const actionForm = action && <ContractActionDialog action={action} data={data} onClose={() => setAction(undefined)}
    onReplyLockChange={setReplyLocked}
    onSaved={commentId => {
      setAction(undefined);
      if (commentId) read(commentId);
    }} />;
  const changeProps = {busy, activeId, original:viewingOriginal, onLocate:locateChange,
    onCollapse:!collapsed && !writing && activeChange?.after?.length ? collapseInline : undefined};
  const changePanel = showChangesTab && (changeGroups.length
    ? <ContractChangeHistory {...changeProps} groups={changeGroups} current={changes} commentId={focus?.id}
        onNote={note => { if (canLeaveSuggestion()) locate(note); }} />
    : <ContractNegotiationChanges {...changeProps} title={changeTitle} {...changes}
        edits={changes?.edits ?? (editingNegotiation ? [] : undefined)} />);
  const currentStep = !comparison.panel && <CurrentStep comparison={comparison} data={stepData}
    tools={{editing:editingNegotiation, onStart:canStart ? openNegotiationEditor : undefined, onDraftSaved:showSavedDraft,
      onDiscard:() => { if (canLeaveSuggestion()) setDiscard({revision}); }}}
    busy={busy} exporting={working && confirming} onExport={exportPdf}
    printId={print?.id} fromQr={fromQr} showingReport={showingReport}
    toggleReport={() => { if (reportId) setReportView({id:reportId, open: !showingReport}); }}
    previousQr={readingOldQr ? version : undefined}
    exportError={exportError?.revision === revision ? exportError.message : undefined}
    viewingOther={viewingOther} onAction={onAction} latest={latest}
    goBack={() => choose(currentVersion, false, defaultFileId)} />;
  const filePicker = canUpload && <ContractFilePicker disabled={busy} contractId={id} revision={revision} replacing={!!file}
    onImported={(fileId, upload) => {
      setAutoRead(upload || file ? fileId : undefined);
      setFocus(undefined);
      setTab("info");
    }} />;

  return (
    <div className="@container min-w-0 space-y-4 [overflow-wrap:anywhere] max-md:pb-[calc(1rem+env(safe-area-inset-bottom))]">
      <header ref={header} tabIndex={-1} className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Button asChild variant="ghost" tone="info" className="-ml-3 min-h-10">
            <Link href={data.backHref} onNavigate={e => { if (!canLeaveSuggestion()) e.preventDefault(); }}>
              <ArrowLeft aria-hidden />{returnLabel(data.backHref, "Sổ hợp đồng")}
            </Link>
          </Button>
          <span className="inline-flex items-center gap-0.5 text-muted-foreground">
            {data.code}{data.isAppendix && " · Phụ lục"}
            {data.lifecycle && data.lifecycle !== "stop" && <ContractLifecycleMenu id={id} code={data.code} revision={revision}
              action={data.lifecycle} beforeAction={canLeaveSuggestion} />}
          </span>
          <ContractStatusBadge status={data.status} />
          {!viewingOther && data.deadlines?.map(({ branch, label, due }) =>
            <time key={branch} dateTime={due} className="font-medium tabular-nums">
              Hạn {label && label + " · "}{formatDeadline.format(new Date(due))}
            </time>)}
          {!initialDraft && draft && data.workingFile ? <span className="text-muted-foreground">
            {pendingName} · Chưa trình
          </span> : data.version > 0 && <span className="text-muted-foreground">
            {readingOldQr && "Hiện tại · "}{currentName} · Đợt {data.round}
          </span>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{info.title || title}</h1>
            {summary && <p className="text-sm text-muted-foreground">{summary}</p>}
          </div>
          {editable && <ContractDraftDialog backHref={data.backHref} initialApprovalRoute={data.approvalRoute}
            isAppendix={data.isAppendix} parent={data.appendixParent}
            draft={{ id, revision, title, number, type, partner, taxCode, amount, currency: currency || "VND", signedOn, validFrom, validTo }} />}
        </div>
      </header>

      {comparison.panel}
      {!comparison.panel && showingReport && report && scan ?
        <>
          {currentStep}
          <ContractComparison key={reportId} id={id} scan={scan} report={report} prints={prints} />
        </>
      : <div className="grid items-start gap-4 [--reader-top:4.5rem] @min-[55rem]:grid-cols-[minmax(0,1fr)_clamp(21rem,32%,30rem)]">
        <Card className={cn("min-w-0 gap-0 overflow-clip py-0 shadow-none", file && sourceId && previewId && "border-0")}>
          {file && sourceId && previewId ? <ContractPdf key={version + "/" + previewId}
            url={`/api/contracts/${id}/files/${previewId}?preview=1`}
            wordSource={file.mime === contractWordType}
            placeholder={!submitted && preview.status !== "ready" && <ContractPreviewSync preview={preview} reload={reload} />}
            showChanges={latest && (confirming || (editable && data.status === "BO_SUNG"))}
            getPosition={getPosition} onPosition={rememberPosition}
            zoom={zooms[previewId] ?? 100} onZoom={zoom => setZooms(prev => ({...prev, [previewId]: zoom}))}
            canComment={canComment && !editingNegotiation} comments={editingNegotiation ? [] : comments} commentRoleCode={data.commentRoleCode}
            changes={displayedChanges} change={activeChange} changeTitle={changeTitle} readingChanges={tab === "changes"}
            negotiating={editingNegotiation} negotiationEdits={data.negotiationDraft?.edits}
            canSuggest={editingNegotiation || canSuggest} busy={busy} writing={writing} onWritingChange={changeWriting}
            onEdit={editSuggestion}
            onDiscardEdit={editingNegotiation ? discardDraftEdit : undefined}
            onReply={commentId => {
              const parent = comments.find(c => c.id === commentId);
              if (parent) replyTo(parent);
            }}
            onSuggest={saveSuggestion}
            focus={focus} collapsed={collapsed} onCollapse={collapseInline}
            onRead={read} onMark={anchor => {
              if (canLeaveSuggestion()) setAction({type:"comment", anchor});
            }}
            fileSelector={<h2 className="@container/file min-w-10 flex-1 text-sm font-semibold">
              {hasVersions ? <Select disabled={busy} value={print ? "print-" + print.id : selectedOption?.value ?? "0"}
                onValueChange={value => {
                  if (value.startsWith("print-")) choose(currentVersion, false, Number(value.slice(6)));
                  else if (value === "0") choose(0);
                  else selectVersion(value);
                }}>
                <SelectTrigger aria-label="Chọn phiên bản" aria-description={legalFile ? documentName + " · " + file.name : file.name} title={file.name}
                  className="min-h-10 w-full justify-start gap-0 border-0 px-0.5 font-semibold shadow-none hover:bg-control-hover @min-[6.5rem]/file:gap-1 @min-[6.5rem]/file:px-2">
                  {fileTitle}
                </SelectTrigger>
                <SelectContent position="popper" align="start" className="max-w-[min(24rem,calc(100vw-2rem))] [&_[data-radix-select-viewport]]:min-w-0">
                  <SelectGroup>
                    <SelectLabel className="whitespace-normal [overflow-wrap:anywhere]">{file.name}</SelectLabel>
                    {scan && (!fromQr || scan.id === defaultFileId) && <SelectItem value={"print-" + scan.id} className="min-h-10">
                      {data.status === "HOAN_THANH" ? "Bản quét đã lưu" : "Bản quét"}
                    </SelectItem>}
                    {prints.map((f, index) => <SelectItem key={f.id} value={"print-" + f.id} className="min-h-10">
                      {index ? "Đính kèm trình ký " + index : "Bản trình ký"}
                    </SelectItem>)}
                    {draft && <SelectItem value="0" className="min-h-10">{pendingName} · Chưa trình</SelectItem>}
                    {versionOptions.map(item => <SelectItem key={item.value} value={item.value} className="min-h-10 whitespace-normal">
                      {item.label}{item.current && " · Hiện tại"}
                    </SelectItem>)}
                  </SelectGroup>
                </SelectContent>
              </Select> : <Popover>
                <PopoverTrigger asChild>
                  <Button variant="ghost" className="min-h-10 w-full justify-start gap-1 px-1 font-semibold" title={file.name} aria-label={file.name}>
                    {fileTitle}
                  </Button>
                </PopoverTrigger>
                <PopoverContent aria-label="Tên tệp" className="max-w-[min(24rem,calc(100vw-2rem))] p-3 text-sm [overflow-wrap:anywhere]">{file.name}</PopoverContent>
              </Popover>}
            </h2>}
            draftTools={initialDraft && readFile && <>
              <span className="text-xs text-muted-foreground">Đã khóa tệp gốc</span>
              {readFile}
            </>}
            wordDownload={legalMenu.download || (canDownloadWord && <Button asChild tone="info" variant="ghost" className="min-h-10 justify-start">
              <a href={`/api/contracts/${id}/files/${sourceId}${wordQuery}`} download><Download aria-hidden />Tải Word</a>
            </Button>)}
            fileActions={(canDownloadPdf || legalMenu.actions || negotiationUpload || attachments.uploadAction) && <>
              {legalMenu.actions}
              {negotiationUpload && <PopoverPrimitive.Close asChild>
                <Button variant="ghost" tone="info" className="min-h-10 justify-start" disabled={busy}
                  onClick={() => { if (canLeaveSuggestion()) negotiationInput.current?.click(); }}>
                  <FileUp aria-hidden />{viewingDraft ? "Thay bản nháp" : "Tải bản sau thương thảo lên"}
                </Button>
              </PopoverPrimitive.Close>}
              {canDownloadPdf && <Button asChild variant="ghost" tone="info" className="min-h-10 justify-start">
                <a href={`/api/contracts/${id}/files/${previewId}?preview=1${pdfTurn ? "&review=" + pdfTurn : ""}`} download={pdfName}>
                  <Download aria-hidden />Tải PDF{confirming && latest && !legalFile && " gốc"}
                </a>
              </Button>}
              {attachments.uploadAction}
            </>}>
            {negotiationUpload && <ContractFilePicker contractId={id} revision={revision} negotiatedVersion={data.version}
              menuInput={negotiationInput} confirmOverwrite={confirmOverwrite} replacing={false}
              disabled={busy} onWorking={setWorking} onImported={showSavedDraft} />}
            {editable && !initialDraft && <div className="flex flex-wrap gap-2 px-3 py-2 sm:px-4">
              {readFile}
              {filePicker}
              {draft && data.status === "BO_SUNG" && <Button variant="outline" tone="info" className="min-h-10" onClick={() => choose(data.version, true)}>
                Xem bản đã trình và ý kiến
              </Button>}
            </div>}
            {fromQr ? <div className="flex items-center gap-2 border-t bg-status-progress-soft px-4 py-2 text-sm font-medium text-transfer-ink">
              <QrCode aria-hidden className="size-4 shrink-0" />
              {print ? print.id === mainPrintId ? "Bản trình ký" : "Tệp đính kèm trình ký" : documentName} · Mở từ mã QR{readingOldQr && " · Chỉ xem"}
            </div> : viewingOther && !editingNegotiation && <div className="flex flex-wrap items-center justify-between gap-x-2 border-t bg-muted/60 px-4 py-1.5 text-sm">
              <span>Đang xem {documentName.replace(/^Bản/, "bản")}.{tab !== "info" && submitted?.snapshot.title !== undefined && " Mở thẻ Thông tin để xem dữ liệu của phiên bản này."}</span>
              {previewBlocked && <ContractPreviewSync compact preview={preview} reload={reload} />}
            </div>}
          </ContractPdf> : <div className="p-3 sm:p-4">
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-control-border bg-muted/30 px-3 py-12 text-center sm:py-20">
              <span className="mb-4 grid size-14 place-items-center rounded-2xl bg-status-progress-soft text-status-progress-ink">
                <FileUp className="size-7" aria-hidden />
              </span>
              <h2 className="text-lg font-semibold">
                {editable ? "Thêm văn bản" : "Chưa có văn bản"} {data.isAppendix ? "phụ lục" : "hợp đồng"}
              </h2>
              {editable && <>
                <p className="mt-1.5 text-sm text-muted-foreground">Word (.docx) hoặc PDF · Tối đa 10 MB</p>
                <div className="mt-5 flex max-w-full flex-wrap justify-center gap-2">{filePicker}</div>
                <p className="mt-5 max-w-sm text-sm text-muted-foreground">
                  Bạn không thể đổi tệp sau khi lưu.
                </p>
              </>}
            </div>
          </div>}
        </Card>
        <div className="contents min-w-0 flex-col gap-3 @min-[55rem]:sticky @min-[55rem]:top-[var(--reader-top)] @min-[55rem]:flex @min-[55rem]:max-h-[calc(100dvh-5.5rem)]">
          {currentStep}
          <ContractReviewPanel changes={changePanel} data={panelData} attachments={attachments.section} canLeaveSuggestion={canLeaveSuggestion}
            versionOptions={versionOptions} onSelectVersion={selectVersion} version={version} onVersion={choose} tab={tab}
            onTab={next => {
              // Mở tab bằng tay không phát lại lần chọn vùng trước đó trên PDF.
              if (next === "comments" && !replying && focus?.id) setFocus(undefined);
              setTab(next);
            }}
            reviewCopies={reviewCopies} activePdfId={previewId}
            printId={print?.id} onPrintFile={fileId => choose(currentVersion, false, fileId)}
            busy={busy} onEdit={editSuggestion} onReply={replyTo} onDelete={comment => void changeComment(comment)}
            reply={replying && {id:replying.id, form:actionForm}}
            onComment={() => {
              if (canLeaveSuggestion()) setAction({type:"comment"});
            }} focus={focus}
            onLocate={comment => {
              if (canLeaveSuggestion(!latestWord?.draft || comments.some(c => c.id === comment.id))) locate(comment);
            }} />
        </div>
      </div>}
      {showTop && <Button type="button" variant="outline" size="icon-lg" onClick={() => {
          header.current?.focus({preventScroll:true});
          scrollToContractTop();
        }}
        title="Về đầu hồ sơ" aria-label="Về đầu hồ sơ"
        className="fixed right-3 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-30 rounded-full bg-card/85 text-muted-foreground opacity-75 shadow-sm backdrop-blur-sm hover:bg-card hover:text-foreground hover:opacity-100 focus-visible:opacity-100 md:right-2 md:size-8">
        <ArrowUp aria-hidden />
      </Button>}
      {attachments.picker}
      {legalMenu.overwriteDialog}
      {!replying && actionForm}
      {discard && <DiscardNegotiationDialog edit={discard.edit} wordSource={file?.mime === contractWordType} last={data.negotiationDraft?.edits.length === 1}
        busy={busy} onClose={() => setDiscard(undefined)} onConfirm={removeNegotiationChange} />}
    </div>
  );
}

type StepProps = Props & {
  viewingOther: boolean;
  onAction: (action: ContractAction) => void;
  goBack: () => void;
};

type ExportProps = {busy: boolean; exporting: boolean; onExport: () => void; exportError?: string};

function CurrentStep({comparison, data, tools, latest, previousQr, viewingOther, onAction, goBack, printId, fromQr, showingReport, toggleReport, ...exportProps}:
  StepProps & ExportProps & {comparison:ReturnType<typeof useScanComparison>; tools:NegotiationTools; latest:boolean; previousQr?: number; printId?: number; fromQr: boolean; showingReport:boolean; toggleReport:()=>void}) {
  const inactive = inactiveContractStep(data);
  if (inactive) {
    const shelved = data.status === "DA_CAT";
    const Icon = shelved ? Archive : CircleStop;
    return <section aria-label="Bước hiện tại" className={cn("order-first flex min-w-0 items-start gap-2.5 rounded-xl border p-3 text-sm",
      shelved ? "bg-muted/50" : "border-chart-neutral/25 bg-status-neutral-soft")}>
      <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", shelved ? "text-muted-foreground" : "text-status-neutral-ink")} />
      <div className="min-w-0 space-y-1">
        <h2 className={cn("font-semibold", !shelved && "text-status-neutral-ink")}>{inactive.title}</h2>
        {data.lifecycle === "resume" && <p>Chọn ⋯ cạnh mã hồ sơ để làm tiếp.</p>}
        {inactive.time && <p className="text-muted-foreground">
          {inactive.actor && inactive.actor + " · "}<time dateTime={inactive.time}>{formatContractDate(inactive.time, true)}</time>
        </p>}
        {inactive.reason && <p className="line-clamp-2">{inactive.reason}</p>}
        {viewingOther && <Button variant="outline" tone="info" className="min-h-10" onClick={goBack}>
          <RotateCcw aria-hidden />Về bản gần nhất
        </Button>}
      </div>
    </section>;
  }
  const returned = data.status === "BO_SUNG" || data.phase4?.required || data.status === "CHO_XAC_NHAN_LAI" ||
    (data.status === "CHO_LUU_TRU" && data.archive?.report && (data.archive.report.blocked || archiveHasWarnings(data.archive.report)));
  const current = data.status === "HOAN_THANH" && data.archive?.scan ? "bản quét đã lưu"
    : data.signing?.files.length ? "bản trình ký" : data.hasSupplementFile ? "bản bổ sung"
    : data.canNegotiate && data.phase4?.stage === "external" ? "bản sau thương thảo" : reviewDocumentName(data).replace(/^Bản/, "bản");
  const blockedApproval = reviewBlockedReason(data);
  const content = previousQr ? <>
      <p className="text-sm"><strong>Đang xem {contractVersionName(data, previousQr).toLowerCase()}{data.signing?.files.length ? " trước khi ký nháy" : ""}.</strong> Bản hiện tại của hồ sơ là {current}.</p>
      <Button variant="outline" tone="info" className="h-auto min-h-10 max-w-full whitespace-normal" disabled={exportProps.busy} onClick={goBack}>
        <RotateCcw aria-hidden />Về {current}
      </Button>
    </> : data.archive ? <ContractArchivePanel comparison={comparison} data={data} archive={data.archive} printId={printId}
      fromQr={fromQr} showingReport={showingReport} toggleReport={toggleReport} viewingOther={viewingOther} goBack={goBack} />
      : data.signing ? <ContractSigning data={data} signing={data.signing} printId={printId} fromQr={fromQr}
      viewingOther={viewingOther} busy={exportProps.busy} goBack={goBack} onAction={onAction} />
      : data.phase4 ? <ContractNegotiation tools={tools} data={data} phase={data.phase4} viewingOther={viewingOther} onAction={onAction} goBack={goBack}
      {...exportProps} />
      : <InitialStep data={data} blockedApproval={blockedApproval} busy={exportProps.busy} viewingOther={viewingOther} onAction={onAction} goBack={goBack} />;
  if (latest && !viewingOther && (data.canReview || data.canAssign || data.canRecall || data.status === "DUYET_DONG_THOI")) {
    return <ContractApprovalBar data={data} busy={exportProps.busy} blocked={blockedApproval} onAction={onAction}>
      {content}
    </ContractApprovalBar>;
  }
  return <section aria-label="Bước hiện tại" className={cn("min-w-0 rounded-xl border p-3",
    showingReport ? "flex flex-wrap items-center justify-between gap-3 sm:px-4"
      : "order-first flex shrink-0 flex-col gap-2.5 [&>div:first-child]:flex-auto @min-[55rem]:max-h-[max(9rem,42dvh)] @min-[55rem]:overflow-y-auto @min-[55rem]:[&>div:first-child]:overflow-y-auto [&_button]:h-auto [&_button]:min-h-10 [&_button]:whitespace-normal [&_button]:px-2",
    data.status === "DA_HUY" ? "border-chart-neutral/25 bg-status-neutral-soft"
    : returned ? "border-warning/30 bg-warning/5" : data.status === "CHO_KY_NHAY" || data.status === "HOAN_THANH" ? "border-positive/25 bg-status-complete-soft/65" : "border-transfer/20 bg-status-progress-soft/65")}>
    {content}
  </section>;
}

function reviewBlockedReason(data: ContractDetailData) {
  if (!data.canReview || data.phase4) return;
  const assessment = assessmentStep(data);
  if (!assessment) return data.submitBlockedReason;
  if (!data.nextRecipientCount) {
    const reason = assessment.nextRole ? "Chưa có tài khoản đủ quyền nhận ở bước " + assessment.nextRole + "."
      : "Người lập chưa đủ điều kiện nhận bản chốt để thương thảo.";
    return reason + " Vui lòng liên hệ quản trị viên.";
  }
}

function InitialStep({data, viewingOther, onAction, goBack, blockedApproval, busy}: StepProps & {blockedApproval?: string | null; busy: boolean}) {
  const returned = data.status === "BO_SUNG";
  const draft = data.status === "NHAP" || returned;
  const request = returned && data.history.find(item => item.round === data.round && item.outcomeCode === "TRA_BO_SUNG");
  const manager = data.approvalPath.find(step => !step.auto);
  const autoKhdt = data.approvalPath.some(step => step.stepCode === "CHO_DUYET_KHDT" && step.auto);
  const approvers = data.assignees.join(", ");
  const assessment = assessmentStep(data);
  const canDelegate = data.canAssign || data.canRecall;
  const noCandidate = canDelegate && data.legalCandidates.length === 0;
  const recipient = manager ? "Trình đến " + manager.name + " · " + manager.role : "Trình đến Pháp chế";
  const readyDraft = data.status === "NHAP" && data.canEdit && data.workingFile && !data.submitBlockedReason;
  const heading = readyDraft ? recipient
    : returned ? (data.canEdit ? "Bạn cần bổ sung hồ sơ" : data.author + " cần bổ sung hồ sơ")
    : draft ? `${data.canEdit ? "Bạn" : data.author} đang soạn ${data.isAppendix ? "phụ lục" : "hợp đồng"}`
    : data.canReview && assessment ? assessment.title
    : data.canReview ? "Đến lượt bạn duyệt " + contractVersionName(data).toLowerCase()
    : approvers ? "Đang chờ " + approvers : CONTRACT_STATUS[data.status];
  const automatic = !manager ? "Các bước duyệt nội bộ sẽ được tự động ghi nhận."
    : autoKhdt ? "Tự duyệt lượt Trưởng phòng KHĐT." : null;
  const next = draft && data.canEdit
    ? !data.workingFile ? (data.isAppendix ? "Chọn tệp Word hoặc PDF của phụ lục để trình duyệt."
      : "Nhập tên hợp đồng và chọn tệp Word hoặc PDF để trình duyệt.")
      : data.submitBlockedReason || (returned ? [automatic, recipient].filter(Boolean).join(" ") : automatic)
    : blockedApproval ? null
    : data.status === "CHO_TRUONG_BO_PHAN" ? "Duyệt xong sẽ chuyển đến Trưởng phòng."
    : data.status === "CHO_DUYET_KHDT" ? "Duyệt xong sẽ chuyển đến Ban QLDA."
    : data.status === "CHO_TRUONG_PHONG" || data.status === "CHO_DUYET_BQLDA" ? "Duyệt xong sẽ chuyển đến Pháp chế."
    : data.canRecall ? "Bạn có thể thu hồi hoặc giao lại trước khi người nhận kết luận."
    : assessment?.nextRole ? "Sau khi duyệt, hồ sơ sẽ chuyển đến " + assessment.nextRole + "."
    : assessment ? reviewDocumentName(data) + " · Đợt " + data.round
    : null;
  return <>
    <div className="flex min-w-0 gap-3">
      <span className={cn("hidden size-10 shrink-0 place-items-center rounded-lg bg-background sm:grid",
        returned ? "text-warning-ink" : "text-status-progress-ink")}>
        {returned ? <Undo2 className="size-5" aria-hidden /> : <Clock3 className="size-5" aria-hidden />}
      </span>
      <div className="min-w-0 space-y-1 text-sm">
        <h2 className={cn("font-semibold", readyDraft ? "text-sm text-pretty" : "text-base",
          returned ? "text-warning-ink" : "text-transfer-ink")}>{heading}</h2>
        {request && <p className="whitespace-pre-line @max-[55rem]:max-h-24 @max-[55rem]:overflow-y-auto">{request.role} · {request.actor || request.recipient} · {request.reason}</p>}
        {next && <p>{next}</p>}
        {returned && data.canEdit && data.workingFile && <p className="text-muted-foreground">
          {data.legalWord?.draft ? <>Trình lại với {reviewDocumentName(data).replace(/^Bản/, "bản")}{data.mandatoryChanges ? " và các chỉnh sửa đã ghi" : ""}.</>
            : data.mandatoryChanges ? <>Trình lại với toàn bộ {data.mandatoryChanges} chỉnh sửa.</>
            : data.hasSupplementFile ? "Hồ sơ sẽ được duyệt lại từ đầu trên bản bổ sung."
            : "Bạn có thể giải trình khi trình lại hoặc tải bản bổ sung nếu văn bản thay đổi."}
        </p>}
        {blockedApproval && <p className="text-warning-ink">{blockedApproval}</p>}
        {noCandidate && <p className="text-warning-ink">Chưa có người khác đủ quyền nhận thẩm định.</p>}
      </div>
    </div>
    {viewingOther ? <Button variant="outline" tone="info" className="min-h-10" onClick={goBack}>
      <RotateCcw aria-hidden />{returned && data.hasSupplementFile ? "Về bản bổ sung" : "Về " + reviewDocumentName(data).replace(/^Bản/, "bản")}
    </Button> : data.canEdit && data.workingFile ?
      <Button tone="info" disabled={busy || !!data.submitBlockedReason} onClick={() => onAction({type:"submit"})}>
        <Send aria-hidden />{returned ? "Trình lại" : "Trình duyệt"}
      </Button> : null}
  </>;
}
