import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import type { SessionUser } from "@/lib/auth";
import { readAccountSession } from "@/lib/account-session";
import { documentAreas, documentReadScope } from "@/lib/document-library";
import { currentAccountActor } from "@/lib/rbac-server";
import { officeCapabilityKey, OfficeError } from "@/lib/shared/onlyoffice";

const claims = z.object({ fileId: z.number().int().positive(), userId: z.number().int().positive(),
  companyId: z.number().int().positive(), version: z.number().int().nonnegative(), base: z.string().uuid(), trash: z.boolean().optional(), revision: z.number().int().nonnegative().optional(), edit: z.boolean() });
export type LibrarySession = z.infer<typeof claims>;
type Purpose = "source" | "callback";
export const libraryOfficeKey = (s: LibrarySession) => `lib-${s.fileId}-${s.base}-${s.trash ? "trash" : s.edit ? "edit" : "view"}`;

export async function libraryTicket(data: LibrarySession, purpose: Purpose) {
  return new SignJWT(claims.parse(data)).setProtectedHeader({ alg: "HS256" }).setIssuer("sdg-library")
    .setAudience(purpose).setIssuedAt().setExpirationTime("8h").sign(officeCapabilityKey());
}
export async function checkLibraryTicket(request: Request, purpose: Purpose) {
  const ticket = new URL(request.url).searchParams.get("ticket") ?? "";
  const { payload } = await jwtVerify(ticket, officeCapabilityKey(), { algorithms: ["HS256"], issuer: "sdg-library", audience: purpose });
  const data = claims.parse(payload);
  const actor = await readAccountSession(data.userId);
  if (!actor || actor.mustChangePassword || actor.companyId !== data.companyId || actor.sessionVersion !== data.version)
    throw new OfficeError("Phiên Office đã hết hiệu lực.");
  return { data, actor };
}
export async function libraryOfficeFile(tx: Prisma.TransactionClient, actor: SessionUser, id: number, options: { write?: boolean; revision?: number; trash?: boolean } = {}) {
  const current = await currentAccountActor(tx, actor);
  const { write, revision, trash } = options;
  const account = { ...actor, ...current };
  const scopes = documentAreas(account);
  if (write && trash) throw new OfficeError("Tài liệu đã gỡ chỉ có thể xem.");
  const row = await tx.tai_lieu.findFirst({ where: { id, ...documentReadScope(account, trash),
    ...(write && { khu_vuc: { in: scopes.filter(area => area.write).map(area => area.key) } }) },
    include: { phien_ban: { where: { id: revision }, orderBy: { id: "desc" }, take: 1 } } });
  const type = row?.ten_tep_goc.split(".").pop()?.toLowerCase();
  if (!row || (type !== "xlsx" && type !== "docx")) throw new OfficeError("Tài liệu không khả dụng.");
  if (revision !== undefined && revision > 0 && !row.phien_ban.length)
    throw new OfficeError("Bản lưu không khả dụng.");
  return { row, type, latest: row.phien_ban[0]?.khoa_luu_tru ?? row.khoa_luu_tru,
    write: !trash && revision === undefined && scopes.some(area => area.key === row.khu_vuc && area.write) };
}
