import type { Prisma } from "@prisma/client";
import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import { readAccountSession } from "@/lib/account-session";
import type { SessionUser } from "@/lib/auth";
import { contractOfficeLease, contractWordType, editableContract, startContractOfficeLease } from "@/lib/contract-files";
import { officeCapabilityKey, OfficeError } from "@/lib/shared/onlyoffice";

const id = z.number().int().positive().max(2147483647);
const ids = z.object({ contractId: id, fileId: id });
export const officeOpen = ids.extend({ revision: id, mobile: z.boolean() }).strict();
export const officeCheck = ids.extend({ lease: z.string().uuid() }).strict();
const claims = officeCheck.extend({ companyId: id, userId: id, employeeId: id, version: z.number().int().nonnegative() });
type Claims = z.infer<typeof claims>;
type Purpose = "source" | "callback";
export const contractOfficeKey = (data: Claims) => "pc01-" + data.lease;

// Vé nguồn chỉ dùng để đọc đúng tệp. Vé ghi cần thêm chữ ký của dịch vụ Office.
export async function contractTicket(data: Claims, purpose: Purpose) {
  return new SignJWT(claims.parse(data)).setProtectedHeader({ alg: "HS256" }).setIssuer("sdg-contract")
    .setAudience(purpose).setIssuedAt().setExpirationTime("8h").sign(officeCapabilityKey());
}

export async function readContractTicket(req: Request, purpose: Purpose) {
  const ticket = new URL(req.url).searchParams.get("ticket") ?? "";
  const { payload } = await jwtVerify(ticket, officeCapabilityKey(), { issuer: "sdg-contract", audience: purpose, algorithms: ["HS256"] });
  const data = claims.strip().parse(payload);
  const user = await readAccountSession(data.userId);
  if (!user || user.companyId !== data.companyId || user.employeeId !== data.employeeId
    || user.sessionVersion !== data.version || user.mustChangePassword || !user.contractActions?.includes("CREATE"))
    throw new OfficeError("Phiên Word đã hết hiệu lực.");
  return { data, user };
}

export async function contractOfficeFile(
  tx: Prisma.TransactionClient, user: SessionUser,
  input: z.infer<typeof officeOpen> | z.infer<typeof officeCheck>,
) {
  const { contractId, fileId } = input;
  const starting = "revision" in input;
  const { row } = await editableContract(tx, user, contractId, starting);
  if (row.tep_lam_viec_id !== fileId || (starting && row.phien_ban_ghi !== input.revision))
    throw new OfficeError("Tệp đã thay đổi. Hãy mở lại hồ sơ.");
  const file = await tx.tep_hop_dong.findFirst({ where: {
    id: fileId, company_id: user.companyId, hop_dong_id: contractId, loai_mime: contractWordType,
  } });
  if (!file) throw new OfficeError("Cần chọn tài liệu DOCX để chỉnh sửa.");
  const lease = starting ? await startContractOfficeLease(contractId, fileId) : await contractOfficeLease(contractId, fileId);
  if (!lease || (!starting && input.lease !== lease)) throw new OfficeError("Phiên Word đã đóng.");
  return { file, lease };
}
