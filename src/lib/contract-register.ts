import { Prisma, type hop_dong } from "@prisma/client";
import { z } from "zod";
import { contractRegisterKeys, type ContractRegisterFields, type ContractRegisterHistory } from "./contract";
import { ContractReviewError } from "./contract-approval";
import { archiveLocations } from "./contract-archive";
import type { Actor } from "./contract-turns";

const history = z.array(z.object({
  accountId:z.number().int(), employeeId:z.number().int(), actor:z.string(), at:z.string().datetime(),
  changes:z.array(z.object({field:z.enum([...contractRegisterKeys, "location"]), before:z.string(), after:z.string()})),
}));

export function registerHistory(h: Pick<hop_dong,"lich_su_thong_tin">): ContractRegisterHistory[] {
  const rows = history.safeParse(h.lich_su_thong_tin);
  return rows.success ? rows.data.reverse().map(({actor,at,changes}) => ({actor,at,changes})) : [];
}

export function registerFields(h: hop_dong): ContractRegisterFields {
  const day = (date:Date|null) => date?.toISOString().slice(0,10) ?? "";
  return {
    title:h.ten, number:h.so_hop_dong ?? "", type:h.loai_hop_dong ?? "", partner:h.ten_doi_tac ?? "",
    taxCode:h.ma_so_thue_doi_tac ?? "", amount:h.gia_tri?.toFixed() ?? "", currency:h.tien_te ?? "",
    signedOn:day(h.ngay_ky), validFrom:day(h.ngay_hieu_luc), validTo:day(h.ngay_het_han),
  };
}

export function registerColumns(v: Omit<ContractRegisterFields,"signedOn"|"validFrom"|"validTo"> &
    Partial<Pick<ContractRegisterFields,"signedOn"|"validFrom"|"validTo">>) {
  const day = (date?:string) => date === undefined ? undefined : date ? new Date(date+"T00:00:00Z") : null;
  return {
    ten:v.title, so_hop_dong:v.number || null, loai_hop_dong:v.type || null, ten_doi_tac:v.partner || null,
    ma_so_thue_doi_tac:v.taxCode || null, gia_tri:v.amount ? new Prisma.Decimal(v.amount) : null, tien_te:v.currency || null,
    ngay_ky:day(v.signedOn), ngay_hieu_luc:day(v.validFrom), ngay_het_han:day(v.validTo),
  };
}

// Lưu tên vị trí tại thời điểm chọn. Di chuyển hoặc đổi tên tủ sau này không sửa sổ cũ.
export async function registerUpdate(tx:Prisma.TransactionClient, h:hop_dong, user:Actor,
  input:{fields?:ContractRegisterFields;location?:string;locationId?:number}) {
  let location = input.location ?? h.noi_luu_ban_giay ?? "";
  if (input.locationId !== undefined) {
    const selected = (await archiveLocations(tx,h.company_id)).find(place => place.id === input.locationId);
    if (!selected) throw new ContractReviewError("Vị trí đã chọn không còn khả dụng. Hãy chọn lại hoặc bỏ chọn nơi lưu.");
    location = selected.label;
  }
  const previous = {...registerFields(h),location:h.noi_luu_ban_giay ?? ""};
  const fields = input.fields ?? previous;
  const columns = registerColumns({...fields,title:fields.title || previous.title});
  const next = {...fields,title:columns.ten,amount:columns.gia_tri?.toFixed() ?? "",location};
  const changes = ([...contractRegisterKeys, "location"] as const)
    .filter(field => previous[field] !== next[field])
    .map(field => ({field,before:previous[field],after:next[field]}));
  if (!changes.length) return;
  const entry = {accountId:user.userId,employeeId:user.employeeId,actor:user.fullName || user.username,
    at:new Date().toISOString(),changes};
  return {
    keys:changes.map(c => c.field),
    data:{...columns,noi_luu_ban_giay:location || null,lich_su_thong_tin:[...history.parse(h.lich_su_thong_tin),entry]},
  };
}
