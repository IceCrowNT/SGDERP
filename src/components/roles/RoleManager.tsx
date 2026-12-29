"use client";

import { useMemo, useState, useTransition, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { ShieldCheck, Plus, Users, ArrowRight, KeyRound } from "lucide-react";
import { deleteRole } from "@/actions/role";
import { RoleAssignment } from "./RoleAssignment";
import { RoleBrowser } from "./RoleBrowser";
import { indexRole, type Role, type RoleData } from "./role-browser-data";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

const subscribe = () => () => {};
export function RoleManager({ data, initialAccountId }: { data: RoleData; initialAccountId?: number }) {
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const entries = useMemo(() => data.roles.map(indexRole), [data.roles]);
  const [accountId, setAccountId] = useState(initialAccountId);
  const [tab, setTab] = useState(data.accounts.some((a) => a.id === initialAccountId) ? "accounts" : "roles");
  const [removing, setRemoving] = useState<Role | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const router = useRouter();
  function showAccount(id: number) {
    setAccountId(id);
    setTab("accounts");
  }
  return (
    <Tabs value={tab} onValueChange={setTab} className="min-w-0 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold sm:text-2xl">
            <ShieldCheck className="shrink-0 text-primary" />
            Vai trò và phân quyền
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {data.roles.length} vai trò · {data.accounts.length} tài khoản
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <TabsList className="max-w-full group-data-[orientation=horizontal]/tabs:h-auto">
            <TabsTrigger value="roles" disabled={!ready} className="min-h-10 px-2 text-xs sm:px-3 sm:text-sm">
              Danh sách vai trò
            </TabsTrigger>
            <TabsTrigger value="accounts" disabled={!ready} className="min-h-10 px-2 text-xs sm:px-3 sm:text-sm">
              Gán vai trò
            </TabsTrigger>
          </TabsList>
          {data.canManage && tab === "roles" && (
            <Button asChild className="h-10">
              <Link href="/roles?role=new">
                <Plus />
                Thêm vai trò
              </Link>
            </Button>
          )}
        </div>
      </div>
      {/* Giữ bộ lọc và nháp của từng tài khoản khi chuyển tab. */}
      <TabsContent value="roles" forceMount className="min-w-0 space-y-4 data-[state=inactive]:hidden">
        <RoleBrowser
          entries={entries}
          data={data}
          onAccount={showAccount}
          onRemove={(role) => {
            setError("");
            setRemoving(role);
          }}
        />
        <details className="rounded-xl border bg-muted/20 px-4 py-3 text-sm">
          <summary className="cursor-pointer font-medium focus-visible:outline-ring">
            Cách cấp quyền và xóa vai trò
          </summary>
          <div className="mt-3 space-y-3">
            <ol className="flex flex-wrap items-center gap-2" aria-label="Quan hệ phân quyền">
              <li className="flex items-center gap-2">
                <Users className="size-4" aria-hidden="true" />
                Tài khoản
              </li>
              <li className="flex items-center gap-2">
                <ArrowRight className="size-4" aria-hidden="true" />
                <ShieldCheck className="size-4" aria-hidden="true" />
                Vai trò
              </li>
              <li className="flex items-center gap-2">
                <ArrowRight className="size-4" aria-hidden="true" />
                <KeyRound className="size-4" aria-hidden="true" />
                Quyền sử dụng
              </li>
            </ol>
            <p className="text-muted-foreground">
              Vai trò tùy chỉnh được xóa sau khi gỡ khỏi mọi tài khoản. Vai trò hệ thống được giữ lại.
            </p>
            <p className="text-muted-foreground">
              Chức vụ và người phụ trách phòng được quản lý riêng. Quyền nhân sự áp dụng trong công ty; quyền quy
              trình còn phụ thuộc hồ sơ và người được giao.
            </p>
            {data.canManage && (
              <Link href="/workflows" className="inline-flex items-center gap-2 text-primary">
                Mở quy trình <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            )}
          </div>
        </details>
      </TabsContent>
      <TabsContent value="accounts" forceMount className="min-w-0 data-[state=inactive]:hidden">
        <RoleAssignment active={tab === "accounts"} data={data} accountId={accountId} onAccount={setAccountId}>
          {(selection) => <RoleBrowser entries={entries} data={data} selection={selection} />}
        </RoleAssignment>
      </TabsContent>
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
              {data.accounts
                .filter((a) => a.roleIds.includes(removing.id))
                .map((a) => (
                  <li
                    key={a.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
                  >
                    <div className="min-w-0">
                      <p className="font-medium break-words">{a.name}</p>
                      <p className="text-sm text-muted-foreground break-all">{a.username}</p>
                    </div>
                    <Button
                      variant="outline"
                      className="h-10"
                      onClick={() => {
                        setRemoving(null);
                        showAccount(a.id);
                      }}
                      aria-label={`Đổi vai trò của ${a.username}`}
                    >
                      Đổi vai trò
                    </Button>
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
            <Button variant="outline" disabled={pending} onClick={() => setRemoving(null)}>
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
    </Tabs>
  );
}
