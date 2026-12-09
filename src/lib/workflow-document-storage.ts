import { createHash, randomUUID } from "node:crypto";
import { link, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

const id = z.number().int().positive().max(2_147_483_647);
const templateMetadata = z.object({
  companyId: id,
  sourceId: id,
  sourceVersionId: id.nullable(),
  fileName: z.string().min(1).max(255),
  size: z.number().int().positive(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  copiedAt: z.string().datetime(),
});
export type WorkflowOutputTemplate = z.infer<typeof templateMetadata>;

function companyDirectory(companyId: number) {
  return path.resolve(process.env.WORKFLOW_DOCUMENT_STORAGE_DIR || "var/workflow-documents", String(id.parse(companyId)));
}

function outputPath(companyId: number, recordId: number) {
  return path.join(companyDirectory(companyId), "outputs", id.parse(recordId) + ".docx");
}

function isFsError(error: unknown, code: string) {
  return error instanceof Error && "code" in error && error.code === code;
}

async function readOptional(file: string) {
  try {
    return await readFile(file);
  } catch (error) {
    if (isFsError(error, "ENOENT")) return null;
    throw error;
  }
}

export async function getWorkflowOutputTemplate(companyId: number): Promise<WorkflowOutputTemplate | null> {
  const bytes = await readOptional(path.join(companyDirectory(companyId), "template", "source.json"));
  if (!bytes) return null;
  const source = templateMetadata.parse(JSON.parse(bytes.toString("utf8")));
  if (source.companyId !== companyId) throw Error("Biểu mẫu nằm sai kho của công ty.");
  return source;
}

function verifyBytes(bytes: Buffer, source: Pick<WorkflowOutputTemplate, "size" | "sha256">) {
  if (bytes.length !== source.size || createHash("sha256").update(bytes).digest("hex") !== source.sha256) {
    throw Error("Nội dung biểu mẫu không khớp với phiên bản đã ghi nhận.");
  }
}

export async function readWorkflowOutputTemplate(companyId: number): Promise<Buffer | null> {
  const source = await getWorkflowOutputTemplate(companyId);
  if (!source) return null;
  const bytes = await readFile(path.join(companyDirectory(companyId), "template", "form.docx"));
  verifyBytes(bytes, source);
  return bytes;
}

/** Publish both bytes and provenance together. Never replace a company's installed default. */
export async function installWorkflowOutputTemplate(
  source: Omit<WorkflowOutputTemplate, "copiedAt">,
  bytes: Buffer,
): Promise<WorkflowOutputTemplate> {
  const metadata = templateMetadata.parse({ ...source, copiedAt: new Date().toISOString() });
  verifyBytes(bytes, metadata);
  const directory = companyDirectory(metadata.companyId);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const staging = await mkdtemp(path.join(directory, ".template-"));
  try {
    await writeFile(path.join(staging, "form.docx"), bytes, { mode: 0o600, flag: "wx" });
    await writeFile(path.join(staging, "source.json"), JSON.stringify(metadata), { mode: 0o600, flag: "wx" });
    try {
      await rename(staging, path.join(directory, "template"));
      return metadata;
    } catch (error) {
      // On POSIX, rename onto a non-empty directory fails without touching the winner.
      if (!isFsError(error, "ENOTEMPTY") && !isFsError(error, "EEXIST")) throw error;
      const installed = await getWorkflowOutputTemplate(metadata.companyId);
      if (!installed || installed.sourceId !== metadata.sourceId || installed.sourceVersionId !== metadata.sourceVersionId
        || installed.sha256 !== metadata.sha256) {
        throw Error("Công ty đã có một phiên bản phiếu đầu ra mặc định khác.");
      }
      await readWorkflowOutputTemplate(metadata.companyId);
      return installed;
    }
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

export function readWorkflowOutput(companyId: number, recordId: number): Promise<Buffer | null> {
  return readOptional(outputPath(companyId, recordId));
}

export async function hasWorkflowOutput(companyId: number, recordId: number): Promise<boolean> {
  try {
    return (await stat(outputPath(companyId, recordId))).isFile();
  } catch (error) {
    if (isFsError(error, "ENOENT")) return false;
    throw error;
  }
}

export async function storeWorkflowOutput(companyId: number, recordId: number, bytes: Buffer): Promise<Buffer> {
  return publishOutput(outputPath(companyId, recordId), bytes);
}

// Lưu bản theo địa chỉ đang truy cập, giữ nguyên từng byte của phiếu đã phát hành.
export async function getWorkflowWordVariant(
  companyId: number, recordId: number, docx: Buffer, recordUrl: string, render: () => Promise<Buffer>,
) {
  const hash = createHash("sha256").update("qr-right-v1").update(recordUrl).update(docx).digest("hex");
  const file = path.join(companyDirectory(companyId), "outputs", "variants", `${id.parse(recordId)}-${hash}.docx`);
  return await readOptional(file) ?? publishOutput(file, await render());
}

const pendingPreviews = new Map<string, Promise<Buffer>>();

/** Called after checking access to the source record. Restored or replaced DOCX bytes get a new preview. */
export async function getWorkflowPdfPreview(
  companyId: number, recordId: number, docx: Buffer, convert: (source: Buffer) => Promise<Buffer>,
): Promise<Buffer> {
  const hash = createHash("sha256").update(docx).digest("hex");
  const target = path.join(companyDirectory(companyId), "previews", `${id.parse(recordId)}-${hash}.pdf`);
  return cachedPrint(target, () => convert(docx));
}

async function cachedPrint(target: string, render: () => Promise<Buffer>) {
  const cached = await readOptional(target);
  if (cached) return cached;
  const pending = pendingPreviews.get(target);
  if (pending) return pending;
  const rendering = render().then(bytes => publishOutput(target, bytes));
  pendingPreviews.set(target, rendering);
  try {
    return await rendering;
  } finally {
    pendingPreviews.delete(target);
  }
}

function attachmentPath(companyId: number, key: string) {
  return path.join(companyDirectory(companyId), "attachments", z.string().uuid().parse(key));
}

export async function storeWorkflowAttachment(companyId: number, key: string, bytes: Buffer) {
  const target = attachmentPath(companyId, key);
  await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
  await writeFile(target, bytes, { flag: "wx", mode: 0o600 });
}

export function discardWorkflowAttachment(companyId: number, key: string) {
  return rm(attachmentPath(companyId, key), { force: true });
}

type AttachmentSource = { company_id: number; khoa_luu_tru: string; sha256: string; kich_thuoc: number; ten_tep_goc: string };

export async function readWorkflowAttachment(file: AttachmentSource) {
  const bytes = await readFile(attachmentPath(file.company_id, file.khoa_luu_tru));
  verifyBytes(bytes, { sha256: file.sha256, size: file.kich_thuoc });
  return bytes;
}

export async function getWorkflowAttachmentPrint(file: AttachmentSource, url: string) {
  // Hai lần xuất qua localhost và tên miền công ty phải có hai bản in với đúng liên kết.
  const variant = createHash("sha256").update(JSON.stringify(["bottom-right-v1", file.sha256, url])).digest("hex");
  const target = path.join(companyDirectory(file.company_id), "attachment-prints", z.string().uuid().parse(file.khoa_luu_tru), variant + ".pdf");
  return cachedPrint(target, async () => {
    const { renderWorkflowAttachmentPrint } = await import("./workflow-attachment-print");
    return renderWorkflowAttachmentPrint(await readWorkflowAttachment(file), file.ten_tep_goc, url);
  });
}

async function publishOutput(target: string, bytes: Buffer): Promise<Buffer> {
  if (!bytes.length) throw Error("Phiếu đầu ra chưa có nội dung.");
  const directory = path.dirname(target);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const staged = path.join(directory, "." + randomUUID());
  try {
    await writeFile(staged, bytes, { mode: 0o600, flag: "wx" });
    try {
      // A reader can see only a fully written file, even when multiple workers finish together.
      await link(staged, target);
      return bytes;
    } catch (error) {
      if (!isFsError(error, "EEXIST")) throw error;
      return await readFile(target);
    }
  } finally {
    await rm(staged, { force: true });
  }
}
