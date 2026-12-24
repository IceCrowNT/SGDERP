import { sourceSpan } from "./ai-document-identities";
import { monetaryValue, totalValue } from "./contract-ai-amounts";
import type { ContractContextLine } from "./contract-ai-context";
import { dateAtStart } from "./contract-ai-dates";
import type { ContractEvidence, ContractReading, ContractReference } from "./contract-ai-extract";
import { CONTRACT_AI_GUIDES } from "./validations/ai-governance";

export const TERM_KINDS = [
  "amount", "amountIncludingTax", "unitPrice", "periodPrice", "minimum", "fee", "other",
  "signedOn", "validFrom", "validTo", "opening", "leaseStart", "leaseEnd", "effectiveAtSigning", "duration",
] as const;
export type Choice = { id: string; token: string; label?: string; kind: typeof TERM_KINDS[number] };
type Source = { quote: string; location: string };
type DateField = "signedOn" | "validFrom" | "validTo";
const dateLabels = { signedOn: "Ngày ký", validFrom: "Có hiệu lực từ", validTo: "Hết hiệu lực" };
const priceLabels = {
  amount: "Tổng giá trị", amountIncludingTax: "Tổng đã gồm thuế",
  unitPrice: "Đơn giá", periodPrice: "Giá theo kỳ", minimum: "Mức tối thiểu",
  fee: "Mức phí", other: "Khoản khác",
};

// Chỉ lấy đơn vị cạnh mã AI đã chọn. “Trên 3 tháng” phải giữ cả số kỳ.
function unitAt(line: ContractContextLine, token: string, suffix: string) {
  suffix = suffix.replace(/^\s*\/\s*m\s*([23])(?=\s|[.,;()]|$)/iu, (_, n) => n === "3" ? "/m³" : "/m²");
  const unit = suffix.match(/^\s*\/\s*([\p{L}²³]+(?:\s*\/\s*[\p{L}²³]+)*)/u)?.[1];
  if (unit) return unit.replace(/\s+/gu, "");
  const time = suffix.match(/^\s*(?:\/\s*|(?:trên|cho|theo|mỗi|h[àa]ng|một)\s+)(?:mỗi\s+)?(?:(một|\d+)\s+)?(ngày|tuần|tháng|quý|năm|kỳ)(?!\p{L})/iu);
  if (time) {
    const number = time[1];
    const prefix = number && /^\d{1,4}$/u.test(number) && !/^0*1$/u.test(number) ? number + " " : "";
    return prefix + time[2].toLowerCase();
  }
  const before = line.text.slice(0, line.text.indexOf(token));
  return before.match(/(?:mỗi|một|h[àa]ng|theo)\s+(ngày|tuần|tháng|quý|năm|kỳ)\s*(?:là|bằng)?\s*[:：]?\s*$/iu)?.[1].toLowerCase();
}

function displayDate(value: string) {
  return value.split("-").reverse().join("/");
}

export function readContractTerms(sources: Map<string, ContractContextLine>, choices: Choice[], guides: string[]): ContractReading {
  const fields: ContractReading["fields"] = {};
  const references: ContractReference[] = [];
  const warnings = new Set<string>();
  const dates: Record<DateField, ContractEvidence[]> = { signedOn: [], validFrom: [], validTo: [] };
  const leases = new Map<string, { start?: string; end?: string }>();
  const totals: (ContractReference & { currency: string; includingTax: boolean })[] = [];
  const kinds = new Map<string, Set<string>>();
  for (const { id, token, kind } of choices) {
    const key = id + ":" + token;
    if (!kinds.has(key)) kinds.set(key, new Set());
    kinds.get(key)!.add(kind);
  }
  const seen = new Set<string>();
  let effectiveAtSigning: Source | undefined;

  for (const { id, token, kind, label } of choices) {
    const line = sources.get(id);
    if (!line) throw new Error("Mã nguồn không tồn tại.");
    if (seen.has(id + ":" + token)) continue;
    const warn = () => warnings.add("Kiểm tra lại giá trị tại " + line.location.toLowerCase() + ".");
    if (kinds.get(id + ":" + token)!.size > 1) {
      warn();
      continue;
    }
    seen.add(id + ":" + token);
    const source = { quote: line.quote, location: line.location };
    if (kind === "effectiveAtSigning" && token === "") {
      effectiveAtSigning = source;
      continue;
    }
    // Đã kiểm tra trích dẫn của từng lượt. Đối chiếu lần cuối với văn bản gốc.
    const span = sourceSpan(line.text, token);
    if (!span || /[\[\]]/u.test(span.value) || !sourceSpan(line.quote, span.value)) {
      warn();
      continue;
    }
    const raw = span.value;
    const suffix = line.text.slice(span.end);
    if (/\d[.,]$/u.test(line.text.slice(0, span.start)) || /^[.,]\d/u.test(suffix)) {
      warn();
      continue;
    }
    if (kind === "other" && label) {
      references.push({ ...source, label, value: raw });
      continue;
    }
    if (kind === "signedOn" || kind === "validFrom" || kind === "validTo" || kind === "opening" ||
      kind === "leaseStart" || kind === "leaseEnd") {
      if (!/^((ngày\s*)?\d{1,2})(?:\s*[/.-]|\s+tháng)/iu.test(raw)) { warn(); continue; }
      const date = dateAtStart(raw);
      if (!date || date.rest) {
        warnings.add("Ngày trong văn bản không hợp lệ. Kiểm tra " + line.location.toLowerCase() + ".");
        continue;
      }
      if (kind === "opening") references.push({ ...source, label: "Ngày mở đầu", value: date.display });
      else if (kind === "leaseStart" || kind === "leaseEnd") {
        const period = leases.get(id) ?? {};
        period[kind === "leaseStart" ? "start" : "end"] = date.iso;
        leases.set(id, period);
      } else dates[kind].push({ ...source, value: date.iso });
      continue;
    }
    if (kind === "duration") {
      const unit = suffix.match(/^\s*(?:\([\p{L} ]{1,40}\)\s*)?(ngày|tuần|tháng|quý|năm)(?!\p{L})/iu)?.[1];
      if (/^\d{1,4}$/u.test(raw) && unit)
        references.push({ ...source, label: label || "Thời hạn", value: raw + " " + unit });
      else if (/^\d/u.test(raw)) references.push({ ...source, label: label || "Thời hạn", value: raw });
      continue;
    }
    if (kind === "effectiveAtSigning") { warn(); continue; }
    const period = unitAt(line, token, suffix);
    if (/^\d+(?:[,.]\d+)?\s*%$/u.test(raw) && (kind === "fee" || kind === "other")) {
      references.push({ ...source, label: label || (kind === "fee" ? "Tỷ lệ phí" : "Tỷ lệ"), value: raw, period });
      continue;
    }
    const isTotal = kind === "amount" || kind === "amountIncludingTax";
    if (!isTotal && period && /^[\d., ]{1,30}$/u.test(raw)) {
      references.push({ ...source, label: label || priceLabels[kind], value: raw, period });
      warnings.add("Có đơn giá chưa rõ loại tiền. Kiểm tra lại trong thông tin tham khảo.");
      continue;
    }
    if (!/^\d/u.test(raw)) { warn(); continue; }
    const money = monetaryValue(raw, Boolean(period));
    if (!money?.currency || money.length !== raw.length) {
      references.push({ ...source, label: label || priceLabels[kind], value: raw, period });
      warnings.add("Chưa xác định được số tiền hoặc tiền tệ. Kiểm tra lại trích đoạn.");
      continue;
    }
    const item = { ...source, value: money.value, currency: money.currency, label: label || priceLabels[kind] };
    // Không đưa giá có mẫu số hoặc kỳ vào ô tổng, kể cả khi AI phân loại nhầm.
    if (isTotal && !period && totalValue(raw, suffix)) totals.push({ ...item, includingTax: kind === "amountIncludingTax" });
    else references.push({ ...item, period, label: isTotal ? priceLabels.unitPrice : item.label });
  }

  for (const [id, { start, end }] of leases) {
    if (start && end && end < start) {
      warnings.add("Ngày hết hạn thuê trước ngày bắt đầu. Kiểm tra lại văn bản.");
      continue;
    }
    const value = start && end ? displayDate(start) + " – " + displayDate(end)
      : start ? "Từ " + displayDate(start) : "Đến " + displayDate(end!);
    const { quote, location } = sources.get(id)!;
    references.push({ quote, location, label: "Thời hạn thuê", value });
  }

  const rules = CONTRACT_AI_GUIDES.CONTRACT_EXTRACT;
  const total = totals.find(item => item.includingTax) ?? totals[0];
  const ambiguous = new Set(totals.map(item => item.value + item.currency)).size > 1;
  if (total && !ambiguous && (total.includingTax || !guides.includes(rules[0]))) {
    const { quote, location, value, currency } = total;
    fields.amount = { quote, location, value };
    fields.currency = { quote, location, value: currency };
  } else if (total) {
    warnings.add(ambiguous ? "Có nhiều tổng giá trị hoặc tiền tệ khác nhau. Hãy đối chiếu trước khi điền."
      : "Chưa xác định được tổng giá trị đã gồm thuế.");
    for (const { quote, location, label, value, currency } of totals) references.push({ quote, location, label, value, currency });
  }

  for (const key of ["signedOn", "validFrom", "validTo"] as const) {
    // Chỉ lấy ngày ký làm mốc hiệu lực khi vừa có căn cứ về ngày ký, vừa có điều khoản đó.
    if (key === "validFrom" && effectiveAtSigning) {
      if (fields.signedOn) dates.validFrom.push({ ...effectiveAtSigning, value: fields.signedOn.value });
      else {
        references.push({ ...effectiveAtSigning, label: "Hiệu lực", value: "Kể từ ngày ký" });
        warnings.add("Hiệu lực tính từ ngày ký. Kiểm tra ngày ký trong hợp đồng.");
      }
    }
    if (!dates[key].length) continue;
    if (new Set(dates[key].map(item => item.value)).size === 1) fields[key] = dates[key][0];
    else {
      warnings.add("Có các mốc ngày khác nhau cho trường " + dateLabels[key] + ".");
      for (const item of dates[key]) references.push({ ...item, label: dateLabels[key], value: displayDate(item.value) });
    }
  }
  const { validFrom, validTo } = fields;
  if ((validFrom && validTo && validTo.value < validFrom.value) ||
    (guides.includes(rules[2]) && Boolean(validFrom) !== Boolean(validTo))) {
    for (const key of ["validFrom", "validTo"] as const) {
      const date = fields[key];
      if (date) references.push({ ...date, label: dateLabels[key], value: displayDate(date.value) });
      delete fields[key];
    }
    warnings.add("Kiểm tra lại ngày hiệu lực và ngày hết hạn của hợp đồng.");
  }
  return { fields, references, warnings: [...warnings] };
}
