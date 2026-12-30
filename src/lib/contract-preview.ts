import { randomUUID } from "node:crypto";
import { readFile, rm, stat, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import type { Prisma, tep_hop_dong } from "@prisma/client";
import { after } from "next/server";
import type { SessionUser } from "@/lib/auth";
import { contractPreviewQuietMs, contractPreviewLeaseMs } from "@/lib/contract";
import {
  contractPreviewMarker,
  contractWordType,
  editableContract,
  findContractPdf,
  getContractSource,
  insertContractPdf,
  readContractBytes,
  withRenderedContractPdf,
} from "@/lib/contract-files";
import { db } from "@/lib/db";

type Tx = Prisma.TransactionClient;
type Source = Pick<tep_hop_dong, "loai_mime" | "khoa_luu_tru">;

// Tệp trong kho riêng chỉ ghi mã lượt chạy hoặc "error". Cặp tệp trong DB
// quyết định PDF nào đã sẵn sàng, kể cả khi tiến trình dừng sau commit.
async function markerValue(path: string) {
  try {
    return await readFile(path, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

export async function contractPdfStatus(tx: Tx, contractId: number, companyId: number, source: Source) {
  if (
    source.loai_mime !== contractWordType ||
    (await findContractPdf(tx, contractId, companyId, source.khoa_luu_tru))
  )
    return "ready" as const;
  const path = contractPreviewMarker(source.khoa_luu_tru);
  return (await markerValue(path)) === "error" ? ("error" as const) : ("pending" as const);
}

// POST chạy dưới cùng khóa hồ sơ với thao tác thay tệp. Chỉ "retry" được xóa lỗi.
export async function requestContractPreview(
  tx: Tx,
  user: SessionUser,
  contractId: number,
  fileId: number,
  retry: boolean,
) {
  const { row } = await editableContract(tx, user, contractId, true, "preview");
  if (row.tep_lam_viec_id !== fileId) return "stale" as const;
  const source = await getContractSource(tx, contractId, user.companyId, fileId);
  const status = await contractPdfStatus(tx, contractId, user.companyId, source);
  if (!retry || status !== "error") return status;
  await rm(contractPreviewMarker(source.khoa_luu_tru), { force: true });
  return "pending" as const;
}

async function renderLatest(user: SessionUser, contractId: number, fileId: number) {
  const token = randomUUID();
  const source = await db.$transaction(async (tx) => {
    const { row } = await editableContract(tx, user, contractId, true, "preview");
    if (row.tep_lam_viec_id !== fileId) return null;
    const word = await getContractSource(tx, contractId, user.companyId, fileId);
    if ((await contractPdfStatus(tx, contractId, user.companyId, word)) !== "pending") return null;
    const path = contractPreviewMarker(word.khoa_luu_tru);
    // Nhiều tab hoặc tiến trình dùng chung kho. Cho phép phục hồi khi máy chủ
    // dừng giữa chừng mà không giữ kết nối DB trong lúc chạy LibreOffice.
    if ((await markerValue(path)) !== null) {
      const info = await stat(path);
      if (Date.now() - info.mtimeMs < contractPreviewLeaseMs) return null;
      await rm(path, { force: true });
    }
    await writeFile(path, token, { mode: 0o600, flag: "wx" });
    return word;
  });
  if (!source) return;
  const path = contractPreviewMarker(source.khoa_luu_tru);
  try {
    await withRenderedContractPdf(await readContractBytes(source), (pdf) =>
      db.$transaction(async (tx) => {
        const { row } = await editableContract(tx, user, contractId, true, "preview");
        if (
          row.tep_lam_viec_id !== fileId ||
          (await markerValue(path)) !== token ||
          (await findContractPdf(tx, contractId, user.companyId, source.khoa_luu_tru))
        )
          return { duplicate: true };
        const current = await getContractSource(tx, contractId, user.companyId, fileId);
        if (current.khoa_luu_tru !== source.khoa_luu_tru || current.sha256 !== source.sha256)
          throw new Error("Nguồn PDF đã thay đổi.");
        await readContractBytes(current);
        await insertContractPdf(tx, current, pdf);
        return { duplicate: false };
      }),
      { user, check: async tx => {
        const { row } = await editableContract(tx, user, contractId, false, "preview");
        if (row.tep_lam_viec_id !== fileId) throw new Error("Bản Word đã thay đổi.");
      } },
    );
    if ((await markerValue(path)) === token) await rm(path, { force: true });
  } catch {
    if ((await markerValue(path)) === token) await writeFile(path, "error", { mode: 0o600 });
  }
}

export function scheduleContractPreview(user: SessionUser, contractId: number, fileId: number, wait = true) {
  after(async () => {
    if (wait) await delay(contractPreviewQuietMs);
    try {
      await renderLatest(user, contractId, fileId);
    } catch {
      // Nếu kho hoặc DB tạm ngắt, mở lại nháp sẽ yêu cầu đồng bộ tiếp.
      // Không đưa nội dung tài liệu hay thông tin phiên vào nhật ký.
      console.warn("PC01: chưa thể đồng bộ PDF nháp.");
    }
  });
}
