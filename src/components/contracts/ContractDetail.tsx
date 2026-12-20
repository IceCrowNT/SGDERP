"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { commentContract, negotiateContract } from "@/actions/contract-review";
import { createRequestId } from "@/lib/request-id";
import { ArrowLeft, ArrowUp, Check, Clock3, Download, FileText, FileUp, QrCode, RotateCcw, Send, ShieldAlert, Undo2, UserRoundPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CONTRACT_STATUS, versionLabel, type ContractAnchor, type ContractDetailData } from "@/lib/contract";
import { contractVersionPath } from "@/lib/contract-link";
import { cn } from "@/lib/utils";
import { ContractActionDialog, type ContractAction } from "./ContractActionDialog";
import { assessmentStep } from "./ContractAssessment";
import { ContractAi } from "./ContractAi";
import { ContractDraftDialog } from "./ContractDraftDialog";
import { ContractFilePicker } from "./ContractFilePicker";
import { ContractNegotiation } from "./ContractNegotiation";
import { ContractPdf, type ReadingPosition } from "./ContractPdf";
import { ContractPreviewSync, useContractPreview } from "./ContractPreviewSync";
import { ContractReviewPanel } from "./ContractReviewPanel";
import { ContractStatusBadge } from "./ContractStatusBadge";
import { detailHref, formatAmount } from "./contract-view";

type Props = { data: ContractDetailData };
type DetailProps = Props & {qrVersion?: number};
type Focus = {id: number; target: "comment"} | {id: number; target: "document"; anchor: ContractAnchor};

export function ContractDetail({ data, qrVersion }: DetailProps) {
  // Giữ yêu cầu đọc tệp khi chuyển từ bản đã trình sang bản bổ sung.
  const [autoRead, setAutoRead] = useState<number>();
  return <Workspace key={[data.id, data.status, data.round, data.version, data.phase4?.stage, data.hasSupplementFile, qrVersion].join("/")}
    data={data} qrVersion={qrVersion} autoRead={autoRead} setAutoRead={setAutoRead} />;
}

function Workspace({ data, qrVersion, autoRead, setAutoRead }: DetailProps & {autoRead?:number; setAutoRead:(fileId?:number)=>void}) {
  const router = useRouter();
  const { id, revision, title, number, type, partner, taxCode, amount, currency, signedOn, validFrom, validTo } = data;
  const negotiating = data.status === "THUONG_THAO" && data.canNegotiate;
  const stage = data.phase4?.stage;
  const confirming = negotiating && (stage === "decide" || stage === "seal");
  // Khi xác nhận, chỉ đối chiếu bản đã trình cùng các chỉnh sửa của người thẩm định.
  const draft = data.status === "NHAP" || (data.status === "BO_SUNG" && data.hasSupplementFile)
    || (negotiating && stage === "external");
  const currentVersion = draft ? 0 : data.version;
  const [selectedVersion, setVersion] = useState(qrVersion ?? currentVersion);
  const version = selectedVersion || currentVersion;
  const [tab, setTab] = useState(qrVersion ? "info" : data.status === "BO_SUNG" || confirming ? "comments" : draft ? "info" : "history");
  const [action, setAction] = useState<ContractAction>();
  const [focus, setFocus] = useState<Focus>();
  const saving = useRef(false);
  const [working, setWorking] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const busy = working || refreshing;
  const [exportError, setExportError] = useState<{revision: number; message: string}>();
  const exportRequest = useRef<{revision: number; requestId: string} | null>(null);
  const [writing, setWriting] = useState(false);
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
  const submitted = data.versions.find(v => v.version === version);
  const file = submitted ?? data.workingFile;
  const previewId = submitted?.pdfId ?? data.workingFile?.id;
  const sourceId = submitted?.sourceId ?? data.workingFile?.id;
  const editable = data.canEdit && version === currentVersion && (data.status === "NHAP" || data.status === "BO_SUNG");
  const comments = data.comments.filter(c => c.version === version);
  const viewingOther = version !== currentVersion;
  const fromQr = qrVersion === version;
  const readingOldQr = fromQr && viewingOther;
  const negotiationCopy = fromQr && data.history.some(turn =>
    turn.version === version && turn.stepCode === "THUONG_THAO" && turn.outcomeCode !== "CHOT_THUONG_THAO");
  const latest = version > 0 && version === data.version && !readingOldQr;
  const info = fromQr && submitted ? submitted.snapshot : data;
  const canUpload = editable && (data.status === "NHAP" ? !file : !data.mandatoryChanges);

  function canLeaveSuggestion() {
    if (saving.current || busy) toast.info("Vui lòng chờ ERP xử lý xong.");
    else if (writing) toast.info("Hãy gửi hoặc hủy chỉnh sửa đang viết trước khi chuyển sang thao tác khác.");
    else return true;
    return false;
  }
  function choose(value: number, showComments = false) {
    if (!canLeaveSuggestion()) return;
    if (fromQr && value !== version) {
      // Không để địa chỉ mã QR cũ trên thanh trình duyệt khi chuyển sang bản khác.
      const target = data.versions.find(item => item.version === value);
      const href = value === currentVersion ? detailHref(id, data.backHref)
        : target && contractVersionPath(id, target.id, target.pdfId);
      if (href) startRefresh(() => router.replace(href, {scroll:false}));
      return;
    }
    if (value === 0) preview.showNow();
    setVersion(value);
    setFocus(undefined);
    if (showComments || data.comments.some(c => c.version === value)) setTab("comments");
    else if (tab === "comments" && value !== 0) setTab("info");
  }
  function read(id: number) {
    setTab("comments");
    setFocus({id, target: "comment"});
  }
  async function saveSuggestion(anchor: ContractAnchor, replacement: string, reason: string) {
    if (saving.current || busy) return false;
    saving.current = true;
    setWorking(true);
    try {
      const result = await commentContract({id, revision, version, anchor, suggestion:{replacement, reason}});
      if (!result.success) {
        toast.error(result.fieldErrors?.suggestion?.[0] || result.error);
        return false;
      }
      setTab("comments");
      setFocus({id:result.id, target:"document", anchor});
      toast.success("Đã gửi chỉnh sửa.");
      return true;
    } catch {
      toast.error("Chưa xác nhận được kết quả. Hãy kiểm tra lại hồ sơ trước khi thử lại.");
      return false;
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
        link.download = data.code + "-thuong-thao-" + versionLabel(data.version + 1) + ".pdf";
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        const warning = response.headers.get("X-Contract-QR-Warning");
        if (warning) toast.warning(decodeURIComponent(warning));
        else toast.success("Đã xuất PDF đi thương thảo.");
      } catch {
        toast.warning("Đã chốt bản đi thương thảo. Bấm Tải PDF trên thanh công cụ để tải lại.");
      }
    } catch {
      setExportError({revision, message:"Chưa xác nhận được kết quả. Hãy kiểm tra kết nối và thử lại."});
    } finally {
      saving.current = false;
      setWorking(false);
    }
  }

  const filePicker = canUpload && <ContractFilePicker disabled={busy} contractId={id} revision={revision} replacing={!!file}
    onImported={(fileId, upload) => {
      setAutoRead(upload || file ? fileId : undefined);
      setFocus(undefined);
      setTab("info");
    }} />;

  return (
    <div className="@container min-w-0 space-y-4 [overflow-wrap:anywhere] max-md:pb-[calc(1rem+env(safe-area-inset-bottom))]">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Button asChild variant="ghost" tone="info" className="-ml-3 min-h-10">
            <Link href={data.backHref} onNavigate={e => { if (!canLeaveSuggestion()) e.preventDefault(); }}>
              <ArrowLeft aria-hidden />Sổ hợp đồng
            </Link>
          </Button>
          <span className="text-muted-foreground">{data.code}</span>
          <ContractStatusBadge status={data.status} />
          {data.version > 0 ? <span className="text-muted-foreground">{readingOldQr && "Hiện tại · "}{versionLabel(data.version)} · Đợt {data.round}</span>
            : data.workingFile && <span className="text-muted-foreground">V0 · Chưa trình</span>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{info.title || title}</h1>
            <p className="text-sm text-muted-foreground">
              {[info.partner, info.amount && formatAmount(info.amount) + " " + info.currency, data.author, data.department].filter(Boolean).join(" · ")}
            </p>
          </div>
          {editable && <ContractDraftDialog backHref={data.backHref}
            draft={{ id, revision, title, number, type, partner, taxCode, amount, currency: currency || "VND", signedOn, validFrom, validTo }} />}
        </div>
      </header>

      <CurrentStep data={previewBlocked ? {...data, submitBlockedReason:previewBlocked} : data}
        busy={busy} exporting={working && confirming} onExport={exportPdf}
        previousQr={readingOldQr ? version : undefined}
        exportError={exportError?.revision === revision ? exportError.message : undefined}
        viewingOther={viewingOther} onAction={action => {
        if (canLeaveSuggestion()) setAction(action);
      }} goBack={() => choose(currentVersion)} />
      <div className="grid items-start gap-4 @min-[55rem]:grid-cols-[minmax(0,1fr)_clamp(21rem,32%,30rem)]">
        <Card className="min-w-0 gap-0 overflow-clip py-0 shadow-none">
          {file && sourceId && previewId ? <ContractPdf key={version + "/" + previewId}
            url={`/api/contracts/${id}/files/${previewId}?preview=1`}
            placeholder={!submitted && preview.status !== "ready" && <ContractPreviewSync preview={preview} reload={reload} />}
            showChanges={latest && (confirming || (editable && data.status === "BO_SUNG"))}
            getPosition={getPosition} onPosition={rememberPosition}
            zoom={zooms[previewId] ?? 100} onZoom={zoom => setZooms(prev => ({...prev, [previewId]: zoom}))}
            canComment={data.canComment && latest} comments={comments} commentRoleCode={data.commentRoleCode}
            canSuggest={data.canReview && latest} busy={busy} onEditingChange={setWriting}
            onReply={commentId => {
              const parent = comments.find(c => c.id === commentId);
              if (parent) setAction({type:"comment", parent});
            }}
            onSuggest={saveSuggestion}
            focus={focus?.target === "document" ? focus : undefined}
            onRead={read} onMark={anchor => setAction({type:"comment", anchor})}>
            <div className="flex min-w-0 flex-wrap items-center gap-2 px-3 py-2 sm:px-4">
              <FileText aria-hidden className="size-5 shrink-0 text-transfer-ink" />
              <h2 className="min-w-24 flex-1 truncate text-sm font-semibold sm:text-base" title={file.name}>{file.name}</h2>
              {data.versions.length > 0 && (draft || data.versions.length > 1) &&
                <Select disabled={busy} value={String(version)} onValueChange={value => choose(Number(value))}>
                  <SelectTrigger className="min-h-10 max-w-full" aria-label="Chọn phiên bản"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {draft && <SelectItem value="0" className="min-h-10">{stage === "external" ? "Bản sau thương thảo" : "Bản bổ sung"}</SelectItem>}
                    {data.versions.map(item => <SelectItem key={item.version} value={String(item.version)} className="min-h-10">
                      {versionLabel(item.version)} · {item.version === data.levelOneVersion ? "Chốt mức 1" : item.version === data.version ? "Hiện tại" : "Bản cũ"}
                    </SelectItem>)}
                  </SelectContent>
                </Select>}
              {(submitted || preview.status === "ready") && <Button asChild variant="ghost" size="sm" tone="info" className="min-h-10">
                <a href={`/api/contracts/${id}/files/${previewId}?preview=1`} download={file.name.replace(/\.docx$/i, ".pdf")}>
                  <Download aria-hidden />Tải PDF{confirming && latest ? " " + versionLabel(version) : ""}
                </a>
              </Button>}
              {file.mime !== "application/pdf" && <Button asChild variant="ghost" size="sm" className="min-h-10">
                <a href={`/api/contracts/${id}/files/${sourceId}`} download><Download aria-hidden />Tải Word</a>
              </Button>}
            </div>
            {editable && <div className="flex flex-wrap gap-2 px-3 pb-3 sm:px-4">
              {sourceId === data.workingFile?.id && <ContractAi contract={data} fileId={sourceId} autoOpen={autoRead === sourceId} onOpen={() => setAutoRead(undefined)} />}
              {filePicker}
              {draft && data.status === "BO_SUNG" && <Button variant="outline" tone="info" className="min-h-10" onClick={() => choose(data.version, true)}>
                Xem {versionLabel(data.version)} và ý kiến
              </Button>}
            </div>}
            {fromQr ? <div className="flex items-center gap-2 border-t bg-status-progress-soft px-4 py-2 text-sm font-medium text-transfer-ink">
              <QrCode aria-hidden className="size-4 shrink-0" />
              {negotiationCopy ? "Bản thương thảo" : "Phiên bản"} · {versionLabel(version)} theo mã QR{readingOldQr && " · Chỉ xem"}
            </div> : viewingOther && <div className="flex flex-wrap items-center justify-between gap-x-2 border-t bg-muted/60 px-4 py-1.5 text-sm">
              <span>Đang xem {versionLabel(version)}. {submitted?.snapshot.title !== undefined && "Mở thẻ Thông tin để xem dữ liệu của phiên bản này."}</span>
              {previewBlocked && <ContractPreviewSync compact preview={preview} reload={reload} />}
            </div>}
          </ContractPdf> : <div className="p-3 sm:p-4">
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-control-border bg-muted/30 px-3 py-12 text-center sm:py-20">
              <span className="mb-4 grid size-14 place-items-center rounded-2xl bg-status-progress-soft text-status-progress-ink">
                <FileUp className="size-7" aria-hidden />
              </span>
              <h2 className="text-lg font-semibold">{editable ? "Thêm văn bản hợp đồng" : "Chưa có văn bản hợp đồng"}</h2>
              {editable && <>
                <p className="mt-1.5 text-sm text-muted-foreground">Word (.docx) hoặc PDF · Tối đa 10 MB</p>
                <div className="mt-5 flex max-w-full flex-wrap justify-center gap-2">{filePicker}</div>
                <p className="mt-5 max-w-sm text-sm text-muted-foreground">
                  Kiểm tra tệp trước khi tải lên. ERP sẽ khóa văn bản gốc sau khi lưu.
                </p>
              </>}
            </div>
          </div>}
        </Card>
        <ContractReviewPanel data={readingOldQr ? {...data, canComment:false} : data} version={version} onVersion={choose} tab={tab} onTab={setTab}
          busy={busy}
          onComment={parent => {
            if (canLeaveSuggestion()) setAction({type:"comment", parent});
          }} focus={focus}
          onLocate={comment => {
            const source = data.versions.find(v => v.version === comment.version);
            if (!source || !comment.anchor || !canLeaveSuggestion()) return;
            setVersion(source.version);
            setFocus({id: comment.id, target: "document", anchor:comment.anchor});
          }} />
      </div>
      {action && <ContractActionDialog action={action} data={data} onClose={() => setAction(undefined)}
        onSaved={commentId => {setAction(undefined); if (commentId) read(commentId);}} />}
    </div>
  );
}

type StepProps = Props & {
  viewingOther: boolean;
  onAction: (action: ContractAction) => void;
  goBack: () => void;
};

type ExportProps = {busy: boolean; exporting: boolean; onExport: () => void; exportError?: string};

function CurrentStep({data, previousQr, viewingOther, onAction, goBack, ...exportProps}: StepProps & ExportProps & {previousQr?: number}) {
  const step = useRef<HTMLElement>(null);
  const [showTop, setShowTop] = useState(false);
  useEffect(() => {
    if (!step.current) return;
    // Chỉ hiện lối về khi hàng thao tác đã cuộn khuất dưới header ERP (h-16).
    const header = 4 * parseFloat(getComputedStyle(document.documentElement).fontSize);
    const observer = new IntersectionObserver(([entry]) => {
      setShowTop(entry.boundingClientRect.bottom <= header);
    }, {rootMargin: `-${header}px 0px 0px`});
    observer.observe(step.current);
    return () => observer.disconnect();
  }, []);

  function backToTop() {
    step.current?.focus({preventScroll: true});
    const instant = window.matchMedia("(prefers-reduced-motion: reduce)").matches || window.scrollY > 3 * window.innerHeight;
    window.scrollTo({top: 0, behavior: instant ? "instant" : "smooth"});
  }

  const returned = data.status === "BO_SUNG" || data.phase4?.required;
  const current = data.hasSupplementFile ? "bản bổ sung"
    : data.canNegotiate && data.phase4?.stage === "external" ? "bản sau thương thảo" : versionLabel(data.version);
  return <section ref={step} tabIndex={-1} aria-label="Bước hiện tại" className={cn("flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 focus-visible:outline-ring sm:px-4",
    returned ? "border-warning/30 bg-warning/5" : data.status === "CHO_KY_NHAY" ? "border-positive/25 bg-status-complete-soft/65" : "border-transfer/20 bg-status-progress-soft/65")}>
    {previousQr ? <>
      <p className="text-sm"><strong>Đang xem {versionLabel(previousQr)}.</strong> Bản hiện tại của hồ sơ là {current}.</p>
      <Button variant="outline" tone="info" className="min-h-10" disabled={exportProps.busy} onClick={goBack}>
        <RotateCcw aria-hidden />Về {current}
      </Button>
    </> : data.phase4 ? <ContractNegotiation data={data} phase={data.phase4} viewingOther={viewingOther} onAction={onAction} goBack={goBack}
      {...exportProps} />
      : <InitialStep data={data} viewingOther={viewingOther} onAction={onAction} goBack={goBack} />}
    {showTop && <Button type="button" variant="outline" size="icon-lg" onClick={backToTop}
      title="Về đầu hồ sơ" aria-label="Về đầu hồ sơ"
      className="fixed right-3 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-30 rounded-full bg-card/85 text-muted-foreground opacity-75 shadow-sm backdrop-blur-sm hover:bg-card hover:text-foreground hover:opacity-100 focus-visible:opacity-100 md:right-2 md:size-8">
      <ArrowUp aria-hidden />
    </Button>}
  </section>;
}

function InitialStep({data, viewingOther, onAction, goBack}: StepProps) {
  const returned = data.status === "BO_SUNG";
  const draft = data.status === "NHAP" || returned;
  const request = returned && data.history.find(item => item.round === data.round && item.outcomeCode === "TRA_BO_SUNG");
  const manager = data.approvalPath.find(step => !step.auto);
  const autoKhdt = data.approvalPath.some(step => step.stepCode === "CHO_DUYET_KHDT" && step.auto);
  const approvers = data.assignees.join(", ");
  const assessment = assessmentStep(data);
  const noRecipient = assessment && data.canReview && !data.nextRecipientCount;
  const blockedApproval = !assessment && data.canReview && data.submitBlockedReason;
  const canDelegate = data.canAssign || data.canRecall;
  const noCandidate = canDelegate && data.legalCandidates.length === 0;
  const heading = draft
    ? returned ? (data.canEdit ? "Bạn cần bổ sung hồ sơ" : data.author + " cần bổ sung hồ sơ")
      : data.canEdit ? "Bạn đang soạn hợp đồng" : data.author + " đang soạn hợp đồng"
    : data.canReview && assessment ? assessment.title
    : data.canReview ? "Đến lượt bạn duyệt " + versionLabel(data.version)
    : approvers ? "Đang chờ " + approvers : CONTRACT_STATUS[data.status];
  const next = draft && data.canEdit
    ? !data.workingFile ? "Chỉ cần tên hợp đồng và bản PDF để trình duyệt. ERP có thể tạo PDF từ tệp Word."
      : data.submitBlockedReason || (manager ? (autoKhdt ? "Tự duyệt lượt Trưởng phòng KHĐT. " : "") + "Trình đến " + manager.name + " · " + manager.role
      : "Ghi nhận tự duyệt nội bộ và chuyển hồ sơ đến Pháp chế.")
    : blockedApproval ? null
    : data.status === "CHO_TRUONG_BO_PHAN" ? "Duyệt xong sẽ chuyển đến Trưởng phòng."
    : data.status === "CHO_DUYET_KHDT" ? "Duyệt xong sẽ chuyển đến Ban QLDA."
    : data.status === "CHO_TRUONG_PHONG" || data.status === "CHO_DUYET_BQLDA" ? "Duyệt xong sẽ chuyển đến Pháp chế."
    : data.canRecall ? "Bạn có thể thu hồi hoặc giao lại trước khi người nhận kết luận."
    : noRecipient ? null
    : assessment?.nextRole ? "Sau khi duyệt, hồ sơ sẽ chuyển đến " + assessment.nextRole + "."
    : assessment ? "Sau khi duyệt, " + versionLabel(data.version) + " sẽ được chốt mức 1 và chuyển cho " + data.author + " để thương thảo."
    : null;
  return <>
    <div className="flex min-w-0 flex-1 basis-64 gap-3">
      <span className={cn("hidden size-10 shrink-0 place-items-center rounded-lg bg-background sm:grid",
        returned ? "text-warning-ink" : "text-status-progress-ink")}>
        {returned ? <Undo2 className="size-5" aria-hidden /> : <Clock3 className="size-5" aria-hidden />}
      </span>
      <div className="min-w-0 space-y-1 text-sm">
        <h2 className={cn("text-base font-semibold", returned ? "text-warning-ink" : "text-transfer-ink")}>{heading}</h2>
        {request && <p className="whitespace-pre-line">{request.role} · {request.actor || request.recipient} · {request.reason}</p>}
        {next && <p>{next}</p>}
        {draft && data.canEdit && data.workingFile && <p className="text-muted-foreground">
          {!returned ? "Văn bản gốc đã khóa. Bạn vẫn có thể cập nhật thông tin hồ sơ."
            : data.mandatoryChanges ? <>Khi trình lại, ERP sẽ áp dụng toàn bộ {data.mandatoryChanges} chỉnh sửa trên {versionLabel(data.version)}.</>
            : data.hasSupplementFile ? "Hồ sơ sẽ được duyệt lại từ đầu trên bản bổ sung."
            : "Bạn có thể giải trình khi trình lại hoặc tải bản bổ sung nếu văn bản thay đổi."}
        </p>}
        {blockedApproval && <p className="text-warning-ink">{blockedApproval}</p>}
        {noRecipient && <p className="text-warning-ink">
          {assessment.nextRole ? "Chưa có tài khoản đủ quyền nhận ở bước " + assessment.nextRole + "."
            : "Người lập chưa đủ điều kiện nhận bản chốt để thương thảo."} Vui lòng liên hệ quản trị viên.
        </p>}
        {noCandidate && <p className="text-warning-ink">Chưa có người khác đủ quyền nhận thẩm định.</p>}
        {data.canEdit && data.otherReaderCount > 0 && <p className="flex items-start gap-1.5 text-warning-ink">
          <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span><strong>{data.otherReaderCount} tài khoản khác</strong> có quyền đọc toàn bộ hợp đồng, gồm cả bản nháp và tệp bạn tải lên.</span>
        </p>}
      </div>
    </div>
    {viewingOther ? <Button variant="outline" tone="info" className="min-h-10" onClick={goBack}>
      <RotateCcw aria-hidden />{returned && data.hasSupplementFile ? "Về bản bổ sung" : "Về " + versionLabel(data.version)}
    </Button> : data.canEdit && data.workingFile ? <Button tone="info" className="min-h-10" disabled={!!data.submitBlockedReason}
      onClick={() => onAction({type:"submit"})}>
      <Send aria-hidden />{returned ? "Trình lại" : "Trình duyệt"}
    </Button> : (data.canReview || canDelegate) && <div className="flex min-w-0 flex-wrap gap-2 max-sm:w-full max-sm:[&>button]:grow">
      {data.canRecall && <Button variant="outline" tone="warning" className="min-h-10" onClick={() => onAction({type:"recall"})}>
        <RotateCcw aria-hidden />Thu hồi
      </Button>}
      {canDelegate && <Button variant={data.canRecall ? "default" : "outline"} tone="info" className="min-h-10"
        disabled={noCandidate} onClick={() => onAction({type:"assign"})}>
        <UserRoundPlus aria-hidden />{data.canRecall ? "Giao lại" : "Giao thẩm định"}
      </Button>}
      {data.canReview && <>
        <Button variant="outline" tone="warning" className="min-h-10" onClick={() => onAction({type:"return"})}>
          <Undo2 aria-hidden />Trả bổ sung
        </Button>
        <Button tone="positive" className="min-h-10" disabled={noRecipient || !!blockedApproval} onClick={() => onAction({type:"approve"})}>
          <Check aria-hidden />{assessment?.action ?? "Duyệt"}
        </Button>
      </>}
    </div>}
  </>;
}
