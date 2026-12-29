"use server";

import { getSession } from "@/lib/auth";
import { loadContractDetail } from "@/lib/contract-queries";

// Chỉ đọc khi mở khung xem trước. Dùng đúng quyền xem hồ sơ và từng bản tệp của Hợp đồng.
export async function getContractPreview(id: number) {
  const user = await getSession();
  if (!user) return null;
  const data = await loadContractDetail(user, id);
  if (!data) return null;
  return { author: data.author, department: data.department, attachments: data.attachments };
}
