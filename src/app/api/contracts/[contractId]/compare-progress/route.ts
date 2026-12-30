import { z } from "zod";
import { getSession } from "@/lib/auth";
import { contractScopes, createdContracts } from "@/lib/contract-access";
import { readCompareProgress } from "@/lib/contract-compare-marker";
import { db } from "@/lib/db";

const id = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(z.number().max(2147483647));
const schema = z.object({ id, scanId: id, requestId: z.string().uuid() });
const headers = { "Cache-Control": "private, no-store" };
const denied = () => new Response(null, { status: 404, headers });

export async function GET(request: Request, context: { params: Promise<{ contractId: string }> }) {
  const query = new URL(request.url).searchParams;
  const input = schema.safeParse({ id: (await context.params).contractId,
    scanId: query.get("scanId"), requestId: query.get("requestId") });
  if (!input.success || query.size !== 2) return denied();
  const user = await getSession();
  if (!user?.employeeId || !user.isActiveEmployee) return denied();
  const operator = user.contractActions?.some(right => right === "ARCHIVE" || right === "UPLOAD_SCAN");
  if (!operator) {
    if (!user.contractActions?.includes("CREATE")) return denied();
    const own = await db.hop_dong.findFirst({
      where: { id: input.data.id, AND: [createdContracts(user)] }, select: { id: true },
    });
    if (!own) return denied();
  }
  const progress = await readCompareProgress(user, input.data);
  if (!progress) return new Response(null, { status: 204, headers });
  if (!operator) return Response.json(progress, { headers });
  const { all } = await contractScopes(db, user, input.data.id);
  const record = await db.hop_dong.findFirst({
    where: { id: input.data.id, company_id: user.companyId, AND: [all] }, select: { id: true },
  });
  return record ? Response.json(progress, { headers }) : denied();
}
