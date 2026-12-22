import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, Ban, Clock3, FileUp, Files, GitCompareArrows, Loader2, Printer, RefreshCw, RotateCcw, UserRoundPlus } from "lucide-react";
import { toast } from "sonner";
import { compareContractScan } from "@/actions/contract-archive";
import { Button } from "@/components/ui/button";
import { archiveReasonRequired, contractVersionName, type ContractArchive, type ContractDetailData } from "@/lib/contract";
import { createRequestId } from "@/lib/request-id";
import { cn } from "@/lib/utils";
import { ContractArchiveDialog, type ArchiveAction } from "./ContractArchiveDialog";
import { detailHref, formatContractDate } from "./contract-view";

type Props = {
  data: ContractDetailData;
  archive: ContractArchive;
  printId?: number;
  showingReport: boolean;
  fromQr: boolean;
  viewingOther: boolean;
  goBack: () => void;
  toggleReport: () => void;
};

export function ContractArchivePanel({data, archive, printId, fromQr, viewingOther, showingReport, toggleReport, goBack}: Props) {
  const router = useRouter();
  const [action, setAction] = useState<ArchiveAction>();
  const [running, setRunning] = useState(false);
  const [failure, setFailure] = useState<{id:number;message:string}>();
  const pending = useRef(false);
  const {scan, report, canAssign, canUpload, canCompare, canDecide, canCancel, assignedTo} = archive;
  const versionId = data.versions.find(item => item.version === data.version)?.id;
  const print = data.signing?.files.findIndex(f => f.id === printId) ?? -1;
  const held = data.status === "CHO_XAC_NHAN_LAI";
  const done = data.status === "HOAN_THANH";
  const cancelled = data.status === "DA_HUY";
  const closed = done || cancelled;
  const warn = report && (report.blocked || archiveReasonRequired(report));
  const retry = scan && canCompare && !report;
  const error = !running && !report && (failure && failure.id === scan?.id ? failure.message : archive.error);
  const editable = !!versionId && !closed && !fromQr && !archive.readOnly;
  const signatory = data.signing?.signedBy || data.author;
  const heading = done ? "Kế toán đã lưu trữ" : cancelled ? "Đã hủy bộ hợp đồng"
    : running ? "Đang đối chiếu từng trang…" : held ? "Kế toán đang kiểm tra lại"
    : report?.blocked ? "Cần quét lại bộ hợp đồng"
    : report?.hasDifferences ? "Phát hiện sai khác trên bản quét" : warn ? "Có nội dung chưa đọc chắc chắn"
    : report ? "Chưa thấy sai khác trong phần đọc được" : scan ? "Bản quét chưa có kết quả đối chiếu"
    : canUpload ? "Nhập bản quét sau khi nhận giấy đã ký" : "Đã chuyển bản số đến Kế toán";

  async function compare(scanId:number, revision:number) {
    if (!versionId || pending.current) return;
    pending.current = true;
    setRunning(true);
    setAction(undefined);
    setFailure(undefined);
    try {
      const result = await compareContractScan({id:data.id, revision, versionId, scanId, requestId:createRequestId()});
      if (!result.success) {
        setFailure({id:scanId, message:result.error});
        toast.error(result.error);
      } else {
        toast.success("Đã đối chiếu bản quét.");
      }
    } catch {
      const message = "Chưa nhận được kết quả đối chiếu. Hãy kiểm tra kết nối và thử lại.";
      setFailure({id:scanId, message});
      toast.error(message);
    } finally {
      pending.current = false;
      setRunning(false);
      router.refresh();
    }
  }

  const staleView = viewingOther && !showingReport;
  return <>
    <div className="min-w-0 flex-1 basis-72 space-y-1 text-sm">
      <h2 className={cn("text-base font-semibold", done ? "text-positive-ink" : cancelled ? "text-negative-ink"
        : warn || held ? "text-warning-ink" : "text-transfer-ink")} role="status">
        {heading}
      </h2>
      {archive.decidedBy && (closed || held) && <p>{archive.decidedBy}{archive.decidedAt && " · " + formatContractDate(archive.decidedAt, true)}</p>}
      {archive.reason && <p className="max-h-28 overflow-y-auto whitespace-pre-line">{archive.reason}</p>}
      {!scan && <>
        <p>{signatory} đã ký nháy {contractVersionName(data).toLowerCase()}{data.signing?.signedAt && " · " + formatContractDate(data.signing.signedAt, true)}</p>
        {!assignedTo && <p>In hợp đồng{data.signing?.attachmentCount ? " và " + data.signing.attachmentCount + " tệp đính kèm" : ""} để trình Tổng Giám đốc ký, sau đó chuyển bản giấy đến Kế toán.</p>}
      </>}
      {assignedTo && <p>Đã giao {assignedTo} nhập bản quét.</p>}
      {!closed && !running && scan && (report?.blocked ?
        <p>Chưa thể lưu. Kiểm tra các trang bị cảnh báo rồi nhập lại toàn bộ bản quét.</p>
        : report ? <p>{canDecide ? "Kiểm tra bản giấy và trao đổi trực tiếp với các bên nếu cần trước khi quyết định." : "Kế toán quyết định lưu sau khi kiểm tra bản giấy."}</p>
        : <p>{scan.name} · {scan.uploadedBy}</p>)}
      {error && <p role="alert" className="text-warning-ink">{error}</p>}
      {editable && canAssign && !assignedTo && !archive.candidates.length && <p className="text-muted-foreground">Chưa có tài khoản Kế toán đủ quyền để giao nhập bản quét.</p>}
    </div>
    <div className="flex min-w-0 flex-wrap items-center gap-2 max-sm:w-full max-sm:[&>*]:grow">
      {running ? <Loader2 aria-hidden className="size-5 animate-spin text-transfer-ink" /> :
        staleView ? <Button variant="outline" tone="info" className="min-h-10" onClick={goBack}>
          <RotateCcw aria-hidden />{done ? "Về bản quét đã lưu" : "Về bản trình ký"}
        </Button> : <>
          {!showingReport && print >= 0 && <Button asChild tone="info" variant={canUpload || report ? "outline" : "default"} className="min-h-10">
            <a href={`/api/contracts/${data.id}/files/${printId}?preview=1`} target="_blank" rel="noopener noreferrer">
              <Printer aria-hidden />Mở {print ? "tệp đính kèm " + print : "PDF"} để in<span className="sr-only"> (mở thẻ mới)</span>
            </a>
          </Button>}
          {fromQr ? <Button asChild tone="info" variant="outline" className="min-h-10">
            <Link href={detailHref(data.id, data.backHref)}>Về hồ sơ</Link>
          </Button> : <>
            {report && <Button className="min-h-10" tone="info" variant={showingReport ? "ghost" : "default"} onClick={toggleReport}>
              {showingReport ? <><Files aria-hidden />Xem hồ sơ</> : <><GitCompareArrows aria-hidden />Xem đối chiếu</>}
            </Button>}
            {editable && canAssign && archive.candidates.length > 0 &&
              <Button className="min-h-10" tone="info" variant="outline" onClick={() => setAction("assign")}>
                <UserRoundPlus aria-hidden />{assignedTo ? "Giao lại" : "Giao Kế toán"}
              </Button>}
            {editable && canUpload && <Button tone="info" variant={retry || (report && !report.blocked) || (!showingReport && report) ? "outline" : "default"}
              className="min-h-10" onClick={() => setAction("upload")}><FileUp aria-hidden />{scan ? "Thay bản quét" : "Nhập bản quét"}</Button>}
            {editable && retry && <Button tone="info" className="min-h-10" onClick={() => compare(scan.id, data.revision)}>
              <RefreshCw aria-hidden />Đối chiếu lại
            </Button>}
            {editable && showingReport && canDecide && report && <>
              {held && canCancel && <Button tone="danger" className="min-h-10" variant="outline" onClick={() => setAction("cancel")}>
                <Ban aria-hidden />Hủy bộ hợp đồng
              </Button>}
              {!held && data.status === "CHO_LUU_TRU" && <Button tone="warning" variant="outline" className="h-auto min-h-10 whitespace-normal" onClick={() => setAction("hold")}>
                <Clock3 aria-hidden />Có thay đổi, cần kiểm tra
              </Button>}
              <Button tone="positive" className="min-h-10" disabled={report.blocked} onClick={() => setAction("archive")}>
                <Archive aria-hidden />Xác nhận lưu trữ
              </Button>
            </>}
          </>}
        </>}
    </div>
    {action && versionId && <ContractArchiveDialog data={data} archive={archive} versionId={versionId}
      action={action} onClose={() => setAction(undefined)} onUpload={compare} />}
  </>;
}
