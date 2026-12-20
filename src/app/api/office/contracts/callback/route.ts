import { revalidatePath } from "next/cache";
import { editableContract, releaseContractOfficeLease, writeContractFile } from "@/lib/contract-files";
import { contractOfficeFile, contractOfficeKey, readContractTicket } from "@/lib/contract-office";
import { scheduleContractPreview } from "@/lib/contract-preview";
import { db } from "@/lib/db";
import { boundedOfficeBytes, officeResultUrl, verifyOfficeCallback } from "@/lib/shared/onlyoffice";

export const maxDuration = 120;

export async function POST(request: Request) {
  try {
    const { data, user } = await readContractTicket(request, "callback");
    const raw = await boundedOfficeBytes(new Response(request.body), 65536);
    const token = request.headers.get("authorization")?.replace(/^Bearer /i, "") || JSON.parse(raw.toString()).token;
    // Chỉ dùng địa chỉ tệp, trạng thái và khóa trong phần do máy chủ Office ký.
    const callback = await verifyOfficeCallback(token);
    if (callback.key !== contractOfficeKey(data)) throw Error();
    const { contractId, fileId, lease } = data;
    if (callback.status === 1) return Response.json({ error: 0 });
    if (callback.status === 4) {
      await db.$transaction(async tx => {
        await editableContract(tx, user, contractId, true);
        await releaseContractOfficeLease(contractId, fileId, lease);
      });
      return Response.json({ error: 0 });
    }
    if (callback.status !== 2 || !callback.url) throw Error();
    // Office có thể gửi lại sau khi kết nối đứt. Phiên đã được lưu một lần
    // không được chuyển con trỏ hồ sơ về tệp cũ hoặc tạo thêm tệp.
    const done = await db.tep_hop_dong.findFirst({ where: {
      company_id: user.companyId, hop_dong_id: contractId, tai_khoan_tao_id: user.userId,
      loai_tep: "LAM_VIEC", ma_yeu_cau: lease,
    }, select: { id: true } });
    if (done) return Response.json({ error: 0 });
    const { file, fileType } = await db.$transaction(tx => contractOfficeFile(tx, user, data));
    if (callback.filetype && callback.filetype !== fileType) throw Error();
    const bytes = await boundedOfficeBytes(await fetch(officeResultUrl(callback.url), {
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(20000),
    }));
    const saved = await writeContractFile(user, {
      contractId, requestId: lease, office: { fileId, mime: file.loai_mime }, bytes, name: file.ten_tep_goc,
    });
    // Bản PDF mới đã được kiểm tra khi lưu. Chỉ Word cần kết xuất thêm bản xem.
    if (fileType === "docx") scheduleContractPreview(user, contractId, saved.fileId);
    // Con trỏ đã chuyển sang tệp mới. Khóa tệp cũ không còn ảnh hưởng đến việc trình.
    await releaseContractOfficeLease(contractId, fileId, lease);
    revalidatePath("/contracts");
    revalidatePath(`/contracts/${contractId}`);
    return Response.json({ error: 0 });
  } catch { return Response.json({ error: 1 }); }
}
