"use client";

import { useEffect, useState } from "react";
import { ExternalLink, History } from "lucide-react";
import { getDocumentHistory } from "@/actions/document-office";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

const dateFormat = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh",
});

function HistoryList({ id, trash = false }: { id: number; trash?: boolean }) {
  const [entries, setEntries] = useState<Awaited<ReturnType<typeof getDocumentHistory>>>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    getDocumentHistory(id, trash).then(rows => { if (active) setEntries(rows); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [id, trash]);

  if (failed) return <p role="alert">Chưa tải được lịch sử. Hãy đóng và mở lại.</p>;
  if (!entries) return <p role="status">Đang tải lịch sử…</p>;
  return <ol className="max-h-[60dvh] divide-y overflow-y-auto">
    {entries.map(entry => <li key={entry.id}>
      <a href={`/documents/${id}?version=${entry.id}${trash ? "&trash=1" : ""}`} target="_blank" rel="noopener noreferrer"
        className="flex items-center justify-between gap-3 rounded px-2 py-3 hover:bg-muted focus-visible:outline-primary">
        <span className="min-w-0">
          <span className="block font-medium">{entry.label}</span>
          <span className="block break-words text-sm text-muted-foreground">
            <time dateTime={entry.date.toISOString()}>{dateFormat.format(entry.date)}</time> · {entry.account}
          </span>
        </span>
        <ExternalLink aria-hidden className="size-4 shrink-0" />
      </a>
    </li>)}
  </ol>;
}

export function DocumentHistory({ id, trash = false }: { id: number; trash?: boolean }) {
  return <Dialog>
    <DialogTrigger asChild><Button size="sm" variant="ghost"><History />Lịch sử</Button></DialogTrigger>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Lịch sử phiên bản</DialogTitle>
        <DialogDescription>Chọn một bản để xem trong thẻ mới ở chế độ chỉ đọc.</DialogDescription>
      </DialogHeader>
      <HistoryList id={id} trash={trash} />
    </DialogContent>
  </Dialog>;
}
