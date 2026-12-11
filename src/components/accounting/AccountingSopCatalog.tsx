"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { BookOpenCheck, FileSpreadsheet, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { TableCell, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { matchesSearchText } from "@/lib/search-text";
import type { SopRow, SopType } from "@/lib/accounting-sop";
import { findOmegaTemplate, type OmegaTemplateOption } from "@/lib/accounting-omega-templates";
import { AccountingSopEditor } from "./AccountingSopEditor";
import { OmegaDownload } from "./OmegaDownload";
import { publishedTypeLabels, referenceLabels, stepLabels, typeLabels } from "./sop-labels";
import { SortableCatalogTable, type CatalogColumn } from "./SortableCatalogTable";

type Props = { rows: SopRow[]; accounts: { id: number; name: string }[]; canManage: boolean; omegaTemplates: OmegaTemplateOption[] };
type Panel = "new" | number | null;

const sopColumns: CatalogColumn<SopRow>[] = [
  { label: "Mã nghiệp vụ", value: row => row.code, widthClassName: "w-[8.25rem]" },
  { label: "Tên nghiệp vụ", value: row => row.name },
  { label: "Biểu mẫu – chứng từ", value: row => row.documents.join(" · "), widthClassName: "w-1/4" },
  { label: "Phân loại", value: row => `${typeLabels[row.type]} ${row.group}`, widthClassName: "w-[15%]" },
  { label: "Mã Omega", value: row => row.reference["File Import"], widthClassName: "w-28" },
  { label: "TK Nợ", value: row => row.reference["TK Nợ"], widthClassName: "w-20" },
  { label: "TK Có", value: row => row.reference["TK Có"], widthClassName: "w-20" },
];

const omegaColumns: CatalogColumn<OmegaTemplateOption>[] = [
  { label: "Mã Omega", value: template => template.code },
  { label: "Tên biểu mẫu", value: template => template.name },
  { label: "Tải Excel" },
];

function DetailSection({ title, children }: { title: string; children: ReactNode }) {
  return <section className="space-y-2"><h3 className="text-sm font-semibold">{title}</h3><div className="text-sm leading-relaxed">{children}</div></section>;
}

function OmegaTemplatesDialog({ templates }: { templates: OmegaTemplateOption[] }) {
  return <Dialog>
    <DialogTrigger asChild><Button variant="outline" className="min-h-10"><FileSpreadsheet aria-hidden="true" />Mẫu Omega</Button></DialogTrigger>
    <DialogContent className="max-h-[85dvh] min-w-0 overflow-y-auto px-3 sm:max-w-xl sm:px-6 [&>button]:min-h-10 [&>button]:min-w-10">
      <DialogHeader className="pr-8">
        <DialogTitle>Biểu mẫu import Omega</DialogTitle>
        <DialogDescription>Chọn tệp Excel theo mã import trên SOP.</DialogDescription>
      </DialogHeader>
      <SortableCatalogTable label="Các biểu mẫu Omega" rows={templates} columns={omegaColumns} emptyText="Chưa có biểu mẫu Omega."
        renderRow={template => <TableRow key={template.code}>
          <TableCell className="px-3 font-semibold">{template.code}</TableCell>
          <TableCell className="px-3 whitespace-normal">{template.name}</TableCell>
          <TableCell className="px-3 whitespace-normal"><OmegaDownload template={template} compact /></TableCell>
        </TableRow>} />
    </DialogContent>
  </Dialog>;
}

export function AccountingSopCatalog({ rows, accounts, canManage, omegaTemplates }: Props) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<SopType | "ALL">("ALL");
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState(false);
  const [refreshingAfterSave, refreshAfterSave] = useTransition();
  const dirty = useRef(false);
  const row = typeof panel === "number" ? rows.find(item => item.id === panel) : undefined;

  // Danh mục mỗi mã một dòng. Bản nháp cũ chỉ ưu tiên cho người có quyền hoàn thiện.
  const current = new Map<string, SopRow>();
  for (const item of rows) {
    if (item.status === "NGUNG_SU_DUNG") continue;
    const chosen = current.get(item.code);
    if (!chosen || (!canManage && chosen.status === "NHAP" && item.status === "DA_PHAT_HANH")) current.set(item.code, item);
  }
  const editable = canManage && (panel === "new" || (row && current.get(row.code)?.id === row.id));
  const currentRows = [...current.values()];
  const filterTypes = currentRows.some(item => item.type === "CHUA_PHAN_LOAI") ? typeLabels : publishedTypeLabels;
  const visible = currentRows.filter(item => (typeFilter === "ALL" || typeFilter === item.type)
    && matchesSearchText([item.code, item.name, typeLabels[item.type], item.group, ...item.documents, ...Object.values(item.reference)].join(" "), query));

  function close() {
    if (busy || refreshingAfterSave || (dirty.current && !window.confirm("Bỏ các thay đổi chưa lưu?"))) return;
    dirty.current = false;
    setPanel(null);
    if (editable) router.refresh();
  }
  function saved() {
    dirty.current = false;
    refreshAfterSave(() => {
      setPanel(null);
      router.refresh();
    });
  }

  return <>
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight"><BookOpenCheck aria-hidden="true" className="size-6 text-primary" />Quản lý SOP</h1>
      <div className="flex flex-wrap gap-2">
        {omegaTemplates.length > 0 && <OmegaTemplatesDialog templates={omegaTemplates} />}
        {canManage && <Button className="min-h-10" onClick={() => setPanel("new")}><Plus aria-hidden="true" />Tạo SOP</Button>}
      </div>
    </header>
    <div className="grid gap-2 sm:grid-cols-[minmax(10rem,1fr)_auto]">
      <label className="relative block"><Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" />
        <Input type="search" aria-label="Tìm SOP" placeholder="Tìm mã, tên, biểu mẫu hoặc tài khoản…" value={query} onChange={event => setQuery(event.target.value)} className="min-h-10 pl-10" />
      </label>
      <Select value={typeFilter} onValueChange={value => setTypeFilter(value as typeof typeFilter)}>
        <SelectTrigger aria-label="Lọc loại nghiệp vụ" className="min-h-10 w-full"><SelectValue>{typeFilter === "ALL" ? "Tất cả loại nghiệp vụ" : typeLabels[typeFilter]}</SelectValue></SelectTrigger>
        <SelectContent><SelectItem value="ALL">Tất cả loại nghiệp vụ</SelectItem>{Object.entries(filterTypes).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent>
      </Select>
    </div>
    <p role="status" className="text-sm text-muted-foreground">{visible.length === current.size ? `${current.size} mẫu SOP` : `${visible.length} / ${current.size} mẫu SOP`}</p>
    <SortableCatalogTable label="Danh mục SOP" rows={visible} columns={sopColumns} className="min-w-[60rem] table-fixed"
      emptyText={current.size ? "Không tìm thấy mẫu phù hợp. Hãy đổi từ khóa hoặc bộ lọc." : "Chưa có SOP kế toán."}
      renderRow={item => <TableRow key={item.id} className="cursor-pointer focus-within:bg-muted/50" onClick={() => setPanel(item.id)}>
        <TableCell className="px-3"><Button type="button" variant="link" className="h-auto min-h-10 max-w-full px-0 text-left wrap-anywhere whitespace-normal" aria-label={`Mở ${item.code}, phiên bản ${item.version}`}>
          {item.code}</Button></TableCell>
        <TableCell className="px-3 font-medium wrap-anywhere whitespace-normal">{item.name}</TableCell>
        <TableCell className="px-3 wrap-anywhere whitespace-normal">{item.documents.join(" · ") || "—"}</TableCell>
        <TableCell className="px-3 wrap-anywhere whitespace-normal">
          <span>{typeLabels[item.type]}</span>
          {item.group && item.group !== typeLabels[item.type] && <span className="block text-xs text-muted-foreground">{item.group}</span>}
        </TableCell>
        <TableCell className="px-3 wrap-anywhere whitespace-normal">{item.reference["File Import"] || "—"}</TableCell>
        <TableCell className="px-3 wrap-anywhere whitespace-normal tabular-nums">{item.reference["TK Nợ"] || "—"}</TableCell>
        <TableCell className="px-3 wrap-anywhere whitespace-normal tabular-nums">{item.reference["TK Có"] || "—"}</TableCell>
      </TableRow>} />
    <Sheet open={panel !== null} onOpenChange={show => { if (!show) close(); }}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-2xl [&>button]:min-h-10 [&>button]:min-w-10">
        <SheetHeader className="pr-14">
          <SheetTitle className="leading-snug">{panel === "new" ? "Tạo SOP" : row?.name ?? "Chi tiết SOP"}</SheetTitle>
          <SheetDescription className={panel === "new" ? "sr-only" : undefined}>{row
            ? `${row.code} · Phiên bản ${row.version}${row.status === "NGUNG_SU_DUNG" ? " · Ngừng sử dụng" : ""}`
            : "Tạo mẫu nghiệp vụ kế toán."}</SheetDescription>
        </SheetHeader>
        <div inert={refreshingAfterSave} aria-busy={refreshingAfterSave} className="min-w-0 space-y-5 px-4 pb-6">
          {row && <AdditionalReferences reference={row.reference} />}
          {editable && <AccountingSopEditor key={row?.id ?? "new"} row={row} rows={rows} accounts={accounts} omegaTemplates={omegaTemplates}
            onBusy={setBusy} onDirty={value => { dirty.current = value; }} onSaved={saved} />}
          {!editable && row && <SopDetail row={row} rows={rows} accounts={accounts} omegaTemplates={omegaTemplates} onSelect={setPanel} />}
        </div>
      </SheetContent>
    </Sheet>
  </>;
}

function AdditionalReferences({ reference }: { reference: SopRow["reference"] }) {
  const otherFields = Object.entries(reference).filter(([key, value]) => !(key in referenceLabels) && value.trim());
  if (!otherFields.length) return null;
  return <details className="rounded-lg border px-3 text-sm">
    <summary className="cursor-pointer py-3 font-medium">Thông tin tham khảo khác</summary>
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 pb-3">{otherFields.map(([key, value]) => <div key={key} className="contents">
      <dt className="text-muted-foreground">{key}</dt><dd className="break-words whitespace-pre-line">{value}</dd>
    </div>)}</dl>
  </details>;
}

export function SopDetail({ row, rows, accounts, omegaTemplates, onSelect }: Omit<Props, "canManage"> & { row: SopRow; onSelect: (id: number) => void }) {
  const links = [
    { id: row.settlementId, label: "Hoàn ứng" }, { id: row.refundId, label: "Thu hồi tiền thừa" }, { id: row.supplementId, label: "Chi bổ sung" },
  ].flatMap(item => { const target = rows.find(sop => sop.id === item.id); return target ? [{ ...item, target }] : []; });
  const omegaCode = findOmegaTemplate(row.reference["File Import"])?.code;
  const omegaTemplate = omegaTemplates.find(template => template.code === omegaCode);
  return <>
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
      <dt className="text-muted-foreground">Nhóm nghiệp vụ</dt><dd>{row.group || "—"}</dd>
      <dt className="text-muted-foreground">Loại nghiệp vụ</dt><dd>{typeLabels[row.type]}</dd>
      <dt className="text-muted-foreground">Mã SOP</dt><dd className="break-words">{row.reference["Mã SOP"] || "—"}</dd>
      <dt className="text-muted-foreground">SLA xử lý</dt><dd className="break-words whitespace-pre-line">{row.reference.SLA || "—"}</dd>
      {row.type === "HOAN_UNG" && <><dt className="text-muted-foreground">Quyết toán</dt><dd>{row.allowPartial ? "Cho phép từng phần" : "Cuối đợt"}</dd></>}
    </dl>
    <DetailSection title="Hạch toán">
      <dl className="grid min-w-0 grid-cols-2 gap-3 rounded-lg border bg-muted/30 p-3 sm:grid-cols-3">
        {(["File Import", "TK Nợ", "TK Có"] as const).map(key => <div key={key} className={key === "File Import" ? "col-span-2 min-w-0 sm:col-span-1" : "min-w-0"}>
          <dt className="text-xs text-muted-foreground">{referenceLabels[key]}</dt>
          <dd className="mt-0.5 break-words font-semibold whitespace-pre-line tabular-nums">{row.reference[key] || "—"}</dd>
          {key === "File Import" && row.reference[key] && <dd className="mt-2">
            {omegaTemplate ? <OmegaDownload template={omegaTemplate} /> : <span className="text-sm text-muted-foreground">Chưa có mẫu cho mã này</span>}
          </dd>}
        </div>)}
      </dl>
    </DetailSection>
    {row.documents.length > 0 && <DetailSection title="Biểu mẫu và chứng từ"><ul className="list-disc space-y-1 pl-5">{row.documents.map((doc, i) => <li key={i}>{doc}</li>)}</ul></DetailSection>}
    {row.checks && <DetailSection title="Các mục kế toán cần kiểm tra"><p className="whitespace-pre-line">{row.checks}</p></DetailSection>}
    {row.notes && <DetailSection title="Lưu ý và hồ sơ bắt buộc"><p className="whitespace-pre-line">{row.notes}</p></DetailSection>}
    {row.steps.length > 0 && <DetailSection title="Các bước xử lý tham khảo"><ol className="list-decimal space-y-1 pl-5">{row.steps.map((step, i) =>
      <li key={i}><strong>{stepLabels[step.action]}</strong> · {step.assignment === "TRUONG_PHONG" ? "Trưởng phòng người lập" : accounts.find(account => account.id === step.accountId)?.name ?? "Tài khoản được chỉ định"}</li>)}</ol></DetailSection>}
    {links.length > 0 && <DetailSection title="SOP liên kết"><ul>{links.map(({ label, target }) => <li key={label}>
      <Button variant="link" className="h-auto min-h-10 max-w-full justify-start px-0 text-left whitespace-normal" onClick={() => onSelect(target.id)}>{label} · {target.code} · {target.name}</Button>
    </li>)}</ul></DetailSection>}

  </>;
}
