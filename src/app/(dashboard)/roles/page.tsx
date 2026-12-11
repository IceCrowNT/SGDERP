import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getRoles } from "@/actions/role";
import { RoleManager } from "@/components/roles/RoleManager";
import { RoleEditor } from "@/components/roles/RoleEditor";
export const metadata = { title: "Vai trò và phân quyền | SDG ERP" };
export default async function RolesPage({ searchParams }: PageProps<"/roles">) {
  if (!(await getSession())) redirect("/login");
  const result = await getRoles();
  if (!result.success) return <p>{result.message}</p>;
  const { account, role } = await searchParams;
  if (role !== undefined) {
    if (role === "new") {
      if (!result.canManage) redirect("/roles");
      return <RoleEditor key="new" role={null} canManage />;
    }
    const selected = result.roles.find(item => String(item.id) === role);
    if (!selected) notFound();
    return <RoleEditor key={selected.id} role={selected} canManage={result.canManage} />;
  }
  const accountId = typeof account === "string" ? Number(account) : undefined;
  return <RoleManager key={accountId} data={result} initialAccountId={accountId} />;
}
