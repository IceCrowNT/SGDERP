import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { loadContractDetail } from "@/lib/contract-queries";
import { ContractDetail } from "@/components/contracts/ContractDetail";

export const metadata: Metadata = { title: "Hồ sơ hợp đồng | SDG ERP" };

export default async function ContractPage({params, searchParams}: {
  params: Promise<{id:string}>;
  searchParams: Promise<{back?:string | string[]}>;
}) {
  const user = await getSession({ allowPasswordChange: true });
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/profile");
  const { id } = await params;
  if (!/^[1-9]\d{0,9}$/.test(id)) notFound();
  const data = await loadContractDetail(user, Number(id), (await searchParams).back);
  if (!data) notFound();
  return <ContractDetail data={data} />;
}
