import { randomUUID } from "node:crypto";

export type ActionFailureCode =
  | "VALIDATION"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "CONFLICT"
  | "BUSINESS_RULE"
  | "LOAD_FAILED"
  | "SAVE_FAILED";
export type ActionFailure = {
  success: false;
  message: string;
  code: ActionFailureCode;
  reference: string | null;
  recovery: "retry" | "reload" | "sign_in" | "none";
};

// Chỉ dùng lớp này cho thông báo nghiệp vụ có thể đưa nguyên văn cho người dùng.
export class ActionError extends Error {
  constructor(message: string, readonly code: ActionFailureCode) {
    super(message);
  }
}

export function actionFailure(
  e: unknown,
  operation: "load" | "save",
  action: string,
  options: { prefix: string; logName: string; loadMessage: string; saveMessage: string },
  knownCode?: ActionFailureCode,
): ActionFailure {
  if (e instanceof ActionError) {
    const code = knownCode ?? e.code;
    return {
      success: false,
      message: e.message,
      code,
      reference: null,
      recovery:
        code === "UNAUTHENTICATED"
          ? "sign_in"
          : code === "CONFLICT" || code === "FORBIDDEN"
            ? "reload"
            : "none",
    };
  }
  const reference = `${options.prefix}-${randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase()}`;
  const error =
    e && typeof e === "object"
      ? (e as { code?: unknown; meta?: { code?: unknown } })
      : null;
  const prismaCode =
    typeof error?.code === "string" && /^P\d{4}$/.test(error.code)
      ? error.code
      : null;
  const sqlState =
    typeof error?.meta?.code === "string" &&
    /^[0-9A-Z]{5}$/.test(error.meta.code)
      ? error.meta.code
      : null;
  // Lỗi Prisma có thể chứa dữ liệu hoặc chuỗi kết nối. Chỉ ghi mã lỗi và mã tra cứu.
  console.error(options.logName, {
    reference,
    action,
    operation,
    prismaCode,
    sqlState,
  });
  return {
    success: false,
    message: operation === "load" ? options.loadMessage : options.saveMessage,
    code: operation === "load" ? "LOAD_FAILED" : "SAVE_FAILED",
    reference,
    recovery: "retry",
  };
}
