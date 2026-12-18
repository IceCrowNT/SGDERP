import { z } from "zod";
import type { ContractReference } from "./contract-ai-extract";

type Source = { location: string; quote: string };
type DateContext = {
  add: (field: "signedOn" | "validFrom" | "validTo", value: string, source: Source) => void;
  references: ContractReference[];
  messages: { signedOn: string; term: string };
  warnings: Set<string>;
};

const calendarDate = z.string().date();
const openingDate = /^(?:hôm nay[:,]?\s+(?:là )?|hợp đồng (?:này )?(?:được )?lập (?:vào )?(?=(?:ngày\s*)?\d)|(?=ngày\s*\d))/iu;
const datedPlace = /^(?:\p{Lu}[\p{L}.]* ){0,4}\p{Lu}[\p{L}.]*,\s+(?=[Nn]gày\s*\d)/u;
export function dateAtStart(text: string) {
  const match = text.match(/^(?:ngày\s*)?(\d{1,2})(?:\s*[/.-]\s*|\s+tháng\s*)(\d{1,2})(?:\s*[/.-]\s*|\s+năm\s*)(\d{4})(?![\p{L}\d/])/iu);
  if (!match) return;
  const [, day, month, year] = match;
  const iso = [year, month.padStart(2, "0"), day.padStart(2, "0")].join("-");
  if (year === "0000" || !calendarDate.safeParse(iso).success) return;
  return { iso, display: iso.split("-").reverse().join("/"), rest: text.slice(match[0].length).trim() };
}

function continuesDate(previous: string, line: string) {
  const text = line.replace(/^[:：]\s*/u, "");
  if (/[.;]$/u.test(previous)) return false;
  if (/^(?:kể từ|từ|(?:cho )?đến(?: hết)?) (?:ngày |\d)/iu.test(text)) return true;
  if (/\d{1,2}$/u.test(previous) && /^(?:tháng|năm) \d/iu.test(text)) return true;
  if (!/(?:ngày|tháng|năm|ngày ký|hợp đồng|từ|đến(?: hết)?|thời hạn thuê|hiệu lực|ngày hết hạn|hôm nay,?|[:：])$/iu.test(previous)) return false;
  return Boolean(dateAtStart(text)) || /^(?:ngày )?\d{1,4}(?: |$)/iu.test(text);
}

// Bảng Word có thể tách nhãn và ngày thành hai đoạn. PDF thường xuống dòng
// giữa hai mốc. Chỉ nối phần tiếp của ngày, không ghép dữ liệu của trang khác.
function* dateLines(pages: string[], format: "docx" | "pdf") {
  let pending: (Source & { header: boolean }) | undefined;
  let inPaperwork = false;
  for (const [index, page] of pages.entries()) {
    const location = (format === "docx" ? "Đoạn " : "Trang ") + (index + 1);
    for (const raw of page.split(/[\r\n]+/u)) {
      const quote = raw.normalize("NFC").trim().replace(/\s+/gu, " ");
      if (!quote) continue;
      if (pending && pending.quote.length < 350 && continuesDate(pending.quote, quote)) {
        pending.quote += " " + quote;
        if (format === "docx" && pending.location !== location) pending.location = pending.location.split("–")[0] + "–" + (index + 1);
        continue;
      }
      if (pending) yield pending;
      // “Ngày hết hạn” trong khối căn cước, hộ chiếu hoặc giấy phép là của giấy tờ đó.
      if (/^(?:điều \d|hợp đồng|ngày ký|thời hạn|bên [ab]|\d+\.\s)/iu.test(quote)) inPaperwork = false;
      if (/cccd|cmnd|căn cước|hộ chiếu|giấy (?:phép|chứng nhận|ủy quyền)|nơi cấp|ngày cấp|cấp ngày/iu.test(quote)) inPaperwork = true;
      if (inPaperwork && !/hợp đồng/iu.test(quote) && /^(?:ngày )?(?:hết (?:hạn|hiệu lực)|(?:có )?hiệu lực)/iu.test(quote)) {
        pending = undefined;
        continue;
      }
      const header = format === "pdf" ? index === 0 : index < 16;
      pending = /ký|hiệu lực|hết hạn|hôm nay|thời (?:hạn|gian)|hợp đồng/iu.test(quote) || (header && !inPaperwork && (openingDate.test(quote) || datedPlace.test(quote)))
        ? { location, quote, header } : undefined;
    }
    if (format === "pdf" && pending) {
      yield pending;
      pending = undefined;
    }
  }
  if (pending) yield pending;
}

// Thời hạn thuê có thể bắt đầu sau ngày hợp đồng có hiệu lực. Ngày mở đầu
// cũng có thể chỉ là ngày lập dự thảo. Cả hai chỉ dùng để người lập đối chiếu.
export function readContractDates(pages: string[], format: "docx" | "pdf", context: DateContext) {
  const { add, references, messages, warnings } = context;
  let effectiveAtSigning: Source | undefined;
  for (const line of dateLines(pages, format)) {
    for (const sentence of line.quote.split(/(?:(?<=[^\d]\.)|(?<=\d{4}\.)|(?<=;))\s+(?=(?:hợp đồng|ngày (?:ký|có|hết)|hiệu lực|thời hạn|thời gian) )/iu)) {
      const source = { location: line.location, quote: sentence.slice(0, 450) };
      const clause = source.quote.replace(/^(?:[-–•]\s*|điều\s+\d+\s*[.:]\s*|\d+(?:\.\d+)*[.)]?\s+)/iu, "");
      const opening = line.header && (clause.match(openingDate) ?? clause.match(datedPlace));
      if (opening) {
        const date = dateAtStart(clause.slice(opening[0].length));
        if (date && !references.some(r => r.label === "Ngày mở đầu")) {
          const quote = clause.slice(0, clause.length - date.rest.length).trim();
          references.push({ label: "Ngày mở đầu", value: date.display, location: line.location, quote });
        }
        continue;
      }
      const signing = clause.match(/^(?:ngày ký(?: kết)?(?: hợp đồng)?|(?:hợp đồng(?: này)? (?:được )?(?:lập và )?)?ký(?: kết)?(?: vào)? ngày)\s*[:：]?\s*(?:là )?(.+)$/iu);
      if (signing) {
        const date = dateAtStart(signing[1]);
        if (date) add("signedOn", date.iso, source);
        else warnings.add(messages.signedOn);
        continue;
      }

      const expiry = clause.match(/^(?:(?:hợp đồng(?: này)? )?(?:có )?hiệu lực (?:cho )?đến(?: hết)?|(?:ngày )?hết (?:hiệu lực|hạn)(?: hợp đồng)?(?: vào)?|ngày kết thúc hợp đồng)\s*[:：]?\s*(?:là )?(.+)$/iu);
      if (expiry) {
        const date = dateAtStart(expiry[1]);
        if (date) add("validTo", date.iso, source);
        else warnings.add(messages.term);
        continue;
      }
      const lease = clause.match(/^thời (?:hạn|gian) thuê(?: nhà| mặt bằng)?(?=\s|[:：])/iu);
      const term = lease ?? clause.match(/^(?:(?:hợp đồng(?: này)? |ngày |thời (?:hạn|gian) )?(?:bắt đầu )?(?:có )?hiệu lực(?: (?:của )?hợp đồng)?|thời hạn (?:của )?hợp đồng)(?=\s|[:：])/iu);
      if (!term) continue;
      // Bỏ qua cụm chỉ độ dài như “05 (năm) năm, kể từ …”. Không tự tính
      // ngày kết thúc bằng cách cộng số tháng hoặc năm vào ngày bắt đầu.
      const text = clause.slice(term[0].length).trim()
        .replace(/^[:：]?\s*(?:là )?(?:\d+ (?:\([^)]{1,40}\) )?(?:tháng|năm|ngày)[,;:]? )?(?:bắt đầu )?(?:(?:kể )?từ )?/iu, "");
      const signingStart = !lease && text.match(/^ngày (?:(?:hai|các) bên )?ký(?: kết)?(?: hợp đồng)?(?=$|[.,;]| (?:và |(?:cho )?đến ))/iu);
      const start = dateAtStart(text);
      if (signingStart) effectiveAtSigning = source;
      else if (!start) {
        if (!lease && /^(?:ngày |\d)/iu.test(text)) warnings.add(messages.term);
        continue;
      } else if (!lease) add("validFrom", start.iso, source);

      const rest = start?.rest ?? text.slice(signingStart ? signingStart[0].length : 0).trim();
      const endLabel = rest.match(/^[,;]?\s*(?:(?:và )?(?:cho )?đến (?:hết )?|(?:và )?hết hiệu lực (?:vào )?|[-–—]\s*)/iu);
      const end = endLabel && dateAtStart(rest.slice(endLabel[0].length));
      if (lease && start) {
        if (endLabel && (!end || end.iso < start.iso)) continue;
        const value = end ? start.display + " – " + end.display : "Từ " + start.display;
        if (references.length < 12 && !references.some(r => r.label === "Thời hạn thuê" && r.value === value)) {
          references.push({ label: "Thời hạn thuê", value, ...source });
        }
      } else if (end) add("validTo", end.iso, source);
      else if (endLabel) warnings.add(messages.term);
    }
  }
  return effectiveAtSigning;
}
