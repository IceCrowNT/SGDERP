import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { contractWordType, type ContractAttachment, type LegalWordFile, type LegalWordView } from "./contract";
import { readContractBytes } from "./contract-files";
import { hasLegalWordTrackedChanges } from "./contract-word-revisions";
import { negotiationChanges, wordComparisonSchema } from "@/lib/validations/contract";

const pair = z.object({sourceId:z.number().int().positive(), pdfId:z.number().int().positive()});
const upload = pair.extend({
  submittedSourceId:z.number().int().positive().optional(),
  hasTrackedChanges:z.boolean().optional(),
});
export const legalWordStateSchema = z.object({
  issued:pair.extend({pendingPreview:z.literal(true).optional(), priorStamp:z.string().length(64).optional(), stamp:z.string().length(64), trackChanges:z.literal(true).optional()}),
  draft:upload.extend({comparison:wordComparisonSchema}).optional(),
  // Chỉ giữ các mã tệp của lần nộp trước, không nhân bản kết quả đối chiếu.
  previous:z.array(upload).optional(),
});
export type LegalWordState = z.infer<typeof legalWordStateSchema>;

export function readLegalWordState(raw:unknown): LegalWordState | null {
  return raw == null ? null : legalWordStateSchema.parse(raw);
}

type Tx = Prisma.TransactionClient;
type RecordKey = {company_id:number; id:number};
const initial = {buoc:"THAM_DINH_PHAP_CHE"};
const recheck = {buoc:"THAM_DINH_LAI", pham_vi_tham_dinh_lai:{in:["PHAP_CHE","CA_HAI"]}};
// Vai trò Pháp chế còn có phiếu đồng duyệt, chỉ hai lượt thẩm định được cấp Word.
export const legalWordTurn = {vai_tro:"PHAP_CHE", OR:[initial,recheck]};

function readableTurns(h: RecordKey, mine: Iterable<number>) {
  return {company_id:h.company_id,hop_dong_id:h.id, OR:[
    {...legalWordTurn,id:{in:[...mine]},trang_thai:{in:["CHO_XU_LY","CHO_NHOM"]},ket_thuc_luc:null},
    {vai_tro:"PHAP_CHE",trang_thai:"DA_XU_LY",ban_tham_dinh:{path:["draft","sourceId"],gt:0},
      OR:[
        {...initial,quyet_dinh:{in:["DONG_Y","TRA_BO_SUNG"]}},
        {...recheck,quyet_dinh:{in:["DONG_Y","YEU_CAU_SUA"]}},
      ]},
  ]};
}

// Mặc định chỉ dùng bản đã bàn giao. Chỉ thao tác trên ý kiến mới truyền
// các lượt đang mở đã được máy chủ xác minh cho chính người thao tác.
export async function activeLegalWord(tx: Tx, h: RecordKey & {dot_xu_ly:number}, versionId:number, pending:number[] = []) {
  const turn = await tx.luot_xu_ly_hop_dong.findFirst({
    where: {...readableTurns(h,pending),dot_xu_ly:h.dot_xu_ly,phien_ban_id:versionId},
    orderBy:{id:"desc"},select:{ban_tham_dinh:true},
  });
  const state = readLegalWordState(turn?.ban_tham_dinh);
  if (!state?.draft) return;
  const {sourceId,pdfId} = state.draft;
  const where = {company_id:h.company_id,hop_dong_id:h.id};
  const source = await tx.tep_hop_dong.findFirstOrThrow({where:{...where,id:sourceId}});
  const pdf = await tx.tep_hop_dong.findFirstOrThrow({where:{...where,id:pdfId}});
  return {source,pdf,issued:state.issued};
}

// Dùng cùng phạm vi khi hiển thị danh sách và khi tải trực tiếp theo ID.
async function visibleLegalFiles(tx: Tx, h: RecordKey, mine: ReadonlySet<number>,
  options: {requestedId?:number; legacy?:Map<number,()=>Promise<boolean>>}) {
  const {requestedId,legacy} = options;
  const select = {id:true,phien_ban_id:true,dot_xu_ly:true,ban_tham_dinh:true,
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
    where:{...legalWordTurn,company_id:h.company_id,hop_dong_id:h.id,phien_ban_id:current.phien_ban_id,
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
      canRemove:false,preview:null,legalSource:true,legalTracked:tracked,legalHistory:history,
    });
  }
  return {items,files,attachments};
}

export async function canReadLegalFile(tx: Tx, h: RecordKey, mine: ReadonlySet<number>, fileId:number, preview = false) {
  const direct = await tx.luot_xu_ly_hop_dong.findFirst({
    where: {...readableTurns(h,mine), AND:{OR:["issued","draft"].flatMap(key =>
      ["sourceId","pdfId"].map(field => ({ban_tham_dinh:{path:[key,field],equals:fileId}})))}},
    select:{id:true},
  });
  if (direct) return true;
  // Tệp nộp và lịch sử chỉ tải nguyên bản. PDF của nháp cũ không phải bản xem của tệp gốc.
  if (preview) return false;
  const {attachments} = await visibleLegalFiles(tx,h,mine,{requestedId:fileId});
  return [...attachments.values()].some(file => file.id === fileId);
}

export async function legalWordViews(tx: Tx, h: RecordKey & {dot_xu_ly:number}, versionId:number | undefined,
  mine: ReadonlySet<number>, legacy?:Map<number,()=>Promise<boolean>>) {
  const {items,files,attachments} = await visibleLegalFiles(tx,h,mine,{legacy});
  function describe(pair?:{sourceId:number;pdfId:number}):LegalWordFile | undefined {
    const source = files.find(f => f.id === pair?.sourceId);
    if (pair && source) return {sourceId:source.id,pdfId:pair.pdfId,name:source.ten_tep_goc,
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
    versions.set(turn.phien_ban_id,{
      history:uploaded && {turnId:turn.id,round:turn.dot_xu_ly,author:turn.nhan_su_nhan.ho_ten,
        createdAt:uploaded.created_at.toISOString()},
      turnId:mine.has(turn.id) ? turn.id : undefined,
      issued:describe(state?.issued),draft:describe(state?.draft),
      changes:state?.draft ? negotiationChanges(state.draft.comparison) : undefined,
    });
  }
  return {versions,handed,attachments};
}
