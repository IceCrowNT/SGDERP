import { SignJWT, jwtVerify } from "jose";
import type { SessionUser } from "@/lib/session-types";

const DAY_SECONDS = 24 * 60 * 60;
export const SESSION_RENEW_INTERVAL = DAY_SECONDS;
export const SESSION_MAX_AGE = 400 * DAY_SECONDS;

type SessionClaims = Pick<SessionUser, "userId" | "companyId" | "sessionVersion" | "mustChangePassword">;
type VerifiedSession = SessionClaims & { exp: number; iat: number };

// The previous seven-day cookie can roll forward on its first authenticated visit.
export function sessionRenewalDelay(session: VerifiedSession) {
  const lifetime = session.exp - session.iat;
  if (lifetime >= 7 * DAY_SECONDS && lifetime < 8 * DAY_SECONDS) return 0;
  if (lifetime !== SESSION_MAX_AGE) return null;
  return Math.max(0, (session.iat + SESSION_RENEW_INTERVAL) * 1000 - Date.now());
}

function secretKey() {
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)
    throw new Error("SESSION_SECRET phải được cấu hình ít nhất 32 ký tự.");
  return new TextEncoder().encode(process.env.SESSION_SECRET);
}

/**
 * Tạo JWT Session Token từ thông tin người dùng
 */
export async function createSessionToken(user: SessionClaims): Promise<string> {
  const issuedAt = Math.floor(Date.now() / 1000);
  const { userId, companyId, sessionVersion, mustChangePassword } = user;
  return new SignJWT({ userId, companyId, sessionVersion, mustChangePassword })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + SESSION_MAX_AGE)
    .sign(secretKey());
}

/**
 * Xác thực chuỗi Token và trả về thông tin Session (Edge & Node compatible)
 */
export async function verifySessionToken(
  token: string,
): Promise<VerifiedSession | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"], requiredClaims: ["exp", "iat"] });
    if (!Number.isInteger(payload.userId) || !Number.isInteger(payload.companyId)) return null;
    return payload as VerifiedSession;
  } catch {
    return null;
  }
}
