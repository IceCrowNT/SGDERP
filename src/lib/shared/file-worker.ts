import path from "node:path";
import type { WorkerOptions } from "node:worker_threads";

// next.config.ts đã đóng gói nguyên bản hai script CommonJS qua outputFileTracingIncludes.
// Dùng worker gốc của Node để Server Action không đi qua loader __dirname của Turbopack.
export function startFileWorker(kind: "document" | "sheet", options: WorkerOptions) {
  const entry = kind === "document" ? "document-worker.cjs" : "sheet-worker.cjs";
  const { Worker } = process.getBuiltinModule("node:worker_threads") as typeof import("node:worker_threads");
  return new Worker(path.join(process.cwd(), "src/lib/shared", entry), options);
}
