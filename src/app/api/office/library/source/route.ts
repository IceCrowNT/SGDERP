import { db } from "@/lib/db";
import { checkLibraryTicket, libraryOfficeFile } from "@/lib/document-office";
import { readDocument } from "@/lib/document-storage";

export async function GET(request: Request) {
  try {
    const { data, actor } = await checkLibraryTicket(request, "source");
    const file = await db.$transaction(tx => libraryOfficeFile(tx, actor, data.fileId, { write: data.edit, revision: data.revision, trash: data.trash }));
    if (file.latest !== data.base) throw Error();
    return new Response(new Uint8Array(await readDocument(file.latest)), { headers: {
      "Content-Type": file.row.loai_mime, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch { return new Response(null, { status: 404 }); }
}
