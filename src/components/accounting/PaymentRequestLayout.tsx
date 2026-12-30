import Link from "next/link";
import { Check, ChevronDown, ChevronRight, FileText } from "lucide-react";
import { Badge, statusColors } from "@/components/ui/badge";
import { editablePayment, paymentSigners, paymentStatusLabels, type PaymentRequestDetail, type PaymentRequestStatus } from "@/lib/payment-request";

export const paymentRequestsPath = "/accounting/requests";
export const paymentListPaths = {
  mine: paymentRequestsPath,
  received: paymentRequestsPath + "?view=received",
  submitted: paymentRequestsPath + "?view=submitted",
};

type Progress = Pick<PaymentRequestDetail, "status" | "authorName"> &
  Partial<Pick<PaymentRequestDetail, "submittedAt" | "createdAt" | "decisions" | "submissionCount">>;

function PaymentRequestSteps({ progress }: { progress: Progress }) {
  const waiting = !editablePayment(progress.status) && progress.status !== "DA_DUYET";
  const legacy=progress.status==="CHO_KIEM_TRA";
  const steps=paymentSigners(progress).map(([key,title])=>{
    const event=progress.decisions?.find(d=>d.step===key && d.round===progress.submissionCount);
    const current=key==="NGUOI_LAP"?editablePayment(progress.status):progress.status===key || (legacy && key==="KE_TOAN");
    const done=Boolean(event && event.decision!=="RETURN" && !editablePayment(progress.status)) || (legacy && key==="NGUOI_LAP");
    return {title,current,done, detail:event?event.name+" · "+formatRequestDate(event.at):key==="NGUOI_LAP"?progress.authorName:undefined,
      state:event?.decision==="RETURN"?"Đã trả bổ sung":current?paymentStatusLabels[progress.status]:done?"Đã xác nhận":undefined};
  });
  return <ol className="space-y-0.5">
    {steps.map((step, index) => {
      const { current, done } = step;
      return <li key={step.title} aria-current={current ? "step" : undefined}
        className="relative grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-2.5 pb-4 last:pb-0 not-last:before:absolute not-last:before:top-5 not-last:before:-bottom-1 not-last:before:left-3 not-last:before:border-l">
        <span aria-hidden className={"relative grid size-6 place-items-center rounded-full text-xs font-medium " +
          (current ? (waiting ? statusColors.pending : statusColors.progress) : done ? statusColors.complete : "bg-muted text-muted-foreground")}>
          {done ? <Check className="size-4"/> : index + 1}
        </span>
        <div className="min-w-0 pt-0.5 text-sm">
          <p className="font-medium">{step.title}</p>
          {step.state && <p className={current ? (waiting ? "text-status-pending-ink" : "text-status-progress-ink") : "text-muted-foreground"}>{step.state}</p>}
          {step.detail && <p className="mt-0.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">{step.detail}</p>}
        </div>
      </li>;
    })}
  </ol>;
}

export function PaymentRequestLayout({ current, deskHref, listHref = paymentRequestsPath, progress, children }: {
  current?: string;
  deskHref?: string;
  listHref?: string;
  progress?: Progress;
  children: React.ReactNode;
}) {
  return <section className="@container w-full min-w-0 space-y-2.5">
    <nav aria-label="Đường dẫn" className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-sm">
      <Link className="inline-flex min-h-10 items-center text-muted-foreground hover:underline sm:min-h-9" href={deskHref ?? "/demo/ke-toan"}>
        {deskHref ? (deskHref.startsWith("/?desk=work") ? "Hộp việc của tôi" : "Bàn làm việc") : "Tài chính"}
      </Link>
      <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      {current ? <>
        <Link className="inline-flex min-h-10 items-center text-muted-foreground hover:underline sm:min-h-9" href={listHref}>Đề nghị thanh toán</Link>
        <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <span aria-current="page">{current}</span>
      </> : <span aria-current="page">Đề nghị thanh toán</span>}
    </nav>
    {progress ? <div className="grid max-w-[88rem] items-start gap-3 @min-[66rem]:grid-cols-[minmax(0,1fr)_clamp(15rem,22%,20rem)] @min-[66rem]:gap-4">
      <details className="group rounded-lg border bg-card @min-[66rem]:hidden">
        <summary className="flex min-h-10 cursor-pointer list-none flex-wrap items-center gap-x-2 rounded-lg px-3 py-2 text-sm focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
          <span className="font-semibold">Tiến trình xử lý</span>
          <span className="text-muted-foreground">{paymentStatusLabels[progress.status]}</span>
          <ChevronDown aria-hidden className="ml-auto size-4 group-open:rotate-180"/>
        </summary>
        <div className="border-t p-3"><PaymentRequestSteps progress={progress}/></div>
      </details>
      <div className="@container min-w-0">{children}</div>
      <aside aria-label="Tiến trình xử lý" className="sticky top-20 hidden space-y-4 rounded-lg border bg-card p-4 @min-[66rem]:block">
        <h2 className="text-base font-semibold">Tiến trình xử lý</h2>
        <PaymentRequestSteps progress={progress}/>
      </aside>
    </div> : children}
  </section>;
}

export function PaymentRequestHeading({ children }: { children: React.ReactNode }) {
  return <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
    <FileText aria-hidden className="size-6 shrink-0 text-primary"/>{children}
  </h1>;
}

export function PaymentRequestAuthor({ authorName, departmentName }: {
  authorName: string; departmentName: string;
}) {
  return <dl className="flex flex-wrap gap-x-4 gap-y-1 rounded-md bg-muted/40 px-3 py-2 text-sm">
    {[["Người lập", authorName], ["Phòng ban", departmentName]].map(([label, value]) =>
      <div key={label} className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
        <dt className="text-muted-foreground">{label}</dt><dd className="min-w-0 font-medium [overflow-wrap:anywhere]">{value || "Chưa cập nhật"}</dd>
      </div>)}
  </dl>;
}

export function PaymentStatus({ status }: { status: PaymentRequestStatus }) {
  return <Badge variant={status === "DA_DUYET" ? "complete" : editablePayment(status) ? "secondary" : "pending"}>{paymentStatusLabels[status]}</Badge>;
}

export function formatRequestMoney(amount: number) {
  return new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(amount);
}

export function formatRequestDate(date: string) {
  if (!date) return "—";
  return new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(date));
}
