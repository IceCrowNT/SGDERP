"use server";

import { getSession } from "@/lib/auth";
import { extractPaymentInvoices } from "@/lib/payment-invoice-extraction";

export async function readPaymentInvoices(id: number, version: number) {
  const session = await getSession();
  if (!session) return {error: "Vui lòng đăng nhập lại để đọc chứng từ."};
  return extractPaymentInvoices(session, {id, version});
}
