import { randomUUID } from "node:crypto";
import type { SessionUser } from "./auth";
import { contractWordType } from "./contract";
import { editableContract, readContractBytes } from "./contract-files";
import { locateComparedWord } from "./contract-negotiation-anchors";
import { compareContractWord, type ContractWordChange } from "./contract-word-compare";
import { db } from "./db";
import { wordComparisonSchema } from "./validations/contract";

const comparisonEdit = wordComparisonSchema.shape.edits.element;

// Kết quả so sánh và tọa độ là hai phần độc lập. Vẫn cho đọc Trước/Sau
// khi PDF có trang xoay, phông khó đọc hoặc nhiều đoạn giống hệt nhau.
export async function locateWordChanges(changes:ContractWordChange[], before:Buffer | undefined, after:Buffer) {
  const oldLocations = before
    ? await locateComparedWord(before, changes.map(c => c.before)).catch(() => [])
    : [];
  const newLocations = await locateComparedWord(after, changes.map(c => c.after), true).catch(() => []);
  return changes.map(({before, after}, index) => {
    const first = oldLocations[index]?.[0];
    const anchor = { page:0, rects:[], quote:before.quote };
    const edit = { id:randomUUID(), reason:"", replacement:after.quote,
      context:{prefix:after.prefix, suffix:after.suffix} };
    const located = comparisonEdit.safeParse({
      ...edit, anchor:first ? {...first, quote:before.quote} : anchor,
      ...(newLocations[index] && {after:newLocations[index]}),
    });
    return located.success ? located.data : comparisonEdit.parse({ ...edit, anchor });
  });
}

export async function prepareWordComparison(user:SessionUser, contractId:number, bytes:Buffer, pdf:Buffer) {
  // Sau nhiều lần thay nháp, tệp làm việc không còn là bản đã đưa cho đối tác.
  // Luôn lấy cặp Word/PDF của phiên bản đã chốt thuộc chính lượt đang xử lý.
  const base = await db.$transaction(async tx => {
    const { row } = await editableContract(tx, user, contractId, false, "negotiated");
    const digest = { id:true, loai_mime:true, khoa_luu_tru:true, kich_thuoc:true, sha256:true } as const;
    return tx.phien_ban_hop_dong.findFirstOrThrow({
      where:{ hop_dong_id:row.id, company_id:row.company_id, so_phien_ban:row.so_phien_ban_hien_tai },
      select:{ id:true, so_phien_ban:true, tep_nguon:{select:digest}, tep_pdf:{select:digest} },
    });
  }, { isolationLevel:"RepeatableRead" });
  const metadata = { source:"word", baseVersion:base.so_phien_ban, baseVersionId:base.id,
    baseSourceId:base.tep_nguon.id, basePdfId:base.tep_pdf.id };
  // Nếu mốc là PDF thì vẫn giữ bản Word mới là nháp riêng của người lập.
  const unavailable = wordComparisonSchema.parse({ ...metadata, status:"unavailable", edits:[] });
  if (base.tep_nguon.loai_mime !== contractWordType) return unavailable;
  try {
    const original = await readContractBytes(base.tep_nguon);
    if (original.equals(bytes)) return;
    const changes = await compareContractWord(original, bytes);
    const edits = changes.length
      ? await locateWordChanges(changes, await readContractBytes(base.tep_pdf).catch(() => undefined), pdf)
      : [];
    return wordComparisonSchema.parse({ ...metadata, status:"ready", edits });
  } catch {
    // Không làm mất nháp hợp lệ vì bộ đối chiếu không đọc được phần chữ.
    // Phải tách trạng thái này khỏi kết quả đã đọc và không thấy khác biệt.
    return unavailable;
  }
}
