"use client";

import { useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { ChevronRight, CircleCheck, LoaderCircle, Minus, Plus, RotateCcw, Users, X } from "lucide-react";
import { toast } from "sonner";
import { assignAccountRoles } from "@/actions/role";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Form, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { cn } from "@/lib/utils";
import { RoleAssignmentSchema } from "@/lib/validations/role";
import { assignmentPreview, toggleAssignment, type PreviewGrant } from "./assignment-preview";
import type { RoleData, Role, Account } from "./role-browser-data";

type AssignmentProps = {
  active: boolean;
  data: RoleData;
  accountId?: number;
  onAccount: (id: number | undefined) => void;
  children: (selection: { ids: number[]; toggle: (id: number) => void; disabled: boolean }) => ReactNode;
};
type Draft = { original: number[]; ids: number[]; version: string };
const panel = "min-w-0 rounded-xl border bg-card shadow-xs";

function GrantList({ grants, explain = false }: { grants: PreviewGrant[]; explain?: boolean }) {
  const outside = grants.filter((grant) => grant.outside);
  const inside = grants.filter((grant) => !grant.outside);
  const item = (grant: PreviewGrant) => (
    <li key={grant.key}>
      {grant.label}
      {explain && <p className="mt-0.5 text-xs text-muted-foreground">Từ {grant.sources.join(", ")}</p>}
    </li>
  );
  return (
    <div className="space-y-1.5 text-[13px]">
      {inside.length > 0 && <ul className="space-y-1.5">{inside.map(item)}</ul>}
      {outside.length > 0 && (
        <details>
          <summary className="cursor-pointer text-muted-foreground">{outside.length} quyền ngoài ma trận</summary>
          <ul className="mt-1 space-y-1.5 text-xs">{outside.map(item)}</ul>
        </details>
      )}
    </div>
  );
}

function Impact({ before, after, changed }: { before: Role[]; after: Role[]; changed: boolean }) {
  const { all, added, removed, retained, warnings } = assignmentPreview(before, after);
  const groups = [
    { title: "Cấp thêm", grants: added, Icon: Plus, ink: "text-status-complete-ink" },
    { title: "Mất quyền", grants: removed, Icon: Minus, ink: "text-negative-ink" },
    { title: "Vẫn có", grants: retained, Icon: CircleCheck, ink: "text-status-progress-ink" },
  ];
  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold">{changed ? "Quyền sau khi lưu" : "Quyền hiện tại"}</h3>
      {changed &&
        groups.map(
          ({ title, grants, Icon, ink }) =>
            grants.length > 0 && (
              <div key={title} className="space-y-1.5">
                <h4 className={cn("flex items-center gap-1.5 text-sm font-medium", ink)}>
                  <Icon aria-hidden className="size-4" />
                  {title} ({grants.length})
                </h4>
                <div className="pl-5">
                  <GrantList grants={grants} explain={grants === retained} />
                </div>
              </div>
            ),
        )}
      {changed && !added.length && !removed.length && (
        <p className="text-sm text-muted-foreground">Các quyền được giữ nguyên.</p>
      )}
      {warnings.map((warning) => (
        <p key={warning} className="text-[13px] text-warning-ink">
          {warning}
        </p>
      ))}
      <details>
        <summary className="cursor-pointer text-sm text-muted-foreground focus-visible:outline-ring">
          Xem quyền tổng hợp ({all.length})
        </summary>
        <div className="mt-2 space-y-2">
          {all.length ? (
            <GrantList grants={all} />
          ) : (
            <p className="text-sm text-muted-foreground">Không có quyền nghiệp vụ trong ma trận.</p>
          )}
        </div>
      </details>
      <p className="text-xs text-muted-foreground">
        Quyền xử lý từng hồ sơ còn phụ thuộc phạm vi và lượt được giao.
      </p>
    </div>
  );
}

function AccountList({
  accounts,
  roles,
  onAccount,
  pending,
  drafts,
}: {
  accounts: Account[];
  roles: Map<number, Role>;
  onAccount: (id: number) => void;
  pending: boolean;
  drafts?: ReadonlyMap<number, Draft>;
}) {
  return (
    <div className={cn(panel, "divide-y")}>
      {accounts.map((account) => {
        const names = account.roleIds.map((id) => roles.get(id)?.name).filter(Boolean);
        return (
          <section
            key={account.id}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 text-sm hover:bg-muted/40 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto]"
          >
            <div className="min-w-0">
              <h3 className="font-semibold">
                {account.name}
                {drafts?.has(account.id) && (
                  <span className="ml-2 text-xs font-medium text-warning-ink">Chưa lưu</span>
                )}
              </h3>
              <p className="text-xs text-muted-foreground">
                {account.username}
                {!account.active && " · Đang khóa / đã nghỉ việc"}
              </p>
            </div>
            <p className="col-span-2 min-w-0 text-muted-foreground sm:col-span-1">
              {names.length ? names.join(" · ") : "Chưa gán vai trò"}
            </p>
            <Button
              variant="ghost"
              className="col-start-2 row-start-1 h-10 sm:col-auto sm:row-auto"
              aria-label={`Vai trò của ${account.username}`}
              disabled={pending}
              onClick={() => onAccount(account.id)}
            >
              Vai trò <ChevronRight aria-hidden />
            </Button>
          </section>
        );
      })}
    </div>
  );
}

function jumpTo(node: HTMLElement | null) {
  node?.focus({ preventScroll: true });
  node?.scrollIntoView({ block: "start" });
}

export function RoleAssignment({ active, data, accountId, onAccount, children }: AssignmentProps) {
  const [drafts, setDrafts] = useState(() => new Map<number, Draft>());
  const [pending, start] = useTransition();
  const router = useRouter();
  const picker = useRef<HTMLButtonElement>(null);
  const account = data.accounts.find((a) => a.id === accountId);
  const roles = useMemo(() => new Map(data.roles.map((role) => [role.id, role])), [data.roles]);
  const options = useMemo(
    () =>
      data.accounts.map((a) => ({
        value: String(a.id),
        label: a.name + " · " + a.username,
        description: [!a.active && "Đang khóa / đã nghỉ việc", data.canManage && drafts.has(a.id) && "Chưa lưu"]
          .filter(Boolean)
          .join(" · "),
      })),
    [data.accounts, data.canManage, drafts],
  );
  const draft = account && data.canManage ? drafts.get(account.id) : undefined;

  // Mỗi tài khoản giữ bản nhập cùng phiên bản ban đầu. Lưu tài khoản này không ghi đè nháp của tài khoản khác.
  function remember(id: number, value?: Draft) {
    setDrafts((old) => {
      const next = new Map(old);
      if (value) next.set(id, value);
      else next.delete(id);
      return next;
    });
  }

  // Chưa mở tab thì không cần dựng hàng trăm dòng tài khoản. Nháp vẫn nằm ở thành phần này.
  if (!active && !account) return null;
  if (!data.accounts.length)
    return <p className={cn(panel, "p-5 text-sm text-muted-foreground")}>Chưa có tài khoản.</p>;
  return (
    <div className="min-w-0 space-y-4 [overflow-wrap:anywhere]">
      <div className={cn(panel, "flex flex-wrap items-center gap-3 p-4")}>
        {account && (
          <Avatar size="lg" className="hidden sm:flex">
            <AvatarFallback className="bg-status-progress-soft font-semibold text-status-progress-ink">
              {account.name
                .trim()
                .split(/\s+/)
                .slice(-2)
                .map((w) => w[0])
                .join("")
                .toLocaleUpperCase("vi")}
            </AvatarFallback>
          </Avatar>
        )}
        <div className="min-w-0 basis-full space-y-1 sm:max-w-xl sm:flex-1">
          <p className="text-[13px] text-muted-foreground">
            {data.canManage ? "Gán vai trò cho tài khoản" : "Xem vai trò của tài khoản"}
          </p>
          <SearchableSelect
            ref={picker}
            label="Tài khoản"
            aria-label="Chọn tài khoản"
            searchPlaceholder="Tìm họ tên hoặc tên đăng nhập…"
            placeholder="Tìm họ tên hoặc tên đăng nhập…"
            className="scroll-mt-32 bg-background"
            value={account?.id.toString()}
            options={options}
            disabled={pending}
            onValueChange={(id) => onAccount(Number(id))}
          />
        </div>
        {account && (
          <Button variant="ghost" className="ml-auto h-10" disabled={pending} onClick={() => onAccount(undefined)}>
            <Users aria-hidden />
            Danh sách tài khoản
          </Button>
        )}
      </div>
      {!account ? (
        <AccountList
          accounts={data.accounts}
          roles={roles}
          pending={pending}
          drafts={data.canManage ? drafts : undefined}
          onAccount={(id) => {
            onAccount(id);
            jumpTo(picker.current);
          }}
        />
      ) : (
        <AccountReview
          key={account.id}
          account={account}
          roles={roles}
          canManage={data.canManage}
          draft={draft}
          remember={(value) => remember(account.id, value)}
          pending={pending}
          onPicker={() => jumpTo(picker.current)}
          onSave={(input, reportError) => {
            if (!data.canManage || pending || account.id !== input.accountId) return;
            start(async () => {
              try {
                const result = await assignAccountRoles(input);
                if (!result.success) {
                  reportError(result.message);
                  toast.error(result.message);
                  return;
                }
                remember(account.id);
                toast.success(result.message);
                router.refresh();
              } catch {
                const message = "Chưa xác nhận được kết quả lưu. Hãy kiểm tra lại tài khoản.";
                reportError(message);
                toast.error(message);
              }
            });
          }}
        >
          {children}
        </AccountReview>
      )}
    </div>
  );
}

type AssignmentInput = { accountId: number; roleIds: number[]; version: string };
function AccountReview({
  account,
  roles,
  canManage,
  draft,
  remember,
  onSave,
  pending,
  children,
  onPicker,
}: {
  account: Account;
  roles: Map<number, Role>;
  canManage: boolean;
  draft?: Draft;
  remember: (value?: Draft) => void;
  onSave: (input: AssignmentInput, reportError: (message: string) => void) => void;
  pending: boolean;
  children: AssignmentProps["children"];
  onPicker: () => void;
}) {
  const summary = useRef<HTMLElement>(null);
  const impact = useRef<HTMLDivElement>(null);
  const original = draft?.original ?? account.roleIds;
  const ids = draft?.ids ?? original;
  const version = draft?.version ?? account.version;
  const form = useForm<AssignmentInput>({
    resolver: zodResolver(RoleAssignmentSchema, {
      path: [],
      async: true,
      errorMap: (issue) => ({
        message:
          issue.code === "too_big"
            ? `Mỗi tài khoản có tối đa ${issue.maximum} vai trò.`
            : "Danh sách vai trò chưa hợp lệ.",
      }),
    }),
    values: { accountId: account.id, roleIds: ids, version },
  });
  const selected = ids.flatMap((id) => roles.get(id) ?? []);
  const before = original.flatMap((id) => roles.get(id) ?? []);
  const removed = before.filter((role) => !ids.includes(role.id));
  const changed = Boolean(draft);
  const disabled = !canManage || pending;

  function reset() {
    form.clearErrors();
    remember();
  }
  function toggle(id: number) {
    if (disabled) return;
    const next = toggleAssignment(original, ids, id);
    if (next.length === original.length && next.every((value, i) => value === original[i])) return reset();
    form.clearErrors();
    remember({ version, original, ids: next });
  }

  return (
    <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1.8fr)_minmax(340px,1fr)]">
      <div className="min-w-0 space-y-3">
        {children({ ids, toggle, disabled })}
        <div className={cn(panel, "sticky bottom-2 z-10 flex items-center gap-1 p-1.5 shadow-md lg:hidden")}>
          <Button
            className="h-10 min-w-0 flex-1 px-1 text-[13px]"
            variant="ghost"
            onClick={() => jumpTo(summary.current)}
          >
            {canManage ? "Đã chọn" : "Đã gán"} {ids.length}
            <ChevronRight aria-hidden />
          </Button>
          <Button className="h-10 min-w-0 flex-1 px-1 text-[13px]" onClick={() => jumpTo(impact.current)}>
            {changed ? "Xem thay đổi" : "Xem quyền"}
          </Button>
        </div>
      </div>
      <aside
        aria-label="Vai trò của tài khoản"
        tabIndex={-1}
        ref={summary}
        className={cn(
          panel,
          "scroll-mt-20 focus-visible:outline-ring lg:sticky lg:top-20 lg:flex lg:max-h-[calc(100dvh-6rem)] lg:flex-col",
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
          <div className="min-w-0">
            <h2 className="font-semibold" aria-live="polite">
              {canManage ? "Đã chọn" : "Đã gán"}{" "}
              <span className="rounded-md bg-muted px-2 py-1 text-xs font-medium tabular-nums text-muted-foreground">
                {ids.length}
              </span>
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {account.name} · {account.username}
            </p>
          </div>
          {canManage && (
            <Button
              size="sm"
              variant="ghost"
              className="h-10 text-xs"
              disabled={pending || !changed}
              onClick={reset}
            >
              <RotateCcw aria-hidden />
              Hoàn tác
            </Button>
          )}
        </div>
        <div className="lg:min-h-0 lg:overflow-y-auto">
          {!account.active && (
            <p className="px-4 pt-3 text-sm text-warning-ink">
              Tài khoản đang ngừng truy cập. Gán vai trò không mở lại tài khoản.
            </p>
          )}
          <div className="space-y-1 p-4">
            {!ids.length && <p className="text-sm text-muted-foreground">Chưa gán vai trò</p>}
            {selected.map((role) => (
              <div key={role.id} className="flex min-h-9 items-center gap-2 text-sm">
                <span className="min-w-0 font-medium">{role.name}</span>
                {!original.includes(role.id) && (
                  <span className="shrink-0 rounded-md bg-status-complete-soft px-2 py-0.5 text-xs text-status-complete-ink">
                    Mới
                  </span>
                )}
                {canManage && (
                  <Button
                    size="icon-lg"
                    variant="ghost"
                    className="ml-auto text-muted-foreground sm:size-9"
                    aria-label={"Gỡ " + role.name}
                    disabled={pending}
                    onClick={() => toggle(role.id)}
                  >
                    <X aria-hidden />
                  </Button>
                )}
              </div>
            ))}
            {removed.map((role) => (
              <div key={role.id} className="flex items-center gap-2 text-sm text-negative-ink">
                <span className="min-w-0 line-through">{role.name}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="ml-auto h-10 text-xs"
                  disabled={pending}
                  aria-label={"Khôi phục " + role.name}
                  onClick={() => toggle(role.id)}
                >
                  Khôi phục
                </Button>
              </div>
            ))}
          </div>
          <div
            ref={impact}
            tabIndex={-1}
            className="scroll-mt-20 border-t bg-muted/25 p-4 focus-visible:outline-ring"
          >
            <Impact before={before} after={selected} changed={changed} />
          </div>
        </div>
        {canManage && (
          <Form {...form}>
            <form
              noValidate
              className="border-t p-4"
              onSubmit={form.handleSubmit((input) => {
                if (!changed || disabled) return;
                onSave(input, (message) => form.setError("root", { message }));
              })}
            >
              <FormField
                control={form.control}
                name="roleIds"
                render={() => (
                  <FormItem>
                    <FormMessage className="text-negative-ink" />
                    {form.formState.errors.root && (
                      <p role="alert" className="text-sm text-negative-ink">
                        {form.formState.errors.root.message}
                      </p>
                    )}
                    <Button tone="info" className="h-10 w-full" disabled={pending || !changed} type="submit">
                      {pending ? (
                        <>
                          <LoaderCircle className="animate-spin" aria-hidden />
                          Đang lưu…
                        </>
                      ) : (
                        "Lưu phân quyền"
                      )}
                    </Button>
                  </FormItem>
                )}
              />
            </form>
          </Form>
        )}
        <Button variant="ghost" className="mx-4 mb-2 h-10 lg:hidden" onClick={onPicker}>
          Quay lại chọn tài khoản
        </Button>
      </aside>
    </div>
  );
}
