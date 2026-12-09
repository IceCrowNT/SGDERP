import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowRight, BookOpenCheck, ChevronLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSession, hasPermission } from "@/lib/auth";
import { demoModules } from "@/lib/demo-modules";
import { DemoSearch } from "../DemoSearch";
import { sampleRows, samples } from "../samples";

type Props = { params: Promise<{ path: string[] }>; searchParams: Promise<{ muc?: string | string[]; trangThai?: string | string[] }> };

function resolvePage(path: string[]) {
  const area = demoModules.find(item => item.slug === path[0]);
  if (!area || path.length > 2) notFound();
  const section = area.sections.find(item => item.slug === path[1]);
  if (path.length === 2 && !section) notFound();
  return { area, section };
}

export async function generateMetadata({ params }: Props) {
  const { area, section } = resolvePage((await params).path);
  return { title: `${section?.title ?? area.title} | SDG ERP` };
}

export default async function DemoPage({ params, searchParams }: Props) {
  const session = await getSession({ allowPasswordChange: true });
  if (!session) redirect("/login");
  if (session.mustChangePassword) redirect("/profile");
  const { area, section } = resolvePage((await params).path);
  if (section && "href" in section) redirect(section.href);
  const finance = area.slug === "ke-toan";
  const base = `/demo/${area.slug}`;
  const Icon = section?.icon ?? area.icon;
  const list = section && samples[section.slug];
  const { muc: selectedRow, trangThai } = await searchParams;
  const filter = list?.highlights?.find(item => item.status === trangThai);
  const rows = list ? sampleRows(list, filter?.status) : [];
  const showSopCard = !section && area.slug === "ke-toan" && hasPermission(session, "ACCOUNTING_SOP");
  const cards = area.sections.flatMap(item => {
    const card = {
      href: "href" in item ? item.href : `${base}/${item.slug}`, title: item.title, icon: item.icon,
      description: samples[item.slug].description, sampleCount: "href" in item ? null : samples[item.slug].rows.length,
    };
    if (!showSopCard || item.slug !== "ho-so") return [card];
    return [card, {
      href: "/accounting/sops", title: "Quản lý SOP", icon: BookOpenCheck,
      description: "Tra cứu mẫu nghiệp vụ, chứng từ cần nộp và biểu mẫu Omega.", sampleCount: null,
    }];
  });

  return <section className="min-w-0 space-y-5">
    {section && <Link href={base} className="inline-flex min-h-10 items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ChevronLeft aria-hidden="true" className="size-4" />Tổng quan {area.title}
    </Link>}
    <header className="flex flex-wrap items-center gap-3">
      <Icon aria-hidden="true" className="size-7 text-primary" />
      <h1 className="text-2xl font-semibold tracking-tight">{section?.title ?? area.title}</h1>
      {(!finance || section) && <Badge variant="outline">Dữ liệu minh họa</Badge>}
    </header>
    {list ? <div className="overflow-hidden rounded-xl border bg-card">
      {filter && section && <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-sm">
        <span className="font-medium">{filter.label}</span>
        <Link href={`${base}/${section.slug}`} className="inline-flex min-h-10 items-center text-primary underline-offset-4 hover:underline">Xem tất cả</Link>
      </div>}
      <Table aria-label={section?.title}>
        <TableHeader><TableRow>{list.columns.map(column => <TableHead key={column} scope="col" className="px-4">{column}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{rows.map(({ values: [name, detail, value], number }) => <TableRow key={name} id={`mau-${number}`} aria-current={selectedRow === String(number) ? "true" : undefined} className="scroll-mt-20 aria-current:bg-primary/10">
          <TableCell className="whitespace-normal px-4 py-3 font-medium">{name}</TableCell>
          <TableCell className="whitespace-normal px-4">{detail}</TableCell>
          <TableCell className="whitespace-normal px-4">{value}</TableCell>
        </TableRow>)}
          {rows.length === 0 && <TableRow><TableCell colSpan={3} className="p-4 text-muted-foreground">Chưa có mục phù hợp.</TableCell></TableRow>}
        </TableBody>
      </Table>
    </div> : <>
      <DemoSearch title={area.title} items={finance ? cards.map(card => ({ group: area.title, values: [card.title, card.description], href: card.href })) : area.sections.flatMap(item => samples[item.slug].rows.map((values, index) => ({
        group: item.title, values, href: `${base}/${item.slug}?muc=${index + 1}#mau-${index + 1}`,
      })))} />
      {!finance && <section aria-labelledby="demo-summary-title" className="space-y-2">
        <div className="flex items-center gap-2">
          <h2 id="demo-summary-title" className="text-sm font-semibold">Cần theo dõi</h2>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {area.sections.flatMap(item => (samples[item.slug].highlights ?? []).map(highlight => (
            <Link key={highlight.label} href={{ pathname: `${base}/${item.slug}`, query: { trangThai: highlight.status } }}
              className="group flex min-w-0 items-center gap-4 rounded-xl border bg-muted/30 px-4 py-3 hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-ring">
              <span className="text-3xl font-semibold tabular-nums">{sampleRows(samples[item.slug], highlight.status).length}</span>
              <span className="flex-1 text-sm font-medium">{highlight.label}</span>
              <ArrowRight aria-hidden="true" className="size-4 text-muted-foreground group-hover:text-primary" />
            </Link>
          )))}
        </div>
      </section>}
      <nav aria-label={`Chức năng ${area.title}`} className={showSopCard ? "grid gap-4 md:grid-cols-2 lg:grid-cols-3" : "grid gap-4 md:grid-cols-2"}>
        {cards.map(card => <Link key={card.href} href={card.href} aria-label={card.title} className="group rounded-xl border bg-card p-5 transition-colors hover:border-primary/40 hover:bg-muted/30 focus-visible:outline-2 focus-visible:outline-ring">
          <div className="flex items-center justify-between"><span className="rounded-lg bg-primary/10 p-2.5 text-primary"><card.icon aria-hidden="true" className="size-5" /></span><ArrowRight aria-hidden="true" className="size-4 text-muted-foreground group-hover:text-primary" /></div>
          <h2 className="mt-4 text-lg font-semibold">{card.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{card.description}</p>
          {card.sampleCount !== null && <p className="mt-4 border-t pt-3 text-sm">{card.sampleCount} mục mẫu</p>}
        </Link>)}
      </nav>
    </>}
  </section>;
}
