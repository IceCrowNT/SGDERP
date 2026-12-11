import { redirect } from "next/navigation";
import { getSupplierCatalog } from "@/actions/accounting-supplier";
import { SupplierCatalog } from "@/components/accounting/SupplierCatalog";

export const metadata = {title:"Nhà cung cấp | SDG ERP"};

export default async function SuppliersPage() {
  const catalog = await getSupplierCatalog();
  if (!catalog) redirect("/login");
  return <SupplierCatalog {...catalog}/>;
}
