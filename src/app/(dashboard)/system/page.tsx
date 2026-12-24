import type { Metadata } from "next";
import Link from "next/link";
import Form from "next/form";
import { redirect } from "next/navigation";
import { Bell, Bot, ChevronRight, History, MapPin, ShieldCheck, Users, type LucideIcon } from "lucide-react";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { systemAccess } from "@/lib/system-access";
import { EmptyPanel } from "@/components/ui/feature-overview";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { auditWeekStart } from "@/lib/audit";

function Destination({ href, name, detail, icon: Icon }: { href: string; name: string; detail?: string; icon: LucideIcon }) {
  return <Link href={href} className="flex min-h-14 items-center gap-3 rounded-lg p-3 hover:bg-muted focus-visible:outline-ring">
    <Icon className="size-5 shrink-0 text-primary" aria-hidden="true" />
    <span className="min-w-0 flex-1"><span className="block font-medium">{name}</span>
      {detail && <span className="block text-sm text-muted-foreground">{detail}</span>}
    </span>
    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
  </Link>;
}

export const metadata: Metadata = { title: "Quản trị hệ thống | SDG ERP" };

export default async function SystemPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const access = systemAccess(session);
  if (!Object.values(access).some(Boolean)) return <EmptyPanel title="Không thể truy cập quản trị hệ thống" description="Bạn chưa được cấp quyền sử dụng các chức năng quản trị." />;
  const company_id = session.companyId;
  const since = auditWeekStart();
  // Query only authorized domains; one consistent snapshot, no sensitive fields.
  const data = await db.$transaction(async tx => ({
    accounts: access.accounts ? await tx.tai_khoan.groupBy({ by: ["cho_phep_dang_nhap"], where: { company_id }, _count: { _all: true } }) : null,
    roles: access.roles ? await tx.vai_tro.groupBy({ by: ["la_vai_tro_he_thong"], where: { company_id }, _count: { _all: true } }) : null,
    locations: access.locations ? await tx.vi_tri.groupBy({ by: ["dang_su_dung"], where: { company_id }, _count: { _all: true } }) : null,
    audit: access.audit ? await tx.nhat_ky_hoat_dong.count({ where: { company_id, created_at: { gte: since } } }) : null,
  }), { isolationLevel: "RepeatableRead" });
  const count = (rows: { _count: { _all: number } }[]) => rows.reduce((sum, r) => sum + r._count._all, 0);
  const sectionClass = "min-w-0 space-y-2 rounded-xl border bg-card p-4 sm:p-5";
  return <section className="space-y-5">
    <h1 className="flex items-center gap-3 text-2xl font-semibold tracking-tight"><ShieldCheck className="size-7 text-primary" aria-hidden="true" />Quản trị hệ thống</h1>
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {(access.accounts || access.roles) && <section className={sectionClass + " md:col-span-full"}>
        <h2 className="font-semibold">Tài khoản và quyền truy cập</h2>
        {access.accounts && <Form action="/accounts" role="search" aria-label="Tra cứu tài khoản" className="flex max-w-xl gap-2 py-2">
          <Input type="search" name="search" aria-label="Tìm tài khoản" placeholder="Tên đăng nhập hoặc người sở hữu" className="min-w-0" />
          <Button type="submit" variant="outline">Tìm tài khoản</Button>
        </Form>}
        <div className="grid gap-1 md:grid-cols-2">
          {data.accounts && <Destination href="/accounts" name="Tài khoản đăng nhập" detail={count(data.accounts) + " tài khoản"} icon={Users} />}
          {data.roles && <Destination href="/roles" name="Vai trò và phân quyền" detail={count(data.roles) + " vai trò"} icon={ShieldCheck} />}
        </div>
      </section>}
      {data.locations && <section className={sectionClass}>
        <h2 className="font-semibold">Danh mục dùng chung</h2>
        <Destination href="/locations" name="Vị trí & không gian" detail={count(data.locations) + " vị trí"} icon={MapPin} />
      </section>}
      {(access.settings || access.deadlines) && <section className={sectionClass}>
        <h2 className="font-semibold">Cấu hình hệ thống</h2>
        {access.settings && <Destination href="/settings/ai" name="Quản trị AI" icon={Bot} />}
        {access.deadlines && <Destination href="/settings/deadlines" name="Cài đặt thông báo" icon={Bell} />}
      </section>}
      {data.audit !== null && <section className={sectionClass}>
        <h2 className="font-semibold">Theo dõi hoạt động</h2>
        <Destination href="/audit-logs?period=7d" name="Nhật ký hoạt động" detail={data.audit.toLocaleString("vi-VN") + " sự kiện trong 7 ngày qua"} icon={History} />
      </section>}
    </div>
  </section>;
}
