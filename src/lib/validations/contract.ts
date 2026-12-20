import { z } from "zod";
import { CONTRACT_STATUS, registerHref, type ContractQuery, type ContractStatus } from "@/lib/contract";

const id = z.number().int().positive().max(2147483647);
const text = (max: number) => z.string().trim().max(max, `Tối đa ${max} ký tự.`).refine(
  v => !v.includes("\0"), "Nội dung có ký tự không hợp lệ.",
);

const optionalDay = z.union([z.literal(""), z.string().date("Ngày không hợp lệ.")
  .refine(v => !v.startsWith("0000"), "Năm không hợp lệ.")]).optional();

export const contractDraftSchema = z.object({
  requestId: z.string().uuid(),
  id: id.optional(),
  revision: id.optional(),
  title: text(255).refine(Boolean, "Nhập tên hợp đồng."),
  type: text(100),
  number: text(100),
  partner: text(255),
  taxCode: text(50),
  signedOn: optionalDay,
  validFrom: optionalDay,
  validTo: optionalDay,
  amount: z.string().trim().regex(/^(?:\d{1,18}(?:\.\d{1,2})?)?$/, "Nhập giá trị không âm, tối đa 18 chữ số và 2 chữ số thập phân."),
  currency: z.string().trim().toUpperCase().regex(/^(?:[A-Z]{3})?$/, "Dùng mã tiền tệ gồm 3 chữ cái."),
}).strict().superRefine((v, ctx) => {
  if (v.validFrom && v.validTo && v.validTo < v.validFrom)
    ctx.addIssue({code: "custom", path: ["validTo"], message: "Ngày hết hạn phải từ ngày hiệu lực trở đi."});
  if ((v.id === undefined) !== (v.revision === undefined))
    ctx.addIssue({code: "custom", path: ["revision"], message: "Hãy mở lại bản nháp mới nhất."});
  if (v.amount && !v.currency)
    ctx.addIssue({code: "custom", path: ["currency"], message: "Chọn tiền tệ khi nhập giá trị."});
  if (v.currency === "VND" && /\.\d*[1-9]/.test(v.amount))
    ctx.addIssue({code: "custom", path: ["amount"], message: "Giá trị VND phải là số nguyên đồng."});
});

const revision = { id, revision: id };
const negotiation = { ...revision, requestId: z.string().uuid(), note: text(3000).optional() };
export const contractNegotiationSchema = z.discriminatedUnion("decision", [
  z.object({ ...negotiation, decision: z.literal("reassess"), scope: z.enum(["PHAP_CHE","KE_TOAN","CA_HAI"]) }).strict(),
  z.object({ ...negotiation, decision: z.literal("seal") }).strict(),
  z.object({ ...negotiation, decision: z.literal("final") }).strict(),
]);
export const contractTurnSchema = z.object({
  ...negotiation, turnId: id, decision: z.enum(["approve","return"]),
}).strict().refine(v => v.decision !== "return" || !!v.note, {path:["note"],message:"Nhập lý do yêu cầu sửa."});
const transition = { ...revision, legalRecipientCount:z.number().int().nonnegative(), requestId:z.string().uuid(), note:text(3000).optional() };
export const contractSubmitSchema = z.object(transition).strict();
export const contractReviewSchema = z.object({
  ...transition, decision:z.enum(["approve", "return"]),
  nextRecipientCount:z.number().int().nonnegative().optional(),
}).strict().refine(v => v.decision !== "return" || !!v.note, {message:"Nhập lý do trả bổ sung.",path:["note"]});

const assignment = { ...revision, requestId:z.string().uuid(), note:text(3000).optional() };
export const contractAssignmentSchema = z.discriminatedUnion("decision", [
  z.object({ ...assignment, decision:z.literal("assign"), accountId:id, employeeId:id }).strict(),
  z.object({ ...assignment, decision:z.literal("recall") }).strict(),
]);

// Lưu vùng theo tỉ lệ trên trang PDF để cùng một dấu vẫn khớp khi đổi kích thước.
const unit = z.number().finite().min(0).max(1);
export const contractAnchorSchema = z.object({
  page:id, quote:text(2000).optional(),
  rects:z.array(z.object({x:unit,y:unit,width:unit.positive(),height:unit.positive()}).strict()
    .refine(r=>r.x+r.width <= 1.000001 && r.y+r.height <= 1.000001)).min(1).max(100),
}).strict();
export const contractSuggestionSchema = z.object({
  replacement:text(3000).refine(Boolean,"Nhập nội dung đề xuất."),
  reason:text(3000),
}).strict();

const wordOffset = z.number().int().nonnegative().max(2147483647);
export const maxSuggestions = 50;

// Quyết định và tệp trước/sau do máy chủ ghi, tuyệt đối không nhận qua vị trí từ trình duyệt.
export const storedContractAnchorSchema = contractAnchorSchema.extend({
  suggestion:z.object({
    reason:text(3000),
    resolution:z.discriminatedUnion("status", [
      z.object({status:z.literal("kept"), round:id}).strict(),
      // Chỉ gắn tệp đã đối chiếu sau khi người lập kiểm tra bản nháp mới.
      z.object({status:z.literal("agreed"), round:id, confirmedFileId:id.optional()}).strict(),
      z.object({
        status:z.literal("accepted"), round:id, before:id, after:id,
        offset:wordOffset.optional(), batchSize:z.number().int().min(2).optional(),
      }).strict(),
    ]).optional(),
  }).strict().optional(),
});

export const contractCommentSchema = z.object({
  ...revision, version:id, body:text(3000).optional(), suggestion:contractSuggestionSchema.optional(),
  anchor:contractAnchorSchema.optional(), parentId:id.optional(),
}).strict().superRefine((v,ctx) => {
  if (v.parentId && v.anchor)
    ctx.addIssue({code:"custom",message:"Phản hồi dùng vị trí đã đánh dấu của ý kiến gốc."});
  if (!v.suggestion) {
    if (!v.body) ctx.addIssue({code:"custom",path:["body"],message:"Nhập ý kiến."});
    return;
  }
  if (v.parentId || !v.anchor || v.body !== undefined)
    ctx.addIssue({code:"custom",message:"Chọn đoạn hoặc vùng để đề xuất sửa."});
  if (!v.anchor?.quote)
    ctx.addIssue({code:"custom",path:["suggestion"],message:"Hãy bôi đoạn chữ cần thay. Vùng khoanh chỉ dùng để ghi ý kiến."});
  if (v.anchor?.quote?.replace(/\s+/g, " ") === v.suggestion.replacement.replace(/\s+/g, " "))
    ctx.addIssue({code:"custom",path:["suggestion"],message:"Nội dung đề xuất trùng với đoạn đã chọn."});
});

const resolution = {
  ...revision, version:id,
  positions:z.array(z.object({commentId:id,offset:wordOffset}).strict()).max(maxSuggestions).optional(),
};
export const contractResolutionSchema = z.union([
  z.object({...resolution,commentId:id,decision:z.enum(["accept","agree","confirm","keep","undo"])}).strict(),
  z.object({...resolution,commentIds:z.array(id).min(1).max(maxSuggestions),decision:z.enum(["accept","agree","confirm"])}).strict(),
]).superRefine((v,ctx) => {
  const ids = "commentIds" in v ? v.commentIds : [v.commentId];
  const positions = v.positions ?? [];
  if (new Set(ids).size !== ids.length || (v.decision !== "accept" && v.positions !== undefined) ||
      new Set(positions.map(p => p.commentId)).size !== positions.length ||
      positions.some(p => !ids.includes(p.commentId)))
    ctx.addIssue({code:"custom",message:"Kiểm tra lại các đề xuất và vị trí đã chọn."});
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
