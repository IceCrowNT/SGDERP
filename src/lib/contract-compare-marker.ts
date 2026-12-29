import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import type { SessionUser } from "./session-types";
import type { CompareProgress } from "./contract-compare-progress";
import { contractProgressPath } from "./contract-files";

type Target = { id: number; scanId: number; requestId: string };

// Tệp tạm chỉ chứa số đếm, loại vùng và trang. Dùng kho chung để GET và Server Action
// vẫn thấy cùng tiến độ khi hai yêu cầu được phục vụ bởi hai tiến trình khác nhau.
function marker(user: SessionUser, input: Target) {
  return contractProgressPath(input.requestId, user.companyId, user.userId, input.id, input.scanId);
}

export async function readCompareProgress(user: SessionUser, input: Target): Promise<CompareProgress | null> {
  try {
    const { at, progress } = JSON.parse(await readFile(marker(user, input), "utf8"));
    return Date.now() - at < 60 * 60 * 1000 ? progress : null;
  } catch {
    return null;
  }
}

export function trackComparison(user: SessionUser, input: Target) {
  const file = marker(user, input);
  const temp = file + "." + randomUUID();
  let pending = Promise.resolve();
  let ai = false;
  return {
    get ai() { return ai; },
    update(progress: CompareProgress) {
      if (progress.stage === "read") ai = false;
      if (progress.stage === "ai") ai = true;
      // Các phiên AI chạy song song. Ghi lần lượt và đổi tên để không đọc dở JSON.
      // Lỗi hiển thị tiến độ không được làm hỏng lượt đối chiếu.
      const snapshot = JSON.stringify({ at: Date.now(), progress });
      pending = pending.then(async () => {
        await writeFile(temp, snapshot, { mode: 0o600 });
        await rename(temp, file);
      }).catch(() => {});
    },
    async close() {
      await pending;
      await Promise.allSettled([rm(temp, { force: true }), rm(file, { force: true })]);
    },
  };
}
