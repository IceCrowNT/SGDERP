import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import { officeCapabilityKey } from "./shared/onlyoffice";

// Vé mở tệp chat gắn với một hội thoại. Thư viện và Hợp đồng có bộ vé riêng.
export const OfficeSession = z.object({ id: z.string().uuid(), fileId: z.number().int().positive(), chatId: z.number().int().positive(), userId: z.number().int().positive(), companyId: z.number().int().positive(), version: z.number().int().nonnegative(), editable: z.boolean() });
export type OfficeSessionData = z.infer<typeof OfficeSession>;

export async function signOfficeSession(data: OfficeSessionData, purpose: 'client' | 'source' | 'callback') {
  return new SignJWT(OfficeSession.parse(data)).setProtectedHeader({ alg: 'HS256' }).setIssuer('sdg-office').setAudience(purpose).setIssuedAt().setExpirationTime('8h').sign(officeCapabilityKey());
}
export async function readOfficeSession(token: string, purpose: 'client' | 'source' | 'callback') {
  const { payload } = await jwtVerify(token, officeCapabilityKey(), { algorithms: ['HS256'], issuer: 'sdg-office', audience: purpose });
  return OfficeSession.parse(payload);
}
