import { notFound, redirect } from "next/navigation";
import { ManagementBreadcrumb } from "@/components/inventory/ManagementBreadcrumb";
import { Badge } from "@/components/ui/badge";
import { EmptyPanel } from "@/components/ui/feature-overview";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSession, hasPermission } from "@/lib/auth";
import { assetPreviews } from "../previews";

type Props = { params: Promise<{ preview: string }> };

function findPreview(slug: string) {
  return assetPreviews.find(preview => preview.slug === slug) ?? notFound();
}

export async function generateMetadata({ params }: Props) {
  const { name } = findPreview((await params).preview);
  return { title: `${name} · Minh họa | SDG ERP` };
}

export default async function AssetPreviewPage({ params }: Props) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { name, icon: Icon, columns, rows } = findPreview((await params).preview);
  if (!["ASSETS", "INVENTORY", "DOCUMENTS"].some(module => hasPermission(session, module))) {
    return <EmptyPanel title="Không thể truy cập tài sản và vật tư" description="Bạn chưa được cấp quyền xem hạng mục nào." />;
  }

  return <section className="min-w-0 space-y-5">
    <ManagementBreadcrumb current={name} />
    <header className="flex flex-wrap items-center gap-3">
      <Icon className="size-7 text-primary" aria-hidden="true" />
      <h1 className="text-2xl font-semibold tracking-tight">{name}</h1>
      <Badge variant="outline">Dữ liệu minh họa</Badge>
    </header>
    <div className="overflow-hidden rounded-xl border bg-card">
      <Table aria-label={name}>
        <TableHeader className="bg-muted/40"><TableRow>
          {columns.map(column => <TableHead key={column} scope="col" className="px-4">{column}</TableHead>)}
        </TableRow></TableHeader>
        <TableBody>{rows.map(([title, ...details]) => <TableRow key={title}>
          <TableCell className="whitespace-normal px-4 py-4 font-medium">{title}</TableCell>
          {details.map((value, index) => <TableCell key={columns[index + 1]} className="px-4">{value}</TableCell>)}
        </TableRow>)}</TableBody>
      </Table>
    </div>
  </section>;
}
