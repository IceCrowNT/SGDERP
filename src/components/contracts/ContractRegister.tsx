import { ContractRegisterEditDialog } from "./ContractRegisterEditDialog";
import Link from "next/link";
import { ChevronLeft, ChevronRight, FilePenLine, FolderOpen, Inbox, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { registerHref, type ContractRegisterData } from "@/lib/contract";
import { cn } from "@/lib/utils";
import { ContractDraftDialog } from "./ContractDraftDialog";
import { ContractFilters } from "./ContractFilters";
import { ContractLifecycleMenu } from "./ContractLifecycleMenu";
import { ContractStatusBadge } from "./ContractStatusBadge";
import { detailHref, formatContractDate } from "./contract-view";

const scopes = [
  ["all", "Tất cả hồ sơ", FolderOpen],
  ["mine", "Hồ sơ tôi lập", FilePenLine],
  ["pending", "Chờ tôi xử lý", Inbox],
] as const;

export function ContractRegister({ data }: { data: ContractRegisterData }) {
  const { query, counts, rows, canCreate, createBlockedReason } = data;
  const backHref = registerHref(query);
  const initialApprovalRoute = data.canChooseApprovalRoute ? "THONG_THUONG" : undefined;
  return (
    <div className="@container min-w-0 space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Sổ hợp đồng</h1>
          <p className="text-sm text-muted-foreground">
            {data.readAll ? "Hồ sơ của toàn công ty" : "Hồ sơ bạn lập, được giao hoặc từng tham gia"}
          </p>
        </div>
        {canCreate && !createBlockedReason && <ContractDraftDialog backHref={backHref} initialApprovalRoute={initialApprovalRoute} />}
        {createBlockedReason && <p className="max-w-lg text-sm text-warning-ink">{createBlockedReason}</p>}
      </header>

      <nav aria-label="Phạm vi hồ sơ" className="grid grid-cols-3 gap-2 @min-[36rem]:gap-3">
        {scopes.map(([view, label, Icon]) => {
          const selected = query.view === view;
          return (
            <Link key={view} href={registerHref({ ...query, view, page: 1 })} scroll={false}
              aria-current={selected ? "page" : undefined}
              className={cn("flex min-w-0 flex-col justify-between gap-1 rounded-xl border px-2 py-3 text-center transition-colors focus-visible:outline-ring @min-[36rem]:grid @min-[36rem]:grid-cols-[1fr_auto] @min-[36rem]:items-center @min-[36rem]:px-4 @min-[36rem]:text-left",
                selected ? "border-nav-selected bg-nav-selected/5" : "bg-card hover:bg-muted/50")}>
              <span className={cn("text-xs font-medium @min-[24rem]:text-sm", selected ? "text-nav-selected" : "text-muted-foreground")}>{label}</span>
              <span className="row-start-2 text-xl font-semibold tabular-nums @min-[36rem]:text-2xl">{counts[view].toLocaleString("vi-VN")}</span>
              <span className={cn("row-span-2 row-start-1 hidden size-10 place-items-center rounded-lg @min-[36rem]:grid",
                selected ? "bg-nav-selected/10 text-nav-selected" : "bg-muted text-muted-foreground")}>
                <Icon aria-hidden className="size-5" />
              </span>
            </Link>
          );
        })}
      </nav>

      <Card className="min-w-0 gap-0 overflow-hidden py-0 shadow-none">
        <ContractFilters key={backHref} query={query} />
        {rows.length ? (
          <>
            <table aria-label="Danh sách hợp đồng" className="w-full table-fixed border-t text-left text-sm [overflow-wrap:anywhere]">
              <colgroup className="hidden @min-[52rem]:table-column-group">
                <col /><col className="w-[20%]" /><col className="w-[18%]" /><col className="w-[21%]" /><col className="w-40" />
              </colgroup>
              <thead className="hidden border-b bg-muted/70 text-muted-foreground @min-[52rem]:table-header-group">
                <tr>{["Hồ sơ", "Đối tác", "Người lập", "Trạng thái", "Ngày lập"].map(label => (
                  <th scope="col" key={label} className="px-4 py-3 font-medium">{label}</th>
                ))}</tr>
              </thead>
              <tbody className="block divide-y @min-[52rem]:table-row-group">
                {rows.map(row => (
                  <tr key={row.id} className="group relative grid gap-1.5 p-4 transition-colors hover:bg-muted/40 focus-within:bg-muted/40 @min-[52rem]:table-row @min-[52rem]:[&>td]:px-4 @min-[52rem]:[&>td]:py-3">
                    <td className="pr-9">
                      <Link href={detailHref(row.id, backHref)} prefetch={false} className="font-semibold after:absolute after:inset-0 group-hover:text-transfer-ink focus-visible:outline-ring">
                        {row.title}
                        <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                          {[row.code, row.isAppendix && "Phụ lục", row.number || row.type].filter(Boolean).join(" · ")}
                        </span>
                      </Link>
                    </td>
                    <td><span className="text-muted-foreground @min-[52rem]:hidden">Đối tác · </span>{row.partner || "—"}</td>
                    <td>
                      <span className="text-muted-foreground @min-[52rem]:hidden">Người lập · </span>{row.author}
                      <span className="mt-0.5 hidden text-xs text-muted-foreground @min-[52rem]:block">{row.department}</span>
                    </td>
                    <td>
                      <ContractStatusBadge status={row.status} />
                      {row.pending ? <span className="mt-1 block text-xs font-medium text-warning-ink">{row.status === "CHO_KY_NHAY" ? "Bạn cần ký nháy" : row.status === "CHO_BAN_QUET" ? "Đến lượt bạn nhập bản quét" : "Đến lượt bạn"}</span>
                        : row.status === "CHO_BAN_QUET" ? <span className="mt-1 block text-xs text-muted-foreground">Đã chuyển bản số đến Kế toán</span>
                        : row.assignees.length > 0 && <span className="mt-1 block text-xs text-muted-foreground">{row.assignees.join(", ")}</span>}
                    </td>
                    <td className={cn("text-muted-foreground", row.canCreateAppendix && "flex flex-wrap items-center justify-between gap-2 @min-[52rem]:table-cell")}>
                      <span className="flex items-center justify-between gap-1">
                        <time dateTime={row.createdAt} className="tabular-nums"><span className="@min-[52rem]:hidden">Ngày lập · </span>{formatContractDate(row.createdAt)}</time>
                        {row.canEditRegister ? <ContractRegisterEditDialog id={row.id} compact />
                          : row.lifecycle && row.lifecycle !== "stop" && row.revision !== undefined
                          ? <ContractLifecycleMenu id={row.id} code={row.code} revision={row.revision} action={row.lifecycle} backHref={backHref} />
                          : <ChevronRight className="pointer-events-none absolute top-4 right-3 size-4 group-hover:text-transfer-ink @min-[52rem]:static" aria-hidden />}
                      </span>
                      {row.canCreateAppendix && <div className="relative z-10 w-fit @min-[52rem]:mt-1.5">
                        <ContractDraftDialog parent={row} backHref={backHref} initialApprovalRoute={initialApprovalRoute} />
                      </div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <PageLinks data={data} />
          </>
        ) : <EmptyRegister data={data} />}
      </Card>
    </div>
  );
}

function EmptyRegister({ data }: { data: ContractRegisterData }) {
  const { q, partner, status, from, to, view } = data.query;
  const filtered = q || partner || status || from || to;
  const Icon = filtered ? SearchX : view === "pending" ? Inbox : FolderOpen;
  const title = filtered ? "Không tìm thấy hợp đồng phù hợp"
    : view === "pending" ? "Không có hồ sơ chờ bạn xử lý"
    : view === "mine" ? "Bạn chưa lập hợp đồng nào" : "Chưa có hồ sơ trong phạm vi của bạn";
  return (
    <div className="grid justify-items-center gap-2 border-t px-4 py-12 text-center" role="status">
      <span className="mb-1 rounded-full bg-muted p-3 text-muted-foreground"><Icon aria-hidden className="size-6" /></span>
      <p className="font-medium">{title}</p>
      {filtered ? <p className="text-sm text-muted-foreground">Thử từ khóa khác hoặc xóa bộ lọc.</p>
        : view !== "all" ? <Button asChild variant="link" tone="info" className="min-h-10"><Link href="/contracts">Xem tất cả hồ sơ</Link></Button>
        : data.canCreate && !data.createBlockedReason && <p className="text-sm text-muted-foreground">Chọn “Lập hợp đồng” để lưu hồ sơ đầu tiên.</p>}
    </div>
  );
}

function PageLinks({ data }: { data: ContractRegisterData }) {
  const { query, pageSize, total, rows } = data;
  const start = (query.page - 1) * pageSize;
  const last = Math.ceil(total / pageSize);
  return (
    <footer className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-sm text-muted-foreground">
      <span aria-live="polite">{start + 1}–{start + rows.length} trong {total.toLocaleString("vi-VN")} hồ sơ</span>
      {last > 1 && <nav aria-label="Phân trang hợp đồng" className="flex items-center gap-3">
        {query.page > 1 && <Button variant="outline" size="icon-lg" asChild>
          <Link href={registerHref({ ...query, page: query.page - 1 })} aria-label="Trang trước"><ChevronLeft aria-hidden /></Link>
        </Button>}
        <span>Trang {query.page}/{last}</span>
        {query.page < last && <Button variant="outline" size="icon-lg" asChild>
          <Link href={registerHref({ ...query, page: query.page + 1 })} aria-label="Trang sau"><ChevronRight aria-hidden /></Link>
        </Button>}
      </nav>}
    </footer>
  );
}
