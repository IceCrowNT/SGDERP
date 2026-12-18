import { z } from "zod";
import { CONTRACT_STATUS, registerHref, type ContractQuery, type ContractStatus } from "@/lib/contract";

const id = z.number().int().positive().max(2147483647);
const text = (max: number) => z.string().trim().max(max, `Tối đa ${max} ký tự.`).refine(
  v => !v.includes("\0"), "Nội dung có ký tự không hợp lệ.",
);

export const contractDraftSchema = z.object({
  requestId: z.string().uuid(),
  id: id.optional(),
  revision: id.optional(),
  title: text(255).refine(Boolean, "Nhập tên hợp đồng."),
  type: text(100),
  number: text(100),
  partner: text(255),
  taxCode: text(50),
  amount: z.string().trim().regex(/^(?:\d{1,18}(?:\.\d{1,2})?)?$/, "Nhập giá trị không âm, tối đa 18 chữ số và 2 chữ số thập phân."),
  currency: z.string().trim().toUpperCase().regex(/^(?:[A-Z]{3})?$/, "Dùng mã tiền tệ gồm 3 chữ cái."),
}).strict().superRefine((v, ctx) => {
  if ((v.id === undefined) !== (v.revision === undefined))
    ctx.addIssue({code: "custom", path: ["revision"], message: "Hãy mở lại bản nháp mới nhất."});
  if (v.amount && !v.currency)
    ctx.addIssue({code: "custom", path: ["currency"], message: "Chọn tiền tệ khi nhập giá trị."});
  if (v.currency === "VND" && /\.\d*[1-9]/.test(v.amount))
    ctx.addIssue({code: "custom", path: ["amount"], message: "Giá trị VND phải là số nguyên đồng."});
});

export type ContractParams = Record<string, string | string[] | undefined>;

export function parseContractQuery(raw: ContractParams): ContractQuery {
  const read = (key: string) => {
    const entry = raw[key];
    return typeof entry === "string" ? entry.trim().replaceAll("\0", "").slice(0,255) : "";
  };
  const date = (value: string) => z.string().date().safeParse(value).success && !value.startsWith("0000") ? value : "";
  const view = read("view");
  const status = read("status");
  const page = Number(read("page"));
  return {
    view: view === "mine" || view === "pending" ? view : "all",
    status: Object.hasOwn(CONTRACT_STATUS, status) ? status as ContractStatus : "",
    q: read("q"), partner: read("partner"),
    from: date(read("from")), to: date(read("to")),
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
  };
}

// Chỉ dựng lại các tham số sổ đã biết. Không chuyển hướng đến địa chỉ tùy ý từ URL.
export function contractBackHref(value: unknown) {
  if (typeof value !== "string" || !value.startsWith("/contracts?")) return "/contracts";
  const query = parseContractQuery(Object.fromEntries(new URLSearchParams(value.slice(11))));
  return registerHref(query);
}
