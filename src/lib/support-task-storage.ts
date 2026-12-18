import path from "node:path";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AttachmentError } from "./shared/attachment";
import { validateUploadedFile } from "./shared/file-upload";
import { TaskError } from "./support-task-access";
export const taskStorage = () =>
  path.resolve(
    process.env.TASK_ATTACHMENT_STORAGE_DIR ||
      path.join(process.cwd(), "var", "task-attachments"),
  );

// Công việc giữ quy tắc tải tệp chặt hơn và cách báo lỗi sẵn có cho phiếu giao việc.
export async function validateTaskFile(file: File) {
  try {
    return await validateUploadedFile(file);
  } catch (error) {
    if (error instanceof AttachmentError) throw new TaskError(error.message);
    throw error;
  }
}

export async function storeTaskBytes(bytes: Buffer) {
  const key = randomUUID();
  await mkdir(taskStorage(), { recursive: true, mode: 0o700 });
  await writeFile(path.join(taskStorage(), key), bytes, {
    flag: "wx",
    mode: 0o600,
  });
  return key;
}
export async function readTaskBytes(key: string) {
  return readFile(path.join(taskStorage(), z.string().uuid().parse(key)));
}
