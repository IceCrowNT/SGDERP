import type { Metadata } from "next";
import Link from "next/link";
import Form from "next/form";
import { notFound, redirect } from "next/navigation";
import { Download, FileText, Folder, Search, Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import { getSession, hasPermission } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { documentAreas, documentListUrl, folderId } from "@/lib/document-library";
import { DocumentFileMenu } from "@/components/documents/DocumentFileMenu";
import { MoveDocument } from "@/components/documents/MoveDocument";
import { NewFolder, RemoveDocument, RestoreDocument, UploadDocument } from "@/components/documents/DocumentControls";

export const metadata: Metadata = { title: "Thư viện tài liệu | SDG ERP" };
const pageSize = 20;
const removedAt = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" });
const dateFormat = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });

export default async function DocumentsPage({ searchParams }: {
  searchParams: Promise<{ q?: string; page?: string; area?: string; folder?: string; trash?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!hasPermission(session, "DOCUMENTS")) return <p>Bạn chưa được cấp quyền sử dụng thư viện tài liệu.</p>;
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 255) : "";
  const areas = documentAreas(session);
  const area = areas.find(item => item.tab === (params.area ?? "chung"));
  const trash = params.trash === "1";
  if (!area || (trash && !area.remove)) notFound();
  let folder: number | null;
  try { folder = trash ? null : folderId(params.folder); } catch { notFound(); }
  const scope = { company_id: session.companyId, khu_vuc: area.key };
  const trail: { id: number; ten: string }[] = [];
  for (let id = folder; id !== null;) {
    const node: { id: number; ten: string; parent_id: number | null } | null = await db.thu_muc_tai_lieu.findFirst({
      where: { ...scope, id }, select: { id: true, ten: true, parent_id: true } });
    if (!node) notFound();
    trail.unshift(node);
    id = node.parent_id;
  }
  const folders = trash ? [] : await db.thu_muc_tai_lieu.findMany({ where: { ...scope, parent_id: folder,
    ten: { contains: q, mode: "insensitive" } }, select: { id: true, ten: true }, orderBy: [{ten:"asc"}, {id:"asc"}] });
  const where = { ...scope, thu_muc_id: trash || (q && !folder) ? undefined : folder, deleted_at: trash ? { not: null } : null, ten: { contains: q, mode: "insensitive" as const } };
  const { rows, page, pages } = await db.$transaction(async tx => {
    const pages = Math.max(1, Math.ceil(await tx.tai_lieu.count({ where }) / pageSize));
    const page = Math.max(1, Math.min(pages, Math.floor(Number(params.page)) || 1));
    const rows = await tx.tai_lieu.findMany({ where, orderBy: [trash ? { deleted_at: "desc" } : { created_at: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize, take: pageSize, select: { id: true, thu_muc_id: true, ten: true, ten_tep_goc: true, kich_thuoc: true,
        deleted_at: true, thu_muc: { select: { ten: true } }, nguoi_xoa: { select: { ten_hien_thi: true } },
        phien_ban: { orderBy: { id: "desc" }, take: 1, select: { kich_thuoc: true } }, created_at: true, updated_at: true, nguoi_tao: { select: { ten_hien_thi: true, ten_dang_nhap: true } } } });
    return { rows, page, pages };
  }, { isolationLevel: "RepeatableRead" });

  const href = (p: number) => documentListUrl(area.tab, folder, q, p, trash);
  return <section className="space-y-5">
    <Link className="text-sm text-muted-foreground hover:underline" href="/asset-management">Tài sản &amp; vật tư</Link>
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold tracking-tight">Thư viện tài liệu</h1>
      {area.write && !trash && <div className="flex flex-wrap gap-2">
        <NewFolder key={area.key + "/" + folder} area={area.key} folder={folder} /><UploadDocument key={"upload/" + area.key + "/" + folder} area={area.key} folder={folder} /></div>}
    </header>
    <nav aria-label="Khu vực tài liệu" className="flex flex-wrap gap-1 border-b">
      {areas.map(tab => <Link key={tab.key} aria-current={tab.key === area.key ? "page" : undefined}
        className={tab.key === area.key ? "border-b-2 border-primary px-3 py-2 font-semibold text-primary" : "px-3 py-2 text-muted-foreground hover:underline"}
        href={documentListUrl(tab.tab, null)}>{tab.tab === "phong" ? "Phòng ban · " : ""}{tab.label}</Link>)}</nav>
    {area.remove && <nav aria-label="Trạng thái tài liệu" className="flex items-center gap-4 text-sm">
      <Link href={documentListUrl(area.tab, null)} aria-current={!trash ? "page" : undefined}
        className={!trash ? "font-semibold" : "text-muted-foreground hover:underline"}>Tài liệu</Link>
      <Link href={documentListUrl(area.tab, null, "", 1, true)} aria-current={trash ? "page" : undefined}
        className={`inline-flex items-center gap-1.5 ${trash ? "font-semibold" : "text-muted-foreground hover:underline"}`}><Trash2 className="size-4" />Đã gỡ</Link>
    </nav>}
    {trail.length > 0 && <nav aria-label="Đường dẫn thư mục" className="flex flex-wrap items-center gap-2 text-sm">
      <Link className="hover:underline" href={documentListUrl(area.tab, null)}>{area.label}</Link>
      {trail.map(item => <span key={item.id}>/ <Link aria-current={item.id === folder ? "page" : undefined}
        className="hover:underline" href={documentListUrl(area.tab, item.id)}>{item.ten}</Link></span>)}</nav>}
    <Form action="/documents" className="flex gap-2" role="search">
      <input type="hidden" name="area" value={area.tab} />
      {trash && <input type="hidden" name="trash" value="1" />}
      {folder && <input type="hidden" name="folder" value={folder} />}
      <Input key={area.key + "/" + folder + "/" + q} type="search" name="q" defaultValue={q} maxLength={255} aria-label="Tên tài liệu" placeholder="Tìm biểu mẫu, tài liệu theo tên…" />
      <Button variant="outline" aria-label="Tìm kiếm"><Search /></Button>
    </Form>
    <div className="overflow-hidden rounded-xl border bg-card">
      {folders.map(item => <Link key={item.id} href={documentListUrl(area.tab, item.id)}
        className="flex items-center gap-3 border-b px-3 py-3 text-sm font-medium hover:bg-muted/50">
        <Folder className="size-4 shrink-0 text-muted-foreground" />{item.ten}</Link>)}
      {rows.length === 0 ? folders.length > 0 ? null : <p role="status" className="p-8 text-center text-muted-foreground">{q ? "Không có tài liệu khớp với tên này." : trash ? "Chưa có tài liệu đã gỡ." : "Chưa có thư mục hoặc tài liệu."}</p>
        : <table className="w-full text-sm"><thead className="border-b bg-muted/40 text-left"><tr>
          <th className="p-3">Tài liệu</th><th className="hidden p-3 md:table-cell">{trash ? "Người gỡ" : "Người đăng"}</th>
          <th className="hidden p-3 sm:table-cell">{trash ? "Thời điểm gỡ" : "Ngày đăng"}</th><th className="p-3"><span className="sr-only">Thao tác</span></th>
        </tr></thead><tbody>{rows.map(row => <tr key={row.id} className="border-b last:border-0">
          <td className="p-3"><a className="flex items-center gap-2 break-words font-medium hover:text-primary hover:underline" href={`/${/\.(xlsx|docx)$/i.test(row.ten_tep_goc) ? "documents" : "media/documents"}/${row.id}${trash ? "?trash=1" : ""}`}>
            <FileText className="size-4 shrink-0 text-muted-foreground" /><span className="min-w-0 [overflow-wrap:anywhere]">{row.ten}</span></a>
            <div className="ml-6 mt-1 text-xs text-muted-foreground">{row.ten_tep_goc.split(".").pop()?.toUpperCase()} · {Math.ceil((row.phien_ban[0]?.kich_thuoc ?? row.kich_thuoc) / 1024).toLocaleString("vi-VN")} KB</div>
            {trash && <div className="ml-6 text-xs text-muted-foreground">
              <p>Thư mục · {row.thu_muc?.ten ?? area.label}</p>
              <p className="md:hidden">{row.nguoi_xoa?.ten_hien_thi}</p>
              <p className="sm:hidden">{row.deleted_at && removedAt.format(row.deleted_at)}</p>
            </div>}</td>
          <td className="hidden p-3 md:table-cell">{trash ? row.nguoi_xoa?.ten_hien_thi : row.nguoi_tao.ten_hien_thi || row.nguoi_tao.ten_dang_nhap}</td>
          <td className="hidden p-3 sm:table-cell">{trash && row.deleted_at ? removedAt.format(row.deleted_at) : dateFormat.format(row.created_at)}</td>
          <td className="p-2"><div className="flex justify-end">{trash ? <RestoreDocument id={row.id} title={row.ten} version={row.updated_at.toISOString()} /> : <><Button asChild variant="ghost" size="icon" aria-label={`Tải xuống ${row.ten}`}>
            <a href={`/media/documents/${row.id}`} download><Download /></a></Button>
            <DocumentFileMenu id={row.id} title={row.ten} original={row.ten_tep_goc} version={row.updated_at.toISOString()} area={area} areas={areas} folder={row.thu_muc_id} />
            {area.write && <MoveDocument id={row.id} title={row.ten} area={area.key} rootLabel={area.label} folder={row.thu_muc_id} version={row.updated_at.toISOString()} />}
            {area.remove && <RemoveDocument id={row.id} title={row.ten} version={row.updated_at.toISOString()} />}</>}</div></td>
        </tr>)}</tbody></table>}
    </div>
    {pages > 1 && <nav aria-label="Phân trang tài liệu" className="flex items-center justify-end gap-3 text-sm">
      {page > 1 && <Link href={href(page - 1)}>Trang trước</Link>}<span>{page} / {pages}</span>{page < pages && <Link href={href(page + 1)}>Trang sau</Link>}
    </nav>}
  </section>;
}
