import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { listMyPaymentRequests, listReceivedPaymentRequests } from "@/actions/payment-request";
import { PaymentRequestLayout } from "@/components/accounting/PaymentRequestLayout";
import { PaymentRequestList } from "@/components/accounting/PaymentRequestList";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Đề nghị thanh toán | SDG ERP" };

export default async function PaymentRequestsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const session = await getSession({ allowPasswordChange: true });
  if (!session) redirect("/login");
  if (session.mustChangePassword) redirect("/profile");
  const received = (await searchParams).view === "received";
  const rows = received ? await listReceivedPaymentRequests() : await listMyPaymentRequests();
  return <PaymentRequestLayout>
    <PaymentRequestList key={received ? "received" : "mine"} rows={rows} received={received} canReceive/>
  </PaymentRequestLayout>;
}
