"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Plus, Truck } from "lucide-react";
import { toast } from "sonner";
import { saveSupplier, type getSupplierCatalog } from "@/actions/accounting-supplier";
import { type SupplierInput } from "@/lib/accounting-supplier";
import { matchesSearchText } from "@/lib/search-text";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const blank = (): SupplierInput => ({name:"", taxCode:"", address:"", phone:"", email:"", active:true,
  banks:Array.from({length:3}, () => ({account:"", bank:""}))});
const fields = [
  ["name","Tên nhà cung cấp"], ["taxCode","Mã số thuế"], ["address","Địa chỉ"],
  ["phone","Điện thoại"], ["email","Email"],
] as const;

export function SupplierCatalog({rows, canManage}: NonNullable<Awaited<ReturnType<typeof getSupplierCatalog>>>) {
  const router = useRouter();
  const [query,setQuery] = useState("");
  const [draft,setDraft] = useState<SupplierInput | null>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  function open(value: SupplierInput) {setError(""); setDraft(value);}
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!draft || busy) return;
    setBusy(true);
    try {
      const result = await saveSupplier(draft);
      if (result.error) {setError(result.error); return;}
      setDraft(null); router.refresh(); toast.success("Đã lưu nhà cung cấp.");
    } catch {setError("Chưa lưu được nhà cung cấp. Hãy thử lại.");}
    finally {setBusy(false);}
  }
  const visible = rows.filter(r => matchesSearchText([r.name,r.taxCode,r.phone,r.email,r.address].join(" "),query));
  return <section className="space-y-4">
    <Link href="/demo/ke-toan" className="text-sm text-muted-foreground hover:underline">Tài chính</Link>
    <header className="flex items-center justify-between gap-3"><h1 className="flex items-center gap-2 text-2xl font-semibold"><Truck className="size-6 text-primary"/>Nhà cung cấp</h1>
      {canManage && <Button onClick={()=>open(blank())}><Plus/>Thêm nhà cung cấp</Button>}</header>
    <Input aria-label="Tìm nhà cung cấp" placeholder="Tìm theo tên, mã số thuế hoặc liên hệ…" value={query} onChange={e=>setQuery(e.target.value)}/>
    <div className="overflow-x-auto rounded-lg border"><table className="w-full text-left text-sm">
      <thead className="bg-muted/50"><tr>{["Nhà cung cấp","Mã số thuế","Địa chỉ","Liên hệ","Tài khoản ngân hàng"].map(s=><th key={s} className="px-3 py-2 font-medium">{s}</th>)}</tr></thead>
      <tbody className="divide-y">{visible.map(r=><tr key={r.id} className="align-top">
        <td className="px-3 py-2">{canManage ? <button className="text-left font-medium text-primary hover:underline" onClick={()=>open(r)}>{r.name}</button> : r.name}
          {!r.active && <small className="block text-muted-foreground">Ngừng sử dụng</small>}</td>
        <td className="px-3 py-2">{r.taxCode || "—"}</td><td className="px-3 py-2">{r.address || "—"}</td>
        <td className="px-3 py-2">{[r.phone,r.email].filter(Boolean).join(" · ") || "—"}</td>
        <td className="px-3 py-2">{r.banks.some(b=>b.account) ? r.banks.filter(b=>b.account).map(b=><div key={JSON.stringify(b)}>{b.account} · {b.bank}</div>) : "—"}</td>
      </tr>)}</tbody></table>{!visible.length && <p className="p-4 text-sm text-muted-foreground">{query ? "Không tìm thấy nhà cung cấp." : "Chưa có nhà cung cấp."}</p>}</div>
    <Dialog open={!!draft} onOpenChange={v=>{if(!v && !busy)setDraft(null);}}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl" aria-describedby={undefined}>
      <DialogHeader><DialogTitle>{draft?.id ? "Sửa nhà cung cấp" : "Thêm nhà cung cấp"}</DialogTitle></DialogHeader>
      {draft && <form onSubmit={save}><fieldset disabled={busy} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">{fields.map(([key,label])=><label key={key} className={key==="address" ? "space-y-1 text-sm sm:col-span-2" : "space-y-1 text-sm"}>
          {label}{key==="name" && " *"}<Input required={key==="name"} type={key==="email" ? "email" : "text"} value={draft[key]} onChange={e=>setDraft({...draft,[key]:e.target.value})}/></label>)}</div>
        <div className="space-y-2">{draft.banks.map((b,i)=><div className="grid grid-cols-2 gap-2" key={i}>{(["account","bank"] as const).map(k=><label key={k} className="space-y-1 text-sm">
          {k==="account" ? "Số tài khoản" : "Ngân hàng"} {i+1}<Input value={b[k]} onChange={e=>setDraft({...draft,banks:draft.banks.map((pair,n)=>n===i ? {...pair,[k]:e.target.value} : pair)})}/></label>)}</div>)}</div>
        {draft.id && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.active} onChange={e=>setDraft({...draft,active:e.target.checked})}/>Đang sử dụng</label>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end"><Button tone="info" type="submit">{busy ? "Đang lưu…" : "Lưu"}</Button></div>
      </fieldset></form>}
    </DialogContent></Dialog>
  </section>;
}
