import { loadEnvConfig } from "@next/env";
import { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { validateOfficeZip } from "../src/lib/ai-attachment-parser";
import { readDocument } from "../src/lib/document-storage";
import { installWorkflowOutputTemplate } from "../src/lib/workflow-document-storage";
import { renderWorkflowOutputWord } from "../src/lib/workflow-output-word";

loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");
const db = new PrismaClient();

async function main() {
  const args = z.tuple([z.coerce.number().int().positive(), z.coerce.number().int().positive()])
    .safeParse(process.argv.slice(2));
  if (!args.success) throw Error("Cú pháp: npx tsx scripts/install-workflow-output-template.ts <company-id> <document-id>");
  const [companyId, sourceId] = args.data;
  const row = await db.tai_lieu.findFirst({
    where: { id: sourceId, company_id: companyId, khu_vuc: "chung", deleted_at: null },
    select: {
      ten_tep_goc: true, loai_mime: true, khoa_luu_tru: true, kich_thuoc: true, sha256: true,
      phien_ban: { orderBy: { id: "desc" }, take: 1, select: { id: true, khoa_luu_tru: true, kich_thuoc: true, sha256: true } },
    },
  });
  if (!row || !row.ten_tep_goc.toLowerCase().endsWith(".docx")
    || row.loai_mime !== "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
    throw Error("Không tìm thấy phiếu Word yêu cầu trong Tài liệu dùng chung của công ty.");
  }
  const version = row.phien_ban[0];
  const source = version ?? row;
  const bytes = await readDocument(source.khoa_luu_tru);
  await validateOfficeZip(bytes, "docx");
  // Confirm the shared file can fill every required field and a repeating row before pinning it.
  // The trial document stays in memory, including the trial QR if its placeholder is present.
  await renderWorkflowOutputWord(bytes, {
    workflowName: "", code: "", createdAt: "", requester: "", department: "", status: "",
    issuedAt: "", title: "", content: "", result: "",
    steps: [{ name: "", actor: "", at: "", result: "" }], recordUrl: "https://example.invalid/workflows/1",
  });
  const result = await installWorkflowOutputTemplate({
    companyId, sourceId, sourceVersionId: version?.id ?? null, fileName: row.ten_tep_goc,
    size: source.kich_thuoc, sha256: source.sha256,
  }, bytes);
  console.log(JSON.stringify(result));
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : "Không sao chép được biểu mẫu quy trình.");
  process.exitCode = 1;
}).finally(() => db.$disconnect());
