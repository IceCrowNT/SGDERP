import { AI_LIMITS } from "./ai-config";
import { business } from "./contract-ai-extract";

type Format = "docx" | "pdf";
type Company = { ten_cong_ty: string; ma_so_thue: string | null };
export type ContractContextLine = {
  id: string;
  text: string;
  // Chỉ id và text đi vào yêu cầu OpenAI. Phần còn lại dùng đối chiếu ở ERP.
  quote: string;
  location: string;
  tokens: Record<string, string>;
  organization?: string;
};

const contact = /(?:căn cước|cccd|cmnd|chứng minh (?:thư|nhân dân)|hộ chiếu|ngày sinh|sinh ngày|nơi sinh|nơi cấp|ngày cấp|nơi cư trú|thường trú|tạm trú|quốc tịch|trụ sở|địa chỉ|tài khoản|ngân hàng|điện thoại|di động|đại diện|chức vụ|người ký|người liên hệ|ủy quyền|mật khẩu|bí mật|chữ ký|họ (?:và )?tên|thông tin liên hệ|email|e-mail|fax|zalo|sđt|swift|https?:|www\.|@|mã qr|mã hồ sơ|ignore |instructions?|system prompt|password|secret|bỏ qua (?:quy tắc|hướng dẫn|chỉ dẫn))/iu;
const taxLabel = /(?:mã số thuế|mã số doanh nghiệp|mst)\s*[:：]?\s*/iu;
const corporate = /(?<!\p{L})(?:(?:tổng )?công ty|tập đoàn|doanh nghiệp|chi nhánh|hợp tác xã|cty|ctcp)\s+/iu;
const article = /^(?:điều|chương|mục|article)\s+(?:\d+|[ivx]+|một)(?:\s|[.：:]|$)/iu;
const hidden = "[ẨN]";
const headerWords = new Set(("i ii iii iv v a b c và của bên thứ nhất hai ba sau đây gọi là tắt đây gồm giữa các sau này hợp đồng số hđ tên loại ký kết ngày tháng năm ngày hôm nay được thỏa thuận " +
  "mua bán cho thuê cung cấp cung ứng sử dụng nước hàng hóa dịch vụ xây dựng đầu tư thi công gia công thiết bị vật tư bảo trì vận hành chuyển nhượng hợp tác nguyên tắc khung phụ lục kinh tế nhà đất văn phòng lao động đại lý vận chuyển mặt bằng thiết kế tư vấn quản lý dự án giao nhận thầu đơn vị tổ chức chủ sở hữu khách hàng công ty mã số thuế doanh nghiệp mst").split(" "));

function normalize(text: string) {
  return text.normalize("NFC").replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/gu, " ")
    .replace(/\s+/gu, " ").trim();
}

function* sourceLines(fragments: string[], format: Format) {
  // Một ô bảng Word có thể chỉ chứa nhãn, ô tiếp theo chứa riêng dữ liệu.
  let privateCell = false;
  for (const [index, fragment] of fragments.entries()) {
    const location = (format === "pdf" ? "Trang " : "Đoạn ") + (index + 1);
    for (const raw of fragment.split(/[\r\n]+/u)) {
      const quote = normalize(raw);
      if (!quote) continue;
      const skip = privateCell && (/^[:：]/u.test(quote) ||
        !/^(?:bên |điều |mã số |mst|tên tổ chức|công ty |hợp đồng )/iu.test(quote));
      privateCell = /^(?:ngày sinh|sinh ngày|nơi sinh|nơi cư trú|căn cước(?:\/cccd)?(?: số)?|cccd|cmnd|hộ chiếu|trụ sở|địa chỉ|điện thoại|email|số tài khoản|tài khoản(?: số)?|chức vụ|(?:người )?đại diện(?: theo pháp luật)?|giấy chứng nhận đăng ký doanh nghiệp)\s*[:：]?$/iu.test(quote);
      if (!skip) yield { quote, location };
    }
  }
}

// Không nhận mã do người soạn chèn sẵn. Mỗi phiên, mỗi tệp có bộ mã riêng.
// Khi khôi phục còn phải kiểm tra mã thuộc chính dòng mà mô hình dẫn ra.
function tokenWriter() {
  let serial = 0;
  return (tokens: Record<string, string>) => (kind: string, value: string) => {
    const key = "[" + kind + ++serial + "]";
    tokens[key] = value;
    return key;
  };
}
type Mask = ReturnType<ReturnType<typeof tokenWriter>>;

const date = /(?<!\d)(?:ngày\s*)?\d{1,2}(?:\s*[/.-]\s*|\s+tháng\s+)\d{1,2}(?:\s*[/.-]\s*|\s+năm\s+)\d{4}(?!\d)/giu;
const money = /(?<![\p{L}\d])\d(?:[\d., ]{0,28}\d)?\s*(?:(?:tỷ|tỉ|triệu|tr|nghìn|ngàn)(?:\s*(?:VNĐ|VND|đồng|đ|₫|USD|EUR))?|VNĐ|VND|đồng|đ|₫|USD|EUR)(?![\p{L}\d])/giu;
const rate = /(?<!\d)\d+(?:[,.]\d+)?\s*%/gu;
const ordinal = /(?<![\p{L}\d])[\p{L}\d]+(?:[/._–-][\p{L}\d]+)+/gu;
const person = /(?<!\p{L})(?:[Ôô]ng|[Bb]à|ÔNG|BÀ)(?:\s+\p{Lu}[\p{L}\p{M}]+){2,6}/gu;
const tagged = /^\[[A-Z]\d+\]$/u;

// Chỉ giữ chữ chỉ cấu trúc trong phần mở đầu. Từ lạ vẫn xuất hiện dưới
// dạng mã có thể trích dẫn, kể cả khi ERP chưa biết loại hợp đồng.
function headerText(text: string, mask: Mask) {
  return text.replace(date, value => mask("D", value)).replace(/\d{9,}/gu, hidden).replace(person, value => mask("P", value))
    .replace(ordinal, value => mask(/\d/u.test(value) ? "N" : "X", value))
    .replace(/\[[A-Z]\d+\]|[\p{L}\p{M}\d]+/gu, word => {
      if (tagged.test(word) || word === "ẨN" || headerWords.has(word.toLowerCase())) return word;
      return mask(/\d/u.test(word) ? "N" : "X", word);
    });
}

export function prepareHeaderContext(fragments: string[], format: Format, company: Company) {
  const lines: ContractContextLine[] = [];
  const warnings: string[] = [];
  const writer = tokenWriter();
  let companyBlock: string | undefined;
  let taxOnNextLine = false, businessFound = false;
  let remaining = 18_000;
  for (const { location, quote } of sourceLines(fragments, format)) {
    if (article.test(quote)) break;
    if (remaining < 0 || lines.length >= 96) {
      warnings.push("Phần mở đầu dài, chỉ gửi được một phần để nhận diện các bên.");
      break;
    }
    const raw = quote.replace(/[[\]{}<>]/gu, " ")
      .replace(/(là đồng chủ sở hữu).*/iu, "$1")
      .replace(/(hôm nay.*?)\s*,?\s+tại\s+.*/iu, "$1");
    const tokens: Record<string, string> = {};
    const mask = writer(tokens);
    const start = raw.search(corporate);
    const tax = raw.match(taxLabel);
    const prefix = start >= 0 ? raw.slice(0, start) : raw;
    const newParty = /^(?:(?:[ivx]+|\d+)[.)]\s*)?bên\s+/iu.test(raw);
    const splitTax = taxOnNextLine;
    taxOnNextLine = false;
    if (newParty) companyBlock = undefined;
    // Người đại diện, địa chỉ và tài khoản thường nằm giữa tên pháp nhân và MST.
    // Bỏ qua các dòng này nhưng vẫn giữ liên kết đến đúng pháp nhân.
    if (contact.test(raw) || raw.length > 700 || /^nhánh\s/iu.test(raw)) continue;
    if (start !== -1 || /^(?:\d+[.)]\s*)?(?:ông|bà)\s+/iu.test(raw)) companyBlock = undefined;
    let organization: string | undefined;
    let text = "";
    if (start >= 0 && !/hợp đồng|căn cứ|theo |tại /iu.test(prefix)) {
      const name = raw.slice(start, tax?.index).replace(/[,; ]+$/u, "");
      const identity = business(name);
      if (!identity) continue;
      text = headerText(prefix, mask) + identity.name;
      businessFound = true;
      companyBlock = organization = identity.name;
    }
    if (tax || splitTax) {
      if (!companyBlock) continue;
      const number = (tax ? raw.slice(tax.index! + tax[0].length) : raw).replace(/^[:：]\s*/u, "").trim();
      if (!number && tax) taxOnNextLine = true;
      if (!/^\d{10}(?:-?\d{3})?$/u.test(number)) {
        if (!text) continue;
      } else {
        text = (text ? text + " " : "") + "MST: " + number;
        organization = companyBlock;
        companyBlock = undefined;
      }
    }
    if (!text) {
      // Số tiền và nghĩa vụ được phân tích ở phiên đọc điều khoản.
      if (start >= 0 || /(?:\d[\d., ]* *(?:đồng|vnđ|vnd|usd|eur|%|triệu)|giá trị|nghĩa vụ|thanh toán|phạt |thời hạn|hiệu lực)/iu.test(raw)) continue;
      if (/^\s*[:：]?\s*[\d .+-]{9,}$/u.test(raw)) continue;
      text = headerText(raw, mask);
    }
    if (!text.trim()) continue;
    remaining -= text.length;
    lines.push({ id: "H" + (lines.length + 1), text, quote, location, tokens, organization });
  }
  return { lines, warnings, company: businessFound ? business(normalize(company.ten_cong_ty), company.ma_so_thue) : null };
}

// Nối các dòng PDF trong một câu và giữ ranh giới trang để đối chiếu.
// Một khoản đứng sau nhãn khác vẫn được gửi, không lọc theo chủ đề nghiệp vụ.
function* termSources(fragments: string[], format: Format) {
  let pending: { quote: string; location: string } | undefined;
  for (const line of sourceLines(fragments, format)) {
    if (article.test(line.quote) || /^[•–-]\s|^\d+([.)]\d+)*[.)]?\s+\p{L}/u.test(line.quote) ||
      pending?.location !== line.location || /[.!?;]$/u.test(pending.quote) ||
      pending.quote.length + line.quote.length > 900 || contact.test(line.quote) || contact.test(pending.quote) ||
      taxLabel.test(line.quote) || taxLabel.test(pending.quote) || corporate.test(line.quote) || corporate.test(pending.quote) ||
      /^(?:ngày|giá|số|đơn giá|thời |hiệu lực|bên )/iu.test(line.quote) || /^\d+$/u.test(pending.quote)) {
      if (pending) yield pending;
      pending = line;
    } else {
      pending.quote += " " + line.quote;
    }
  }
  if (pending) yield pending;
}

// Giữ lại đơn vị đo và câu xung quanh số liệu. Không dùng tên trường,
// số tiền hay ngày đã nhận diện ở phiên đầu để chọn nội dung phiên này.
const writtenNumber = /(?<!\p{L})(?:không|một|hai|ba|bốn|tư|năm|sáu|bảy|tám|chín|mười)(?: (?:không|một|mốt|hai|ba|bốn|tư|năm|lăm|sáu|bảy|tám|chín|mười|mươi|trăm|nghìn|ngàn|triệu|tỷ|tỉ|lẻ|linh)){0,30} (?:đồng|phần trăm)(?!\p{L})/giu;
const visibleWords = new Set([...headerWords, ...("điều chương mục trường khi nếu sau theo phần trường hợp căn cứ thời hạn phạt tiền khoản giá phí mức tổng tỷ lệ giá trị hiệu lực từ đến về tại địa điểm ngày giờ phương thức thời gian điều kiện quy định quyền trách nhiệm nghĩa vụ vi phạm bồi thường chấm dứt phạm vi tiến độ thực hiện đổi bổ sung sửa gia hạn bàn giao tài sản thanh toán chủ khách các bên thuê đất nước sạch chất lượng đồng hồ nhà dịch vụ chi phí số lượng khối lượng vận hành xử lý thông báo bảo đảm đặt cọc điều chỉnh tăng giảm mỗi tháng năm tuần quý tiền đơn tối thiểu hàng tháng thuế gtgt vat đã chưa gồm vnd vnđ usd eur lãi suất quản lý số liệu nội dung chi tiết bên liên quan hoàn trả đồng ý tự động đơn phương được sẽ không phải cam kết đình chỉ ký kết hôm nay thông tư luật pháp khoản phụ lục hai trong đối với trước khấu trừ bằng chữ".split(" "))]);

// Cùng một tên có thể được viết tắt hoặc viết thường ở các trang sau.
// Tạo danh sách che từ tệp tại chỗ, độc lập với phản hồi của phiên 1.
function partyAliases(fragments: string[], format: Format) {
  const aliases = new Set<string>();
  let count = 0;
  for (const { quote } of sourceLines(fragments, format)) {
    if (++count > 96 || article.test(quote)) break;
    const start = quote.search(corporate);
    if (start < 0 || contact.test(quote)) continue;
    const name = quote.slice(start).split(taxLabel, 1)[0].replace(/[,; ]+$/u, "");
    if (!business(name)) continue;
    const suffix = name.replace(corporate, "")
      .replace(/^(?:TNHH|CP|cổ phần|trách nhiệm hữu hạn)\s+/iu, "");
    if (!/^[\p{L}\d ]{3,100}$/u.test(suffix)) continue;
    aliases.add(suffix);
    const last = suffix.split(" ").slice(-2);
    if (last.length === 2 && last.some(word => !visibleWords.has(word.toLowerCase()))) aliases.add(last.join(" "));
  }
  if (!aliases.size) return;
  // Chỉ có chữ, chữ số và khoảng trắng sau kiểm tra ở trên.
  const names = [...aliases].sort((a, b) => b.length - a.length).join("|");
  return new RegExp("(?<![\\p{L}\\d])(?:" + names + ")(?![\\p{L}\\d])", "giu");
}

function termText(quote: string, mask: Mask, aliases?: RegExp) {
  if (/^hôm nay\b/iu.test(quote)) quote = quote.split(/(?:\s+tại\s+|địa chỉ)/iu, 1)[0];
  if (contact.test(quote) || taxLabel.test(quote)) return "";
  let text = quote.replace(/[[\]{}<>]/gu, " ")
    .replace(/\/\s*m\s*([23])(?=\s|[.,;()]|$)/giu, (_, power) => power === "3" ? "/m³" : "/m²")
    .replace(/\(?\s*bằng chữ\s*[:：][^)]{0,300}\)?/giu, hidden)
    .replace(writtenNumber, hidden)
    .replace(person, hidden)
    .replace(/(?<!\p{L})(?:ông|bà)\s+[\p{L} ]{2,90}/giu, hidden)
    .replace(/(?<!\p{L})(?:tại\s+)?số\s+\d+[\p{L}\d/-]*\s+(?:\p{Lu}[\p{L}\p{M}]*\s*){2,7}/gu, hidden)
    .replace(/(?<!\p{L})(?:Số|số)\s+\d+[\p{L}\d/-]*\s+[^,;.]+(?=,\s*(?:phường|xã|quận|huyện|thành phố|tỉnh))/giu, hidden)
    .replace(/(?:tại |thuộc )?(?:số nhà|tổ dân phố|đường|phường|quận|huyện|xã|thành phố|tỉnh|thôn|khu công nghiệp) [^,;.]+/giu, hidden);
  // Không đưa tên pháp nhân và các dòng liệt kê thông tin các bên vào điều khoản.
  text = text.replace(/(?<!\p{L})(?:(?:tổng )?công ty|tập đoàn|doanh nghiệp|chi nhánh|hợp tác xã|cty|ctcp)\s+.*?(?=\s(?:phải|có quyền|có nghĩa vụ|có trách nhiệm|được|sẽ|chịu|không|thanh toán|đồng ý|cam kết)\s|[,;]|$)/giu, hidden);
  if (aliases) text = text.replace(aliases, hidden);
  text = text.replace(date, value => mask("D", value))
    .replace(money, value => mask("M", value.trim()))
    .replace(rate, value => mask("R", value))
    .replace(/\d{9,}/gu, hidden)
    .replace(/(?<![\p{L}\d])\d[\d.,]*(?=\/(?:ngày|tuần|tháng|quý|năm|kỳ|m[²³]?|kg|lít)(?!\p{L}))/giu, value => mask("N", value))
    .replace(ordinal, value => /\d/u.test(value) ? mask("N", value) : value)
    .replace(/\[[DMRN]\d+\]|\[ẨN\]|[\p{L}\p{M}\d]+/gu, word => {
      if (tagged.test(word) || word === hidden) return word;
      if (/^\d+$/u.test(word)) return mask("N", word);
      if (/\d/u.test(word)) return hidden;
      if (visibleWords.has(word.toLowerCase())) return word;
      // Tên riêng, chữ viết tắt và mã định danh không có nhãn.
      if (/\p{Lu}/u.test(word) || word.length > 18) return hidden;
      return word;
    }).replace(/(?:\[ẨN\]\s*){2,}/gu, hidden + " ").trim();
  return text.replace(/\[ẨN\]/gu, "").match(/\p{L}/u) ? text : "";
}

export function prepareTermsContext(fragments: string[], format: Format) {
  const lines: ContractContextLine[] = [], warnings: string[] = [];
  const writer = tokenWriter();
  const aliases = partyAliases(fragments, format);
  // Chừa chỗ cho hướng dẫn, cấu trúc phản hồi và phần bao của yêu cầu.
  let remaining = AI_LIMITS.request.contextBytes - 16_000;
  if (format === "pdf" && fragments.some(p => !p.trim())) {
    warnings.push("Có trang không có lớp chữ. Kiểm tra trực tiếp bản quét.");
  }
  for (const source of termSources(fragments, format)) {
    for (let offset = 0; offset < source.quote.length; offset += 900) {
      const quote = source.quote.slice(offset, offset + 900);
      const tokens: Record<string, string> = {};
      const text = termText(quote, writer(tokens), aliases);
      if (!text) continue;
      const id = "C" + (lines.length + 1);
      remaining -= Buffer.byteLength(JSON.stringify(JSON.stringify({ id, text }))) + 1;
      if (remaining < 0) {
        warnings.push("Văn bản vượt giới hạn một lượt. Một phần nội dung cuối tệp chưa được rà soát.");
        return { lines, warnings };
      }
      lines.push({ id, text, location: source.location, quote, tokens });
    }
  }
  return { lines, warnings };
}
