import { readdir } from "node:fs/promises";
import path from "node:path";
import { OMEGA_TEMPLATES, type OmegaTemplateOption } from "./accounting-omega-templates";

export function omegaTemplateDirectory(companyId: number) {
  if (!Number.isSafeInteger(companyId) || companyId < 1) throw new Error("Công ty không hợp lệ.");
  return path.resolve("var", "accounting-omega-templates", String(companyId));
}

export async function listOmegaTemplates(companyId: number): Promise<OmegaTemplateOption[]> {
  const names = new Set<string>();
  try {
    const entries = await readdir(omegaTemplateDirectory(companyId), { withFileTypes: true });
    for (const entry of entries) if (entry.isFile()) names.add(entry.name);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      // Sự cố kho tệp chỉ ảnh hưởng việc tải mẫu. Kế toán vẫn cần mở được danh mục SOP.
      console.error("Không đọc được danh sách mẫu Omega của công ty", companyId);
    }
  }
  return OMEGA_TEMPLATES.map(({ code, name }) => ({
    code, name, downloadUrl: names.has(`${code}.xlsx`) ? `/api/accounting/omega-templates/${code}` : null,
  }));
}
