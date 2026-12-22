import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getSession } from "@/lib/auth";
import { contractVersionName } from "@/lib/contract";
import { contractReportPath, contractVersionPath, parseContractId } from "@/lib/contract-link";
import { loadContractDetail } from "@/lib/contract-queries";
import { ContractDetail } from "@/components/contracts/ContractDetail";
import { ContractComparison } from "@/components/contracts/ContractComparison";
import { detailHref, formatContractDate } from "@/components/contracts/contract-view";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Hồ sơ hợp đồng | SDG ERP" };
// Đối chiếu gồm cả OCR nhiều trang và lượt OpenAI (AI_LIMITS.request.turnTimeoutMs).
export const maxDuration = 600;

export default async function ContractPage({params, searchParams}: {
  params: Promise<{id:string}>;
  searchParams: Promise<{back?:string | string[]; versionId?:string | string[]; fileId?:string | string[]; reportId?:string | string[]}>;
}) {
  const [route, query] = await Promise.all([params, searchParams]);
  const id = parseContractId(route.id);
  if (id === null) notFound();
  const fromQr = query.versionId !== undefined || query.fileId !== undefined;
  const versionId = parseContractId(query.versionId);
  const fileId = parseContractId(query.fileId);
  if (fromQr && (versionId === null || fileId === null)) notFound();
  const reportId = parseContractId(query.reportId);
  if (query.reportId !== undefined && (reportId === null || fromQr)) notFound();
  const target = reportId ? contractReportPath(id, reportId)
    : versionId && fileId ? contractVersionPath(id, versionId, fileId) : null;
  const suffix = target ? `?returnTo=${encodeURIComponent(target)}` : "";
  const user = await getSession({ allowPasswordChange: true });
  if (!user) redirect("/login" + suffix);
  if (user.mustChangePassword) redirect("/profile" + suffix);
  const data = await loadContractDetail(user, id, query.back, reportId ?? undefined);
  if (!data) notFound();
  // Mở từ chuông hoặc lịch sử luôn chỉ đọc. Không thay báo cáo cũ bằng báo cáo mới nhất.
  if (reportId) {
    const archive = data.archive;
    if (!archive?.readOnly || archive.reportId !== reportId || !archive.report || !archive.scan) notFound();
    const entry = archive.reports.find(item => item.id === reportId);
    return <div className="@container min-w-0 space-y-4 [overflow-wrap:anywhere]">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Button asChild variant="ghost" tone="info" className="-ml-3 min-h-10">
            <Link href={detailHref(id, data.backHref)}><ArrowLeft aria-hidden />Về hồ sơ</Link>
          </Button>
          {data.code} · {contractVersionName(data)} · Chỉ xem
        </div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{data.title}</h1>
        <p className="text-sm">Báo cáo đối chiếu{entry && " · " + formatContractDate(entry.createdAt, true)} · {archive.scan.name}</p>
        <p className="text-sm text-muted-foreground">Nếu cần làm rõ kết quả, hãy trao đổi trực tiếp với Kế toán.</p>
      </header>
      <ContractComparison key={reportId} id={id} scan={archive.scan} report={archive.report} prints={data.signing?.files ?? []} />
    </div>;
  }
  // Chỉ tra cặp phiên bản và PDF trong hồ sơ đã kiểm tra quyền đọc.
  if (!fromQr) return <ContractDetail data={data} />;
  const linked = data.versions.find(item => item.id === versionId);
  if (!linked) notFound();
  // Bản trình ký và các tệp kèm theo dùng chung số V với bản đã duyệt.
  const print = data.signing?.files.find(item => item.versionId === linked.id && item.id === fileId);
  if (print) return <ContractDetail data={data} qrVersion={linked.version} qrPrintId={print.id} />;
  if (linked.pdfId !== fileId) notFound();
  return <ContractDetail data={data} qrVersion={linked.version} />;
}
