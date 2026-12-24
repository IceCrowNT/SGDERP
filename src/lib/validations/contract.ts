import { z } from "zod";
import { DOCUMENT_LIMITS } from "@/lib/shared/document-limits";
import { dashboardOrigin } from "@/lib/return-navigation";
import { CONTRACT_STATUS, contractApprovalRoutes, registerHref, type ContractQuery, type ContractStatus, type NegotiationChanges } from "@/lib/contract";

const id = z.number().int().positive().max(2147483647);
const text = (max: number) => z.string().trim().max(max, `Tối đa ${max} ký tự.`).refine(
  v => !v.includes("\0"), "Nội dung có ký tự không hợp lệ.",
);

const optionalDay = z.union([z.literal(""), z.string().date("Ngày không hợp lệ.")
  .refine(v => !v.startsWith("0000"), "Năm không hợp lệ.")]).optional();

const registerShape = {
  title: text(255).refine(Boolean, "Vui lòng nhập tên."),
  type: text(100),
  number: text(100),
  partner: text(255),
  taxCode: text(50),
  signedOn: optionalDay,
  validFrom: optionalDay,
  validTo: optionalDay,
  amount: z.string().trim().regex(/^(?:\d{1,18}(?:\.\d{1,2})?)?$/, "Nhập giá trị không âm, tối đa 18 chữ số và 2 chữ số thập phân."),
  currency: z.string().trim().toUpperCase().regex(/^(?:[A-Z]{3})?$/, "Dùng mã tiền tệ gồm 3 chữ cái."),
};

const registerObject = z.object(registerShape);
function validateRegister(v: z.infer<typeof registerObject>, ctx: z.RefinementCtx) {
  if (v.validFrom && v.validTo && v.validTo < v.validFrom)
    ctx.addIssue({code: "custom", path: ["validTo"], message: "Ngày hết hạn phải từ ngày hiệu lực trở đi."});
  if (v.amount && !v.currency)
    ctx.addIssue({code: "custom", path: ["currency"], message: "Chọn tiền tệ khi nhập giá trị."});
  if (v.currency === "VND" && /\.\d*[1-9]/.test(v.amount))
    ctx.addIssue({code: "custom", path: ["amount"], message: "Giá trị VND phải là số nguyên đồng."});
}

export const contractRegisterFieldsSchema = registerObject.extend({
  title:text(255), signedOn:optionalDay.unwrap(), validFrom:optionalDay.unwrap(), validTo:optionalDay.unwrap(),
}).strict().superRefine(validateRegister);
export const contractRegisterEditSchema = z.object({
  id, revision:id, fields:contractRegisterFieldsSchema, locationId:id.optional(), location:text(500).optional(),
}).strict();

export const contractDraftSchema = z.object({
  requestId: z.string().uuid(),
  approvalRoute: z.enum(contractApprovalRoutes).optional(),
  id: id.optional(),
  parentId: id.optional(),
  revision: id.optional(),
  ...registerShape,
}).strict().superRefine((v, ctx) => {
  validateRegister(v, ctx);
  if ((v.id === undefined) !== (v.revision === undefined))
    ctx.addIssue({code: "custom", path: ["revision"], message: "Hãy mở lại bản nháp mới nhất."});
  if (v.id !== undefined && v.parentId !== undefined)
    ctx.addIssue({code: "custom", path: ["parentId"], message: "Chỉ gắn hợp đồng gốc khi lập phụ lục."});
});

const revision = { id, revision: id };
export const contractLifecycleSchema = z.object({
  ...revision, action: z.enum(["shelve", "resume", "stop"]), reason: text(3000).optional(),
}).strict();
export const contractSignSchema = z.object({
  ...revision, versionId: id, recipientCount: id, requestId: z.string().uuid(),
}).strict();
const archiveInput = { ...revision, versionId: id, requestId: z.string().uuid() };
const formId = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(id);
export const contractScanSchema = z.object({
  id: formId, revision: formId, versionId: formId, requestId: archiveInput.requestId,
  file: z.custom<File>(value => typeof File !== "undefined" && value instanceof File &&
    value.size > 0 && value.size <= DOCUMENT_LIMITS.files.maxBytes && /\.pdf$/i.test(value.name),
    "Chọn một bản quét PDF tối đa 10 MiB."),
}).strict();
export const contractCompareSchema = z.object({ ...archiveInput, scanId: id }).strict();
const decisionInput = { ...archiveInput, scanId: id, reportId: id };
const archiveReason = text(1000).refine(Boolean, "Nhập lý do để lưu cùng lịch sử xử lý.");
export const contractArchiveSchema = z.discriminatedUnion("decision", [
  z.object({ ...archiveInput, decision: z.literal("assign"), accountId: id, employeeId: id }).strict(),
  z.object({ ...decisionInput, decision: z.literal("hold"), reason: archiveReason }).strict(),
  z.object({ ...decisionInput, decision: z.literal("cancel"), reason: archiveReason }).strict(),
  z.object({ ...decisionInput, decision: z.literal("archive"), received: z.literal(true), fields:contractRegisterFieldsSchema.optional(),
    locationId: id.optional(), location: text(255).optional(), reason: text(1000).optional() }).strict(),
]);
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

// Ngắt dòng trên PDF có thể chỉ do dàn trang. Khi đã đối chiếu với Word,
// giữ ranh giới đoạn để nhận cả gộp và tách mà không thay chữ.
export function contractSuggestionText(value: string, keepParagraphs = false) {
  const text = value.trim().normalize("NFC");
  return keepParagraphs ? text.split(/\r\n?|\n/).map(line => line.trim().replace(/\s+/gu, " ")).join("\n") : text.replace(/\s+/gu, " ");
}

const wordOffset = z.number().int().nonnegative().max(2147483647);
export const maxSuggestions = 50;

const directEdit = {
  anchor:contractAnchorSchema.extend({quote:text(2000).refine(Boolean, "Hãy bôi đen đoạn chữ cần sửa.")}),
  ...contractSuggestionSchema.shape,
};
const draftRequest = { ...revision, version:id, requestId:z.string().uuid() };
export const negotiationDraftSchema = z.discriminatedUnion("action", [
  z.object({...draftRequest, action:z.literal("save"), ...directEdit, editId:z.string().uuid().optional()}).strict(),
  z.object({...draftRequest, action:z.literal("remove"), editId:z.string().uuid()}).strict(),
  z.object({...draftRequest, action:z.literal("discard")}).strict(),
]);

// Chỉ máy chủ lập danh sách này, gắn với đúng cặp tệp đã dùng để dựng nháp.
export const negotiationChangesSchema = z.object({
  baseVersion:id, baseVersionId:id, baseSourceId:id, basePdfId:id,
  requestHash:z.string().regex(/^[a-f0-9]{64}$/),
  edits:z.array(z.object({
    id:z.string().uuid(), ...directEdit,
    bookmark:z.string().regex(/^SDG[a-f0-9]{32}$/).optional(),
    // PDF sau dàn trang còn có số thứ tự tự động ngoài phần chữ đã nhập.
    after:z.array(contractAnchorSchema.extend({quote:text(DOCUMENT_LIMITS.pdf.pageChars).refine(Boolean)}))
      .min(1).max(DOCUMENT_LIMITS.pdf.maxPages).optional(),
    context:z.object({prefix:z.string().max(360), suffix:z.string().max(360)}).strict().optional(),
  }).strict()).min(1).max(maxSuggestions),
}).strict();

// Kết quả tự động chỉ để đọc. Một đoạn mới không có tọa độ gốc, đoạn bị xóa
// không có nội dung sau. Không nới điều kiện của đề xuất do người dùng nhập.
const wordQuote = text(DOCUMENT_LIMITS.files.wordChars);
export const wordComparisonSchema = negotiationChangesSchema.omit({requestHash:true}).extend({
  source:z.literal("word"),
  status:z.enum(["ready","partial","unavailable"]),
  edits:z.array(z.object({
    id:z.string().uuid(),
    anchor:z.union([
      contractAnchorSchema.extend({quote:wordQuote.refine(Boolean)}),
      z.object({page:z.literal(0), rects:z.tuple([]), quote:wordQuote}).strict(),
    ]),
    replacement:wordQuote,
    reason:z.literal(""),
    after:negotiationChangesSchema.shape.edits.element.shape.after,
    context:negotiationChangesSchema.shape.edits.element.shape.context,
  }).strict()).max(1000),
}).strict();

export function isWordComparison(value:unknown) {
  return !!value && typeof value === "object" && "source" in value && value.source === "word";
}

export function negotiationChanges(value:unknown): NegotiationChanges | undefined {
  if (!value) return;
  if (isWordComparison(value)) {
    const {baseVersion, edits, source, status} = wordComparisonSchema.parse(value);
    return {baseVersion, edits, source, status};
  }
  const {baseVersion, edits} = negotiationChangesSchema.parse(value);
  return {baseVersion, edits};
}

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

const commentRevision = z.object({commentId:id, updatedAt:z.string().datetime({precision:3})}).strict();
export const contractCommentVisibilitySchema = commentRevision.extend({
  ...revision, version:id, action:z.enum(["delete", "restore"]),
}).strict();

export const contractCommentSchema = z.object({
  ...revision, version:id, body:text(3000).optional(), suggestion:contractSuggestionSchema.optional(),
  anchor:contractAnchorSchema.optional(), parentId:id.optional(),
  edit:commentRevision.optional(),
}).strict().superRefine((v,ctx) => {
  if (v.parentId && v.anchor)
    ctx.addIssue({code:"custom",message:"Phản hồi dùng vị trí đã đánh dấu của ý kiến gốc."});
  if (!v.suggestion) {
    if (v.edit) ctx.addIssue({code:"custom",path:["edit"],message:"Chỉ có thể sửa lại nội dung thay thế đã ghi."});
    if (!v.body) ctx.addIssue({code:"custom",path:["body"],message:"Nhập ý kiến."});
    return;
  }
  if (v.parentId || !v.anchor || v.body !== undefined)
    ctx.addIssue({code:"custom",message:"Chọn đoạn hoặc vùng để đề xuất sửa."});
  if (!v.anchor?.quote)
    ctx.addIssue({code:"custom",path:["suggestion"],message:"Hãy bôi đoạn chữ cần thay. Vùng khoanh chỉ dùng để ghi ý kiến."});
  // Máy chủ kiểm tra thêm theo nguồn thật của từng hồ sơ khi thử áp dụng.
  if (v.anchor?.quote && contractSuggestionText(v.anchor.quote, true) === contractSuggestionText(v.suggestion.replacement, true))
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

// Chỉ dựng lại đường về Bàn làm việc hoặc bộ lọc của Sổ hợp đồng đã biết.
export function contractBackHref(value: unknown) {
  const desk = dashboardOrigin(value);
  if (desk) return desk;
  if (typeof value !== "string" || !value.startsWith("/contracts?")) return "/contracts";
  const query = parseContractQuery(Object.fromEntries(new URLSearchParams(value.slice(11))));
  return registerHref(query);
}
