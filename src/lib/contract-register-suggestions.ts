import { z } from "zod/v4";
import { contractRegisterKeys } from "./contract";
import { extractContractText, expandedCompanyName } from "./contract-ai-extract";
import { registerSuggestion, type RegisterSuggestion } from "./contract-compare-types";

export const scanField = z.strictObject({
  field:z.enum(contractRegisterKeys), value:z.string().max(255), quote:z.string().max(400),
  confidence:z.int().min(0).max(100),
});
export type ScanCandidate = z.infer<typeof scanField> & {page:number; region:string; reviewOnly?:boolean};
type Company = Parameters<typeof extractContractText>[2];

const fold = (s:string) => s.normalize("NFC").toLowerCase().replace(/\s+/gu,"");
const clean = (s:string) => s.normalize("NFC").replace(/\s+/gu," ").trim();

// Chỉ xét vùng quét của văn bản chính. Ghép các vùng tại ERP để nhận ra đúng
// đối tác dù mỗi bên nằm trong một phiên AI riêng.
export function scanSuggestions(candidates:ScanCandidate[], pages:string[], company:Company) {
  const matches = new Map<string,ScanCandidate[]>();
  const known = extractContractText(pages,"pdf",company).reading.fields;
  for (const candidate of candidates) {
    const {field,region} = candidate;
    const value = clean(candidate.value), quote = clean(candidate.quote);
    if (!value || !quote || /\0|…|\.{3}/u.test(value+quote) || !fold(region).includes(fold(quote))) continue;
    if (value.length > (field === "taxCode" ? 50 : field === "number" || field === "type" ? 100 : 255)) continue;
    if (["signedOn","validFrom","validTo","amount","currency"].includes(field)) {
      // Dùng cùng bộ đọc ngày và tổng tiền với lúc lập. Loại ngày mở đầu, đơn giá, tạm ứng.
      if (extractContractText([quote],"pdf",company).reading.fields[field]?.value !== value) continue;
    } else {
      if (!fold(quote).includes(fold(value))) continue;
      if (field === "partner" && expandedCompanyName(value) === expandedCompanyName(company.ten_cong_ty)) continue;
      if (field === "taxCode" && (!/^\d{10}(?:-?\d{3})?$/.test(value) ||
        value.replace(/-/g,"") === company.ma_so_thue?.replace(/-/g,""))) continue;
      if ((field === "partner" || field === "taxCode") && known[field] && fold(known[field].value) !== fold(value)) continue;
    }
    const list = matches.get(field) ?? [];
    list.push({...candidate,value,quote});
    matches.set(field,list);
  }
  const suggestions:RegisterSuggestion[] = [];
  for (const field of contractRegisterKeys) {
    const list = matches.get(field);
    if (!list?.length || new Set(list.map(c => fold(c.value))).size > 1) continue;
    const {value,quote,page,confidence} = list.sort((a,b) => b.confidence-a.confidence || a.page-b.page)[0];
    const source = known[field];
    const auto = !list.some(c => c.reviewOnly) && confidence >= 90 && !!source && fold(source.value) === fold(value)
      && source.location === "Trang " + page;
    const item = registerSuggestion.safeParse({field,value,quote,page,auto});
    if (item.success) suggestions.push(item.data);
  }
  return suggestions;
}
