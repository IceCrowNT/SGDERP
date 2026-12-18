import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { loadContractRegister } from "@/lib/contract-queries";
import type { ContractParams } from "@/lib/validations/contract";
import { ContractRegister } from "@/components/contracts/ContractRegister";

export const metadata: Metadata = { title: "Sổ hợp đồng | SDG ERP" };

export default async function ContractsPage({ searchParams }: { searchParams: Promise<ContractParams> }) {
  const user = await getSession({ allowPasswordChange: true });
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/profile");
  const data = await loadContractRegister(user, await searchParams);
  if (!data) redirect("/");
  return <ContractRegister data={data} />;
}
