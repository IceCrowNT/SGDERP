import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { contractVersionPath, parseContractId } from "@/lib/contract-link";
import { loadContractDetail } from "@/lib/contract-queries";
import { ContractDetail } from "@/components/contracts/ContractDetail";

export const metadata: Metadata = { title: "Hồ sơ hợp đồng | SDG ERP" };
// Các lượt nhận sửa có thể chạy LibreOffice sau khi đã trả kết quả lưu Word.
export const maxDuration = 120;

export default async function ContractPage({params, searchParams}: {
  params: Promise<{id:string}>;
  searchParams: Promise<{back?:string | string[]; versionId?:string | string[]; fileId?:string | string[]}>;
}) {
  const [route, query] = await Promise.all([params, searchParams]);
  const id = parseContractId(route.id);
  if (id === null) notFound();
  const fromQr = query.versionId !== undefined || query.fileId !== undefined;
  const versionId = parseContractId(query.versionId);
  const fileId = parseContractId(query.fileId);
  if (fromQr && (versionId === null || fileId === null)) notFound();
  const suffix = versionId && fileId
    ? `?returnTo=${encodeURIComponent(contractVersionPath(id, versionId, fileId))}` : "";
  const user = await getSession({ allowPasswordChange: true });
  if (!user) redirect("/login" + suffix);
  if (user.mustChangePassword) redirect("/profile" + suffix);
  const data = await loadContractDetail(user, id, query.back);
  if (!data) notFound();
  // Chỉ tra cặp phiên bản và PDF trong hồ sơ đã kiểm tra quyền đọc.
  if (!fromQr) return <ContractDetail data={data} />;
  const linked = data.versions.find(item => item.id === versionId && item.pdfId === fileId);
  if (!linked) notFound();
  return <ContractDetail data={data} qrVersion={linked.version} />;
}
