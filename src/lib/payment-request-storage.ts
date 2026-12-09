import path from "node:path";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { z } from "zod";

const directory = path.resolve("var", "accounting-requests");
const filePath = (key: string) => path.join(directory, z.string().uuid().parse(key));

export async function storePaymentFile(bytes: Buffer) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const key = randomUUID();
  await writeFile(filePath(key), bytes, { flag: "wx", mode: 0o600 });
  return key;
}

export function readPaymentFile(key: string) {
  return readFile(filePath(key));
}

export function unlinkPaymentFile(key: string) {
  return unlink(filePath(key));
}
