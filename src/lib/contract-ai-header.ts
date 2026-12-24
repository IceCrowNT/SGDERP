import { z } from "zod/v4";
import { sourceGroup, type DocumentIdentities } from "./ai-document-identities";
import { documentParts, type Company, type ContractContextLine, type Format } from "./contract-ai-context";
import { expandedCompanyName, type ContractEvidence, type ContractReading } from "./contract-ai-extract";
import { CONTRACT_AI_GUIDES } from "./validations/ai-governance";

const selection = z.strictObject({ id: z.string(), value: z.string() }).nullable();
export const headerSchema = z.strictObject({
  title: selection, type: selection, number: selection,
  partner: selection, taxCode: selection, ourName: selection, ourTaxCode: selection,
});
export type Header = z.infer<typeof headerSchema>;
export type ContractHeaderPlan = {
  lines: ContractContextLine[];
  company: { name: string; taxCode: string | null };
};

export function prepareContractHeader(fragments: string[], format: Format, company: Company) {
  const [lines = [], ...remaining] = documentParts(fragments, format);
  return { lines, remaining, company: { name: company.ten_cong_ty, taxCode: company.ma_so_thue } };
}

function evidence(lines: ContractContextLine[], field: keyof Header, selected: Header[keyof Header]): ContractEvidence | undefined {
  if (!selected) return;
  const index = lines.findIndex(item => item.id === selected.id);
  if (index < 0 || !selected.value || selected.value.length > 700) return;
  const longField = ["title", "type", "partner", "ourName"].includes(field);
  const match = sourceGroup(lines, index, selected.value, longField ? 4 : 1);
  if (!match) return;
  const { span, quote, group } = match;
  const value = span.value;
  if (/[\[\]]|\.{2,}|…|_{2,}/u.test(value)) return;
  if (longField && (!/\p{L}/u.test(value) || value.length > (field === "type" ? 100 : 255))) return;
  const before = group[0].text.slice(0, span.start), after = group[0].text.slice(span.end);
  if (field === "number" && (value.length > 100 || !/\d/u.test(value) ||
    /^(?:\d{9,}|\d{10}-\d{3}|(?:19|20)\d{2})$/u.test(value) ||
    /(?:\.{2,}|…|_{2,}|[/–-])\s*$/u.test(before) || /^\s*(?:\.{2,}|…|_{2,}|[/–-])/u.test(after))) return;
  if ((field === "taxCode" || field === "ourTaxCode") && (!/^\d{10}(?:-?\d{3})?$/u.test(value) || /^-\d/u.test(after))) return;
  return { value, location: [...new Set(group.map(l => l.location))].join(", "), quote };
}

export function rememberHeader(mask: DocumentIdentities, lines: ContractContextLine[], header: Header) {
  for (const key of ["ourName", "ourTaxCode", "partner", "taxCode", "number"] as const) {
    const entry = evidence(lines, key, header[key]);
    if (entry) mask.remember(entry.value, key === "number" ? "SO_HD" :
      key === "taxCode" || key === "ourTaxCode" ? "MST" : "DINH_DANH");
  }
}

export function applyContractHeader(plan: ContractHeaderPlan, guides: string[], data: unknown): ContractReading {
  const selected = headerSchema.parse(data);
  const read = (key: keyof Header) => evidence(plan.lines, key, selected[key]);
  const fields: ContractReading["fields"] = {};
  const warnings = new Set<string>();
  for (const key of ["title", "type", "number"] as const) {
    const entry = read(key);
    if (entry) fields[key] = entry;
    else if (selected[key]) warnings.add(key === "number" ? "Kiểm tra lại số hợp đồng." : "Kiểm tra lại tên và loại hợp đồng.");
  }
  const ourName = read("ourName"), ourTax = read("ourTaxCode"), partner = read("partner"), taxCode = read("taxCode");
  const ourId = ourTax?.value.replace("-", ""), partnerId = taxCode?.value.replace("-", "");
  const localId = plan.company.taxCode?.replace("-", ""), localName = expandedCompanyName(plan.company.name);
  const matched = ourId && localId ? ourId === localId : ourName && expandedCompanyName(ourName.value) === localName;
  // Khi có hai tên trong nguồn, kiểm tra MST không bị tráo giữa hai khối bên ký.
  const position = (key: keyof Header) => plan.lines.findIndex(l => l.id === selected[key]?.id);
  const crossed = (a: keyof Header, b: keyof Header, tax: keyof Header) =>
    position(a) >= 0 && position(a) < position(b) && position(b) <= position(tax);
  const conflict = (selected.ourTaxCode && !ourTax) || (selected.taxCode && !taxCode) || (selected.ourName && !ourName) ||
    (partnerId && (partnerId === localId || partnerId === ourId)) ||
    (partner && [localName, ourName && expandedCompanyName(ourName.value)].includes(expandedCompanyName(partner.value))) ||
    crossed("ourName", "partner", "ourTaxCode") || crossed("partner", "ourName", "taxCode");
  if (guides.includes(CONTRACT_AI_GUIDES.CONTRACT_EXTRACT[1]) && (!ourTax || !taxCode)) {
    warnings.add("Chưa xác nhận đủ mã số thuế của hai bên để đề xuất đối tác.");
  } else if (matched && partner && !conflict) {
    fields.partner = partner;
    if (taxCode) fields.taxCode = taxCode;
    if (/đồng chủ sở hữu/iu.test(partner.quote)) warnings.add("Có nhiều đồng chủ sở hữu. Kiểm tra đủ tên của các bên trước khi lưu.");
  } else if (selected.partner || selected.taxCode || ourName || ourTax) {
    warnings.add("Kiểm tra lại tên và mã số thuế của các bên.");
  }
  return { fields, warnings: [...warnings] };
}
