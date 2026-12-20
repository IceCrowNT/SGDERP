import { z } from "zod";
import { getSession } from "@/lib/auth";
import { contractScopes } from "@/lib/contract-access";
import { contractPdfStatus, requestContractPreview, scheduleContractPreview } from "@/lib/contract-preview";
import { db } from "@/lib/db";
import { requestOrigin } from "@/lib/shared/request-origin";

export const maxDuration = 120;
const paramId = z
  .string()
  .regex(/^[1-9]\d{0,9}$/)
  .transform(Number)
  .pipe(z.number().max(2147483647));
const command = z.object({ action: z.enum(["now", "resume", "retry"]) }).strict();
type Context = { params: Promise<{ contractId: string }> };
const headers = { "Cache-Control": "private, no-store" };
const denied = () => new Response(null, { status: 404, headers });
const result = (status: "ready" | "pending" | "stale" | "error") =>
  Response.json(
    {
      status,
      ...(status === "error" && {
        error: "Không tạo được PDF. Bản Word đã lưu, hãy thử lại hoặc liên hệ quản trị viên.",
      }),
    },
    { headers },
  );

async function target(request: Request, context: Context) {
  const query = new URL(request.url).searchParams;
  const contract = paramId.safeParse((await context.params).contractId);
  const file = paramId.safeParse(query.get("fileId"));
  if (!contract.success || !file.success || query.size !== 1) return null;
  const user = await getSession();
  return user && { user, contractId: contract.data, fileId: file.data };
}

export async function GET(request: Request, context: Context) {
  const input = await target(request, context);
  if (!input) return denied();
  const { user, contractId, fileId } = input;
  try {
    const status = await db.$transaction(
      async (tx) => {
        const { all } = await contractScopes(tx, user, contractId);
        const record = await tx.hop_dong.findFirst({
          where: { AND: [all, { id: contractId, company_id: user.companyId }] },
          select: { tep_lam_viec: { select: { id: true, loai_mime: true, khoa_luu_tru: true } } },
        });
        if (!record) return null;
        if (record.tep_lam_viec?.id !== fileId) return "stale" as const;
        return contractPdfStatus(tx, contractId, user.companyId, record.tep_lam_viec);
      },
      { isolationLevel: "RepeatableRead" },
    );
    return status ? result(status) : denied();
  } catch {
    return denied();
  }
}

export async function POST(request: Request, context: Context) {
  const origin = request.headers.get("origin");
  if (
    !origin ||
    origin !== requestOrigin(request.headers, request.url) ||
    !/^application\/json(?:;|$)/i.test(request.headers.get("content-type") ?? "")
  )
    return denied();
  const input = await target(request, context);
  if (!input) return denied();
  const { user, contractId, fileId } = input;
  try {
    const { action } = command.parse(await request.json());
    const status = await db.$transaction((tx) =>
      requestContractPreview(tx, user, contractId, fileId, action === "retry"),
    );
    // Giao diện đã chờ hết khoảng nghỉ trước khi gửi "resume".
    if (status === "pending") scheduleContractPreview(user, contractId, fileId, false);
    return result(status);
  } catch {
    return denied();
  }
}
