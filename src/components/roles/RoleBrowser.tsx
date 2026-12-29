"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Calculator,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  FolderOpen,
  Layers,
  LayoutGrid,
  LockKeyhole,
  Package,
  Pencil,
  RotateCcw,
  Search,
  Settings,
  Trash2,
  UserRoundMinus,
  Users,
} from "lucide-react";
import { NavigationIcon, workIcons } from "@/components/layout/NavigationIcon";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { cn } from "@/lib/utils";
import { groupHints, groups } from "./permission-groups";
import {
  allRoles,
  defaultFilter,
  findRoles,
  grantOptions,
  inGroup,
  quickGroups,
  type Role,
  type RoleData,
  type RoleEntry,
} from "./role-browser-data";

const icons = {
  "Nhân sự": { icon: Users, tone: "violet" },
  "Tài sản & vật tư": { icon: Package, tone: "green" },
  "Kế toán": { icon: Calculator, tone: "green" },
  "Hợp đồng": workIcons.contract,
  "Tài liệu": { icon: FolderOpen, tone: "ochre" },
  "Công việc": workIcons.task,
  "Quy trình": workIcons.workflow,
  "Kế hoạch năm": workIcons.plan,
  "Quản trị hệ thống": { icon: Settings, tone: "neutral" },
} as const;
const utilityIcons = {
  [allRoles]: LayoutGrid,
  "Nhiều phân hệ": Layers,
  "Chưa gán": UserRoundMinus,
  "Vai trò hệ thống": LockKeyhole,
};
type Group = keyof typeof icons | keyof typeof utilityIcons;
function GroupIcon({ group, active }: { group: Group; active?: boolean }) {
  if (group in utilityIcons) {
    const Icon = utilityIcons[group as keyof typeof utilityIcons];
    return <Icon aria-hidden className="size-4 shrink-0" />;
  }
  return <NavigationIcon active={active} {...icons[group as keyof typeof icons]} className="size-4" />;
}

type Selection = { ids: number[]; toggle: (id: number) => void; disabled: boolean };
type Props = {
  data: RoleData;
  entries: RoleEntry[];
  selection?: Selection;
  onRemove?: (role: Role) => void;
  onAccount?: (id: number) => void;
};
const pageSize = 12;

export function RoleBrowser({ data, entries, selection, onRemove, onAccount }: Props) {
  const [filter, setFilter] = useState(defaultFilter);
  const [onlySelected, setOnlySelected] = useState(false);
  const [page, setPage] = useState(1);
  const [detailId, setDetailId] = useState<number>();
  const top = useRef<HTMLDivElement>(null);
  const detail = entries.find((e) => e.role.id === detailId);
  const visible = useMemo(
    () =>
      selection && (onlySelected || !data.canManage)
        ? entries.filter((e) => selection.ids.includes(e.role.id))
        : entries,
    [selection, onlySelected, data.canManage, entries],
  );
  const results = findRoles(visible, filter);
  const pages = Math.max(1, Math.ceil(results.length / pageSize));
  const current = Math.min(page, pages);
  const offset = (current - 1) * pageSize;
  const areas = [allRoles, ...groups, ...quickGroups] as const;
  const counts = new Map<string, number>(areas.map((g) => [g, visible.filter((e) => inGroup(e, g)).length]));
  const options = grantOptions.filter(
    (g) => !groups.some((area) => area === filter.group) || g.row.group === filter.group,
  );
  function change(patch: Partial<typeof defaultFilter>) {
    setFilter({ ...filter, ...patch });
    setPage(1);
  }
  function chooseGroup(group: string) {
    change({ group, permission: "" });
  }
  function clear() {
    change(defaultFilter);
    setOnlySelected(false);
  }
  function goTo(next: number) {
    setPage(next);
    top.current?.focus({ preventScroll: true });
    top.current?.scrollIntoView({ block: "start" });
  }
  function groupButton(group: Group) {
    return (
      <Button
        key={group}
        variant="ghost"
        aria-pressed={filter.group === group}
        className={cn(
          "h-auto min-h-10 w-full justify-start gap-2 px-2 text-left whitespace-normal",
          filter.group === group && "bg-primary/10 text-primary hover:bg-primary/10 hover:text-primary",
        )}
        onClick={() => chooseGroup(group)}
      >
        <GroupIcon group={group} active={filter.group === group} />
        {group}
        <span className="ml-auto text-xs tabular-nums">{counts.get(group)}</span>
      </Button>
    );
  }
  const filtered = filter.query || filter.permission || filter.group !== allRoles || onlySelected;
  const grid = selection ? "md:grid-cols-2" : "md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_7rem_5.25rem]";
  return (
    <div className={cn("grid min-w-0 items-start gap-4", !selection && "lg:grid-cols-[226px_minmax(0,1fr)]")}>
      {!selection && (
        <nav aria-label="Lọc vai trò" className="hidden space-y-1 rounded-xl border bg-card p-2 lg:block">
          {groupButton(allRoles)}
          <h2 className="px-2 pt-4 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Phân hệ
          </h2>
          {groups.map(groupButton)}
          <h2 className="mt-3 border-t px-2 pt-4 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Tra cứu nhanh
          </h2>
          {quickGroups.map(groupButton)}
        </nav>
      )}
      <div className="min-w-0 rounded-xl border bg-card">
        <div ref={top} tabIndex={-1} className="scroll-mt-20 space-y-3 p-3 outline-none sm:p-4">
          <div className="flex flex-wrap items-center gap-x-3">
            <h2 className="font-semibold">
              {selection ? (data.canManage ? "Chọn vai trò" : "Vai trò đã gán") : filter.group}
            </h2>
            <span role="status" className="text-sm tabular-nums text-muted-foreground">
              {results.length}/{counts.get(filter.group)} vai trò
            </span>
            {filtered && (
              <Button variant="ghost" className="ml-auto h-10 px-2" onClick={clear}>
                <RotateCcw />
                Xóa lọc
              </Button>
            )}
          </div>
          <div className={selection ? "" : "lg:hidden"}>
            <SearchableSelect
              label="Chọn nhóm"
              value={filter.group}
              onValueChange={chooseGroup}
              options={areas.map((g) => ({
                value: g,
                label: g + " (" + counts.get(g) + ")",
                icon: <GroupIcon group={g} />,
              }))}
            />
          </div>
          <div className="grid items-start gap-2 md:grid-cols-[1.2fr_1fr]">
            <div className="relative min-w-0">
              <Search
                aria-hidden
                className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground"
              />
              <Input
                type="search"
                aria-label="Tìm vai trò"
                className="h-10 bg-background pl-9"
                placeholder="Tên, mã vai trò hoặc quyền…"
                value={filter.query}
                onChange={(e) => change({ query: e.target.value })}
              />
            </div>
            <SearchableSelect
              label="Quyền cần tìm"
              searchPlaceholder="Gõ tên quyền…"
              value={filter.permission}
              options={[{ value: "", label: "Tất cả quyền" }, ...options]}
              onValueChange={(permission) => change({ permission })}
            />
          </div>
          {filter.group === "Hợp đồng" && (
            <div className="flex flex-wrap gap-1">
              {options
                .filter(
                  (g) =>
                    g.row.type === "action" &&
                    ["LEGAL_REVIEW", "MANAGE_DEADLINES", "ARCHIVE"].includes(g.row.action),
                )
                .map((g) => (
                  <Button
                    key={g.value}
                    variant={filter.permission === g.value ? "secondary" : "outline"}
                    className="h-auto min-h-10 px-2 text-xs whitespace-normal"
                    aria-pressed={filter.permission === g.value}
                    onClick={() => change({ permission: filter.permission === g.value ? "" : g.value })}
                  >
                    {g.label}
                  </Button>
                ))}
            </div>
          )}
          {selection && data.canManage && (
            <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
              <Checkbox
                checked={onlySelected}
                onCheckedChange={(v) => {
                  setOnlySelected(v === true);
                  setPage(1);
                }}
              />
              Chỉ hiện đã chọn ({selection.ids.length})
            </label>
          )}
        </div>
        <div
          className={cn(
            "hidden items-center gap-3 bg-muted/60 px-4 py-3 text-xs font-medium text-muted-foreground md:grid",
            grid,
          )}
        >
          <span>Vai trò</span>
          <span>Quyền được cấp</span>
          {!selection && (
            <>
              <span>Tài khoản</span>
              <span className="text-right">Thao tác</span>
            </>
          )}
        </div>
        {results.slice(offset, offset + pageSize).map(({ role, areas, first, grants, count, broader }) => {
          const selected = selection?.ids.includes(role.id);
          const labels = first ? [first, ...grants.filter((g) => g !== first)] : grants;
          const shown = labels.slice(0, filter.permission ? 1 : 2);
          const url = "/roles?role=" + role.id;
          const identity = (
            <span className="block min-w-0 space-y-1 [overflow-wrap:anywhere]">
              <span className="block font-semibold">{role.name}</span>
              <span className="block text-xs text-muted-foreground">
                {role.code}
                {areas.length > 0 && (
                  <>
                    {" "}
                    · {areas.some((group) => group === filter.group) ? filter.group : areas[0]}
                    {areas.length > 1 && " +" + (areas.length - 1) + " phân hệ"}
                  </>
                )}
              </span>
              {role.system && (
                <span className="block text-xs text-muted-foreground">
                  <LockKeyhole className="mr-1 inline size-3" />
                  Hệ thống · Không thể xóa
                </span>
              )}
            </span>
          );
          return (
            <section
              key={role.id}
              aria-label={role.name}
              className={cn(
                "grid min-w-0 items-center gap-2 border-t px-3 py-3 text-sm hover:bg-muted/25 md:gap-3 md:px-4",
                grid,
                selected && "bg-primary/5",
              )}
            >
              {selection ? (
                <label className="flex min-h-10 items-center gap-3">
                  <Checkbox
                    aria-label={role.name + " " + role.code}
                    checked={selected}
                    disabled={!data.canManage || selection.disabled}
                    onCheckedChange={() => selection.toggle(role.id)}
                  />
                  {identity}
                </label>
              ) : (
                <Link href={url} className="min-w-0 hover:text-primary hover:underline">
                  {identity}
                </Link>
              )}
              <button
                type="button"
                aria-label={
                  "Chi tiết quyền của " +
                  role.name +
                  " · " +
                  (shown.map((g) => g.label).join(", ") || count + " quyền")
                }
                onClick={() => setDetailId(role.id)}
                className="flex min-h-10 min-w-0 flex-wrap items-center gap-1.5 rounded-md text-left [overflow-wrap:anywhere] hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
              >
                {shown.length
                  ? shown.map((g) => g.label).join(" · ")
                  : count
                    ? count + " quyền ngoài ma trận"
                    : "Chưa có quyền"}
                {broader && (
                  <span className="rounded-md bg-warning/10 px-2 py-1 text-xs text-warning-ink">
                    Quyền rộng hơn
                  </span>
                )}
                {shown.length > 0 && count > shown.length && (
                  <span className="rounded-md bg-warning/10 px-2 py-1 text-xs text-warning-ink">
                    +{count - shown.length} quyền khác
                  </span>
                )}
                {filter.permission && !broader && count === 1 && (
                  <span className="flex items-center gap-1 rounded-md bg-status-complete-soft px-2 py-1 text-xs text-status-complete-ink">
                    <Check className="size-3" />
                    Chỉ quyền này
                  </span>
                )}
              </button>
              {!selection && (
                <div className="flex items-center justify-between md:contents">
                  <Button
                    variant="ghost"
                    className="h-10 justify-start px-1 text-xs"
                    onClick={() => setDetailId(role.id)}
                  >
                    {role.accountCount} tài khoản
                  </Button>
                  <div className="flex justify-end gap-1">
                    <Button asChild variant="ghost" size="icon" className="size-10">
                      <Link href={url} aria-label={(data.canManage ? "Sửa" : "Xem") + " vai trò " + role.name}>
                        {data.canManage ? <Pencil /> : <Eye />}
                      </Link>
                    </Button>
                    {data.canManage && !role.system && (
                      <Button
                        variant="ghost"
                        size="icon"
                        tone="danger"
                        className="size-10"
                        aria-label={"Xóa vai trò " + role.name}
                        onClick={() => onRemove?.(role)}
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </section>
          );
        })}
        {!results.length && (
          <div className="space-y-2 border-t p-6 text-center text-sm text-muted-foreground">
            <p>
              {filtered
                ? "Không có vai trò phù hợp."
                : selection && !data.canManage
                  ? "Tài khoản chưa được gán vai trò."
                  : "Chưa có vai trò."}
            </p>
            {filtered && (
              <Button variant="outline" className="h-10" onClick={clear}>
                Hiện tất cả
              </Button>
            )}
          </div>
        )}
        {pages > 1 && (
          <div className="flex items-center justify-end gap-3 border-t p-3 text-sm">
            <span className="mr-auto">
              Trang {current}/{pages}
            </span>
            <Button
              variant="outline"
              size="icon"
              aria-label="Trang trước"
              className="size-10"
              disabled={current === 1}
              onClick={() => goTo(current - 1)}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Trang sau"
              className="size-10"
              disabled={current === pages}
              onClick={() => goTo(current + 1)}
            >
              <ChevronRight />
            </Button>
          </div>
        )}
      </div>
      {detail && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setDetailId(undefined);
          }}
        >
          <DialogContent className="max-h-[85vh] w-[95vw] overflow-y-auto sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="pr-5 [overflow-wrap:anywhere]">{detail.role.name}</DialogTitle>
              <DialogDescription className="break-all">
                {detail.role.code} · {detail.count} quyền
              </DialogDescription>
            </DialogHeader>
            {detail.role.description && (
              <p className="text-sm [overflow-wrap:anywhere]">{detail.role.description}</p>
            )}
            {detail.areas.map((area) => (
              <div key={area} className="space-y-1 text-sm">
                <h3 className="font-semibold">{area}</h3>
                <ul className="list-disc pl-5">
                  {detail.grants
                    .filter((g) => g.row.group === area)
                    .map((g) => (
                      <li key={g.value}>{g.label}</li>
                    ))}
                </ul>
                {groupHints[area] && <p className="text-xs text-muted-foreground">{groupHints[area]}</p>}
              </div>
            ))}
            {detail.role.retainedPermissions.length > 0 && (
              <div className="text-sm">
                <h3 className="font-semibold">Quyền ngoài ma trận</h3>
                {detail.role.retainedPermissions.map((label) => (
                  <p className="break-all" key={label}>
                    {label}
                  </p>
                ))}
              </div>
            )}
            {!selection && (
              <div className="space-y-2 border-t pt-3">
                <h3 className="text-sm font-semibold">{detail.role.accountCount} tài khoản</h3>
                {data.accounts
                  .filter((a) => a.roleIds.includes(detail.role.id))
                  .map((a) => (
                    <Button
                      key={a.id}
                      variant="outline"
                      className="h-auto min-h-10 w-full justify-start text-left whitespace-normal [overflow-wrap:anywhere]"
                      onClick={() => {
                        setDetailId(undefined);
                        onAccount?.(a.id);
                      }}
                    >
                      {a.name} · {a.username}
                    </Button>
                  ))}
              </div>
            )}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
