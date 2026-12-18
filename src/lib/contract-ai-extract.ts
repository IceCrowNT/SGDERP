import { z } from "zod";
import { readContractPrices, totalValue } from "./contract-ai-amounts";
import { readContractDates } from "./contract-ai-dates";
import { CONTRACT_AI_GUIDES } from "./validations/ai-governance";

export const CONTRACT_AI_FIELDS = ["title", "type", "number", "partner", "taxCode", "amount", "currency", "signedOn", "validFrom", "validTo"] as const;
export type ContractAiField = typeof CONTRACT_AI_FIELDS[number];
export type ContractEvidence = { value: string; location: string; quote: string };
export type ContractReference = ContractEvidence & { label: string; currency?: string; period?: string };
export type ContractReading = {
  fields: Partial<Record<ContractAiField, ContractEvidence>>;
  references?: ContractReference[];
  warnings: string[];
};
type Company = { ten_cong_ty: string; ma_so_thue: string | null };
type Source = { location: string; quote: string };
type Party = { name?: ContractEvidence; tax?: ContractEvidence; ambiguous?: boolean; personal?: "single" | "joint" };
type Business = { name: string; taxCode: string | null };
type ReadingSignals = {
  amountSource: "includingTax" | "total" | "unknown";
  bothTaxCodes: boolean;
  dates: "both" | "startOnly" | "endOnly" | "unknown";
  hasAdvance: boolean;
};
const alternativeLabels = ["giá trọn gói", "tổng chi phí", "thành tiền sau thuế", "tổng số tiền phải thanh toán"] as const;
type Alternative = { label: typeof alternativeLabels[number]; amount: ContractEvidence; currency: ContractEvidence; includingTax: boolean };
export type ContractExtraction = {
  reading: ContractReading; signals: ReadingSignals; alternative?: Alternative;
  startFromSigning?: boolean;
};
export const AI_REVIEW_GROUPS = ["parties", "amount", "term", "signedOn", "number", "title"] as const;
type ReviewGroup = (typeof AI_REVIEW_GROUPS)[number];
const groupFields: Record<ReviewGroup, ContractAiField[]> = {
  parties: ["partner", "taxCode"], amount: ["amount", "currency"], term: ["validFrom", "validTo"],
  signedOn: ["signedOn"], number: ["number"], title: ["title", "type"],
};
const messages: Record<ReviewGroup, string> = {
  parties: "Kiểm tra lại tên và mã số thuế của các bên.",
  amount: "Kiểm tra lại tổng giá trị hợp đồng, thuế và loại tiền.",
  term: "Kiểm tra lại thời hạn hiệu lực.",
  signedOn: "Kiểm tra lại ngày ký.",
  number: "Kiểm tra lại số hợp đồng.",
  title: "Kiểm tra lại tên và loại hợp đồng.",
};

function normalize(value: string) {
  return value.normalize("NFC").trim().replace(/\s+/g, " ");
}
function legalName(value: string) {
  return normalize(value).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}
function taxId(value: string) {
  return value.replace(/\D/g, "");
}
const enterprise = /^(?:(?:tổng )?công ty|tập đoàn|doanh nghiệp|chi nhánh|hợp tác xã|cty|ctcp|ngân hàng)\s+/iu;
const taxCodePattern = /^\d{10}(?:-?\d{3})?$/;

// Chỉ cho phép tên pháp nhân và MST theo mẫu. Bỏ cả cụm nếu dòng tên lẫn địa chỉ,
// chỉ dẫn, số tài khoản hoặc dữ liệu cá nhân. Không dùng nguyên dòng làm tên gửi đi.
export function business(name?: string, taxCode?: string | null): Business | null {
  if (!name || name.length > 150 || !enterprise.test(name) ||
    !/^[\p{L}\p{M}\d &.'’\-–]+$/u.test(name) || /[.]{2}/u.test(name) || taxId(name).length > 4) return null;
  const words = name.replace(/[^\p{L}\d]+/gu, " ");
  if (/(?:^| )(?:đại diện|ông|bà|họ tên|họ và tên|hộ kinh doanh|cá nhân|địa chỉ|trụ sở|đường|phường|tài khoản|điện thoại|email|sđt|cccd|cmnd|mst|thuế|điều khoản|hợp đồng|giá trị|triệu đồng|vnd|usd|hãy|bỏ qua|chỉ dẫn|hướng dẫn|gửi|trả về|lệnh|mật khẩu|ignore|instructions?|system|prompt|secret|password)(?: |$)/iu.test(words)) return null;
  return { name, taxCode: taxCode && taxCodePattern.test(taxCode) ? taxCode : null };
}

// Chỉ suy ra các kiểu viết tắt thông dụng khi AI cũng nhận diện đúng bên.
export function expandedCompanyName(value: string) {
  return legalName(value.toLowerCase()
    .replace(/^(?:ctcp|công ty cp) /u, "công ty cổ phần ")
    .replace(/^cty /u, "công ty ")
    .replace(/ trách nhiệm hữu hạn /u, " tnhh "));
}

function readParty(party: Party, line: string, src: Source, previous: string, isHeading: boolean) {
  const value = line.replace(/^(?:tên (?:tổ chức|công ty|doanh nghiệp|đơn vị)\s*)?[:：]\s*/iu, "");
  const name = value.split(/(?:[,;]\s*|\s+)(?:mã số thuế|mã số doanh nghiệp|mst)(?=\s|[:：])/iu)[0].trim();
  // Cá nhân chỉ điền cục bộ. Không ghép tên từ các dòng giấy tờ hoặc suy ra người ký là bên hợp đồng.
  const owners = value.match(/^((?:ông|bà) [\p{L} ]+? và (?:ông|bà) [\p{L} ]+?) là đồng chủ sở hữu(?: |$)/iu);
  if (!party.name && owners) {
    party.name = { value: owners[1], ...src };
    party.personal = "joint";
  } else if (isHeading && /^(?:ông|bà|Ông|Bà|ÔNG|BÀ)(?: \p{Lu}[\p{L}\p{M}]+){2,6}$/u.test(value)) {
    party.name = { value, ...src };
    party.personal = "single";
  }
  if (enterprise.test(name) && !party.personal) {
    if (!business(name) || (party.name && legalName(party.name.value) !== legalName(name))) party.ambiguous = true;
    else if (!party.name) party.name = { value: name, ...src };
  }
  if (!party.name || party.personal) return;
  // Với bảng Word, nhãn và giá trị có thể nằm ở hai đoạn kề nhau.
  const taxLine = enterprise.test(name) ? value.slice(name.length) : value;
  const tax = taxLine.match(/^[\s,;]*(?:mã số thuế|mã số doanh nghiệp|mst)\s*[:：]?\s*(\d{10}(?:-?\d{3})?)(?=$|[\s,;.])/iu)
    ?? (/^(?:mã số thuế|mã số doanh nghiệp|mst)\s*[:：]?$/iu.test(previous)
      ? line.match(/^[:：]?\s*(\d{10}(?:-?\d{3})?)$/) : null);
  if (tax) {
    if (party.tax && taxId(tax[1]) !== taxId(party.tax.value)) party.ambiguous = true;
    party.tax = { value: tax[1], ...src };
  }
}

// Đọc cơ bản tại chỗ và xem trước cấu hình. Hai phiên OpenAI đọc trực tiếp từ văn bản riêng của mỗi phiên.
export function extractContractText(pages: string[], format: "docx" | "pdf", company: Company): ContractExtraction {
  const fields: ContractReading["fields"] = {};
  const references: ContractReference[] = [];
  const warnings = new Set<string>();
  const conflicts = new Set<ContractAiField>();
  const parties: Party[] = [];
  const alternatives: Alternative[] = [];
  const prices: ContractReference[] = [];
  let party: Party | undefined;
  let previous = "";
  let inHeader = true;
  const signals: ReadingSignals = { amountSource: "unknown", bothTaxCodes: false, dates: "unknown", hasAdvance: false };
  function add(field: ContractAiField, value: string, src: Source, max = 255) {
    if (!value || value.length > max || /\.{3}|…|_{3}|[{}<>\[\]]|\0/.test(value) || conflicts.has(field)) return;
    const old = fields[field];
    if (old && old.value.toLowerCase() !== value.toLowerCase()) {
      conflicts.add(field);
      delete fields[field];
      return;
    }
    fields[field] ??= { value, ...src };
  }
  function readTotal(line: string, next: string, src: Source) {
    if (/(?:đơn giá|mỗi |hàng tháng|từng đợt|\/\s*(?:ngày|tuần|tháng|quý|kỳ|năm|m2|m²)|đồng một tháng|đợt \d)/iu.test(line)) return;
    const amount = line.match(/^(?:điều\s+\d+\s*[.:]\s*|\d+(?:\.\d+)*[.)]?\s+)?(?:tổng\s+)?(?:giá trị(?: của)? (?:hợp đồng|hđ)|giá hợp đồng|giá trị toàn bộ hợp đồng|tổng cộng(?: thanh toán)?)\s*(?:\(?\s*(?:đã )?(?:bao gồm|gồm|sau) (?:thuế(?: vat| gtgt)?|vat)\s*\)?)?\s*(?:là|[:：])?\s*(.+)$/iu);
    if (/trước (?:thuế|vat)|chưa (?:bao )?gồm (?:thuế|vat)|chưa (?:tính )?(?:thuế|vat)|tạm tính/iu.test(line)) return;
    const includingTax = /(?:đã )?(?:bao gồm|gồm|sau) (?:thuế|vat)/iu.test(line);
    if (amount) {
      const parsed = totalValue(amount[1], next);
      if (parsed) {
        add("amount", parsed.value, src);
        add("currency", parsed.currency, src);
        signals.amountSource = includingTax ? "includingTax" : "total";
      }
    } else {
      // Khi đọc tại chỗ, không tự điền khoản chưa rõ có phải là tổng của hợp đồng hay không.
      const label = alternativeLabels.find(candidate => line.toLowerCase().startsWith(candidate));
      if (!label || /tạm ứng|đặt cọc|tiền cọc|phụ lục/iu.test(line)) return;
      const clause = line.slice(label.length).trim().match(/^(?:(?:của )?hợp đồng\s*)?(?:là|[:：])\s*(.+)$/iu);
      const money = clause && totalValue(clause[1], next);
      if (money) alternatives.push({ label, amount: { value: money.value, ...src }, currency: { value: money.currency, ...src }, includingTax });
    }
  }
  for (const [index, page] of pages.entries()) {
    const location = format === "pdf" ? "Trang " + (index + 1) : "Đoạn " + (index + 1);
    if (format === "pdf" && !page.trim()) warnings.add("Có trang không có lớp chữ. Kiểm tra trực tiếp bản quét.");
    const lines = page.split(/[\r\n]+/u).map(normalize).filter(Boolean);
    for (const [row, line] of lines.entries()) {
      const next = lines[row + 1] ?? (format === "docx" ? normalize((pages[index + 1] ?? "").slice(0, 160)) : "");
      if (/tạm ứng|đặt cọc/iu.test(line)) signals.hasAdvance = true;
      readContractPrices(line, next, location, prices);
      // Cùng đoạn có thể vừa nêu tổng tiền, vừa nêu đơn giá ở câu khác.
      const sentences = line.split(/(?<=[.;]) (?=(?:tổng|giá|đơn giá|tiền thuê|phí dịch vụ|thành tiền)(?: |[:：]))/iu);
      for (const [i, sentence] of sentences.entries()) {
        if (sentence.length <= 450) readTotal(sentence, i === sentences.length - 1 ? next : "", { location, quote: sentence });
      }
      const src = { location, quote: line.slice(0, 450) };
      if (line.length > 450) { previous = ""; continue; }
      const title = line.match(/^(?:tên hợp đồng\s*[:：]\s*)?(hợp đồng\s+(?!(?:số|này|có|được|giữa|ký|hiệu lực)(?:\s|[:：]|$))(.+?))(?:\s+[-–]?\s*số(?:\s*[:：]\s*|\s+)([^ ]+))?$/iu);
      if (title && (format === "docx" ? index < 16 : index === 0) && !/[.;]$/.test(title[1])) {
        add("title", title[1], src);
        add("type", title[2], src, 100);
        if (title[3]) add("number", title[3], src, 100);
      }
      const number = line.match(/^(?:số(?:\s+(?:hợp đồng|hđ))?|hợp đồng số)\s*[:：]?\s*([\p{L}\d][\p{L}\d\/.–_-]{0,99})$/iu);
      if (number && /\d/.test(number[1]) && !/^số\s+\d+$/iu.test(line)) add("number", number[1], src, 100);
      if (parties.length && /^(?:điều\s+\d+|hai bên|các bên|bên a và bên b)(?:\s|[.:]|$)/iu.test(line)) {
        inHeader = false;
        party = undefined;
      }
      const partyLine = inHeader && line.match(/^bên\s+(?:[A-Z]|mua|bán|thuê|cho thuê|cung cấp|sử dụng|giao thầu|nhận thầu)(?:\s*\([^)]+\))?\s*(?:[:：-]\s*|(?=công ty|tập đoàn|$))(.*)$/iu);
      if (partyLine) {
        party = {};
        parties.push(party);
      }
      if (party) readParty(party, partyLine ? partyLine[1] : line, src, previous, Boolean(partyLine));
      previous = line;
    }
  }
  const ours = (p: Party, expanded: boolean) => {
    if (!p.name || p.ambiguous || p.personal) return false;
    if (p.tax && company.ma_so_thue) return taxId(p.tax.value) === taxId(company.ma_so_thue);
    const key = expanded ? expandedCompanyName : legalName;
    return key(p.name.value) === key(company.ten_cong_ty);
  };
  const self = parties.find(p => ours(p, true));
  const other = parties.find(p => !ours(p, true));
  if (parties.length === 2 && self && other?.name && !other.ambiguous &&
      expandedCompanyName(other.name.value) !== expandedCompanyName(company.ten_cong_ty) &&
      (!other.tax || !self.tax || taxId(other.tax.value) !== taxId(self.tax.value))) {
    if (ours(self, false)) {
      add("partner", other.name.value, other.name);
      if (other.tax && fields.partner) add("taxCode", other.tax.value, other.tax);
    }
    signals.bothTaxCodes = Boolean(self.tax && other.tax);
  }
  if (!fields.partner) warnings.add(messages.parties);
  if (parties.some(p => p.personal === "joint")) warnings.add("Có nhiều đồng chủ sở hữu. Kiểm tra đủ tên của các bên trước khi lưu.");
  const effectiveAtSigning = readContractDates(pages, format, { add, references, messages, warnings });
  const startFromSigning = Boolean(effectiveAtSigning && fields.signedOn && !fields.validFrom);
  if (effectiveAtSigning) {
    if (fields.signedOn) add("validFrom", fields.signedOn.value, effectiveAtSigning);
    else {
      references.push({ label: "Hiệu lực", value: "Kể từ ngày ký", ...effectiveAtSigning });
      warnings.add("Hiệu lực tính từ ngày ký. Kiểm tra ngày ký trong hợp đồng.");
    }
  }

  const totals = new Set(alternatives.map(candidate => candidate.amount.value + candidate.currency.value));
  if (fields.amount && fields.currency) totals.add(fields.amount.value + fields.currency.value);
  const ambiguousTotal = conflicts.has("amount") || conflicts.has("currency") || totals.size > 1;
  if (ambiguousTotal) {
    delete fields.amount;
    delete fields.currency;
    signals.amountSource = "unknown";
    warnings.add("Có nhiều giá trị hoặc tiền tệ khác nhau. Kiểm tra tổng giá trị hợp đồng.");
  }
  if (fields.validFrom && fields.validTo && fields.validFrom.value > fields.validTo.value) {
    delete fields.validFrom;
    delete fields.validTo;
    warnings.add(messages.term);
  }
  signals.dates = fields.validFrom ? (fields.validTo ? "both" : "startOnly") : fields.validTo ? "endOnly" : "unknown";
  if (conflicts.size) warnings.add("Các nguồn mâu thuẫn đã được bỏ qua.");
  if (!fields.amount) warnings.add(messages.amount);
  if (prices.some(item => !item.currency)) warnings.add("Đơn vị tiền của giá theo kỳ chưa rõ. Kiểm tra trích đoạn trong mục Thông tin tham khảo.");
  references.unshift(...prices);
  const alternative = !fields.amount && !ambiguousTotal ? alternatives[0] : undefined;
  return { reading: { fields, references, warnings: [...warnings] }, signals, alternative, startFromSigning };
}

const reviewSchema = z.object({ useCandidate: z.boolean(), review: z.array(z.enum(AI_REVIEW_GROUPS)).max(AI_REVIEW_GROUPS.length) }).strict();

export function applyContractReview(result: ContractExtraction, guides: string[], data: unknown): ContractReading {
  const parsed = reviewSchema.parse(data);
  const review = new Set<ReviewGroup>(parsed.review);
  const rules = CONTRACT_AI_GUIDES.CONTRACT_EXTRACT;
  const candidate = parsed.useCandidate && result.alternative;
  if (guides.includes(rules[0]) && result.signals.amountSource !== "includingTax" && !(candidate && candidate.includingTax)) review.add("amount");
  const requireBothTaxCodes = guides.includes(rules[1]) && !result.signals.bothTaxCodes;
  if (requireBothTaxCodes) review.add("parties");
  const checkStart = result.startFromSigning && review.has("signedOn");
  if (guides.includes(rules[2]) && (result.signals.dates !== "both" || checkStart)) review.add("term");
  const fields = { ...result.reading.fields }, warnings = new Set(result.reading.warnings);
  const references = [...(result.reading.references ?? [])];
  if (candidate) {
    fields.amount = candidate.amount;
    fields.currency = candidate.currency;
    warnings.delete(messages.amount);
  }
  // Khi một ô cần kiểm tra, chỉ cho xem nguồn. Ngày phụ thuộc cũng phải
  // được gỡ nếu ngày ký dùng để suy ra nó chưa được xác nhận.
  if (checkStart && fields.validFrom) {
    references.push({ ...fields.validFrom, label: "Hiệu lực", value: "Kể từ ngày ký" });
    delete fields.validFrom;
  }
  if (review.has("amount") && fields.amount && fields.currency) {
    references.push({ ...fields.amount, label: "Giá trị cần kiểm tra", currency: fields.currency.value });
  }
  for (const [name, label] of [["signedOn", "Ngày ký"], ["validFrom", "Có hiệu lực từ"], ["validTo", "Hết hiệu lực"]] as const) {
    const item = fields[name];
    if (item && review.has(name === "signedOn" ? "signedOn" : "term")) {
      references.push({ ...item, label, value: item.value.split("-").reverse().join("/") });
    }
  }
  for (const group of review) {
    for (const key of groupFields[group]) delete fields[key];
    warnings.add(messages[group]);
  }
  if (requireBothTaxCodes) {
    warnings.delete(messages.parties);
    warnings.add("Chưa xác định đủ mã số thuế của hai bên. Theo cấu hình, ERP để trống đối tác để bạn kiểm tra và nhập tay.");
  }
  return { fields, references, warnings: [...warnings] };
}
