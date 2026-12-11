import { z } from "zod";
import type { nha_cung_cap } from "@prisma/client";

const bankPair = z.object({
  account: z.string().trim().max(100),
  bank: z.string().trim().max(255),
}).strict();

export const supplierInput = z.object({
  id: z.number().int().positive().optional(),
  version: z.string().datetime().optional(),
  name: z.string().trim().min(1, "Nhập tên nhà cung cấp.").max(255),
  address: z.string().trim().max(500),
  taxCode: z.string().trim().max(50),
  phone: z.string().trim().max(50),
  email: z.union([z.literal(""), z.string().trim().email("Email không hợp lệ.").max(255)]),
  active: z.boolean(),
  banks: z.array(bankPair).length(3),
}).strict().superRefine((v, ctx) => {
  if (Boolean(v.id) !== Boolean(v.version)) ctx.addIssue({code:"custom", message:"Hãy mở lại nhà cung cấp."});
  const seen = new Set<string>();
  v.banks.forEach(({account, bank}, i) => {
    if (Boolean(account) !== Boolean(bank)) ctx.addIssue({code:"custom", path:["banks",i], message:`Điền đủ số tài khoản và ngân hàng ở ô ${i + 1}.`});
    if (!account) return;
    const key = JSON.stringify([bank.toLocaleLowerCase("vi"), account]);
    if (seen.has(key)) ctx.addIssue({code:"custom", message:"Tài khoản và ngân hàng bị trùng."});
    seen.add(key);
  });
});
export type SupplierInput = z.infer<typeof supplierInput>;
export type SupplierAccount = z.infer<typeof bankPair>;
export type SupplierChoice = {id:number; name:string; taxCode:string; banks:SupplierAccount[]};

export function supplierBanks(row: Pick<nha_cung_cap, "so_tk_1" | "ngan_hang_1" | "so_tk_2" | "ngan_hang_2" | "so_tk_3" | "ngan_hang_3">) {
  return [
    {account: row.so_tk_1 ?? "", bank: row.ngan_hang_1 ?? ""},
    {account: row.so_tk_2 ?? "", bank: row.ngan_hang_2 ?? ""},
    {account: row.so_tk_3 ?? "", bank: row.ngan_hang_3 ?? ""},
  ];
}
