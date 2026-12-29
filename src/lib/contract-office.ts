import type { Prisma } from "@prisma/client";
import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import { readAccountSession } from "@/lib/account-session";
import type { SessionUser } from "@/lib/auth";
import { assertNegotiationSource, contractOfficeLease, editableContract, getContractSource, startContractOfficeLease } from "@/lib/contract-files";
import { officeCapabilityKey, officeEnvironment, OfficeError } from "@/lib/shared/onlyoffice";

const id = z.number().int().positive().max(2147483647);
const ids = z.object({ contractId: id, fileId: id });
export const officeOpen = ids.extend({ revision: id, mobile: z.boolean() }).strict();
export const officeCheck = ids.extend({ lease: z.string().uuid() }).strict();
const claims = officeCheck.extend({ companyId: id, userId: id, employeeId: id, version: z.number().int().nonnegative() });
type Claims = z.infer<typeof claims>;
type Purpose = "source" | "callback";
export const contractOfficeKey = (data: Claims) => "pc01-" + data.lease;
// Không dùng lại vé của phiên soạn thảo cũ dù tệp đầu tiên cũng là bản đem đi thương thảo.
const issuer = "sdg-contract-negotiation";

// Tạm ngừng mở Word trong PC01 do lỗi dàn trang. Phiên đã mở vẫn được trả bản lưu.
export const contractOfficeEditingEnabled = false;

export function contractOfficeConfigured() {
  if (!contractOfficeEditingEnabled) return false;
  try {
    officeEnvironment();
    officeCapabilityKey();
    return true;
  } catch { return false; }
}

// Vé nguồn chỉ dùng để đọc đúng tệp. Vé ghi cần thêm chữ ký của dịch vụ Office.
export async function contractTicket(data: Claims, purpose: Purpose) {
  return new SignJWT(claims.parse(data)).setProtectedHeader({ alg: "HS256" }).setIssuer(issuer)
    .setAudience(purpose).setIssuedAt().setExpirationTime("8h").sign(officeCapabilityKey());
}

export async function readContractTicket(req: Request, purpose: Purpose) {
  const ticket = new URL(req.url).searchParams.get("ticket") ?? "";
  const { payload } = await jwtVerify(ticket, officeCapabilityKey(), { issuer, audience: purpose, algorithms: ["HS256"] });
  const data = claims.strip().parse(payload);
  const user = await readAccountSession(data.userId);
  if (!user || user.companyId !== data.companyId || user.employeeId !== data.employeeId
    || user.sessionVersion !== data.version || user.mustChangePassword || !user.contractActions?.includes("CREATE"))
    throw new OfficeError("Phiên chỉnh sửa đã hết hiệu lực.");
  return { data, user };
}

export async function contractOfficeFile(
  tx: Prisma.TransactionClient, user: SessionUser,
  input: z.infer<typeof officeOpen> | z.infer<typeof officeCheck>,
) {
  const { contractId, fileId } = input;
  const starting = "revision" in input;
  const { row, stage } = await editableContract(tx, user, contractId, starting, "office");
  if (row.tep_lam_viec_id !== fileId || (starting && row.phien_ban_ghi !== input.revision))
    throw new OfficeError("Tệp đã thay đổi. Hãy mở lại hồ sơ.");
  // Mở, đọc nguồn và nhận bản lưu đều kiểm tra lại người lập, tệp và đúng lượt.
  const file = await getContractSource(tx, contractId, user.companyId, fileId);
  assertNegotiationSource(file, stage, true);
  const lease = starting ? await startContractOfficeLease(contractId, fileId) : await contractOfficeLease(contractId, fileId);
  if (!lease || (!starting && input.lease !== lease)) throw new OfficeError("Phiên chỉnh sửa đã đóng.");
  return { file, fileType: "docx" as const, lease };
}
