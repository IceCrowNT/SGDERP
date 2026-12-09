export const OMEGA_TEMPLATES = [
  { code: "GE3017", name: "Phiếu kế toán (PKT)", sheetName: "03_GE3017_PKT" },
  { code: "GE3022", name: "Phiếu chi tiền (PCT)", sheetName: "04_GE3022_PCT" },
  { code: "GE3033", name: "Phiếu mua hàng (PMH)", sheetName: "05_GE3033_PMH" },
  { code: "GE3044", name: "Báo nợ ngân hàng (BNN)", sheetName: "06_GE3044_BNN" },
] as const;

export type OmegaTemplateOption = { code: string; name: string; downloadUrl: string | null };

export function findOmegaTemplate(value: string | undefined) {
  const text = value?.trim().toUpperCase().replace(/\s*\(\s*/g, "(").replace(/\s*\)/g, ")");
  return OMEGA_TEMPLATES.find(({ code, sheetName }) =>
    text === code || text === sheetName || text === `${code}(${sheetName.split("_")[2]})`);
}
