"use client";

import { createRequestId } from "@/lib/request-id";
import { useState, useTransition } from "react";
import { FolderPlus, RotateCcw, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { createDocumentFolder, removeDocument, restoreDocument, uploadDocument } from "@/actions/documents";

type Location = { area: string; folder: number | null };

export function NewFolder({ area, folder }: Location) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return <Dialog open={open} onOpenChange={value => { if (!pending) { setOpen(value); setError(""); } }}>
    <DialogTrigger asChild><Button variant="outline"><FolderPlus />Tạo thư mục</Button></DialogTrigger>
    <DialogContent><DialogHeader><DialogTitle>Tạo thư mục</DialogTitle>
      <DialogDescription>Thư mục mới dùng cùng quyền truy cập với thư mục đang mở.</DialogDescription></DialogHeader>
      <form className="space-y-4" onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        data.set("area", area);
        if (folder) data.set("folder", String(folder));
        start(async () => {
          try {
            const result = await createDocumentFolder(data);
            if (!result.success) { setError(result.message); return; }
            setOpen(false); toast.success(result.message);
          } catch { setError("Chưa tạo được thư mục. Hãy thử lại."); }
        });
      }}><Label htmlFor="folder-name">Tên thư mục</Label>
      <Input id="folder-name" name="name" maxLength={160} required autoFocus disabled={pending} />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <DialogFooter><Button disabled={pending}>Tạo thư mục</Button></DialogFooter></form>
    </DialogContent></Dialog>;
}

export function UploadDocument({ area, folder }: Location) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [requestId, setRequestId] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return <Dialog open={open} onOpenChange={value => {
    if (pending) return;
    setOpen(value);
    if (value) { setTitle(""); setRequestId(createRequestId()); setError(""); }
  }}>
    <DialogTrigger asChild><Button><Upload />Đăng tài liệu</Button></DialogTrigger>
    <DialogContent><DialogHeader><DialogTitle>Đăng tài liệu</DialogTitle>
      <DialogDescription>PDF, Word (.docx), Excel (.xlsx), PNG hoặc JPEG. Tối đa 10 MB.</DialogDescription></DialogHeader>
      <form className="space-y-4" onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        data.set("requestId", requestId);
        data.set("area", area);
        if (folder) data.set("folder", String(folder));
        setError("");
        start(async () => {
          try {
            const result = await uploadDocument(data);
            if (!result.success) { setError(result.message); return; }
            setOpen(false); toast.success(result.message);
          } catch { setError("Chưa nhận được phản hồi. Bạn có thể thử đăng lại."); }
        });
      }}>
        <div className="space-y-2"><Label htmlFor="document-file">Tệp biểu mẫu hoặc tài liệu</Label>
          <Input id="document-file" name="file" type="file" accept=".pdf,.docx,.xlsx,.png,.jpg,.jpeg" required disabled={pending}
            onChange={event => {
              const file = event.target.files?.[0];
              event.target.setCustomValidity(file && file.size > 10485760 ? "Tệp vượt quá 10 MB." : "");
              setTitle(file?.name ?? ""); setRequestId(createRequestId()); setError("");
            }} /></div>
        <div className="space-y-2"><Label htmlFor="document-title">Tên tài liệu</Label>
          <Input id="document-title" name="title" required maxLength={255} disabled={pending} value={title} onChange={event => {
            setTitle(event.target.value); setRequestId(createRequestId());
          }} /></div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter><Button type="submit" disabled={pending || !title.trim()}>{pending ? "Đang đăng…" : "Đăng tài liệu"}</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

export function RemoveDocument({ id, title, version }: { id: number; title: string; version: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return <Dialog open={open} onOpenChange={value => { if (!pending) { setOpen(value); setError(""); } }}>
    <DialogTrigger asChild><Button variant="ghost" tone="danger" size="icon" aria-label={`Gỡ ${title}`}><Trash2 /></Button></DialogTrigger>
    <DialogContent><DialogHeader><DialogTitle>Gỡ tài liệu khỏi thư viện?</DialogTitle>
      <DialogDescription>Bạn có thể tìm lại “{title}” trong mục Đã gỡ của khu vực này.</DialogDescription></DialogHeader>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <DialogFooter><Button variant="outline" disabled={pending} onClick={() => setOpen(false)}>Hủy</Button>
        <Button variant="destructive" disabled={pending} onClick={() => start(async () => {
          try {
            const result = await removeDocument(id, version);
            if (!result.success) { setError(result.message); return; }
            setOpen(false); toast.success(result.message);
          } catch { setError("Chưa gỡ được tài liệu. Hãy thử lại."); }
        })}>{pending ? "Đang gỡ…" : "Gỡ tài liệu"}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}

export function RestoreDocument({ id, title, version }: { id: number; title: string; version: string }) {
  const [pending, start] = useTransition();
  return <Button size="sm" variant="outline" aria-label={`Khôi phục ${title}`} disabled={pending}
    onClick={() => start(async () => {
      try {
        const result = await restoreDocument(id, version);
        if (result.success) toast.success(result.message);
        else toast.error(result.message);
      } catch { toast.error("Chưa khôi phục được tài liệu. Hãy thử lại."); }
    })}><RotateCcw />{pending ? "Đang khôi phục…" : "Khôi phục"}</Button>;
}
