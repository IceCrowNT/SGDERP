"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Archive, ArrowLeft, ArrowUpRight, ChevronDown, ChevronRight, Folder, Layers, ListTodo, Pencil, Plus, Search } from "lucide-react";
import { getAnnualItemHistory } from "@/actions/annual-plan";
import type { AnnualHistory, AnnualItem, AnnualKind, AnnualMutationData, AnnualPlanCommand, AnnualPlanDetail } from "@/lib/annual-plan";
import { formatCalendarDate, todayVietnam } from "@/lib/shared/date";
import { createRequestId } from "@/lib/request-id";
import { matchesSearchText } from "@/lib/search-text";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetTitle, SheetDescription, SheetHeader } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { ReadError } from "@/components/ui/read-error";
import { PlanStatus, pointLabel, updateTime, WorkStatus, workStatuses } from "./AnnualPlanDisplay";
import { AnnualPlanEditor } from "./AnnualPlanEditor";
import { AnnualLinkedWorkflows } from "./AnnualLinkedWorkflows";
import { AnnualPlanSuggestions } from "./AnnualPlanSuggestions";
import { AnnualInlineAssignee } from "./AnnualInlineAssignee";
import { AnnualPlanTimeline, AnnualTimelineHeading } from "./AnnualPlanTimeline";
import { AnnualPlanDashboard } from "./AnnualPlanDashboard";
import { annualReturnHref, returnLabel } from "@/lib/return-navigation";

const pendingEditNotice = "Kế hoạch đang chờ Giám đốc duyệt nên không thể thêm, sửa hoặc xóa hạng mục.";
const planColumns = "lg:grid-cols-[minmax(0,1fr)_8rem_minmax(13rem,24%)_8rem_5rem]";

// One clock for all open rows, including tabs that resume after the day changes.
function subscribeVietnamDay(refresh: () => void) {
  let timer: number;
  function schedule() {
    window.clearTimeout(timer);
    const now = new Date();
    const midnight = Date.parse(todayVietnam(now) + "T00:00:00+07:00");
    timer = window.setTimeout(sync, midnight + 86_400_000 - now.getTime());
  }
  function sync() {
    refresh();
    schedule();
  }
  schedule();
  window.addEventListener("focus", sync);
  document.addEventListener("visibilitychange", sync);
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener("focus", sync);
    document.removeEventListener("visibilitychange", sync);
  };
}

function canChooseAssignee(plan: AnnualPlanDetail, item: AnnualItem) {
  return plan.canManage && (plan.status === "NHAP" || plan.status === "CO_HIEU_LUC") && item.access === "full" &&
    !item.archived && item.kind === "CONG_VIEC" && item.status !== "HOAN_THANH";
}

function ItemHistory({ planId, itemId }: { planId: number; itemId: number }) {
  const [history, setHistory] = useState<AnnualHistory[] | null>(null);
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  async function load() {
    setBusy(true); setError("");
    try { const r = await getAnnualItemHistory(planId, itemId); if (r.success) setHistory(r.data); else setError(r.message); }
    catch { setError("Chưa tải được lịch sử."); }
    finally { setBusy(false); }
  }
  return <div className="border-t pt-3">
    <Button variant="outline" disabled={busy} onClick={() => history ? setHistory(null) : void load()}>{busy ? "Đang tải…" : history ? "Thu gọn lịch sử" : "Lịch sử cập nhật"}</Button>
    {error && <ReadError message={error} />}
    {history && <ol className="mt-3 space-y-3 text-sm">{!history.length && <li>Chưa có lịch sử cập nhật.</li>}{history.map(row =>
      <li key={row.id} className="border-l-2 border-muted pl-3"><p className="font-medium">{row.message}</p>
        <p className="text-xs text-muted-foreground">{row.actor} · {updateTime(row.at)}</p>
        {(row.before || row.after) && <div className="mt-1 space-y-1 whitespace-pre-wrap break-words text-xs">
          {row.before && <p>Trước: {row.before}</p>}{row.after && <p>Sau: {row.after}</p>}
        </div>}
      </li>)}</ol>}
  </div>;
}

function DetailLine({ label, text }: { label: string; text: string | null }) {
  return text ? <div className="space-y-1"><dt className="text-xs font-medium text-muted-foreground">{label}</dt><dd className="whitespace-pre-wrap break-words text-sm">{text}</dd></div> : null;
}

function ChildProgress({ item, effective }: { item: AnnualItem; effective: boolean }) {
  if (item.kind !== "CONG_VIEC" || !item.childCount) return null;
  const awaitingParent = effective && !item.archived && item.status !== "HOAN_THANH" && item.doneChildren === item.childCount;
  return <span className="max-w-full whitespace-normal text-xs font-normal text-muted-foreground">
    {item.doneChildren}/{item.childCount} việc con đã xong{awaitingParent && " · Chờ xác nhận hoàn thành việc cha"}
  </span>;
}

export function AnnualPlanWorkspace({ plan, initialToday }: { plan: AnnualPlanDetail; initialToday: string }) {
  const today = useSyncExternalStore(subscribeVietnamDay, todayVietnam, () => initialToday);
  const params = useSearchParams();
  const selectedId = Number(params.get("item"));
  const overview = params.get("view") === "overview";
  const returnHref = annualReturnHref(params.get("returnTo"), plan.id);
  const workListLabel = returnHref?.startsWith("/tasks/department") ? "Về Việc phòng ban" : "Về Việc của tôi";
  const backLabel = returnHref ? returnLabel(returnHref, workListLabel) : "Kế hoạch năm";
  const [query, setQuery] = useState(""), [filter, setFilter] = useState("all");
  const [showArchived, setShowArchived] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const [command, setCommand] = useState<AnnualPlanCommand | null>(null);
  const itemsById = useMemo(() => new Map(plan.items.map(item => [item.id, item])), [plan.items]);
  const assigneeOptions = useMemo(() => [
    { value: "none", label: "Chưa giao" },
    ...plan.people.map(person => ({ value: String(person.id), label: person.name })),
  ], [plan.people]);
  const children = useMemo(() => {
    const map = new Map<number | null, AnnualItem[]>();
    for (const item of plan.items) {
      const key = item.parentId != null && itemsById.has(item.parentId) ? item.parentId : null;
      const group = map.get(key) ?? []; group.push(item); map.set(key, group);
    }
    for (const group of map.values()) group.sort((a,b) => a.order - b.order || a.id - b.id);
    return map;
  }, [plan.items, itemsById]);
  const draft = plan.status === "NHAP", pending = plan.status === "CHO_DUYET", active = plan.status === "CO_HIEU_LUC";
  const showPlanEdits = plan.canManage && (draft || pending);
  const planEditLock = pending ? { disabled: true, "aria-describedby": "plan-edit-notice" } : {};
  const itemEditLock = pending ? { disabled: true, "aria-describedby": "item-edit-notice" } : {};
  const selected = itemsById.get(selectedId);
  const childRows = (selected ? children.get(selected.id) ?? [] : []).filter(i => !i.archived);
  const hasChildrenToMove = !selected?.archived && childRows.length > 0;
  const itemRef = selected ? { planId: plan.id, itemId: selected.id, version: selected.version } : null;
  const planRef = { planId: plan.id, planVersion: plan.version };
  const showItemEdits = selected?.access === "full" && (showPlanEdits || (active && plan.canManage && !selected.planItem));
  const editableScope = !!selected && selected.access === "full" && !selected.archived;
  const showAddChild = selected?.canSplit || (pending && plan.canManage && editableScope && selected.status !== "HOAN_THANH");
  const canAssign = selected && canChooseAssignee(plan, selected);
  const filtered = query.trim() !== "" || filter !== "all" || showArchived;
  const visibleRows = useMemo(() => {
    const visible = new Set<number>();
    if (filtered) {
      for (const row of plan.items) {
        if (showArchived !== row.archived || !matchesSearchText(row.title + " " + (row.assignee ?? ""), query)) continue;
        if (filter === "unassigned" && (row.access !== "full" || row.kind !== "CONG_VIEC" || (row.assigneeId != null && !row.needsReassignment))) continue;
        if (filter === "empty" && (row.kind !== "CONG_VIEC" || row.status !== null)) continue;
        if (!["unassigned", "empty", "all"].includes(filter) && row.status !== filter) continue;
        let cursor: AnnualItem | undefined = row;
        while (cursor && !visible.has(cursor.id)) { visible.add(cursor.id); cursor = itemsById.get(cursor.parentId ?? -1); }
      }
    }
    const rows: { item: AnnualItem; level: number }[] = [];
    const visit = (parentId: number | null, level: number) => {
      for (const item of children.get(parentId) ?? []) {
        if (filtered ? !visible.has(item.id) : item.archived) continue;
        rows.push({ item, level });
        if (filtered || !collapsed.has(item.id)) visit(item.id, level + 1);
      }
    };
    visit(null, 0); return rows;
  }, [collapsed, children, filter, filtered, itemsById, plan.items, query, showArchived]);

  function openItem(id: number | null) {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("item", String(id)); else url.searchParams.delete("item");
    window.history.replaceState(null, "", url.pathname + url.search);
  }
  function changeView() {
    const url = new URL(window.location.href);
    if (overview) url.searchParams.delete("view");
    else url.searchParams.set("view", "overview");
    window.history.pushState(null, "", url.pathname + url.search);
  }
  function saved(r: AnnualMutationData) {
    setCommand(null);
    if (r.itemId && command?.kind === "createItem") openItem(r.itemId);
    if (command?.kind === "archive" || command?.kind === "restore") openItem(null);
  }
  function createItem(kind: AnnualKind, parent: AnnualItem | null, title = "") {
    setCommand({ ...planRef, requestId: createRequestId(), kind: "createItem", itemKind: kind,
      title, parentId: parent?.id ?? null, ...(kind === "CONG_VIEC" ? { assigneeId: active && parent?.assigneeId === plan.personId ? plan.personId : null } : {}) });
  }
  function editItem(item: AnnualItem) {
    const parent = item.parentId ? itemsById.get(item.parentId) : undefined;
    setCommand({ kind: "editItem", requestId: createRequestId(), planId: plan.id, itemId: item.id, version: item.version,
      title: item.title, parentId: item.parentId, description: item.description, target: item.target, solution: item.solution,
      conditions: item.conditions, schedule: item.schedule, due: item.due?.slice(0,10) ?? null,
      ...(draft ? { workflowTemplateId: item.workflowTemplate?.id ?? null } : {}),
      ...(draft && (!parent || parent.points == null) ? { points: item.points } : {}) });
  }
  const ancestorNames: string[] = [];
  let cursor = selected?.parentId;
  while (cursor != null) {
    const p = itemsById.get(cursor); if (!p) break;
    ancestorNames.unshift(p.title); cursor = p.parentId;
  }
  return <section className="space-y-4">
    <Link href={returnHref ?? `/plans?year=${plan.year}`} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"><ArrowLeft aria-hidden="true" className="size-4" />{backLabel}</Link>
    <header className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0">
      <div className="mb-1 flex flex-wrap items-center gap-2"><span className="text-sm text-muted-foreground">{plan.department} · {plan.year}</span><PlanStatus status={plan.status} /></div>
      <h1 className="break-words text-2xl font-semibold tracking-tight">{plan.title}</h1>
      {!overview && <p className="mt-1 text-sm text-muted-foreground">{plan.total} đầu việc{active && plan.progress.unreported < plan.total && ` · ${plan.done} hoàn thành`}</p>}
    </div><div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={changeView}>{overview ? <ListTodo /> : <Layers />}{overview ? "Bảng kế hoạch" : "Tổng quan"}</Button>
      {showPlanEdits && <Button variant="outline" {...planEditLock} onClick={() => setCommand({ ...planRef, kind: "editPlan", requestId: createRequestId(), title: plan.title })}><Pencil />Đổi tên</Button>}
      {plan.canSubmit && <Button tone="info" onClick={() => setCommand({ ...planRef, kind: "submitPlan", requestId: createRequestId() })}>Trình giám đốc duyệt</Button>}
      {plan.canReview && <>
        <Button variant="outline" tone="warning" onClick={() => setCommand({ ...planRef, kind: "returnPlan", requestId: createRequestId(), reason: "" })}>Trả bổ sung</Button>
        <Button tone="positive" onClick={() => setCommand({ ...planRef, kind: "approvePlan", requestId: createRequestId() })}>Duyệt kế hoạch</Button>
      </>}
    </div></header>
    {plan.returnReason && draft && <p className="rounded-lg border border-warning-ink/30 bg-warning-ink/5 p-3 text-sm"><strong>Yêu cầu bổ sung: </strong>{plan.returnReason}</p>}
    {pending && !overview && <div className="space-y-1 rounded-lg border bg-muted/30 p-3 text-sm">
      <p id="plan-edit-notice">{plan.canManage ? pendingEditNotice : "Kế hoạch đang chờ Giám đốc duyệt."}</p>
      {plan.canManage && <p>Khi người duyệt chọn <strong>Trả bổ sung</strong>, bạn có thể chỉnh sửa lại bản nháp.</p>}
      {plan.submitter && <p className="text-muted-foreground">Người trình: {plan.submitter}</p>}
    </div>}
    {active && plan.reviewer && <p className="text-sm text-muted-foreground">Người duyệt: {plan.reviewer}</p>}
    {overview ? <AnnualPlanDashboard plan={plan} onOpen={openItem} /> : <>
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-40 max-w-md flex-1"><Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" />
        <Input type="search" className="h-10 pl-9" aria-label="Tìm mục kế hoạch" placeholder="Tìm công việc hoặc người phụ trách" value={query} onChange={e => setQuery(e.target.value)} /></div>
      <Select value={filter} onValueChange={setFilter}><SelectTrigger className="min-h-10" aria-label="Lọc trạng thái"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="all">Mọi trạng thái</SelectItem><SelectItem value="empty">Chưa cập nhật</SelectItem><SelectItem value="unassigned">Cần phân công</SelectItem>
          {Object.entries(workStatuses).map(([value,label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
        </SelectContent></Select>
      {plan.canManage && <Button variant={showArchived ? "secondary" : "outline"} aria-pressed={showArchived} onClick={() => setShowArchived(!showArchived)} className="h-10"><Archive />Đã gỡ</Button>}
      {showPlanEdits && <div className="flex flex-wrap gap-2 sm:ml-auto">
        {draft && <AnnualPlanSuggestions plan={plan} onUseGoal={(title, parent) => createItem("CONG_VIEC", parent, title)} />}
        <Button variant="outline" {...planEditLock} onClick={() => createItem("NHOM", null)}><Folder />Thêm nhóm</Button>
        <Button {...planEditLock} onClick={() => createItem("CONG_VIEC", null)}><Plus />Thêm đầu việc</Button>
      </div>}
      {active && plan.canManage && <Button asChild variant="link"><Link href="/tasks/department?source=plan">Việc phòng ban <ArrowUpRight /></Link></Button>}
    </div>
    {visibleRows.length ? <div className="overflow-hidden rounded-xl border bg-card">
      {plan.canManage && draft && !showArchived && <p className="border-b px-4 py-2 text-sm text-muted-foreground">Chọn tên nhóm hoặc đầu việc để sửa hoặc gỡ mục.</p>}
      <div className={cn("hidden items-center gap-3 bg-muted/50 px-3 py-3 text-xs font-semibold text-muted-foreground lg:grid", planColumns)}>
        <span>Nội dung kế hoạch</span><span>Người thực hiện</span><AnnualTimelineHeading year={plan.year} actual={active} /><span>Trạng thái</span>
        <span className="text-right" title="Điểm đã phân bổ">Điểm</span></div>
      <ul className="divide-y">{visibleRows.map(({item,level}) => {
        const hasChildren = (children.get(item.id) ?? []).some(child => showArchived || !child.archived);
        const isGroup = item.kind === "NHOM", hiddenDetail = item.access === "ancestor";
        return <li key={item.id} className={cn("grid grid-cols-1 gap-x-3 gap-y-1 px-3 py-2 lg:items-center", planColumns, isGroup && "bg-muted/30")}>
          <div className="flex min-w-0 items-center" style={{paddingInlineStart: `min(${Math.min(level, 6)}rem, 12vw)`}}>
            {hasChildren && !filtered ? <Button variant="ghost" size="icon-lg" className="shrink-0" aria-expanded={!collapsed.has(item.id)} aria-label={`${collapsed.has(item.id) ? "Mở rộng" : "Thu gọn"} ${item.title}`}
              onClick={() => setCollapsed(prev => { const next = new Set(prev); if (next.has(item.id)) next.delete(item.id); else next.add(item.id); return next; })}>
              {collapsed.has(item.id) ? <ChevronRight /> : <ChevronDown />}</Button> : <span className="grid w-8 shrink-0 place-items-center text-muted-foreground">{isGroup ? <Layers className="size-4" /> : <ListTodo className="size-4" />}</span>}
            {hiddenDetail ? <span className="px-1 text-sm text-muted-foreground">{item.title}</span> :
              <Button variant="ghost" className="h-auto min-h-10 min-w-0 shrink flex-col items-start gap-0.5 whitespace-normal px-1 py-1 text-left" onClick={() => openItem(item.id)}>
                <span className={cn("break-words", (hasChildren || isGroup) && "font-semibold")}>{item.title}{item.archived && " · Đã gỡ"}</span>
                <ChildProgress item={item} effective={active} />
              </Button>}
          </div>
          {!isGroup && !hiddenDetail && <div className="min-w-0 pl-8 text-sm lg:pl-0">
            {active && canChooseAssignee(plan, item) ?
              <AnnualInlineAssignee planId={plan.id} item={item} options={assigneeOptions} /> :
              <>{item.access === "full" ? item.assignee ?? "Chưa giao" : "—"}{item.needsReassignment && <span className="block text-xs text-warning-ink">Cần giao lại</span>}</>}
          </div>}
          {!hiddenDetail && (!isGroup || item.schedule || item.due) && <div className="min-w-0 pl-8 lg:col-start-3 lg:pl-0">
            <AnnualPlanTimeline schedule={item.schedule} due={item.due} year={plan.year} today={today}
              actual={active && !isGroup && !item.archived && item.access === "full" ? item.actual : null} />
          </div>}
          {!isGroup && !hiddenDetail && <div className="pl-8 lg:pl-0"><WorkStatus status={item.status} /></div>}
          {item.access === "full" && <div className="pl-8 text-sm tabular-nums wrap-anywhere lg:col-start-5 lg:pl-0 lg:text-right">
            <span className="text-muted-foreground lg:sr-only">Điểm </span>{item.points == null ? "—" : pointLabel(item.points)}
          </div>}
        </li>;
      })}</ul></div> : <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">{filtered ? "Không có mục phù hợp với bộ lọc." : "Chưa có mục kế hoạch trong phạm vi xem."}</p>}
    </>}
    {plan.documentId && <Link href={`/documents/${plan.documentId}`} className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">Mở tài liệu nguồn <ArrowUpRight className="size-4" /></Link>}
    <Sheet open={selectedId > 0} onOpenChange={open => { if (!open) openItem(null); }}>
      <SheetContent className="w-full overflow-y-auto pb-6 sm:max-w-2xl">
        <SheetHeader className="border-b pr-12">
          {returnHref && <Link href={returnHref} className="mb-2 inline-flex w-fit items-center gap-2 text-sm text-muted-foreground hover:underline"><ArrowLeft aria-hidden="true" className="size-4" />{backLabel}</Link>}
          <SheetTitle>{selected && selected.access !== "ancestor" ? selected.title : "Chi tiết mục kế hoạch"}</SheetTitle>
          <SheetDescription>{[plan.title,...ancestorNames].join(" / ")}</SheetDescription></SheetHeader>
        {!selected || !itemRef || selected.access === "ancestor" ? <div className="px-4"><ReadError message="Mục này không còn khả dụng trong phạm vi của bạn." /></div> :
          <div className="space-y-4 px-4">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {selected.kind === "CONG_VIEC" && <WorkStatus status={selected.status} />}
              {selected.assignee && <span>Phụ trách: {selected.assignee}</span>}
              {selected.needsReassignment && <span className="text-warning-ink">Cần giao lại</span>}
              {selected.archived && <span>Đã gỡ</span>}
            </div>
            {selected.access === "full" && <dl className="grid gap-3 sm:grid-cols-2">
              <DetailLine label="Kết quả cần đạt" text={selected.target} /><DetailLine label="Hạn hoàn thành" text={formatCalendarDate(selected.due)} />
              <DetailLine label="Thời gian theo kế hoạch" text={selected.schedule} /><DetailLine label="Quỹ điểm" text={selected.points != null ? pointLabel(selected.points) : null} />
              <DetailLine label="Nội dung" text={selected.description} /><DetailLine label="Giải pháp" text={selected.solution} />
              <DetailLine label="Điều kiện thực hiện" text={selected.conditions} /><DetailLine label="Điểm nguồn tham khảo" text={selected.sourcePoints != null ? pointLabel(selected.sourcePoints) : null} />
              <DetailLine label="Nguồn" text={selected.source} />
              <DetailLine label="Mẫu quy trình" text={selected.workflowTemplate?.name ?? null} />
              <DetailLine label="Kết quả thực tế (tự khai báo)" text={selected.outcome} /><DetailLine label="Vướng mắc" text={selected.blocker} />
              <DetailLine label="Cập nhật kết quả gần nhất" text={selected.updated ? updateTime(selected.updated) : null} />
            </dl>}
            {pending && showItemEdits && <p id="item-edit-notice" className="rounded-lg border bg-muted/30 p-3 text-sm">{pendingEditNotice}</p>}
            <div className="flex flex-wrap gap-2">
              {selected.canUpdate && <Button tone="info" onClick={() => setCommand({ ...itemRef, kind: "progress", requestId: createRequestId(), status: selected.status ?? "CHUA_THUC_HIEN", outcome: selected.outcome, blocker: selected.blocker, reason: "" })}>Cập nhật kết quả</Button>}
              {canAssign && <Button variant="outline" onClick={() => setCommand({ ...itemRef, kind: "assign", requestId: createRequestId(), assigneeId: selected.assigneeId })}>{selected.assignee ? "Đổi người" : "Giao người"}</Button>}
              {showAddChild && <Button variant="outline" {...itemEditLock} onClick={() => createItem("CONG_VIEC", selected)}><Plus />Thêm việc con</Button>}
              {showAddChild && !active && selected.kind === "NHOM" && <Button variant="outline" {...itemEditLock} onClick={() => createItem("NHOM", selected)}>Thêm nhóm con</Button>}
              {showItemEdits && !selected.archived && <Button variant="outline" {...itemEditLock} onClick={() => editItem(selected)}>Sửa mục</Button>}
              {showItemEdits && <Button variant="outline" tone={selected.archived ? "neutral" : "danger"}
                disabled={pending || hasChildrenToMove}
                aria-describedby={pending ? "item-edit-notice" : hasChildrenToMove ? "archive-children-notice" : undefined}
                onClick={() => setCommand({ ...itemRef, requestId: createRequestId(), kind: selected.archived ? "restore" : "archive" })}>{selected.archived ? "Khôi phục mục" : "Gỡ mục"}</Button>}
              {editableScope && plan.canManage && (draft || active) && selected.points != null && selected.status !== "HOAN_THANH" && childRows.some(c => c.status !== "HOAN_THANH" && (draft || !c.planItem)) && <Button variant="outline" onClick={() => setCommand({
                ...planRef, itemId: selected.id, kind: "allocate", requestId: createRequestId(), mode: "manual", allocations: childRows.map(c => ({ itemId: c.id, points: c.points })), reason: "",
              })}>Phân bổ điểm</Button>}
            </div>
            {childRows.length > 0 && <div className="space-y-2 rounded-lg border p-3"><h3 className="text-sm font-semibold">Các mục con</h3>
              <ChildProgress item={selected} effective={active} />
              {showItemEdits && hasChildrenToMove && !pending && <p id="archive-children-notice" className="text-sm text-muted-foreground">
                Còn {childRows.length} mục con trực tiếp nên chưa thể gỡ mục này. Để giữ mục con, chọn tên bên dưới rồi vào <strong>Sửa mục → Mục cha</strong> để chuyển sang vị trí khác. Với mục con cần bỏ, chọn <strong>Gỡ mục</strong>.
              </p>}
              {childRows.map(row => <div key={row.id} className="flex flex-wrap items-center gap-2"><Button variant="link" className="h-auto min-h-9 min-w-0 flex-1 justify-start whitespace-normal p-0 text-left" onClick={() => openItem(row.id)}>{row.title}</Button>{row.kind === "CONG_VIEC" && <WorkStatus status={row.status} />}</div>)}
            </div>}
            {active && editableScope && selected.workflowTemplate && <AnnualLinkedWorkflows
              key={`${plan.id}-${selected.id}-${selected.workflowTemplate.id}`} planId={plan.id} itemId={selected.id} />}
            {selected.access === "full" && <ItemHistory key={`${selected.id}-${selected.version}`} planId={plan.id} itemId={selected.id} />}
          </div>}
      </SheetContent>
    </Sheet>
    {command && <AnnualPlanEditor key={command.requestId} initial={command} plan={plan} onClose={() => setCommand(null)} onSaved={saved} />}
  </section>;
}
