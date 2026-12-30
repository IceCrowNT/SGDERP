import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getPaymentRequestFormContext } from "@/actions/payment-request";
import { PaymentRequestEditor } from "@/components/accounting/PaymentRequestEditor";
import { PaymentRequestLayout, paymentRequestsPath } from "@/components/accounting/PaymentRequestLayout";
import { getSession, hasPermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Lập đề nghị thanh toán | SDG ERP" };

export default async function NewPaymentRequestPage() {
  const session = await getSession({ allowPasswordChange: true });
  if (!session) redirect("/login");
  if (session.mustChangePassword) redirect("/profile");
  if (!hasPermission(session, "PAYMENT_CREATE", "MANAGE")) redirect(paymentRequestsPath);
  const context = await getPaymentRequestFormContext();
  return <PaymentRequestLayout current="Lập đề nghị" progress={{ status: "NHAP", authorName: context.authorName }}>
    <PaymentRequestEditor context={context}/>
  </PaymentRequestLayout>;
}
