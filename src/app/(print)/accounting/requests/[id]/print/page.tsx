import { notFound, redirect } from "next/navigation";
import { getPaymentRequest } from "@/actions/payment-request";
import { paymentId } from "@/lib/payment-request";

export default async function PrintPaymentRequest({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id) || !paymentId.safeParse(Number(id)).success) notFound();
  const record = await getPaymentRequest(Number(id));
  if (record?.status !== "DA_DUYET") notFound();
  redirect(`/api/accounting/requests/${id}/document?format=pdf&v=${record.version}`);
}
