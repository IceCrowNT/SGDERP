"use client";

import { useId, useState, useTransition } from "react";
import { Copy, Ellipsis, Pencil } from "lucide-react";
import { toast } from "sonner";
import { copyDocument, folderDestinations, renameDocument } from "@/actions/documents";
import { createRequestId } from "@/lib/request-id";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { FolderChoices, type FolderList } from "./MoveDocument";

type Area = { key: string; label: string; tab: string; write: boolean };
type Operation = "rename" | "copy";

export function DocumentFileMenu({ id, title, original, version, area, folder, areas }: {
  id: number; title: string; original: string; version: string; area: Area; folder: number | null; areas: Area[];
}) {
  const writable = areas.filter(item => item.write);
  const [mode, setMode] = useState<Operation | null>(null);
  const [name, setName] = useState("");
  const [target, setTarget] = useState(area);
  const [folders, setFolders] = useState<FolderList | null>(null);
  const [error, setError] = useState("");
  const [requestId, setRequestId] = useState("");
  const [pending, start] = useTransition();
  const inputId = useId();
  const extension = original.slice(original.lastIndexOf("."));
  const label = mode === "rename" ? "Đổi tên" : "Tạo bản sao";

  function browse(nextArea: Area, parent: number | null) {
    setTarget(nextArea);
    setFolders(null);
    setError("");
    start(async () => {
      try {
        const result = await folderDestinations(nextArea.key, parent);
        if (result.success) setFolders(result);
        else setError(result.message);
      } catch { setError("Chưa tải được thư mục đích."); }
    });
  }

  function open(operation: Operation) {
    const stem = title.toLowerCase().endsWith(extension.toLowerCase()) ? title.slice(0, -extension.length) : title;
    setMode(operation);
    setName(operation === "copy" ? "Bản sao của " + stem : stem);
    setError("");
    if (operation === "copy") {
      setRequestId(createRequestId());
      browse(area.write ? area : writable[0], area.write ? folder : null);
    }
  }

  function submit() {
    start(async () => {
      try {
        const data = new FormData();
        data.set("base", name);
        data.set("requestId", requestId);
        data.set("area", target.key);
        if (folders?.current) data.set("folder", String(folders.current.id));
        const result = mode === "rename" ? await renameDocument(id, version, name) : await copyDocument(id, data);
        if (!result.success) { setError(result.message); return; }
        setMode(null);
        toast.success(result.message);
      } catch { setError("Chưa nhận được kết quả. Bạn có thể thử lại."); }
    });
  }

  return <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label={`Thao tác với ${title}`}><Ellipsis /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {area.write && <DropdownMenuItem onSelect={() => open("rename")}><Pencil />Đổi tên</DropdownMenuItem>}
        {writable.length > 0 && <DropdownMenuItem onSelect={() => open("copy")}><Copy />Tạo bản sao…</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
    <Dialog open={mode !== null} onOpenChange={value => { if (!value && !pending) setMode(null); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{label}</DialogTitle><DialogDescription>{title}</DialogDescription></DialogHeader>
        <div className="space-y-2">
          <Label htmlFor={inputId}>Tên tài liệu</Label>
          <div className="flex items-center gap-2"><Input id={inputId} value={name} onChange={e => setName(e.target.value)}
            maxLength={255 - extension.length} disabled={pending} onKeyDown={e => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing && name.trim() && (mode === "rename" || folders)) submit();
            }} /><span className="text-sm text-muted-foreground">{extension}</span></div>
        </div>
        {mode === "copy" && <>
          <SearchableSelect label="Khu vực lưu bản sao" value={target.key} disabled={pending}
            options={writable.map(item => ({ value: item.key, label: item.label }))}
            onValueChange={key => { const next = writable.find(item => item.key === key); if (next) browse(next, null); }} />
          {folders && <FolderChoices list={folders} rootLabel={target.label} pending={pending} browse={parent => browse(target, parent)} />}
          {target.key !== area.key && <p className="text-sm text-muted-foreground">{target.tab === "ca-nhan"
            ? "Chỉ bạn thấy bản sao trong khu vực Cá nhân."
            : `Người có quyền xem tài liệu ở ${target.label} sẽ thấy bản sao.`}</p>}
        </>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter><Button disabled={pending || !name.trim() || (mode === "copy" && !folders)} onClick={submit}>{label}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
