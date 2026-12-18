import type { tep_hop_dong } from "@prisma/client";
import type { z } from "zod";
import type { storedContractAnchorSchema } from "@/lib/validations/contract";
import { contractWordType } from "@/lib/contract-files";

type Source = Pick<tep_hop_dong, "id" | "sha256" | "loai_mime">;
export type StoredAnchor = z.infer<typeof storedContractAnchorSchema>;
type Change = { original: string; replacement: string; offset?: number };

// Chỉ ghép các lần nhận trong cùng đợt, bắt đầu từ bản trình bất biến.
// Một lần sửa riêng hoặc thay tệp làm đứt chuỗi. Không lấy nháp mới đè lên công việc đó.
export function acceptedWordChanges(
  source: Source | undefined,
  draft: Source | null,
  round: number,
  items: { anchor?: StoredAnchor; replacement: string }[],
): Change[] | null {
  if (source?.loai_mime !== contractWordType || draft?.loai_mime !== contractWordType) return null;
  const chain = new Map<number, { before: number; size: number; changes: Change[] }>();
  for (const { anchor, replacement } of items) {
    const saved = anchor?.suggestion?.resolution;
    if (saved?.status !== "accepted" || saved.round !== round) continue;
    if (!anchor?.quote || saved.before === saved.after) return null;
    const size = saved.batchSize ?? 1;
    const group = chain.get(saved.after) ?? { before: saved.before, size, changes: [] as Change[] };
    if (group.before !== saved.before || group.size !== size || group.changes.length >= size) return null;
    group.changes.push({
      original: anchor.quote,
      replacement,
      ...(saved.offset !== undefined && { offset: saved.offset }),
    });
    chain.set(saved.after, group);
  }
  if (!chain.size) return source.sha256 === draft.sha256 ? [] : null;
  const groups: Change[][] = [];
  let cursor = draft.id;
  const visited = new Set<number>();
  while (chain.size) {
    const link = chain.get(cursor);
    visited.add(cursor);
    if (!link || link.changes.length !== link.size || visited.has(link.before)) return null;
    groups.push(link.changes);
    chain.delete(cursor);
    cursor = link.before;
  }
  // Lần nhận đầu tiên đã đối chiếu mã băm, kể cả khi trình lại cùng nội dung từ tệp khác.
  return groups.reverse().flat();
}
