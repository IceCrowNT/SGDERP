import { normalizeSearchText } from "./search-text";

// Các tên gọi tương đương chỉ giúp tìm kiếm. Nơi gọi phải giới hạn danh sách theo quyền trước khi lọc.
const itAliases = ["it", "cntt", "cong nghe thong tin", "information technology"];
const words = (s: string) => normalizeSearchText(s).replace(/[^a-z0-9]+/g, " ").trim();
function phrase(text: string, query: string) {
  return (` ${text} `).includes(` ${query} `);
}
function acronym(value: string) {
  return words(value).replace(/^(phong|ban|bo phan|trung tam)\s+/, "").split(/\s+/).map(w => w[0] ?? "").join("");
}
export function matchesDirectoryEntry(
  target: { name: string; code: string; position?: string; department?: string; departmentCode?: string; kind: "people" | "departments" },
  search: string,
) {
  const query = words(search);
  if (!query) return true;
  const fields = [target.name, target.code, target.position ?? "", target.department ?? "", target.departmentCode ?? ""].map(words);
  if (itAliases.includes(query)) return fields.some(f => itAliases.some(alias => phrase(f, alias)));
  // Chỉ viết tắt tên phòng ban để tránh nhầm với chữ cái đầu của họ tên nhân viên.
  const abbreviations = [acronym(target.department ?? ""), ...(target.kind === "departments" ? [acronym(target.name)] : [])];
  if (abbreviations.includes(query)) return true;
  return query.split(" ").every(term => fields.some(f => term.length <= 3 ? phrase(f, term) : f.includes(term)));
}
