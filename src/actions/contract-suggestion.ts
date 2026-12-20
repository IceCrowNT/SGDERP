"use server";

import type { ContractSaveResult } from "@/lib/contract";

// Các tab cũ có thể vẫn gửi từng quyết định. Không cho chúng thay đổi dữ liệu.
export async function resolveContractSuggestion(): Promise<ContractSaveResult> {
  return { success: false, error: "Không thể chọn sửa đổi riêng lẻ. Hãy tải lại hồ sơ để xác nhận toàn bộ chỉnh sửa." };
}
