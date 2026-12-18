import { createHash } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import { DOCUMENT_LIMITS } from "./document-limits";

export class OfficeError extends Error {}

export function officeEnvironment() {
  const publicUrl = process.env.OFFICE_PUBLIC_URL;
  const internalUrl = process.env.OFFICE_INTERNAL_URL || publicUrl;
  const appUrl = process.env.OFFICE_APP_URL;
  const secret = process.env.OFFICE_JWT_SECRET;
  if (!publicUrl || !internalUrl || !appUrl || !secret || secret.length < 32) {
    throw new OfficeError("Trình soạn thảo chưa được kết nối. Quản trị cần cấu hình dịch vụ Office; bạn vẫn có thể tải tệp xuống.");
  }
  const origin = (value: string) => {
    const u = new URL(value);
    if (!["http:", "https:"].includes(u.protocol) || u.username || u.password || u.pathname !== "/" || u.search || u.hash)
      throw new OfficeError("Địa chỉ dịch vụ Office chưa hợp lệ.");
    return u.origin;
  };
  return {
    publicUrl: origin(publicUrl),
    internalUrl: origin(internalUrl),
    appUrl: origin(appUrl),
    secret: new TextEncoder().encode(secret),
  };
}

// Tách khóa ký vé truy cập ERP khỏi khóa dịch vụ ONLYOFFICE. Từng nguồn tự kiểm tra phiên và quyền.
export function officeCapabilityKey() {
  const key = process.env.SESSION_SECRET;
  if (!key || key.length < 32) throw new OfficeError("Chưa cấu hình khóa phiên.");
  return createHash("sha256").update(`office-capability-v1:${key}`).digest();
}

export async function signOfficePayload(payload: Record<string, unknown>) {
  return new SignJWT(payload).setProtectedHeader({ alg: "HS256" })
    .setIssuedAt().setExpirationTime("8h").sign(officeEnvironment().secret);
}

// Chỉ dùng địa chỉ tải tệp trong phần đã ký để ngăn dữ liệu ngoài chữ ký đổi nơi tải.
export async function verifyOfficeCallback(token: string) {
  const { payload } = await jwtVerify(token, officeEnvironment().secret, { algorithms: ["HS256"] });
  const body = payload.payload ?? payload;
  const value = z.object({
    key: z.string(),
    status: z.number().int(),
    url: z.string().url().optional(),
    filetype: z.string().optional(),
    userdata: z.string().max(100).optional(),
    operation: z.literal("callback").optional(),
  }).parse(body);
  if (payload.operation && payload.operation !== "callback") throw new OfficeError("Chữ ký callback không hợp lệ.");
  return value;
}

export function officeResultUrl(raw: string) {
  const env = officeEnvironment(), url = new URL(raw);
  if (
    ![env.publicUrl, env.internalUrl].includes(url.origin) || url.username || url.password ||
    !url.pathname.startsWith("/cache/files/") || /%2f|%5c|%2e/i.test(url.pathname)
  ) throw new OfficeError("Địa chỉ tệp kết quả không hợp lệ.");
  return `${env.internalUrl}${url.pathname}${url.search}`;
}

// Đếm cả số byte đọc thực tế vì máy chủ có thể không gửi Content-Length.
export async function boundedOfficeBytes(response: Response, limit = DOCUMENT_LIMITS.files.maxBytes) {
  if (!response.ok || !response.body || Number(response.headers.get("content-length") || 0) > limit)
    throw new OfficeError("Không tải được bản lưu hoặc tệp vượt 10 MiB.");
  const reader = response.body.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) throw new OfficeError("Tệp kết quả vượt 10 MiB.");
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  if (!size) throw new OfficeError("Tệp kết quả rỗng.");
  return Buffer.concat(chunks);
}

// Cùng một lần lưu lại sẽ sinh cùng mã, tránh tạo hai bản khi dịch vụ gửi lại kết quả.
export function officeUploadId(sessionId: string, hash: string) {
  const h = createHash("sha256").update(`${sessionId}:${hash}`).digest("hex");
  return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;
}
