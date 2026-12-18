import type { ContractReference } from "./contract-ai-extract";

export function monetaryValue(text: string, allowShort = false) {
  const match = text.match(/^(\d[\d., ]{0,29})\s*(tỷ|tỉ|triệu|tr|nghìn|ngàn)?\s*(VNĐ|VND|đồng|đ|₫|USD|EUR)?(?![\p{L}\p{N}])/iu);
  if (!match || (!match[3] && !allowShort)) return;
  const digits = match[1].trim();
  const currency = /^(?:USD|EUR)$/i.test(match[3]) ? match[3].toUpperCase() : "VND";
  const unit = match[2]?.toLowerCase();
  const scale = !unit ? 0 : unit === "triệu" || unit === "tr" ? 6 : /^t[ỷỉ]$/u.test(unit) ? 9 : 3;
  // Giữ nguyên từng chữ số, tránh làm tròn giá trị lớn qua Number.
  const parts = digits.match(/^(\d+|\d{1,3}([., ])\d{3}(?:\2\d{3})*)(?:([.,])(\d{1,2}))?$/);
  if (!parts || (parts[2] && parts[2] === parts[3])) return;
  const fraction = parts[4] ?? "";
  // Cách ghi “650.000.000 tr” không đủ rõ để nhân tiếp với một triệu.
  if ((!unit && !match[3]) || (unit === "tr" && parts[1].replace(/\D/g, "").length > 6)) {
    if (!unit && !parts[2]) return;
    if (!allowShort) return;
    return { value: match[0].trim(), currency: "", length: match[0].length };
  }
  const integer = parts[1].replace(/\D/g, "") + fraction.padEnd(scale, "0").slice(0, scale);
  const remainder = fraction.slice(scale).replace(/0+$/, "");
  if (integer.length > 18 || (currency === "VND" && remainder)) return;
  const value = integer.replace(/^0+(?=\d)/, "") + (remainder ? "." + remainder : "");
  if (value === "0") return;
  return { value, currency, length: match[0].length };
}

const periodPattern = /^\s*(?:\/|trên |cho |theo |mỗi |h[àa]ng |một |0?1 )\s*(?:(?:mỗi|một|0?1)\s+)?(ngày|tuần|tháng|quý|năm|kỳ)(?!\p{L})/iu;

// Đơn vị có thể bị đẩy sang dòng tiếp theo khi xuất PDF.
function priceSuffix(text: string, next: string) {
  return !text || /^(?:\/|trên|cho|mỗi|theo|h[àa]ng)(?:\s+(?:0?1|một))?$/iu.test(text.trim())
    ? text + " " + next.slice(0, 80) : text;
}

export function totalValue(text: string, next: string) {
  const money = monetaryValue(text);
  if (!money) return;
  const suffix = priceSuffix(text.slice(money.length), next).trim();
  if (periodPattern.test(suffix) || /^(?:\/|trên\s|mỗi\s|theo\s|cho\s+\d+\s+(?:ngày|tuần|tháng|quý|năm))/iu.test(suffix)) return;
  return money;
}

// Tìm nhãn ngay trước giá, kể cả ở giữa đoạn dài. Chỉ nhận giá theo kỳ
// khi kỳ được ghi rõ ngay cạnh nhãn hoặc con số, không nội suy từ lịch trả tiền.
const priceLabel = /(?<!\p{L})(?:giá (?:cho )?thuê(?: nhà)?|tiền thuê(?: nhà)?|đơn giá(?: thuê)?|phí dịch vụ|giá trị(?: của)? (?:hợp đồng|hđ)|giá hợp đồng|tổng chi phí|tổng cộng(?: thanh toán)?|tổng số tiền phải thanh toán|giá trọn gói|thành tiền sau thuế)(?!\p{L})|^(?=\d)/giu;
const pricePrefix = /^\s*(?:(?:mỗi |h[àa]ng |theo |một |0?1 |\/\s*)?(ngày|tuần|tháng|quý|năm|kỳ))?\s*(?:là|bằng)?\s*[:：]?\s*(?=\d|$)/iu;

export function readContractPrices(line: string, next: string, location: string, prices: ContractReference[]) {
  if (prices.length >= 12) return;
  for (const match of line.matchAll(priceLabel)) {
    const from = match.index + match[0].length;
    const prefix = line.slice(from).match(pricePrefix);
    if (!prefix) continue;
    const start = from + prefix[0].length;
    const text = line.slice(start, start + 160) || next.slice(0, 160);
    const money = monetaryValue(text, true);
    if (!money) continue;
    const suffix = priceSuffix(text.slice(money.length), start === line.length ? "" : next);
    const after = suffix.match(periodPattern);
    const period = (after?.[1] ?? prefix[1])?.toLowerCase();
    if (!period || (after && prefix[1] && prefix[1].toLowerCase() !== period)) continue;
    if (/^\//.test(suffix.slice(after?.[0].length ?? 0).trim())) continue;
    const label = /thuê/iu.test(match[0]) ? "Giá thuê" : /dịch vụ/iu.test(match[0]) ? "Phí dịch vụ" : "Đơn giá";
    const { value, currency } = money;
    if (prices.some(p => p.value === value && p.currency === currency && p.period === period && (p.label === label || !match[0]))) continue;
    const quote = line.slice(match.index, start) + (start === line.length ? " " : "") + text.slice(0, money.length) + (after?.[0] ?? "");
    prices.push({ label, value, currency, period, location, quote });
    if (prices.length >= 12) break;
  }
}

