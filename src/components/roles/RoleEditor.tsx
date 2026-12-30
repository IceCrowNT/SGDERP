"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch, type Control } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { RadioGroup } from "radix-ui";
import { ArrowLeft, Check, ChevronRight, Search } from "lucide-react";
import { toast } from "sonner";
import { getRoles, saveRole } from "@/actions/role";
import { RoleSchema, type RoleInput } from "@/lib/validations/role";
import { matrixKey } from "./role-browser-data";
import { matchesSearchText } from "@/lib/search-text";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage,
  FormRequiredHint,
} from "@/components/ui/form";
import {
  groups,
  rows,
  groupHints,
  isPaymentPermission,
  levelText,
  permissionChanges,
  rowHelp,
  type PermissionRow,
} from "./permission-groups";
import { moduleHelp } from "./permission-help";

type Role = Extract<
  Awaited<ReturnType<typeof getRoles>>,
  { success: true }
>["roles"][number];

function PermissionControl({
  row,
  control,
  disabled,
}: {
  row: PermissionRow;
  control: Control<RoleInput>;
  disabled: boolean;
}) {
  const title = row.id + "-title";
  const help = row.id + "-help";
  if (row.type === "action" || isPaymentPermission(row)) {
    const grantedLevel = row.type === "module" ? row.module.levels[1] : "MANAGE";
    return (
      <FormField
        control={control}
        name={
          row.type === "action" ? row.field : `permissions.${row.module.code}`
        }
        render={({ field }) => {
          const choices: readonly string[] = Array.isArray(field.value)
            ? field.value
            : [];
          const checked =
            row.type === "action"
              ? choices.includes(row.action)
              : field.value === grantedLevel;
          return (
            <label className="flex min-h-10 cursor-pointer items-start gap-3">
              <Checkbox
                disabled={disabled}
                checked={checked}
                aria-labelledby={title}
                aria-describedby={help}
                onCheckedChange={(next) => {
                  if (row.type === "module")
                    field.onChange(next ? grantedLevel : "NONE");
                  else
                    field.onChange(
                      next
                        ? [...choices, row.action]
                        : choices.filter((choice) => choice !== row.action),
                    );
                }}
                className="mt-1"
              />
              <span>
                <span id={title} className="block font-medium">
                  {row.label}
                </span>
                <span
                  id={help}
                  className="mt-1 block text-sm text-muted-foreground"
                >
                  {rowHelp(row)}
                </span>
              </span>
            </label>
          );
        }}
      />
    );
  }
  return (
    <FormField
      control={control}
      name={`permissions.${row.module.code}`}
      render={({ field }) => (
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span id={title} className="font-medium">
              {row.label}
            </span>
            <RadioGroup.Root
              value={field.value}
              onValueChange={field.onChange}
              disabled={disabled}
              aria-labelledby={title}
              aria-describedby={help}
              className="inline-flex max-w-full flex-wrap rounded-lg border p-0.5"
            >
              {row.module.levels.map((level) => (
                <RadioGroup.Item
                  key={level}
                  value={level}
                  className="inline-flex min-h-10 items-center gap-1 rounded-md px-2 text-sm focus-visible:outline-ring data-[state=checked]:bg-primary/10 data-[state=checked]:font-semibold data-[state=checked]:text-primary"
                >
                  <RadioGroup.Indicator>
                    <Check className="size-4" aria-hidden="true" />
                  </RadioGroup.Indicator>
                  {levelText(row, level)}
                </RadioGroup.Item>
              ))}
            </RadioGroup.Root>
          </div>
          <div
            id={help}
            className="mt-2 space-y-1 text-sm text-muted-foreground"
          >
            {Object.entries(moduleHelp[row.module.code]).map(
              ([level, effect]) => (
                <p key={level}>
                  <strong className="font-medium text-foreground">
                    {levelText(row, level === "VIEW" ? "VIEW" : "MANAGE")}
                  </strong>{" "}
                  · {effect}
                </p>
              ),
            )}
          </div>
        </div>
      )}
    />
  );
}

export function RoleEditor({
  role,
  canManage,
  existing = [],
}: {
  existing?: { name: string; code: string; key: string }[];
  role: Role | null;
  canManage: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [group, setGroup] = useState<string>(groups[0]);
  const [query, setQuery] = useState("");
  const [target, setTarget] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(!role);
  const [initial] = useState<RoleInput>(() => ({
    id: role?.id,
    version: role?.version,
    code: role?.code ?? "",
    name: role?.name ?? "",
    description: role?.description ?? "",
    workflowActions: role?.workflowActions ?? [],
    aiActions: role?.aiActions ?? [],
    taskActions: role?.taskActions ?? [],
    annualPlanActions: role?.annualPlanActions ?? [],
    contractActions: role?.contractActions ?? [],
    permissions: {
      SUPPLIERS: role?.permissions.SUPPLIERS === "MANAGE" ? "MANAGE" : "NONE",
      PAYMENT_ACCOUNTANT:
        role?.permissions.PAYMENT_ACCOUNTANT === "MANAGE" ? "MANAGE" : "NONE",
      PAYMENT_CHIEF:
        role?.permissions.PAYMENT_CHIEF === "MANAGE" ? "MANAGE" : "NONE",
      PAYMENT_CFO:
        role?.permissions.PAYMENT_CFO === "MANAGE" ? "MANAGE" : "NONE",
      PAYMENT_DIRECTOR:
        role?.permissions.PAYMENT_DIRECTOR === "MANAGE" ? "MANAGE" : "NONE",
      PAYMENT_CREATE:
        role?.permissions.PAYMENT_CREATE === "MANAGE" ? "MANAGE" : "NONE",
      PAYMENT_VIEW_ALL:
        role?.permissions.PAYMENT_VIEW_ALL === "VIEW" ? "VIEW" : "NONE",
      ACCOUNTING_SOP: role?.permissions.ACCOUNTING_SOP ?? "NONE",
      ASSETS: role?.permissions.ASSETS ?? "NONE",
      DOCUMENT_COLLAB:
        role?.permissions.DOCUMENT_COLLAB === "MANAGE" ? "MANAGE" : "NONE",
      DOCUMENTS: role?.permissions.DOCUMENTS ?? "NONE",
      INVENTORY: role?.permissions.INVENTORY ?? "NONE",
      LOCATIONS: role?.permissions.LOCATIONS ?? "NONE",
      HR: role?.permissions.HR ?? "NONE",
      HR_LEAVE: role?.permissions.HR_LEAVE === "MANAGE" ? "MANAGE" : "NONE",
      ACCOUNTS: role?.permissions.ACCOUNTS === "MANAGE" ? "MANAGE" : "NONE",
      ROLES: role?.permissions.ROLES ?? "NONE",
      AUDIT: role?.permissions.AUDIT === "VIEW" ? "VIEW" : "NONE",
    },
  }));
  const form = useForm<RoleInput>({
    resolver: zodResolver(RoleSchema),
    defaultValues: initial,
  });
  const draft = useWatch({ control: form.control, defaultValue: initial });
  const grants = {
    ...draft,
    permissions: draft.permissions ?? initial.permissions,
  };
  const changes = permissionChanges(initial, grants);
  const signature = !role && changes.length ? matrixKey(grants) : "";
  const matchesExisting = existing.filter(item => item.key === signature);
  const increased = changes.filter((change) => change.increase).length;
  const metadataChanged =
    draft.name !== initial.name ||
    draft.code !== initial.code ||
    draft.description !== initial.description;
  const dirty = changes.length > 0 || metadataChanged;
  const searching = query.trim().length > 0;
  const visibleRows = rows.filter((row) => row.group === group);
  const matches = searching
    ? rows.filter((row) =>
        matchesSearchText(
          [row.group, row.section, row.label, rowHelp(row)].join(" "),
          query,
        ),
      )
    : [];
  const sections = [...new Set(visibleRows.map((row) => row.section))];

  useEffect(() => {
    if (!target || searching) return;
    const element = document.getElementById("permission-" + target);
    element?.focus({ preventScroll: true });
    element?.scrollIntoView({ block: "nearest" });
  }, [target, searching]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const guardLink = (event: MouseEvent) => {
      if (
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey ||
        !(event.target instanceof Element)
      )
        return;
      const link = event.target.closest<HTMLAnchorElement>("a[href]");
      if (
        link &&
        link.target !== "_blank" &&
        link.href !== location.href &&
        !window.confirm("Bỏ thay đổi chưa lưu và rời trang?")
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", guardLink, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", guardLink, true);
    };
  }, [dirty]);

  function leave() {
    if (!dirty || window.confirm("Bỏ thay đổi chưa lưu và trở về danh sách?"))
      router.push("/roles");
  }
  function selectGroup(next: string) {
    setGroup(next);
    setQuery("");
    setTarget("");
  }
  function openResult(row: PermissionRow) {
    setGroup(row.group);
    setQuery("");
    setTarget(row.id);
  }

  return (
    <Form {...form}>
      <form
        noValidate
        className="mx-auto flex min-h-[calc(100dvh-7rem)] max-w-screen-2xl flex-col gap-3"
        onSubmit={form.handleSubmit(
          (values) => {
            if (!canManage || pending) return;
            start(async () => {
              setError("");
              try {
                const result = await saveRole(values);
                if (!result.success) {
                  setError(result.message);
                  if (result.fieldErrors) {
                    setDetailsOpen(true);
                    for (const [key, messages] of Object.entries(
                      result.fieldErrors,
                    )) {
                      if (messages?.[0])
                        form.setError(key as keyof RoleInput, {
                          message: messages[0],
                        });
                    }
                  }
                  return;
                }
                toast.success(result.message);
                router.replace("/roles");
              } catch {
                setError(
                  "Không nhận được kết quả lưu. Kiểm tra kết nối và thử lại.",
                );
              }
            });
          },
          () => {
            setDetailsOpen(true);
            setError("");
          },
        )}
      >
        <header className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={leave}
          >
            <ArrowLeft />
            Danh sách vai trò
          </Button>
          <h1 className="text-xl font-semibold">
            {role
              ? `${canManage ? "Sửa" : "Xem"} vai trò · ${role.name}`
              : "Thêm vai trò"}
          </h1>
        </header>
        <details
          open={detailsOpen}
          onToggle={(event) => setDetailsOpen(event.currentTarget.open)}
          className="rounded-xl border bg-card px-4 py-2"
        >
          <summary className="cursor-pointer text-sm font-medium">
            Thông tin vai trò
          </summary>
          <fieldset disabled={pending} className="mt-3 space-y-3">
            <FormRequiredHint />
            <div className="grid gap-4 sm:grid-cols-2">
              {(
                [
                  ["code", "Mã vai trò"],
                  ["name", "Tên vai trò"],
                ] as const
              ).map(([name, label]) => (
                <FormField
                  key={name}
                  control={form.control}
                  name={name}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel required={name === "name" || !role}>
                        {label}
                      </FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          aria-required={name === "name" || !role}
                          readOnly={
                            !canManage || (name === "code" && Boolean(role))
                          }
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              ))}
            </div>
            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Mô tả</FormLabel>
                  <FormControl>
                    <Textarea {...field} readOnly={!canManage} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </fieldset>
        </details>
        {matchesExisting.length > 0 && (
          <div role="status" className="rounded-lg bg-warning/10 p-3 text-sm text-warning-ink [overflow-wrap:anywhere]">
            <p className="font-medium">Đã có {matchesExisting.length} vai trò cùng bộ quyền trong ma trận</p>
            <p>{matchesExisting.slice(0, 3).map(item => item.name + " (" + item.code + ")").join(" · ")}</p>
            {matchesExisting.length > 3 && (
              <details>
                <summary className="cursor-pointer py-2">Xem thêm {matchesExisting.length - 3} vai trò</summary>
                <ul className="max-h-40 overflow-y-auto">
                  {matchesExisting.slice(3).map(item => <li key={item.code}>{item.name} ({item.code})</li>)}
                </ul>
              </details>
            )}
            <p>Bạn có thể dùng lại vai trò có sẵn hoặc tiếp tục tạo mới.</p>
          </div>
        )}
        <div className="grid flex-1 content-start gap-4 lg:grid-cols-[230px_minmax(0,1fr)]">
          <aside className="min-w-0 space-y-3 rounded-xl border bg-card p-3 lg:self-start">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-3 size-4 text-muted-foreground" />
              <Input
                type="search"
                className="h-10 pl-8"
                aria-label="Tìm quyền trong mọi phân hệ"
                placeholder="Tìm quyền…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    if (matches.length === 1) openResult(matches[0]);
                  }
                  if (event.key === "Escape") setQuery("");
                }}
              />
            </div>
            <nav aria-label="Phân hệ quyền" className="hidden lg:grid">
              {groups.map((item) => (
                <Button
                  type="button"
                  key={item}
                  aria-current={
                    !searching && item === group ? "true" : undefined
                  }
                  variant="ghost"
                  className="h-10 justify-start aria-[current=true]:bg-primary/10 aria-[current=true]:text-primary"
                  onClick={() => selectGroup(item)}
                >
                  {item}
                </Button>
              ))}
            </nav>
            <div className="lg:hidden">
              <Select value={group} onValueChange={selectGroup}>
                <SelectTrigger aria-label="Chọn phân hệ" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {groups.map((item) => (
                    <SelectItem key={item} value={item}>
                      {item}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </aside>
          <section
            className="min-w-0 space-y-3"
            aria-label={searching ? "Kết quả tìm quyền" : "Quyền của phân hệ"}
          >
            <h2 className="text-lg font-semibold">
              {searching ? `Kết quả tìm quyền (${matches.length})` : group}
            </h2>
            {searching ? (
              <div className="divide-y rounded-xl border bg-card">
                {matches.map((row) => (
                  <Button
                    key={row.id}
                    type="button"
                    variant="ghost"
                    onClick={() => openResult(row)}
                    className="flex h-auto min-h-12 w-full justify-between whitespace-normal p-3 text-left"
                  >
                    <span>
                      <span className="block font-normal text-muted-foreground">
                        {row.group}
                        {row.section !== row.group && " › " + row.section}
                      </span>
                      {row.label}
                    </span>
                    <ChevronRight />
                  </Button>
                ))}
                {!matches.length && (
                  <p className="p-4 text-sm text-muted-foreground">
                    Không tìm thấy quyền phù hợp.
                  </p>
                )}
              </div>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  “Không cấp” chỉ áp dụng cho vai trò này. Tài khoản vẫn hưởng
                  quyền từ các vai trò khác.
                </p>
                {groupHints[group] && (
                  <p className="text-sm text-muted-foreground">
                    {groupHints[group]}
                  </p>
                )}
                {sections.map((section) => (
                  <div
                    key={section}
                    className="divide-y rounded-xl border bg-card"
                  >
                    {section !== group && (
                      <h3 className="px-4 py-3 font-semibold">{section}</h3>
                    )}
                    {visibleRows
                      .filter((row) => row.section === section)
                      .map((row) => (
                        <div
                          key={row.id}
                          id={"permission-" + row.id}
                          tabIndex={-1}
                          className="scroll-my-24 p-4 focus-visible:outline-ring"
                        >
                          <PermissionControl
                            row={row}
                            control={form.control}
                            disabled={!canManage || pending}
                          />
                        </div>
                      ))}
                  </div>
                ))}
              </>
            )}
          </section>
        </div>
        {Boolean(role?.retainedPermissions.length) && (
          <details className="text-sm text-muted-foreground">
            <summary className="cursor-pointer">
              Quyền cũ được giữ nguyên ({role?.retainedPermissions.length})
            </summary>
            <p className="my-2">
              Các quyền ngoài ma trận hiện hành chưa chỉnh tại đây.
            </p>
            <ul className="list-disc pl-5">
              {role?.retainedPermissions.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </details>
        )}
        <footer className="sticky bottom-0 z-10 rounded-xl border bg-card px-3 py-2 shadow-sm">
          {error && (
            <p role="alert" className="mb-2 text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 text-sm">
              <span className="text-muted-foreground">
                {role?.accountCount ?? 0} tài khoản đang gắn vai trò
              </span>
              {dirty && (
                <details className="mt-1">
                  <summary className="cursor-pointer font-medium">
                    Cấp {increased} · Thu hồi {changes.length - increased}
                    {metadataChanged && " · Sửa thông tin"}
                  </summary>
                  <div className="mt-2 max-h-[28dvh] overflow-auto">
                    {changes.map(({ row, from, to }) => (
                      <p key={row.id}>
                        {row.group} › {row.label} · {levelText(row, from)} →{" "}
                        {levelText(row, to)}
                      </p>
                    ))}
                    {metadataChanged && (
                      <p>Thông tin nhận diện hoặc mô tả vai trò đã thay đổi.</p>
                    )}
                  </div>
                </details>
              )}
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={leave}
              >
                {canManage ? "Hủy" : "Đóng"}
              </Button>
              {canManage && (
                <Button tone="info" type="submit" disabled={pending || (!!role && !dirty)}>
                  {pending ? "Đang lưu…" : "Lưu thay đổi"}
                </Button>
              )}
            </div>
          </div>
        </footer>
      </form>
    </Form>
  );
}
