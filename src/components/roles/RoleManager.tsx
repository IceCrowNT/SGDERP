"use client";
import { TASK_ACTIONS, TASK_LABELS, type TaskAction } from "@/lib/support-task";
import { useState, useTransition, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { ShieldCheck, Plus, Search, Users, LockKeyhole, SlidersHorizontal, ArrowRight, KeyRound, Trash2 } from "lucide-react";
import {
  getRoles,
  saveRole,
  deleteRole,
  assignAccountRoles,
} from "@/actions/role";
import { RoleSchema, type RoleInput } from "@/lib/validations/role";
import {
  ROLE_MODULES,
  LEVEL_LABELS,
  WORKFLOW_ACTIONS,
  WORKFLOW_LABELS,
  type WorkflowAction,
  AI_ACTIONS,
  AI_LABELS,
  type AiAction,
} from "@/lib/role-catalog";
import type { PermissionLevel } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage,
  FormRequiredHint,
} from "@/components/ui/form";

type Data = Extract<Awaited<ReturnType<typeof getRoles>>, { success: true }>;
type Role = Data["roles"][number];
type Account = Data["accounts"][number];
function effective(roles: Role[], ids: number[]) {
  const levels: Record<string, PermissionLevel> = {};
  for (const role of roles.filter((r) => ids.includes(r.id)))
    for (const [module, level] of Object.entries(role.permissions)) {
      if (
        level === "MANAGE" ||
        (level === "VIEW" && levels[module] !== "MANAGE")
      )
        levels[module] = level;
    }
  return levels;
}
function PermissionSummary({
  levels,
  actions = [],
  ai = [],
  tasks = [],
}: {
  actions?: WorkflowAction[];
  ai?: AiAction[];
  tasks?: TaskAction[];
  levels: Record<string, PermissionLevel>;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {tasks.map(a => <Badge key={a} variant="secondary">Công việc: {TASK_LABELS[a]}</Badge>)}
      {ai.map(a => <Badge key={a} variant="secondary">{AI_LABELS[a]}</Badge>)}
      {actions.map((a) => (
        <Badge key={a} variant="secondary">
          Quy trình: {WORKFLOW_LABELS[a]}
        </Badge>
      ))}
      {ROLE_MODULES.map((m) =>
        levels[m.code] && levels[m.code] !== "NONE" ? (
          <Badge variant="secondary" key={m.code}>
            {m.label}: {m.code === "DOCUMENT_COLLAB" ? "Chỉnh sửa" : LEVEL_LABELS[levels[m.code]]}
          </Badge>
        ) : null,
      )}
      {!tasks.length && !actions.length && !ai.length &&
        !ROLE_MODULES.some(
          (m) => levels[m.code] && levels[m.code] !== "NONE",
        ) && (
          <span className="text-sm text-muted-foreground">
            Có dashboard và hồ sơ cá nhân. Chưa có quyền nghiệp vụ.
          </span>
        )}
    </div>
  );
}
const subscribe = () => () => {};
export function RoleManager({ data }: { data: Data }) {
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Role | null | undefined>();
  const [removing, setRemoving] = useState<Role | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const router = useRouter();
  const matches = (value: string) =>
    value
      .toLocaleLowerCase("vi")
      .includes(search.trim().toLocaleLowerCase("vi"));
  return (
    <div className="space-y-6 min-w-0">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <ShieldCheck className="text-primary" />
            Vai trò và phân quyền
          </h1>
          <p className="text-muted-foreground mt-2 text-sm">
            {data.roles.length} vai trò · {data.accounts.length} tài khoản
          </p>
        </div>
        {data.canManage && (
          <Button
            className="h-10"
            disabled={!ready}
            onClick={() => setEditing(null)}
          >
            <Plus />
            Thêm vai trò
          </Button>
        )}
      </div>
      <div className="grid grid-cols-3 gap-2 sm:gap-3" aria-label="Tổng quan vai trò">
        {[
          { label: "Vai trò tùy chỉnh", value: data.roles.filter((r) => !r.system).length, icon: SlidersHorizontal },
          { label: "Vai trò hệ thống", value: data.roles.filter((r) => r.system).length, icon: LockKeyhole },
          { label: "Tài khoản đã gán vai trò", value: data.accounts.filter((a) => a.roleIds.length > 0).length, icon: Users },
        ].map(({ label, value, icon: Icon }) => (
          <div key={label} className="flex flex-col items-start gap-2 rounded-xl border bg-card p-3 sm:flex-row sm:items-center sm:gap-3 sm:p-4">
            <span className="hidden rounded-xl bg-primary/10 p-3 text-primary sm:block"><Icon className="size-5" aria-hidden="true" /></span>
            <div><p className="text-2xl font-semibold tabular-nums">{value}</p><p className="text-xs text-muted-foreground sm:text-sm">{label}</p></div>
          </div>
        ))}
      </div>
      <details className="rounded-xl border bg-muted/20 px-4 py-3 text-sm">
        <summary className="cursor-pointer font-medium focus-visible:outline-ring">Cách cấp quyền và xóa vai trò</summary>
        <div className="mt-3 space-y-3">
          <ol className="flex flex-wrap items-center gap-2" aria-label="Quan hệ phân quyền">
            <li className="flex items-center gap-2"><Users className="size-4" aria-hidden="true" />Tài khoản</li>
            <li className="flex items-center gap-2"><ArrowRight className="size-4" aria-hidden="true" /><ShieldCheck className="size-4" aria-hidden="true" />Vai trò</li>
            <li className="flex items-center gap-2"><ArrowRight className="size-4" aria-hidden="true" /><KeyRound className="size-4" aria-hidden="true" />Quyền sử dụng</li>
          </ol>
          <p className="text-muted-foreground">Vai trò tùy chỉnh được xóa sau khi gỡ khỏi mọi tài khoản. Vai trò hệ thống được giữ lại.</p>
          <p className="text-muted-foreground">Chức vụ và người phụ trách phòng được quản lý riêng. Quyền nhân sự áp dụng trong công ty; quyền quy trình còn phụ thuộc hồ sơ và người được giao.</p>
          {data.canManage && <Link href="/workflows" className="inline-flex items-center gap-2 text-primary">Mở quy trình <ArrowRight className="size-4" aria-hidden="true" /></Link>}
        </div>
      </details>
      <div className="relative max-w-xl">
        <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
        <Input
          className="pl-9 h-10"
          aria-label="Tìm vai trò hoặc tài khoản"
          placeholder="Tìm tên, mã vai trò hoặc tài khoản…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <Tabs defaultValue="roles">
        <TabsList>
          <TabsTrigger value="roles" disabled={!ready}>
            Danh sách vai trò
          </TabsTrigger>
          <TabsTrigger value="accounts" disabled={!ready}>
            Quyền của tài khoản
          </TabsTrigger>
        </TabsList>
        <TabsContent value="roles" className="grid grid-cols-1 gap-4 mt-4 lg:grid-cols-2 2xl:grid-cols-3">
          {data.roles
            .filter((r) => matches(`${r.name} ${r.code}`))
            .map((role) => (
              <section
                key={role.id}
                className="flex min-w-0 flex-col rounded-xl border bg-card p-4"
              >
                <div className="flex items-start gap-3">
                  <span className="rounded-lg bg-muted p-2 text-primary"><ShieldCheck className="size-5" aria-hidden="true" /></span>
                  <div className="min-w-0 flex-1">
                    <h2 className="font-semibold break-words">{role.name}</h2>
                    <p className="text-xs text-muted-foreground break-all">{role.code}</p>
                  </div>
                  {role.system && <Badge variant="secondary" className="shrink-0"><LockKeyhole className="size-3" aria-hidden="true" /> Hệ thống</Badge>}
                </div>
                <div className="my-4 flex items-center gap-2 text-sm text-muted-foreground">
                  <Users className="size-4" aria-hidden="true" />
                  {role.accountCount} tài khoản
                </div>
                <PermissionSummary levels={role.permissions} actions={role.workflowActions} ai={role.aiActions} tasks={role.taskActions} />
                {role.description && (
                  <details className="mt-3 text-sm text-muted-foreground">
                    <summary className="cursor-pointer focus-visible:outline-ring">Mô tả vai trò</summary>
                    <p className="mt-2 break-words">{role.description}</p>
                  </details>
                )}
                <div className="mt-auto pt-4">
                  <div className="flex flex-wrap gap-2 border-t pt-3">
                    <Button
                      variant="outline"
                      className="h-10"
                      disabled={!ready}
                      onClick={() => setEditing(role)}
                      aria-label={`${data.canManage ? "Sửa" : "Xem"} vai trò ${role.name}`}
                    >
                      <SlidersHorizontal className="size-4" aria-hidden="true" />
                      {data.canManage ? "Sửa quyền" : "Xem quyền"}
                    </Button>
                    {data.canManage && !role.system && (
                      <Button
                        variant="outline"
                        className="h-10 text-destructive"
                        disabled={!ready}
                        onClick={() => { setError(""); setRemoving(role); }}
                        aria-label={`Xóa vai trò ${role.name}`}
                      >
                        <Trash2 className="size-4" aria-hidden="true" /> Xóa
                      </Button>
                    )}
                  </div>
                  {role.system && <p className="mt-2 text-xs text-muted-foreground">Vai trò hệ thống · Không thể xóa</p>}
                </div>
              </section>
            ))}
          {!data.roles.some((r) => matches(`${r.name} ${r.code}`)) && (
            <p className="p-6 text-muted-foreground">Không tìm thấy vai trò.</p>
          )}
        </TabsContent>
        <TabsContent value="accounts" className="space-y-3 mt-4">
          {data.accounts
            .filter((a) => matches(`${a.name} ${a.username}`))
            .map((a) => (
              <section
                className="rounded-xl border bg-card p-4 space-y-3"
                key={a.id}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:justify-between">
                  <div>
                    <h2 className="font-semibold">{a.name}</h2>
                    <p className="text-sm text-muted-foreground">
                      {a.username} ·{" "}
                      {a.active ? "Được đăng nhập" : "Đang khóa / đã nghỉ việc"}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    className="h-10"
                    onClick={() => setAccount(a)}
                    aria-label={`Vai trò của ${a.username}`}
                  >
                    {data.canManage ? "Gán vai trò" : "Xem quyền"}
                  </Button>
                </div>
                <p className="text-sm">
                  {data.roles
                    .filter((r) => a.roleIds.includes(r.id))
                    .map((r) => r.name)
                    .join(" · ") || "Chưa gán vai trò"}
                </p>
                <PermissionSummary
                  levels={effective(data.roles, a.roleIds)}
                  tasks={[...new Set(data.roles.filter(r => a.roleIds.includes(r.id)).flatMap(r => r.taskActions))]}
                  ai={[...new Set(data.roles.filter(r => a.roleIds.includes(r.id)).flatMap(r => r.aiActions))]}
                  actions={[
                    ...new Set(
                      data.roles
                        .filter((r) => a.roleIds.includes(r.id))
                        .flatMap((r) => r.workflowActions),
                    ),
                  ]}
                />
              </section>
            ))}
          {!data.accounts.some((a) => matches(`${a.name} ${a.username}`)) && (
            <p className="p-6 text-muted-foreground">
              Không tìm thấy tài khoản.
            </p>
          )}
        </TabsContent>
      </Tabs>
      <Dialog
        open={editing !== undefined}
        onOpenChange={(open) => {
          if (!open) setEditing(undefined);
        }}
      >
        <DialogContent className="w-[95vw] sm:max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editing ? "Thông tin vai trò" : "Thêm vai trò"}
            </DialogTitle>
            <DialogDescription>
              Thay đổi quyền áp dụng cho {editing?.accountCount ?? 0} tài khoản
              đang gắn vai trò này.
            </DialogDescription>
          </DialogHeader>
          {editing !== undefined && (
            <RoleForm
              role={editing}
              canManage={data.canManage}
              done={() => {
                setEditing(undefined);
                router.refresh();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(removing)}
        onOpenChange={(open) => {
          if (!pending && !open) setRemoving(null);
        }}
      >
        <DialogContent className="w-[95vw] sm:max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Xóa vai trò</DialogTitle>
            <DialogDescription>
              {removing?.accountCount
                ? `“${removing.name}” đang được ${removing.accountCount} tài khoản sử dụng. Gỡ vai trò khỏi các tài khoản bên dưới trước khi xóa.`
                : `Xóa “${removing?.name}”? Vai trò này chưa được gán cho tài khoản nào.`}
            </DialogDescription>
          </DialogHeader>
          {removing && removing.accountCount > 0 && (
            <ul className="space-y-2" aria-label="Tài khoản đang dùng vai trò">
              {data.accounts.filter((a) => a.roleIds.includes(removing.id)).map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
                  <div className="min-w-0"><p className="font-medium break-words">{a.name}</p><p className="text-sm text-muted-foreground break-all">{a.username}</p></div>
                  <Button variant="outline" className="h-10" onClick={() => { setRemoving(null); setAccount(a); }} aria-label={`Đổi vai trò của ${a.username}`}>Đổi vai trò</Button>
                </li>
              ))}
            </ul>
          )}
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          )}
          <div className="flex gap-2 justify-end">
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => setRemoving(null)}
            >
              Hủy
            </Button>
            <Button
              variant="destructive"
              disabled={pending || Boolean(removing?.accountCount)}
              onClick={() =>
                start(async () => {
                  if (!removing) return;
                  const r = await deleteRole({
                    id: removing.id,
                    version: removing.version,
                  });
                  if (!r.success) {
                    setError(r.message);
                    toast.error(r.message);
                    return;
                  }
                  toast.success(r.message);
                  setRemoving(null);
                  router.refresh();
                })
              }
            >
              {pending ? "Đang xóa…" : "Xác nhận xóa"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(account)}
        onOpenChange={(open) => {
          if (!open) setAccount(null);
        }}
      >
        <DialogContent className="w-[95vw] sm:max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Vai trò của tài khoản</DialogTitle>
            <DialogDescription>
              {account?.name} · {account?.username}
            </DialogDescription>
          </DialogHeader>
          {account && (
            <AssignmentForm
              account={account}
              roles={data.roles}
              canManage={data.canManage}
              done={() => {
                setAccount(null);
                router.refresh();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
function RoleForm({
  role,
  canManage,
  done,
}: {
  role: Role | null;
  canManage: boolean;
  done: () => void;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const form = useForm<RoleInput>({
    resolver: zodResolver(RoleSchema),
    defaultValues: {
      id: role?.id,
      version: role?.version,
      code: role?.code ?? "",
      name: role?.name ?? "",
      description: role?.description ?? "",
      workflowActions: role?.workflowActions ?? [],
      aiActions: role?.aiActions ?? [],
      taskActions: role?.taskActions ?? [],
      permissions: {
        ASSETS: role?.permissions.ASSETS ?? "NONE",
        DOCUMENT_COLLAB: role?.permissions.DOCUMENT_COLLAB === "MANAGE" ? "MANAGE" : "NONE",
        DOCUMENTS: role?.permissions.DOCUMENTS ?? "NONE",
        INVENTORY: role?.permissions.INVENTORY ?? "NONE",
        LOCATIONS: role?.permissions.LOCATIONS ?? "NONE",
        HR: role?.permissions.HR ?? "NONE",
        ACCOUNTS: role?.permissions.ACCOUNTS === "MANAGE" ? "MANAGE" : "NONE",
        ROLES: role?.permissions.ROLES ?? "NONE",
        AUDIT: role?.permissions.AUDIT === "VIEW" ? "VIEW" : "NONE",
      },
    },
  });
  return (
    <Form {...form}>
      <form
        noValidate
        className="space-y-4"
        onSubmit={form.handleSubmit(
          (v) =>
            start(async () => {
              setError("");
              const r = await saveRole(v);
              if (!r.success) {
                setError(r.message);
                if (r.fieldErrors)
                  for (const [field, messages] of Object.entries(r.fieldErrors))
                    if (messages?.[0])
                      form.setError(field as keyof RoleInput, {
                        message: messages[0],
                      });
                toast.error(r.message);
                return;
              }
              toast.success(r.message);
              done();
            }),
          () => setError("Vui lòng điền đủ các trường bắt buộc."),
        )}
      >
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
        <div className="space-y-3">
          {ROLE_MODULES.map((m) => (
            <FormField
              key={m.code}
              control={form.control}
              name={`permissions.${m.code}`}
              render={({ field }) => (
                <FormItem className="rounded-xl border p-3">
                  <div className="grid gap-3 sm:grid-cols-2 sm:items-center">
                    <div>
                      <FormLabel required>{m.label}</FormLabel>
                      <p className="text-xs text-muted-foreground mt-1">
                        {m.description}
                      </p>
                    </div>
                    <Select
                      value={field.value}
                      disabled={!canManage || pending}
                      onValueChange={field.onChange}
                    >
                      <FormControl>
                        <SelectTrigger
                          ref={field.ref}
                          onBlur={field.onBlur}
                          aria-required="true"
                          className="h-10 w-full"
                        >
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {m.levels.map((level) => (
                          <SelectItem key={level} value={level}>
                            {m.code === "DOCUMENT_COLLAB" && level === "MANAGE" ? "Chỉnh sửa" : LEVEL_LABELS[level]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />
          ))}
        </div>
        <FormField
          control={form.control}
          name="workflowActions"
          render={({ field }) => (
            <FormItem className="rounded-xl border p-3 space-y-3">
              <FormLabel>Quy trình và duyệt công việc</FormLabel>
              <p className="text-sm text-muted-foreground">
                Quản lý được xem toàn công ty và chuyển giao; không được duyệt
                thay. Tạo, duyệt, thực hiện cần quyền Xem và đúng hồ sơ được
                giao.
              </p>
              {WORKFLOW_ACTIONS.map((a) => (
                <label
                  key={a}
                  className="flex items-center gap-3 min-h-10 text-sm"
                >
                  <Checkbox
                    disabled={!canManage || pending}
                    checked={field.value?.includes(a) ?? false}
                    onCheckedChange={(checked) =>
                      field.onChange(
                        checked
                          ? [...(field.value ?? []), a]
                          : field.value?.filter((v) => v !== a),
                      )
                    }
                  />
                  {WORKFLOW_LABELS[a]}
                </label>
              ))}
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField control={form.control} name="taskActions" render={({ field }) => (
          <FormItem className="rounded-lg border p-4">
            <p className="font-semibold">Công việc và ticket hỗ trợ</p>
            <p className="text-sm text-muted-foreground">Cần quyền Xem cho mọi thao tác. Điều phối chỉ áp dụng với phòng được phân công phụ trách; không được nghiệm thu thay.</p>
            {TASK_ACTIONS.map(action => <label key={action} className="flex min-h-10 items-center gap-3 text-sm">
              <Checkbox disabled={!canManage || pending} checked={field.value?.includes(action) ?? false} onCheckedChange={checked => field.onChange(checked ? [...(field.value ?? []), action] : field.value?.filter(a => a !== action))} />
              {TASK_LABELS[action]}
            </label>)}<FormMessage />
          </FormItem>
        )} />
        <FormField control={form.control} name="aiActions" render={({ field }) => (
          <FormItem className="rounded-lg border p-4">
            <p className="font-semibold">Cài đặt AI</p>
            {AI_ACTIONS.map(action => <label key={action} className="flex min-h-10 items-center gap-3 text-sm">
              <Checkbox disabled={!canManage || pending} checked={field.value?.includes(action) ?? false}
                onCheckedChange={checked => field.onChange(checked ? [...(field.value ?? []), action] : field.value?.filter(a => a !== action))} />
              {AI_LABELS[action]}
            </label>)}
            <p className="text-xs text-muted-foreground">Quản lý API key và model trong Cài đặt chung. Quyền sử dụng trợ lý được quản lý riêng.</p>
            <FormMessage />
          </FormItem>
        )} />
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
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={done}
          >
            Đóng
          </Button>
          {canManage && (
            <Button type="submit" disabled={pending}>
              {pending ? "Đang lưu…" : "Lưu vai trò"}
            </Button>
          )}
        </div>
      </form>
    </Form>
  );
}
function AssignmentForm({
  account,
  roles,
  canManage,
  done,
}: {
  account: Account;
  roles: Role[];
  canManage: boolean;
  done: () => void;
}) {
  const [ids, setIds] = useState(account.roleIds);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Có thể chọn nhiều vai trò. Bỏ hết vai trò sẽ thu hồi quyền chức năng;
        không thay đổi tình trạng đăng nhập.
      </p>
      <div className="space-y-2">
        {roles.map((r) => (
          <label
            key={r.id}
            className="flex min-h-10 items-center gap-3 rounded-lg border p-3"
          >
            <Checkbox
              checked={ids.includes(r.id)}
              disabled={!canManage || pending}
              onCheckedChange={(checked) =>
                setIds(
                  checked ? [...ids, r.id] : ids.filter((id) => id !== r.id),
                )
              }
            />
            <span className="text-sm">
              {r.name}
              <span className="block text-xs text-muted-foreground">
                {r.code}
              </span>
            </span>
          </label>
        ))}
      </div>
      <h3 className="font-semibold text-sm">Quyền hiệu lực sau khi lưu</h3>
      <PermissionSummary
        levels={effective(roles, ids)}
        tasks={[...new Set(roles.filter(r => ids.includes(r.id)).flatMap(r => r.taskActions))]}
        ai={[...new Set(roles.filter(r => ids.includes(r.id)).flatMap(r => r.aiActions))]}
        actions={[
          ...new Set(
            roles
              .filter((r) => ids.includes(r.id))
              .flatMap((r) => r.workflowActions),
          ),
        ]}
      />
      {!account.active && (
        <p className="text-sm text-muted-foreground">
          Tài khoản đang ngừng truy cập. Gán vai trò không mở lại tài khoản.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={pending} onClick={done}>
          Đóng
        </Button>
        {canManage && (
          <Button
            disabled={pending}
            onClick={() =>
              start(async () => {
                setError("");
                const r = await assignAccountRoles({
                  accountId: account.id,
                  roleIds: ids,
                  version: account.version,
                });
                if (!r.success) {
                  setError(r.message);
                  toast.error(r.message);
                  return;
                }
                toast.success(r.message);
                done();
              })
            }
          >
            {pending ? "Đang lưu…" : "Lưu phân quyền"}
          </Button>
        )}
      </div>
    </div>
  );
}
