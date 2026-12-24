import type { Prisma, hop_dong, tep_hop_dong } from "@prisma/client";
import { activeLegalWord } from "./contract-legal-state";
import type { z } from "zod";
import { storedContractAnchorSchema } from "@/lib/validations/contract";
import { contractWordType, type ContractPhase4 } from "@/lib/contract";

type Source = Pick<tep_hop_dong, "id" | "sha256" | "loai_mime">;
export type StoredAnchor = z.infer<typeof storedContractAnchorSchema>;
type Change = { original: string; replacement: string; offset?: number };

// Quyết định đã khép lại ở phiên bản cũ vẫn thuộc lịch sử. Đề xuất còn mở
// trên cùng văn bản phải được xử lý cả khi người lập chỉ giải trình ở lượt trước.
export function mandatoryChange(anchor: StoredAnchor | undefined, round: number) {
  const proposal = anchor?.suggestion;
  if (!proposal) return false;
  const saved = proposal.resolution;
  return !saved || (saved.round === round && saved.status !== "kept");
}

// Chỉ ghép các lần nhận trong cùng đợt, bắt đầu từ bản trình bất biến.
// Một lần sửa riêng hoặc thay tệp làm đứt chuỗi. Không lấy nháp mới đè lên công việc đó.
export function acceptedFileChanges(
  source: Source | undefined,
  draft: Source | null,
  round: number,
  items: { anchor?: StoredAnchor; replacement: string }[],
): Change[] | null {
  if (!source || !draft || source.loai_mime !== draft.loai_mime) return null;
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

export function acceptedWordChanges(...args: Parameters<typeof acceptedFileChanges>) {
  return args[0]?.loai_mime === contractWordType ? acceptedFileChanges(...args) : null;
}

// Chỉ nháp dựng từ chính các quyết định trong đợt mới được chốt mà không thẩm định lại.
// Nháp sửa tay từ trước 4.3 cũng phải đi qua nhánh thẩm định lại.
export function negotiationStage(
  ...args: [...Parameters<typeof acceptedFileChanges>, legalHandoff?: boolean]
): NonNullable<ContractPhase4["stage"]> {
  const [source, draft, round, items, legalHandoff] = args;
  const changes = acceptedFileChanges(source, draft, round, items);
  if (!changes) return "external";
  // Tương thích hồ sơ cũ có bản Pháp chế đã bàn giao nhưng chưa chốt.
  if (legalHandoff) return "decide";
  if (items.some(({ anchor }) => {
    const proposal = anchor?.suggestion;
    if (!proposal) return false;
    const decision = proposal.resolution;
    return !decision || (decision.round === round && decision.status === "agreed");
  })) return "decide";
  return changes.length && source?.sha256 !== draft?.sha256 ? "seal" : "ready";
}

export async function readNegotiationStage(
  tx: Prisma.TransactionClient,
  h: Pick<hop_dong, "company_id" | "id" | "so_phien_ban_hien_tai" | "dot_xu_ly" | "tep_lam_viec_id">,
) {
  const scope = { company_id: h.company_id, hop_dong_id: h.id };
  const select = { id: true, sha256: true, loai_mime: true };
  const version = await tx.phien_ban_hop_dong.findFirstOrThrow({
    where: { ...scope, so_phien_ban: h.so_phien_ban_hien_tai },
    select: {
      id:true, tep_pdf_id:true, tep_nguon: { select },
      danh_sach_y_kien: {
        where: { parent_id: null, trang_thai: { not: "DA_XOA" },
          NOT: { luot_xu_ly: { is: { buoc:"THUONG_THAO" } } } },
        select: { tep_id:true, vi_tri: true, noi_dung: true },
      },
    },
  });
  const draft = await tx.tep_hop_dong.findFirstOrThrow({
    where: { ...scope, id: h.tep_lam_viec_id ?? -1 }, select,
  });
  const handed = await activeLegalWord(tx,h,version.id);
  const comments = version.danh_sach_y_kien.filter(c => c.tep_id === (handed?.pdf.id ?? version.tep_pdf_id));
  return negotiationStage(handed?.source ?? version.tep_nguon, draft, h.dot_xu_ly, comments.map(c => ({
    anchor: storedContractAnchorSchema.safeParse(c.vi_tri).data,
    replacement: c.noi_dung,
  })), !!handed);
}
