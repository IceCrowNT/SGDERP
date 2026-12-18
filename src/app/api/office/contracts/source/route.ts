import { readContractBytes } from "@/lib/contract-files";
import { contractOfficeFile, readContractTicket } from "@/lib/contract-office";
import { db } from "@/lib/db";

export async function GET(request: Request) {
  try {
    const { data, user } = await readContractTicket(request, "source");
    const { file } = await db.$transaction(tx => contractOfficeFile(tx, user, data));
    return new Response(new Uint8Array(await readContractBytes(file)), { headers: {
      "Content-Type": file.loai_mime, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    } });
  } catch { return new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } }); }
}
