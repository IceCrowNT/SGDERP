"use client";
import { useState, useTransition } from "react";
import { ArrowUp, Folder, FolderInput } from "lucide-react";
import { toast } from "sonner";
import { folderDestinations, moveLibraryDocument } from "@/actions/documents";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

export type FolderList = Extract<Awaited<ReturnType<typeof folderDestinations>>, { success: true }>;

export function FolderChoices({ list, rootLabel, pending, browse }: {
  list: FolderList; rootLabel: string; pending: boolean; browse: (id: number | null) => void;
}) {
  return <><div className="flex items-center gap-2">{list.current && <Button variant="ghost" size="icon" disabled={pending}
        aria-label="Lên thư mục cha" onClick={() => browse(list.current?.parent_id ?? null)}><ArrowUp /></Button>}
        <strong>{list.current?.ten ?? rootLabel}</strong></div>
        <div className="max-h-60 overflow-y-auto">{list.choices.map(item => <Button key={item.id} variant="ghost"
          className="w-full justify-start" disabled={pending} onClick={() => browse(item.id)}><Folder />{item.ten}</Button>)}</div></>;
}

export function MoveDocument({ id, area, rootLabel, folder, title, version }: {
  id: number; area: string; rootLabel: string; folder: number | null; title: string; version: string;
}) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<FolderList | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  function browse(parent: number | null) {
    setError("");
    start(async () => {
      try {
        const result = await folderDestinations(area, parent);
        if (result.success) setList(result); else setError(result.message);
      } catch { setError("Chưa tải được các thư mục."); }
    });
  }
  return <Dialog open={open} onOpenChange={value => {
    if (pending) return;
    setOpen(value);
    if (value) { setList(null); browse(folder); }
  }}>
    <DialogTrigger asChild><Button size="icon" variant="ghost" aria-label={`Chuyển thư mục cho ${title}`}><FolderInput /></Button></DialogTrigger>
    <DialogContent><DialogHeader><DialogTitle>Chuyển thư mục</DialogTitle><DialogDescription>{title}</DialogDescription></DialogHeader>
      {list && <FolderChoices list={list} rootLabel={rootLabel} pending={pending} browse={browse} />}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <DialogFooter><Button tone="info" disabled={pending || !list || (list.current?.id ?? null) === folder} onClick={() => start(async () => {
        const data = new FormData(); data.set("area", area); if (list?.current) data.set("folder", String(list.current.id));
        try { const result = await moveLibraryDocument(id, version, data);
          if (!result.success) { setError(result.message); return; }
          setOpen(false); toast.success(result.message);
        } catch { setError("Chưa chuyển được tài liệu."); }
      })}>Chuyển vào đây</Button></DialogFooter></DialogContent></Dialog>;
}
