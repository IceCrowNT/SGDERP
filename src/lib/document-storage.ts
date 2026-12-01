import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

const directory = () => path.resolve(process.env.DOCUMENT_STORAGE_DIR || "var/documents");
const filePath = (key: string) => path.join(directory(), z.string().uuid().parse(key));

export async function storeDocument(key: string, bytes: Buffer) {
  await mkdir(directory(), { recursive: true, mode: 0o700 });
  await writeFile(filePath(key), bytes, { flag: "wx", mode: 0o600 });
}
export const readDocument = (key: string) => readFile(filePath(key));
export const discardDocument = (key: string) => rm(filePath(key), { force: true });
