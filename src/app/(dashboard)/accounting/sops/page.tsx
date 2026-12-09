import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { getAccountingSopCatalog } from "@/actions/accounting-sop";
import { AccountingSopCatalog } from "@/components/accounting/AccountingSopCatalog";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Quản lý SOP Kế toán | SDG ERP" };

export default async function AccountingSopsPage() {
  const session = await getSession({ allowPasswordChange: true });
  if (!session) redirect("/login");
  if (session.mustChangePassword) redirect("/profile");
  const catalog = await getAccountingSopCatalog();

  return <section className="min-w-0 space-y-4">
    <nav aria-label="Đường dẫn" className="flex items-center gap-2 text-sm">
      <Link className="inline-flex min-h-10 items-center text-muted-foreground hover:underline" href="/demo/ke-toan">Tài chính</Link>
      <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
      <span aria-current="page">Quản lý SOP</span>
    </nav>
    {catalog.success ? <AccountingSopCatalog rows={catalog.rows} accounts={catalog.accounts} canManage={catalog.canManage} omegaTemplates={catalog.omegaTemplates} />
      : <div className="space-y-2 rounded-xl border bg-card p-5"><h1 className="text-xl font-semibold">Không mở được danh mục SOP</h1>
        <p className="text-sm text-muted-foreground">{catalog.message}</p></div>}
  </section>;
}
