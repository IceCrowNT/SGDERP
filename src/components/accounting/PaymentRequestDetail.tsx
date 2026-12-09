import { ChevronRight } from "lucide-react";
import type { PaymentSopOption } from "@/lib/payment-request";

export function RequestSopGuidance({ sop }: { sop: PaymentSopOption }) {
  if (!sop.documents.length && !sop.notes) return null;
  return <details className="group min-w-0 rounded-md bg-muted/40 text-sm">
    <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-md px-2.5 focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground group-open:rotate-90"/>
      <span className="max-w-[calc(100%-1.5rem)] shrink-0 font-medium">Biểu mẫu và chứng từ theo SOP</span>
      {sop.documents.length > 0 && <span aria-hidden className="min-w-0 truncate text-muted-foreground group-open:hidden">{sop.documents.join(" · ")}</span>}
    </summary>
    <div className="space-y-1.5 px-3 pb-2.5">
      {sop.documents.length > 0 && <ul className="list-disc space-y-0.5 pl-5 [overflow-wrap:anywhere]">{sop.documents.map((doc, i) => <li key={i}>{doc}</li>)}</ul>}
      {sop.notes && <p className="whitespace-pre-line text-muted-foreground [overflow-wrap:anywhere]">{sop.notes}</p>}
    </div>
  </details>;
}

export function PaymentRequestSection({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return <section className="min-w-0 space-y-2 rounded-lg border bg-card p-3 @min-[40rem]:px-4">
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1"><h2 className="text-base leading-5 font-semibold">{title}</h2>{action}</div>
    {children}
  </section>;
}
