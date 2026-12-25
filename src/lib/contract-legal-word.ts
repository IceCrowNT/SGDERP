import type { tep_hop_dong } from "@prisma/client";
import { readContractBytes } from "./contract-files";
import { locateWordChanges } from "./contract-negotiation-comparison";
import { compareContractWord } from "./contract-word-compare";
import { wordComparisonSchema } from "./validations/contract";

export {
  acceptLegalWord, assertCleanLegalWord, hasLegalWordTrackedChanges, prepareIssuedLegalWord, processLegalWordUpload,
} from "./contract-word-revisions";

type IssuedPair = { source: tep_hop_dong; pdf: tep_hop_dong; version: number; versionId: number };

// Mọi lần thay nháp đều đối chiếu với bản thực tế cấp cho lượt thẩm định.
// Bản này có thể đã gộp nhiều chỉnh sửa bắt buộc kể từ khi trình.
export async function compareLegalWord(base: IssuedPair, bytes: Buffer, preview: Buffer, beforePreview?:Buffer) {
  const metadata = {
    source: "word", baseVersion: base.version, baseVersionId: base.versionId,
    baseSourceId: base.source.id, basePdfId: base.pdf.id,
  };
  const original = await readContractBytes(base.source);
  try {
    const changes = original.equals(bytes) ? [] : await compareContractWord(original, bytes);
    const edits = changes.length
      ? await locateWordChanges(changes, beforePreview ?? await readContractBytes(base.pdf).catch(() => undefined), preview)
      : [];
    return wordComparisonSchema.parse({ ...metadata, status: "ready", edits });
  } catch {
    // Không đánh đồng việc không đọc được phần chữ với không có thay đổi.
    return wordComparisonSchema.parse({ ...metadata, status: "unavailable", edits: [] });
  }
}
