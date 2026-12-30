import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod/v4";
import { readAiConnection } from "./ai-connection";
import { auditData, callAiProvider, modelText, reserveAiRequest } from "./ai-model-call";
import type { SessionUser } from "./auth";
import { db } from "./db";

const evidenceSchema = z.strictObject({
  issue: z.enum(["border", "image"]),
  expected: z.enum(["first", "all", "none", "complex"]),
  pages: z.int().positive(),
  frames: z.int().nonnegative(),
  repeatedImage: z.boolean(),
});
export type PreviewEvidence = z.infer<typeof evidenceSchema>;
// Quyền thuộc thao tác phát sinh PDF. Người thẩm định không cần quyền lập hồ sơ.
export type PreviewAccess = {
  user: SessionUser;
  check: (tx: Prisma.TransactionClient) => Promise<unknown>;
};

const adviceSchema = z.strictObject({ check: z.enum(["border", "image", "manual"]) });
const schema = z.toJSONSchema(adviceSchema);
delete schema.$schema;
const job = "CONTRACT_EXTRACT";

// Mỗi bất thường chưa có quy tắc chỉ hỏi một lần. Gợi ý định hướng kiểm tra,
// không cấp quyền sửa PDF và không chuyển nội dung hay định danh hồ sơ ra ngoài.
export async function suggestPreviewCheck({ user, check }: PreviewAccess, evidence: PreviewEvidence): Promise<"border" | "image" | "manual"> {
  try {
    const parsed = evidenceSchema.safeParse(evidence);
    if (!parsed.success) return "manual";
    const checkSource = async (tx: Prisma.TransactionClient) => { await check(tx); };
    const connection = await readAiConnection(user.companyId, job);
    if (connection.conflict || !connection.connectionId || !connection.keyVersion) return "manual";
    const requestId = randomUUID();
    await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM chung.cong_ty WHERE id=${user.companyId} FOR UPDATE`;
      await checkSource(tx);
      await reserveAiRequest(tx, user, requestId);
    });
    try {
      const response = await callAiProvider({
        session: user, requestId, job, connection, checkSource, step: 1, deadline: Date.now() + 5_000,
        body: JSON.stringify({
          model: connection.model, store: false, max_output_tokens: 256,
          instructions: [
            "Đề xuất một cách xử lý theo thống kê sau khi chuyển Word sang PDF. Không sửa tài liệu.",
            "expected là phạm vi khung trong Word (trang đầu, mọi trang, không có hoặc phức tạp).",
            "pages là số trang PDF, frames là số khung phát hiện, repeatedImage cho biết có ảnh lặp.",
            "border đề xuất chỉ bỏ nét khung lặp ngoài phạm vi từng phần khi kiểm tra lại Word.",
            "image đề xuất chỉ loại bản sao hình chìm thừa khi đối chiếu đầu trang, giữ logo trong nội dung.",
            "Nếu thiếu căn cứ, chọn manual để người lập đối chiếu thủ công.",
          ].join(" "),
          input: JSON.stringify(parsed.data),
          text: { format: { type: "json_schema", name: "contract_preview_check", strict: true, schema } },
        }),
      });
      if (response.status !== "completed" || (await readAiConnection(user.companyId, job)).stamp !== connection.stamp)
        return "manual";
      await checkSource(db);
      const advice = adviceSchema.parse(JSON.parse(modelText(response)));
      return advice.check === parsed.data.issue ? advice.check : "manual";
    } finally {
      await db.nhat_ky_hoat_dong.create({ data: auditData(user, requestId, "AI_DONE", { job, mode: "preview" }) });
    }
  } catch {
    // Lỗi quyền, hạn mức, kết nối hoặc phản hồi đều giữ nguyên bản xuất và cần người kiểm tra.
    return "manual";
  }
}
