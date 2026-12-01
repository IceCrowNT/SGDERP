import path from "node:path";
import type { WorkerOptions } from "node:worker_threads";

// next.config.ts đã đóng gói nguyên bản hai script CommonJS qua outputFileTracingIncludes.
// Dùng worker gốc của Node để Server Action không đi qua loader __dirname của Turbopack.
export function startAiFileWorker(entry: "ai-document-worker.cjs" | "ai-sheet-worker.cjs", options: WorkerOptions) {
  const { Worker } = process.getBuiltinModule("node:worker_threads") as typeof import("node:worker_threads");
  return new Worker(path.join(process.cwd(), "src/lib", entry), options);
}
