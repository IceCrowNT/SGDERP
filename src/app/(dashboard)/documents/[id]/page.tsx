import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Download } from "lucide-react";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { documentAreas, documentReadScope, documentListUrl } from "@/lib/document-library";
import { LibraryEditor } from "@/components/documents/LibraryEditor";

import { DocumentHistory } from "@/components/documents/DocumentHistory";

export default async function DocumentPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ version?: string | string[]; trash?: string }>;
}) {
  const actor = await getSession();
  if (!actor) redirect("/login");
  const { id } = await params;
  if (!/^[1-9]\d{0,9}$/.test(id) || Number(id) > 2147483647) notFound();
  const query = await searchParams;
  const { version } = query;
  const trash = query.trash === "1";
  if (version !== undefined && (typeof version !== "string" || !/^(0|[1-9]\d{0,9})$/.test(version) || Number(version) > 2147483647)) notFound();
  const revision = version === undefined ? undefined : Number(version);
  const areas = documentAreas(actor);
  const row = await db.tai_lieu.findFirst({ where: { id: Number(id), ...documentReadScope(actor, trash),
    phien_ban: revision ? { some: { id: revision } } : undefined,
  }, select: { ten: true, ten_tep_goc: true, thu_muc_id: true, khu_vuc: true } });
  if (!row || !/\.(docx|xlsx)$/i.test(row.ten_tep_goc)) notFound();
  const area = areas.find(item => item.key === row.khu_vuc)!;
  return <section className="space-y-3">
    <Link className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline" href={documentListUrl(area.tab, trash ? null : row.thu_muc_id, "", 1, trash)}>
      <ArrowLeft className="size-4" />{area.label}{trash && " / Đã gỡ"}</Link>
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="min-w-0 break-words text-xl font-semibold">{row.ten}</h1>
      {revision === undefined ? <div className="flex items-center gap-3"><DocumentHistory id={Number(id)} trash={trash} />
      <a href={`/media/documents/${id}${trash ? "?trash=1" : ""}`} download className="flex items-center gap-2 text-sm hover:underline"><Download className="size-4" />Tải xuống</a></div>
        : <span className="text-sm text-muted-foreground">{revision === 0 ? "Bản tải lên" : "Bản lưu trong lịch sử"}</span>}</div>
    <LibraryEditor id={Number(id)} revision={revision} trash={trash} />
  </section>;
}
