import { FileCheck2, PenLine, Printer, RotateCcw, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { contractVersionName, type ContractDetailData } from "@/lib/contract";
import type { ContractAction } from "./ContractActionDialog";
import { formatContractDate } from "./contract-view";

type Props = {
  data: ContractDetailData;
  signing: NonNullable<ContractDetailData["signing"]>;
  printId?: number;
  fromQr: boolean;
  viewingOther: boolean;
  busy: boolean;
  goBack: () => void;
  onAction: (action: ContractAction) => void;
};

export function ContractSigning({data, signing, printId, fromQr, viewingOther, busy, goBack, onAction}: Props) {
  const {canSign, blockedReason, recipientCount, files, signedBy, signedAt} = signing;
  const version = contractVersionName(data);
  const versionId = data.versions.find(item => item.version === data.version)?.id;
  const handedOver = data.status === "CHO_BAN_QUET";
  const index = files.findIndex(f => f.id === printId);
  const Icon = handedOver ? FileCheck2 : PenLine;
  const back = handedOver ? "bản trình ký" : version.toLowerCase();
  return <>
    <div className="flex min-w-0 flex-1 basis-64 gap-3">
      <span className="hidden size-10 shrink-0 place-items-center rounded-lg bg-background sm:grid">
        <Icon aria-hidden className={handedOver ? "size-5 text-transfer-ink" : "size-5 text-positive-ink"} />
      </span>
      <div className="min-w-0 space-y-1 text-sm">
        {handedOver ? <>
          <h2 className="text-base font-semibold text-transfer-ink">Đã chuyển bản số đến Kế toán</h2>
          <p>{signedBy || data.author} đã ký nháy{signedAt && <time dateTime={signedAt}> · {formatContractDate(signedAt, true)}</time>}</p>
          <p>In hợp đồng{files.length > 1 && " và " + (files.length - 1) + " tệp đính kèm"} để trình Tổng Giám đốc ký, sau đó chuyển bản giấy đến Kế toán.</p>
          {!files.length && <p role="alert" className="text-warning-ink">Chưa tải được bản trình ký. Hãy kiểm tra lại hồ sơ trước khi in.</p>}
        </> : <>
          <h2 className="text-base font-semibold text-positive-ink">Đã duyệt đủ 4/4 vai trò</h2>
          {blockedReason ? <p className="flex items-start gap-1.5 text-warning-ink">
            <ShieldAlert aria-hidden className="size-4 shrink-0" />{blockedReason}
          </p> : <p>{canSign ? "Ký nháy bằng QR nhân sự để tạo bản in và chuyển bản số đến Kế toán." : "Chờ " + data.author + " ký nháy."}</p>}
        </>}
      </div>
    </div>
    {viewingOther ? <Button variant="outline" tone="info" className="h-auto min-h-10 max-w-full whitespace-normal" disabled={busy} onClick={goBack}>
      <RotateCcw aria-hidden />Về {back}
    </Button> : handedOver ? index >= 0 && <Button asChild tone="info" className="min-h-10 max-sm:w-full">
      <a href={`/api/contracts/${data.id}/files/${printId}?preview=1`} target="_blank" rel="noopener noreferrer">
        <Printer aria-hidden />Mở {index ? "tệp đính kèm " + index : "PDF"} để in<span className="sr-only"> (mở thẻ mới)</span>
      </a>
    </Button> : canSign && versionId && <Button tone="positive" className="min-h-10 max-sm:w-full"
      disabled={busy} onClick={() => onAction({type:"sign", versionId, recipientCount, fromQr})}>
      <PenLine aria-hidden />Ký nháy và bàn giao
    </Button>}
  </>;
}
