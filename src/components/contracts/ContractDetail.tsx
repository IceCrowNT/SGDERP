"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { commentContract } from "@/actions/contract-review";
import { resolveContractSuggestion } from "@/actions/contract-suggestion";
import { ArrowLeft, ArrowUp, Check, Clock3, Download, FileText, FileUp, RotateCcw, Send, ShieldAlert, Undo2, UserRoundPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CONTRACT_STATUS, type ContractAnchor, type ContractDetailData, type ContractSaveResult, type SuggestionDecision } from "@/lib/contract";
import { cn } from "@/lib/utils";
import { maxSuggestions } from "@/lib/validations/contract";
import { ContractActionDialog, type ContractAction } from "./ContractActionDialog";
import { assessmentStep } from "./ContractAssessment";
import { ContractAi } from "./ContractAi";
import { ContractDraftDialog } from "./ContractDraftDialog";
import { ContractFilePicker } from "./ContractFilePicker";
import { ContractNegotiation } from "./ContractNegotiation";
import { ContractOffice } from "./ContractOffice";
import { ContractPdf, type ReadingPosition } from "./ContractPdf";
import { ContractReviewPanel } from "./ContractReviewPanel";
import { ContractStatusBadge } from "./ContractStatusBadge";
import { ContractWordChoiceDialog, type PendingChoice, type WordPosition } from "./ContractWordChoiceDialog";
import { formatAmount } from "./contract-view";

type Props = { data: ContractDetailData };
type Focus = {id: number; target: "comment"} | {id: number; target: "document"; anchor: ContractAnchor};

export function ContractDetail({ data }: Props) {
  return <Workspace key={data.id + "/" + data.status + "/" + data.round} data={data} />;
}

function Workspace({ data }: Props) {
  const router = useRouter();
  const { id, revision, title, number, type, partner, taxCode, amount, currency, signedOn, validFrom, validTo } = data;
  const negotiating = data.status === "THUONG_THAO" && data.canEdit;
  const draft = data.status === "NHAP" || data.status === "BO_SUNG" || negotiating;
  const currentVersion = draft ? 0 : data.version;
  const [version, setVersion] = useState(() => {
    // Lúc vừa trả bổ sung, mở bản có dấu góp ý nếu nháp vẫn chính là bản đã trình.
    const hasSuggestions = (data.status === "BO_SUNG" || negotiating) && data.canEdit &&
      data.comments.some(c => c.version === data.version && c.suggestion?.status === "open");
    const original = data.versions.find(v => v.version === data.version);
    return hasSuggestions && original && original.sourceId === data.workingFile?.id ? data.version : currentVersion;
  });
  const [tab, setTab] = useState(data.status === "BO_SUNG" ? "comments" : draft && !negotiating ? "info" : "history");
  const [action, setAction] = useState<ContractAction>();
  const [focus, setFocus] = useState<Focus>();
  const saving = useRef(false);
  const [working, setWorking] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const busy = working || refreshing;
  const [choice, setChoice] = useState<PendingChoice>();
  const [selection, setSelection] = useState<{revision: number; ids: number[]}>({revision,ids:[]});
  const [writing, setWriting] = useState(false);
  const [zooms, setZooms] = useState<Record<number, number>>({});
  const positions = useRef<Record<string, ReadingPosition>>({});
  const getPosition = useCallback((key: string) => positions.current[key], []);
  const rememberPosition = useCallback((key: string, point: ReadingPosition) => { positions.current[key] = point; }, []);
  const [autoRead, setAutoRead] = useState<number>();
  const submitted = data.versions.find(v => v.version === version);
  const file = submitted ?? data.workingFile;
  const previewId = submitted?.pdfId ?? data.workingFile?.id;
  const sourceId = submitted?.sourceId ?? data.workingFile?.id;
  const editable = data.canEdit && version === 0;
  const comments = data.comments.filter(c => c.version === version);
  const viewingOther = version !== currentVersion;
  const latest = version > 0 && version === data.version;
  // Khi đang xem nháp (0), thẻ Ý kiến vẫn hiển thị các đề xuất của bản trình gần nhất.
  const canResolve = data.version > 0 && (latest || version === 0) && (data.status === "BO_SUNG" || negotiating) && data.canEdit;
  const eligible = new Set(canResolve && data.canApplyWord ? data.comments.filter(c =>
    c.version === data.version && !c.parentId && c.suggestion?.status === "open" && c.anchor?.quote).map(c => c.id) : []);
  const checked = selection.revision === revision && eligible.size > 1 ? selection.ids.filter(id => eligible.has(id)) : [];

  function canLeaveSuggestion() {
    if (saving.current || busy) toast.info("Vui lòng đợi ERP lưu đề xuất.");
    else if (writing) toast.info("Hãy gửi hoặc hủy đề xuất đang viết trước khi chuyển sang thao tác khác.");
    else return true;
    return false;
  }
  function choose(value: number, showComments = false) {
    if (!canLeaveSuggestion()) return;
    setSelection({revision,ids:[]});
    setVersion(value);
    setFocus(undefined);
    if (showComments || data.comments.some(c => c.version === value)) setTab("comments");
    else if (tab === "comments" && (value !== 0 || !canResolve)) setTab("info");
  }
  function read(id: number) {
    setTab("comments");
    setFocus({id, target: "comment"});
  }
  async function saveSuggestion(save: () => Promise<ContractSaveResult | undefined>, message: string, anchor?: ContractAnchor) {
    if (saving.current || busy) return false;
    saving.current = true;
    setWorking(true);
    try {
      const result = await save();
      if (!result) return false;
      if (!result.success) {
        if (choice) setChoice({...choice, error:result.error});
        else toast.error(result.fieldErrors?.suggestion?.[0] || result.error);
        return false;
      }
      setChoice(undefined);
      if (anchor) {
        setTab("comments");
        setFocus({id:result.id, target:"document", anchor});
      }
      toast.success(message);
      startRefresh(() => router.refresh());
      return true;
    } catch {
      toast.error("Chưa xác nhận được kết quả. Hãy kiểm tra lại hồ sơ trước khi thử lại.");
      return false;
    } finally {
      saving.current = false;
      setWorking(false);
    }
  }
  function resolve(target: number | number[], decision: SuggestionDecision, positions: WordPosition[] = []) {
    if (!canResolve || !canLeaveSuggestion()) return;
    const ids = Array.isArray(target) ? target : [target];
    if (!ids.length || ids.length > maxSuggestions || (decision === "accept" && ids.some(id => !eligible.has(id)))) return;
    const count = data.comments.find(c => c.id === ids[0])?.suggestion?.batchSize ?? 1;
    const labels = {
      accept:"Đã áp dụng " + ids.length + " đề xuất vào nháp Word.",
      keep:"Đã giữ nguyên điều khoản.",
      undo:count > 1 ? "Đã hoàn tác " + count + " đề xuất." : "Đã hoàn tác quyết định. Đề xuất được mở lại.",
    };
    void saveSuggestion(async () => {
      const common = {id, revision, version:data.version, ...(positions.length > 0 && {positions})};
      const result = await resolveContractSuggestion(decision === "accept" && ids.length > 1
        ? {...common, decision, commentIds:ids} : {...common, decision, commentId:ids[0]});
      if (!result.success && result.choice) {
        setChoice({ids, revision, version:data.version, positions, choice:result.choice, message:result.error});
        return;
      }
      return result;
    }, labels[decision]);
  }
  const filePicker = editable && <ContractFilePicker contractId={id} revision={revision} replacing={!!file}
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
          {data.version > 0 && <span className="text-muted-foreground">V{data.version} · Đợt {data.round}</span>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
            <p className="text-sm text-muted-foreground">
              {[partner, amount && formatAmount(amount) + " " + currency, data.author, data.department].filter(Boolean).join(" · ")}
            </p>
          </div>
          {editable && <ContractDraftDialog backHref={data.backHref}
            draft={{ id, revision, title, number, type, partner, taxCode, amount, currency: currency || "VND", signedOn, validFrom, validTo }} />}
        </div>
      </header>

      <CurrentStep data={data} viewingOther={viewingOther} onAction={action => {
        if (canLeaveSuggestion()) setAction(action);
      }} goBack={() => choose(currentVersion)} />
      <div className="grid items-start gap-4 @min-[55rem]:grid-cols-[minmax(0,1fr)_clamp(21rem,32%,30rem)]">
        <Card className="min-w-0 gap-0 overflow-clip py-0 shadow-none">
          {file && sourceId && previewId ? <ContractPdf key={version + "/" + previewId}
            url={`/api/contracts/${id}/files/${previewId}?preview=1`}
            getPosition={getPosition} onPosition={rememberPosition}
            zoom={zooms[previewId] ?? 100} onZoom={zoom => setZooms(prev => ({...prev, [previewId]: zoom}))}
            canComment={data.canComment && latest} comments={comments} commentRoleCode={data.commentRoleCode}
            canSuggest={data.canReview && latest} canResolve={canResolve && latest && !checked.length} canApplyWord={data.canApplyWord}
            busy={busy} onResolve={resolve} onEditingChange={setWriting}
            onReply={commentId => {
              const parent = comments.find(c => c.id === commentId);
              if (parent) setAction({type:"comment", parent});
            }}
            onSuggest={(anchor, replacement, reason) => saveSuggestion(() =>
              commentContract({id, revision, version, anchor, suggestion:{replacement, reason}}),
              "Đã gửi đề xuất sửa.", anchor)}
            focus={focus?.target === "document" ? focus : undefined}
            onRead={read} onMark={anchor => setAction({type:"comment", anchor})}>
            <div className="flex min-w-0 flex-wrap items-center gap-2 px-3 py-2 sm:px-4">
              <FileText aria-hidden className="size-5 shrink-0 text-transfer-ink" />
              <h2 className="min-w-24 flex-1 truncate text-sm font-semibold sm:text-base" title={file.name}>{file.name}</h2>
              {data.versions.length > 0 && (draft || data.versions.length > 1) &&
                <Select disabled={busy} value={String(version)} onValueChange={value => choose(Number(value))}>
                  <SelectTrigger className="min-h-10" aria-label="Chọn phiên bản"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {draft && <SelectItem value="0" className="min-h-10">{negotiating ? "Bản thương thảo" : "Đang soạn"}</SelectItem>}
                    {data.versions.map(item => <SelectItem key={item.version} value={String(item.version)} className="min-h-10">
                      V{item.version} · {item.version === data.levelOneVersion ? "Chốt mức 1" : item.version === data.version ? "Đã trình" : "Bản cũ"}
                    </SelectItem>)}
                  </SelectContent>
                </Select>}
              <Button asChild variant="ghost" size="icon-lg" tone="info">
                <a href={`/api/contracts/${id}/files/${sourceId}`} download aria-label="Tải tệp gốc" title="Tải tệp gốc"><Download aria-hidden /></a>
              </Button>
            </div>
            {editable && <div className="flex flex-wrap gap-2 px-3 pb-3 sm:px-4">
              {file.mime !== "application/pdf" && <ContractOffice contractId={id} fileId={sourceId} revision={revision} />}
              <ContractAi contract={data} fileId={sourceId} autoOpen={autoRead === sourceId} onOpen={() => setAutoRead(undefined)} />
              {filePicker}
              {negotiating && <Button variant="outline" tone="info" className="min-h-10" onClick={() => choose(data.version, true)}>
                Xem V{data.version} và ý kiến
              </Button>}
            </div>}
            {viewingOther && <div className="flex flex-wrap items-center justify-between gap-x-2 border-t bg-muted/60 px-4 py-1.5 text-sm">
              {canResolve ? <>
                <span>Bản trình V{version} được giữ nguyên.</span>
                <Button size="sm" tone="info" variant="link" disabled={busy} className="max-md:min-h-10" onClick={() => choose(0)}>
                  Xem bản đang soạn
                </Button>
              </> : <span>Đang xem V{version} đã trình. {submitted?.snapshot.title !== undefined && "Mở thẻ Thông tin để xem dữ liệu tại thời điểm trình."}</span>}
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
                  Bạn có thể sửa tệp Word trực tiếp trên ERP. Với PDF, hãy tải tệp thay thế khi cần sửa nội dung.
                </p>
              </>}
            </div>
          </div>}
        </Card>
        <ContractReviewPanel data={data} version={version} onVersion={choose} tab={tab} onTab={setTab}
          resolution={{canResolve,canApplyWord:data.canApplyWord,busy,onResolve:resolve,eligible,checked,
            onSelect:ids => setSelection({revision,ids}), onApply:() => resolve(checked, "accept")}}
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
      {choice && <ContractWordChoiceDialog key={choice.choice.commentId} pending={choice} busy={busy}
        stale={choice.version !== data.version || choice.revision !== revision || !canResolve || !data.canApplyWord}
        onConfirm={positions => resolve(choice.ids, "accept", positions)} onClose={() => setChoice(undefined)} />}
    </div>
  );
}

type StepProps = Props & {
  viewingOther: boolean;
  onAction: (action: ContractAction) => void;
  goBack: () => void;
};

function CurrentStep({data, viewingOther, onAction, goBack}: StepProps) {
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
  return <section ref={step} tabIndex={-1} aria-label="Bước hiện tại" className={cn("flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 focus-visible:outline-ring sm:px-4",
    returned ? "border-warning/30 bg-warning/5" : data.status === "CHO_KY_NHAY" ? "border-positive/25 bg-status-complete-soft/65" : "border-transfer/20 bg-status-progress-soft/65")}>
    {data.phase4 ? <ContractNegotiation data={data} phase={data.phase4} viewingOther={viewingOther} onAction={onAction} goBack={goBack} />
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
  const approvers = data.assignees.join(", ");
  const assessment = assessmentStep(data);
  const noRecipient = assessment && data.canReview && !data.nextRecipientCount;
  const canDelegate = data.canAssign || data.canRecall;
  const noCandidate = canDelegate && data.legalCandidates.length === 0;
  const heading = draft
    ? returned ? (data.canEdit ? "Bạn cần bổ sung hồ sơ" : data.author + " cần bổ sung hồ sơ")
      : data.canEdit ? "Bạn đang soạn hợp đồng" : data.author + " đang soạn hợp đồng"
    : data.canReview && assessment ? assessment.title
    : data.canReview ? "Đến lượt bạn duyệt V" + data.version
    : approvers ? "Đang chờ " + approvers : CONTRACT_STATUS[data.status];
  const next = draft && data.canEdit
    ? !data.workingFile ? "Chỉ cần tên hợp đồng và bản PDF để trình duyệt. ERP có thể tạo PDF từ tệp Word."
      : data.submitBlockedReason || (manager ? "Trình đến " + manager.name + " · " + manager.role
      : "Ghi nhận tự duyệt nội bộ và chuyển hồ sơ đến Pháp chế.")
    : data.status === "CHO_TRUONG_BO_PHAN" ? "Duyệt xong sẽ chuyển đến Trưởng phòng."
    : data.status === "CHO_TRUONG_PHONG" ? "Duyệt xong sẽ chuyển đến Pháp chế."
    : data.canRecall ? "Bạn có thể thu hồi hoặc giao lại trước khi người nhận kết luận."
    : noRecipient ? null
    : assessment?.nextRole ? "Sau khi duyệt, hồ sơ sẽ chuyển đến " + assessment.nextRole + "."
    : assessment ? "Sau khi duyệt, V" + data.version + " sẽ được chốt mức 1 và chuyển cho " + data.author + " để thương thảo."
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
      <RotateCcw aria-hidden />{draft ? "Về bản đang soạn" : "Về V" + data.version}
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
        <Button tone="positive" className="min-h-10" disabled={noRecipient} onClick={() => onAction({type:"approve"})}>
          <Check aria-hidden />{assessment?.action ?? "Duyệt"}
        </Button>
      </>}
    </div>}
  </>;
}
