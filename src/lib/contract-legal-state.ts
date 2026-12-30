import { z } from "zod";
import { Prisma } from "@prisma/client";
import { contractWordType, expertRoles, finalRoleLabels, type ContractAttachment, type LegalWordFile, type LegalWordView } from "./contract";
import { contractVersionInfo, firstVersionTurn, reviewOrigin } from "./contract-version";
import { readContractBytes, firstContractFileName } from "./contract-files";
import { hasLegalWordTrackedChanges } from "./contract-word-revisions";
import { negotiationChanges, wordComparisonSchema } from "@/lib/validations/contract";

const pair = z.object({sourceId:z.number().int().positive(), pdfId:z.number().int().positive()});
const upload = pair.extend({
  submittedSourceId:z.number().int().positive().optional(),
  hasTrackedChanges:z.boolean().optional(),
});
export const legalWordStateSchema = z.object({
  issued:pair.extend({
    // Ghi nguồn lúc cấp để thay nháp, gỡ ý kiến hoặc chuyển bước vẫn giữ đúng tên.
    origin:z.object({role:z.string().nullable(),merged:z.boolean()}).optional(),
    pendingPreview:z.literal(true).optional(), priorStamp:z.string().length(64).optional(), stamp:z.string().length(64),
    trackChanges:z.literal(true).optional(), includesOwnEdits:z.boolean().optional()}),
  draft:upload.extend({comparison:wordComparisonSchema}).optional(),
  // Chỉ giữ các mã tệp của lần nộp trước, không nhân bản kết quả đối chiếu.
  previous:z.array(upload).optional(),
});
export type LegalWordState = z.infer<typeof legalWordStateSchema>;

export function readLegalWordState(raw:unknown): LegalWordState | null {
  return raw == null ? null : legalWordStateSchema.parse(raw);
}

// Khi nộp, hai mốc được đặt lại để kiểm tra lần thay nháp sau.
// Với hồ sơ cũ có priorStamp, bản đã gộp sửa của người tải bị bỏ cờ cấp lại Word.
export function issuedWithOwnEdits({issued}: LegalWordState) {
  return issued.includesOwnEdits ?? (issued.priorStamp !== undefined &&
    (issued.stamp !== issued.priorStamp || !issued.trackChanges));
}

type Tx = Prisma.TransactionClient;
type RecordKey = {company_id:number; id:number};
// Các vai trò này còn tham gia đồng duyệt 4/4, khi đó chỉ đọc.
const initial = expertRoles.map(vai_tro => ({
  vai_tro, buoc:vai_tro === "PHAP_CHE" ? "THAM_DINH_PHAP_CHE" : vai_tro,
}));
const recheck = expertRoles.map(vai_tro => ({
  vai_tro, buoc:"THAM_DINH_LAI", pham_vi_tham_dinh_lai:{in:[vai_tro === "PHAP_CHE" ? "PHAP_CHE" : "KE_TOAN","CA_HAI"]},
}));
export const legalWordTurn = {OR:[...initial,...recheck]};
export function reviewWordRole(role:string) {
  return finalRoleLabels[role as typeof expertRoles[number]];
}

function readableTurns(h: RecordKey, mine: Iterable<number>) {
  return {company_id:h.company_id,hop_dong_id:h.id, OR:[
    {...legalWordTurn,id:{in:[...mine]},trang_thai:{in:["CHO_XU_LY","CHO_NHOM"]},ket_thuc_luc:null},
    {trang_thai:"DA_XU_LY",ban_tham_dinh:{path:["draft","sourceId"],gt:0},
      OR:[
        {OR:initial,quyet_dinh:{in:["DONG_Y","TRA_BO_SUNG"]}},
        {OR:recheck,quyet_dinh:{in:["DONG_Y","YEU_CAU_SUA"]}},
      ]},
  ]};
}

// Mặc định chỉ dùng bản đã bàn giao. Chỉ thao tác trên ý kiến mới truyền
// các lượt đang mở đã được máy chủ xác minh cho chính người thao tác.
export async function activeLegalWord(tx: Tx, h: RecordKey & {dot_xu_ly:number}, versionId:number, pending:number[] = []) {
  const turns = await tx.luot_xu_ly_hop_dong.findMany({
    where: {...readableTurns(h,pending),dot_xu_ly:h.dot_xu_ly,phien_ban_id:versionId,
      ban_tham_dinh:{path:["draft","sourceId"],gt:0}},
    orderBy:{id:"asc"},select:{ban_tham_dinh:true,vai_tro:true},
  });
  const chain = turns.flatMap(turn => {
    const state = readLegalWordState(turn.ban_tham_dinh);
    return state?.draft ? [{role:turn.vai_tro,sourceId:state.draft.sourceId,pdfId:state.draft.pdfId,issuedId:state.issued.sourceId}] : [];
  });
  const latest = chain.at(-1);
  if (!latest) return;
  const {sourceId,pdfId} = latest;
  const where = {company_id:h.company_id,hop_dong_id:h.id};
  const source = await tx.tep_hop_dong.findFirstOrThrow({where:{...where,id:sourceId}});
  const pdf = await tx.tep_hop_dong.findFirstOrThrow({where:{...where,id:pdfId}});
  return {source,pdf,chain};
}

// Không cho tên bản cấp phụ thuộc vào người đang đăng nhập. Chỉ nhãn
// nháp riêng thay đổi khi người xử lý bàn giao bản đã sửa.
const namingSelect = {
  id:true, vai_tro:true, phien_ban_id:true, dot_xu_ly:true, ban_tham_dinh:true,
  phien_ban:{select:{so_phien_ban:true,tep_pdf_id:true,danh_sach_luot_xu_ly:firstVersionTurn}},
} as const;
type NamingTurn = Prisma.luot_xu_ly_hop_dongGetPayload<{select:typeof namingSelect}>;
type NamingItem = {turn:NamingTurn; state:LegalWordState|null};

async function reviewNames(tx: Tx, h: RecordKey, items: NamingItem[], mine: ReadonlySet<number>, original?: string) {
  const names = new Map<number, ReturnType<typeof contractVersionInfo>>();
  if (!items.some(item => item.state)) return names;
  const root = original ?? await firstContractFileName(tx,h.company_id,h.id);
  // Hồ sơ cũ chưa ghi nguồn. Tìm lần sửa trên PDF đầu vào trong cùng bản
  // và đợt, bỏ qua ghi chú thường, lần giao việc và cấp chỉ đồng ý.
  const legacy = items.filter(({state})=>state && !state.issued.origin);
  const edits = legacy.length ? await tx.y_kien_hop_dong.findMany({
    where:{company_id:h.company_id,hop_dong_id:h.id,phien_ban_id:{in:legacy.map(i=>i.turn.phien_ban_id)},
      parent_id:null,trang_thai:{not:"DA_XOA"},vi_tri:{path:["suggestion"],not:Prisma.AnyNull}},
    select:{phien_ban_id:true,tep_id:true,luot_xu_ly:{select:{id:true,dot_xu_ly:true,vai_tro:true,quyet_dinh:true}}},
    orderBy:{id:"asc"},
  }) : [];
  const prior = new Map<string,{role:string;pdfId:number;turnId:number}>();
  for (const {turn,state} of items) {
    if (!state) continue;
    const key = turn.phien_ban_id + "/" + turn.dot_xu_ly;
    const before = prior.get(key);
    const input = {original:root,version:turn.phien_ban.so_phien_ban,
      firstStep:turn.phien_ban.danh_sach_luot_xu_ly[0]?.buoc};
    const pdfId = before?.pdfId ?? turn.phien_ban.tep_pdf_id;
    const origin = state.issued.origin ?? reviewOrigin(before?.role, edits.flatMap(edit=>{
      const source = edit.luot_xu_ly;
      if (!source || source.id >= turn.id || source.id < (before?.turnId ?? 0) ||
        source.dot_xu_ly !== turn.dot_xu_ly || edit.phien_ban_id !== turn.phien_ban_id || edit.tep_id !== pdfId ||
        source.quyet_dinh !== "DONG_Y") return [];
      return [{turnId:source.id,role:source.vai_tro}];
    }));
    const issued = contractVersionInfo({...input,review:{...origin,ownRole:issuedWithOwnEdits(state) ? turn.vai_tro : undefined}});
    names.set(state.issued.sourceId,issued);
    // Nếu chỉ bật Track Changes, PDF vẫn thuộc bản trước.
    if (state.issued.pdfId !== pdfId) names.set(state.issued.pdfId,issued);
    if (!state.draft) continue;
    const draft = contractVersionInfo({...input,review:{role:turn.vai_tro,merged:false,draft:mine.has(turn.id)}});
    names.set(state.draft.sourceId,draft);
    names.set(state.draft.pdfId,draft);
    prior.set(key,{role:turn.vai_tro,pdfId:state.draft.pdfId,turnId:turn.id});
  }
  return names;
}

// Dùng cùng phạm vi khi hiển thị danh sách và khi tải trực tiếp theo ID.
async function visibleLegalFiles(tx: Tx, h: RecordKey, mine: ReadonlySet<number>,
  options: {requestedId?:number; legacy?:Map<number,()=>Promise<boolean>>}) {
  const {requestedId,legacy} = options;
  const select = {...namingSelect,
    tai_khoan_nhan_id:true,nhan_su_nhan_id:true,nhan_su_nhan:{select:{ho_ten:true}}} as const;
  const turns = await tx.luot_xu_ly_hop_dong.findMany({
    where:{...readableTurns(h,mine),phien_ban:{tep_nguon:{loai_mime:contractWordType}}},
    orderBy:{id:"asc"}, select,
  });
  const items = turns.map(turn => ({turn,state:readLegalWordState(turn.ban_tham_dinh)}));
  const current = turns.find(t => mine.has(t.id));
  // Thu hồi mở lượt khác. Chỉ lấy lại tài liệu riêng của chính người đang
  // xử lý, trên cùng bản và đợt. Lượt cũ không được dùng làm bản làm việc.
  const earlier = current ? await tx.luot_xu_ly_hop_dong.findMany({
    where:{...legalWordTurn,vai_tro:current.vai_tro,company_id:h.company_id,hop_dong_id:h.id,phien_ban_id:current.phien_ban_id,
      dot_xu_ly:current.dot_xu_ly,id:{lt:current.id},trang_thai:"DA_CHUYEN_GIAO",
      tai_khoan_nhan_id:current.tai_khoan_nhan_id,nhan_su_nhan_id:current.nhan_su_nhan_id},
    orderBy:{id:"desc"},select,
  }) : [];
  type Entry = {turn:typeof turns[number]; file:z.infer<typeof upload>; history?:ContractAttachment["legalHistory"]};
  const uploads:Entry[] = [];
  for (const {turn,state} of items) {
    if (state?.draft?.submittedSourceId && state.draft.hasTrackedChanges !== false)
      uploads.push({turn,file:state.draft});
    if (mine.has(turn.id)) for (const file of state?.previous ?? [])
      uploads.push({turn,file,history:"replaced"});
  }
  for (const turn of earlier) {
    const state = readLegalWordState(turn.ban_tham_dinh);
    if (state?.draft) uploads.push({turn,file:state.draft,history:"previous"});
    for (const file of state?.previous ?? []) uploads.push({turn,file,history:"previous"});
  }
  const ids = requestedId ? [] : items.flatMap(({state}) => state ? [state.issued.sourceId,...(state.draft ? [state.draft.sourceId] : [])] : []);
  for (const {file} of uploads) {
    const id = file.submittedSourceId ?? file.sourceId;
    if (!requestedId || requestedId === id) ids.push(id);
  }
  const files = ids.length ? await tx.tep_hop_dong.findMany({
    where:{company_id:h.company_id,hop_dong_id:h.id,id:{in:ids}},
    select:{id:true,loai_mime:true,loai_tep:true,ten_tep_goc:true,kich_thuoc:true,sha256:true,
      khoa_luu_tru:true,tai_khoan_tao_id:true,created_at:true},
  }) : [];
  const attachments = new Map<number,ContractAttachment>();
  for (const {turn,file,history} of uploads) {
    const source = files.find(f => f.id === (file.submittedSourceId ?? file.sourceId));
    if (!source || source.loai_tep !== "LAM_VIEC" || source.loai_mime !== contractWordType ||
        source.tai_khoan_tao_id !== turn.tai_khoan_nhan_id) continue;
    // Tệp đã nhận trước khi bổ sung cờ có thể chỉ bật theo dõi, chưa sửa.
    let tracked = file.hasTrackedChanges;
    if (tracked === undefined && file.submittedSourceId) {
      const check = async () => hasLegalWordTrackedChanges(await readContractBytes(source));
      if (legacy) legacy.set(source.id, check);
      else {
        try { tracked = await check(); }
        catch { continue; }
      }
    }
    if (tracked === false && !history) continue;
    attachments.set(file.pdfId, {
      id:source.id,groupId:"legal-" + turn.id,name:source.ten_tep_goc,size:source.kich_thuoc,
      mime:source.loai_mime,author:turn.nhan_su_nhan.ho_ten,createdAt:source.created_at.toISOString(),
      canRemove:false,preview:null,legalSource:true,legalRole:reviewWordRole(turn.vai_tro),legalTracked:tracked,legalHistory:history,
    });
  }
  return {items,files,attachments};
}

export async function legalFileAccess(tx: Tx, h: RecordKey, mine: ReadonlySet<number>, fileId:number, preview = false) {
  const direct = await tx.luot_xu_ly_hop_dong.findFirst({
    where: {...readableTurns(h,mine), AND:{OR:["issued","draft"].flatMap(key =>
      ["sourceId","pdfId"].map(field => ({ban_tham_dinh:{path:[key,field],equals:fileId}})))}},
    select:namingSelect,orderBy:{id:"asc"},
  });
  if (direct) {
    const state = readLegalWordState(direct.ban_tham_dinh);
    const earlier = !state?.issued.origin ? await tx.luot_xu_ly_hop_dong.findMany({
      where:{...readableTurns(h,mine),phien_ban_id:direct.phien_ban_id,dot_xu_ly:direct.dot_xu_ly,id:{lt:direct.id}},
      select:namingSelect,orderBy:{id:"asc"},
    }) : [];
    const items = earlier.map(turn=>({turn,state:readLegalWordState(turn.ban_tham_dinh)}));
    items.push({turn:direct,state});
    const names = await reviewNames(tx,h,items,mine);
    return {turnId:direct.id, info:names.get(fileId)};
  }
  // Tệp nộp và lịch sử chỉ tải nguyên bản. PDF của nháp cũ không phải bản xem của tệp gốc.
  if (preview) return false;
  const {attachments} = await visibleLegalFiles(tx,h,mine,{requestedId:fileId});
  return [...attachments.values()].some(file => file.id === fileId);
}

export async function legalWordViews(tx: Tx, h: RecordKey & {dot_xu_ly:number}, versionId:number | undefined,
  mine: ReadonlySet<number>, legacy?:Map<number,()=>Promise<boolean>>, original?:string) {
  const {items,files,attachments} = await visibleLegalFiles(tx,h,mine,{legacy});
  const names = await reviewNames(tx,h,items,mine,original);
  function describe(pair?:{sourceId:number;pdfId:number}):LegalWordFile | undefined {
    const source = files.find(f => f.id === pair?.sourceId);
    const info = pair && names.get(pair.sourceId);
    if (pair && source && info) return {sourceId:source.id,pdfId:pair.pdfId,name:info.wordName,
      label:info.label,pdfName:info.pdfName,
      size:source.kich_thuoc,mime:source.loai_mime};
  }
  const versions = new Map<number, LegalWordView>();
  let handed: (typeof files)[number] | undefined;
  for (const {turn,state} of items) {
    // Khi trình lại cùng phiên bản, không lấy bản đã bàn giao đợt trước làm bản đang xử lý.
    if (turn.phien_ban_id === versionId && turn.dot_xu_ly !== h.dot_xu_ly) continue;
    if (turn.phien_ban_id === versionId && !mine.has(turn.id) && state?.draft) {
      handed = files.find(f => f.id === state.draft?.sourceId);
    }
    const uploaded = files.find(file => file.id === state?.draft?.sourceId);
    const prior = versions.get(turn.phien_ban_id);
    const role = reviewWordRole(turn.vai_tro);
    const session = mine.has(turn.id) ? {
      turnId:turn.id, sessionRole:role, canUpload:!!state?.issued, ownDraft:!!state?.draft,
    } : {};
    // Tải xuống hoặc gỡ nháp chưa thay bản đang xem và cặp đối chiếu của cấp trước.
    if (!state?.draft && prior?.draft) {
      versions.set(turn.phien_ban_id,{...prior,...session});
      continue;
    }
    const {previous = [], ...last} = prior ?? {};
    versions.set(turn.phien_ban_id,{
      ...session, role, previous: last.draft ? [...previous,last] : undefined,
      draftLabel:state?.draft && names.get(state.draft.sourceId)?.displayLabel,
      issuedWithOwnEdits:state?.draft && issuedWithOwnEdits(state),
      history:uploaded && {turnId:turn.id,round:turn.dot_xu_ly,author:turn.nhan_su_nhan.ho_ten,
        createdAt:uploaded.created_at.toISOString()},
      issued:describe(state?.issued),draft:describe(state?.draft),
      changes:state?.draft ? negotiationChanges(state.draft.comparison) : undefined,
    });
  }
  return {versions,handed,attachments};
}
