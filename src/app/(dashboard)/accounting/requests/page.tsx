import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { listMyPaymentRequests, listReceivedPaymentRequests, listSubmittedPaymentRequests } from "@/actions/payment-request";
import { PaymentRequestLayout, paymentRequestsPath } from "@/components/accounting/PaymentRequestLayout";
import { PaymentRequestList } from "@/components/accounting/PaymentRequestList";
import { getSession, hasPermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Đề nghị thanh toán | SDG ERP" };

export default async function PaymentRequestsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const session = await getSession({ allowPasswordChange: true });
  if (!session) redirect("/login");
  if (session.mustChangePassword) redirect("/profile");
  const canCreate = hasPermission(session, "PAYMENT_CREATE", "MANAGE");
  const canViewAll = hasPermission(session, "PAYMENT_VIEW_ALL");
  const requested = (await searchParams).view;
  if (requested === "submitted" && !canViewAll) redirect(paymentRequestsPath);
  const view = requested === "received" || requested === "submitted" ? requested : "mine";
  const loadRows = {
    mine: listMyPaymentRequests,
    received: listReceivedPaymentRequests,
    submitted: listSubmittedPaymentRequests,
  };
  const rows = await loadRows[view]();
  return <PaymentRequestLayout>
    <PaymentRequestList key={view} rows={rows} view={view} canCreate={canCreate} canViewAll={canViewAll}/>
  </PaymentRequestLayout>;
}
