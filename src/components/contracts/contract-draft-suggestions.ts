import type { ContractDraftInput } from "@/lib/contract";
import { CONTRACT_AI_FIELDS, type ContractAiField, type ContractReading } from "@/lib/contract-ai-extract";

const pairs: Partial<Record<ContractAiField, ContractAiField>> = {
  amount: "currency", currency: "amount", partner: "taxCode", taxCode: "partner",
};

function comparable(name: ContractAiField, value: string) {
  const text = value.trim();
  // So sánh tiền dưới dạng chuỗi để không làm tròn các số lớn và không mất số 0 đầu MST.
  if (name === "amount") return text.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
  return name === "currency" ? text.toUpperCase() : text;
}

export function differs(name: ContractAiField, value?: string, suggestion?: string) {
  return !!suggestion && comparable(name, value ?? "") !== comparable(name, suggestion);
}

export function contractAutofill(
  current: Partial<ContractDraftInput>, edited: ReadonlySet<ContractAiField>, fields: ContractReading["fields"],
) {
  const updates: [ContractAiField, string][] = [];
  for (const name of CONTRACT_AI_FIELDS) {
    const item = fields[name];
    if (!item?.value.trim() || current[name] || edited.has(name)) continue;
    const paired = pairs[name];
    // Tránh gán MST cho đối tác khác hoặc ghép giá trị với sai đồng tiền.
    if (paired && (current[paired] || edited.has(paired))) {
      const other = fields[paired];
      if (!other || differs(paired, current[paired], other.value)) continue;
    }
    updates.push([name, item.value]);
  }
  return updates;
}
