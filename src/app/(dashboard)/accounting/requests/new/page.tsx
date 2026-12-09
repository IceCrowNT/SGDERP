import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getPaymentRequestFormContext } from "@/actions/payment-request";
import { PaymentRequestEditor } from "@/components/accounting/PaymentRequestEditor";
import { PaymentRequestLayout } from "@/components/accounting/PaymentRequestLayout";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Lập đề nghị thanh toán | SDG ERP" };

export default async function NewPaymentRequestPage() {
  const session = await getSession({ allowPasswordChange: true });
  if (!session) redirect("/login");
  if (session.mustChangePassword) redirect("/profile");
  const context = await getPaymentRequestFormContext();
  return <PaymentRequestLayout current="Lập đề nghị" progress={{ status: "NHAP", authorName: context.authorName }}>
    <PaymentRequestEditor context={context}/>
  </PaymentRequestLayout>;
}
