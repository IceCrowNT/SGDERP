import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Boxes, ChevronRight, FileText, Package, Paperclip } from "lucide-react";
import { getSession, hasPermission } from "@/lib/auth";
import { documentAreas } from "@/lib/document-library";
import { db } from "@/lib/db";
import { EmptyPanel } from "@/components/ui/feature-overview";
import { Button } from "@/components/ui/button";
import { AssetOverviewSearch } from "@/components/assets/AssetOverviewSearch";
import { assetPreviews } from "./previews";

export const metadata: Metadata = { title: "Tổng quan tài sản & vật tư | SDG ERP" };
const number = (value: number) => value.toLocaleString("vi-VN");
const linkStyle = "transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring";

async function loadOverview(company_id: number, assets: boolean, inventory: boolean, areas: string[]) {
  return db.$transaction(async tx => {
    const [total, consumables, accessories, documentCount] = await Promise.all([
      assets ? tx.tai_san.count({ where: { company_id } }) : null,
      inventory ? tx.mat_hang_vat_tu.count({ where: { company_id, dang_su_dung: true, loai_vat_tu: { hang_muc: "TIEU_HAO" } } }) : null,
      inventory ? tx.mat_hang_vat_tu.count({ where: { company_id, dang_su_dung: true, loai_vat_tu: { hang_muc: "PHU_KIEN" } } }) : null,
      areas.length ? tx.tai_lieu.count({ where: { company_id, khu_vuc: { in: areas }, deleted_at: null } }) : null,
    ]);
    return { total, consumables, accessories, documentCount };
  }, { isolationLevel: "RepeatableRead" });
}

export default async function AssetManagementPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const assets = hasPermission(session, "ASSETS"), inventory = hasPermission(session, "INVENTORY");
  const documents = hasPermission(session, "DOCUMENTS");
  if (!assets && !inventory && !documents) return <EmptyPanel title="Không thể truy cập tài sản và vật tư" description="Bạn chưa được cấp quyền xem hạng mục nào." />;
  let overview: Awaited<ReturnType<typeof loadOverview>>;
  try { overview = await loadOverview(session.companyId, assets, inventory, documentAreas(session).map(area => area.key)); }
  catch { return <div className="space-y-4"><EmptyPanel title="Chưa tải được tổng quan" description="Vui lòng thử tải lại để xem số liệu mới nhất." /><Button asChild variant="outline"><Link href="/asset-management">Tải lại tổng quan</Link></Button></div>; }
  const categories = [
    { name: "Tài sản", href: "/assets", icon: Package, count: overview.total, unit: "hồ sơ tài sản", description: "Thiết bị có mã riêng" },
    { name: "Vật tư tiêu hao", href: "/inventory?kind=consumable", icon: Boxes, count: overview.consumables, unit: "mặt hàng đang dùng", description: "Nhập hàng và ghi nhận sử dụng" },
    { name: "Phụ kiện", href: "/inventory?kind=accessory", icon: Paperclip, count: overview.accessories, unit: "mặt hàng đang dùng", description: "Cấp phát và thu hồi" },
    { name: "Tài liệu", href: "/documents", icon: FileText, count: overview.documentCount, unit: "tài liệu", description: "Dùng chung, phòng ban và cá nhân" },
    ...assetPreviews.map(preview => ({
      name: preview.name, href: `/asset-management/${preview.slug}`, icon: preview.icon,
      count: preview.rows.length, unit: preview.unit, description: "Sắp có · Xem minh họa",
    })),
  ];
  return <section className="space-y-6">
    <header className="flex items-center gap-3"><Package className="size-7 shrink-0 text-primary" aria-hidden="true" /><h1 className="text-2xl font-semibold tracking-tight">Tổng quan tài sản & vật tư</h1></header>
    {(assets || inventory) && <AssetOverviewSearch />}
    <nav aria-label="Hạng mục quản lý" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {categories.filter(c => c.count !== null).map(c => <Link key={c.href} href={c.href} aria-label={c.name} className={`group rounded-xl border bg-card p-5 hover:border-primary/40 ${linkStyle}`}>
        <div className="flex items-center gap-3"><span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><c.icon className="size-5" aria-hidden="true" /></span><h2 className="font-semibold">{c.name}</h2><ChevronRight className="ml-auto size-4 text-muted-foreground group-hover:text-primary" aria-hidden="true" /></div>
        <p className="mt-4 flex flex-wrap items-baseline gap-x-2"><span className="text-3xl font-semibold tabular-nums">{number(c.count!)}</span><span className="text-sm text-muted-foreground">{c.unit}</span></p><p className="mt-1 text-xs text-muted-foreground">{c.description}</p>
      </Link>)}
    </nav>
  </section>;
}
