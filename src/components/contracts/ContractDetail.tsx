import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Check, ClipboardList, Clock3, FileStack, History, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ContractDetailData } from "@/lib/contract";
import { cn } from "@/lib/utils";
import { ContractDraftDialog } from "./ContractDraftDialog";
import { ContractStatusBadge } from "./ContractStatusBadge";
import { formatAmount, formatContractDate } from "./contract-view";

type Props = { data: ContractDetailData };

export function ContractDetail({ data }: Props) {
  const { id, revision, title, number, type, partner, taxCode, amount, currency } = data;
  return (
    <div className="@container min-w-0 space-y-5 [overflow-wrap:anywhere]">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Button asChild variant="ghost" tone="info" className="-ml-3 min-h-10">
            <Link href={data.backHref}><ArrowLeft aria-hidden />Sổ hợp đồng</Link>
          </Button>
          <span className="text-muted-foreground">{data.code}</span>
          <ContractStatusBadge status={data.status} />
        </div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
            <p className="text-sm text-muted-foreground">
              {data.author} · {data.department} · Cập nhật <time dateTime={data.updatedAt}>{formatContractDate(data.updatedAt, true)}</time>
            </p>
          </div>
          {data.canEdit && (
            <ContractDraftDialog backHref={data.backHref} draft={{ id, revision, title, number, type, partner, taxCode, amount, currency: currency || "VND" }} />
          )}
        </div>
      </header>

      <div className="grid items-start gap-4 @min-[56rem]:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-4">
          <Section title="Thông tin hợp đồng" icon={ClipboardList}>
            <dl className="grid gap-5 text-sm @min-[34rem]:grid-cols-2">
              <Field label="Đối tác" value={partner} />
              <Field label="Mã số thuế đối tác" value={taxCode} />
              <Field label="Loại hợp đồng" value={type} />
              <Field label="Số hợp đồng" value={number} />
              <Field label="Giá trị hợp đồng" value={amount && <span className="text-lg font-semibold tabular-nums">{formatAmount(amount)} {currency}</span>} />
              <Field label="Ngày lập" value={formatContractDate(data.createdAt)} />
              {data.signedOn && <Field label="Ngày ký" value={formatContractDate(data.signedOn)} />}
              {data.validFrom && <Field label="Có hiệu lực từ" value={formatContractDate(data.validFrom)} />}
              {data.validTo && <Field label="Hết hiệu lực" value={formatContractDate(data.validTo)} />}
              {data.completedAt && <Field label="Duyệt lưu lúc" value={formatContractDate(data.completedAt, true)} />}
              {data.archiveLocation && <Field label="Nơi lưu bản giấy" value={data.archiveLocation} />}
            </dl>
          </Section>
          <Section title="Phiên bản đã trình" icon={FileStack}>
            {data.versions.length ? (
              <ol className="divide-y text-sm">
                {data.versions.map(item => (
                  <li key={item.version} className="space-y-1 py-3 first:pt-0 last:pb-0">
                    <p className="font-medium">V{item.version} · {item.author}</p>
                    <time className="text-xs text-muted-foreground" dateTime={item.createdAt}>{formatContractDate(item.createdAt, true)}</time>
                    {item.summary && <p className="whitespace-pre-line">{item.summary}</p>}
                  </li>
                ))}
              </ol>
            ) : <p className="text-sm text-muted-foreground">Chưa có phiên bản nào được trình duyệt.</p>}
            {(data.fileCount > 0 || data.commentCount > 0) &&
              <p className="mt-3 border-t pt-3 text-sm text-muted-foreground">{data.fileCount} tệp · {data.commentCount} ý kiến</p>}
          </Section>
        </div>
        <Section title="Tiến độ và lịch sử" icon={History}>
          <div className="space-y-1 rounded-lg bg-muted/60 p-3 text-sm">
            {data.status === "NHAP" ? (
              <><p className="font-semibold">Chưa trình duyệt</p><p>Người lập · {data.author}</p></>
            ) : (
              <>
                <p className="font-semibold">
                  {data.pending && <span className="mr-2 text-warning-ink">Đến lượt bạn</span>}
                  {data.version > 0 && `V${data.version}`}{data.round > 0 && ` · Đợt ${data.round}`}
                </p>
                {data.assignees.length > 0 && <p>Đang xử lý · {data.assignees.join(", ")}</p>}
              </>
            )}
          </div>
          <ol aria-label="Lịch sử xử lý" className="mt-5 space-y-5 text-sm">
            {data.history.map(item => (
              <li key={item.id} className="relative flex gap-3 before:absolute before:top-7 before:bottom-[-1.25rem] before:left-3.5 before:border-l">
                <span className={cn("grid size-7 shrink-0 place-items-center rounded-full",
                  item.endedAt ? "bg-muted text-muted-foreground" : "bg-status-progress-soft text-status-progress-ink")}>
                  {item.endedAt ? <History aria-hidden className="size-4" /> : <Clock3 aria-hidden className="size-4" />}
                </span>
                <div className="min-w-0 space-y-1">
                  <h3 className="font-semibold">{item.step} · V{item.version} · Đợt {item.round}</h3>
                  <p>{item.recipient} · {item.role}</p>
                  <p className="font-medium">{item.outcome}</p>
                  {item.reason && <p className="whitespace-pre-line text-muted-foreground">{item.reason}</p>}
                  <p className="text-xs text-muted-foreground">
                    Nhận {formatContractDate(item.createdAt, true)}
                    {item.endedAt && <span className="mt-1 block">Kết thúc {formatContractDate(item.endedAt, true)}</span>}
                  </p>
                </div>
              </li>
            ))}
            <li className="flex items-start gap-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-status-complete-soft text-status-complete-ink">
                <Check aria-hidden className="size-4" />
              </span>
              <div className="min-w-0 space-y-1">
                <h3 className="font-semibold">Lập hồ sơ</h3>
                <p>{data.author}</p>
                <time className="text-xs text-muted-foreground" dateTime={data.createdAt}>{formatContractDate(data.createdAt, true)}</time>
              </div>
            </li>
          </ol>
        </Section>
      </div>
    </div>
  );
}

function Section({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) {
  return <Card className="min-w-0 gap-0 py-0 shadow-none">
    <h2 className="flex items-center gap-2 border-b px-4 py-3 font-semibold sm:px-5">
      <Icon aria-hidden className="size-5 shrink-0 text-transfer-ink" />{title}
    </h2>
    <div className="min-w-0 p-4 sm:p-5">{children}</div>
  </Card>;
}

function Field({ label, value }: { label: string; value: ReactNode }) {
  return <div className="min-w-0 space-y-1">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="font-medium">{value || <span className="font-normal text-muted-foreground">Chưa có</span>}</dd>
  </div>;
}
