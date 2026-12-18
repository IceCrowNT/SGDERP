import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getPaymentRequest, getPaymentRequestFormContext } from "@/actions/payment-request";
import { PaymentRequestEditor } from "@/components/accounting/PaymentRequestEditor";
import { PaymentRequestLayout } from "@/components/accounting/PaymentRequestLayout";
import { safeReturnHref } from "@/lib/return-navigation";
import { getSession } from "@/lib/auth";
import { PaymentReview } from "@/components/accounting/PaymentReview";
import { editablePayment, paymentId } from "@/lib/payment-request";

export const metadata: Metadata = { title: "Chi tiết đề nghị thanh toán | SDG ERP" };

export default async function PaymentRequestPage({ params,searchParams }: { params: Promise<{ id: string }>; searchParams:Promise<{view?:string; returnTo?:string}> }) {
  const session = await getSession({ allowPasswordChange: true });
  if (!session) redirect("/login");
  if (session.mustChangePassword) redirect("/profile");
  const { id } = await params;
  const parsed = paymentId.safeParse(Number(id));
  if (!/^\d+$/.test(id) || !parsed.success) notFound();
  const detail = await getPaymentRequest(parsed.data);
  if (!detail) notFound();
  const query = await searchParams;
  const origin = safeReturnHref(query.returnTo);
  const deskHref = origin.startsWith("/?desk=work") ? origin : undefined;
  const context = detail.isOwner && editablePayment(detail.status) && query.view!=="review" ? await getPaymentRequestFormContext() : null;
  return <PaymentRequestLayout current={detail.code} deskHref={deskHref} received={!detail.isOwner} progress={detail}>
    {context ? <PaymentRequestEditor context={context} deskHref={deskHref} detail={detail} key={detail.id}/> :
      <PaymentReview key={detail.version} deskHref={deskHref} detail={detail}/>}
  </PaymentRequestLayout>;
}
