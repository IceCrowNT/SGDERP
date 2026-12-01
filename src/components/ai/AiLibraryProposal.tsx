"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Download, ExternalLink, FileText, Loader2 } from "lucide-react";
import { confirmAiLibraryProposal } from "@/actions/ai-library";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { AiLibraryProposal, AiLibraryResult } from "@/lib/ai-library";
import type { ChatMessage } from "@/lib/ai-chat";

type LibraryLink = NonNullable<ChatMessage["libraryLinks"]>[number];

export function AiLibraryLinks({ links, onChoose, disabled }: {
  links: LibraryLink[];
  onChoose?: (documentId: number, label: string) => void;
  disabled: boolean;
}) {
  const titleCounts = new Map<string, number>();
  for (const file of links) {
    const title = file.title.toLocaleLowerCase("vi");
    titleCounts.set(title, (titleCounts.get(title) ?? 0) + 1);
  }
  return <ul aria-label="Tài liệu trong thư viện" className="mt-2 max-h-52 divide-y overflow-y-auto rounded-lg border bg-background px-3">
    {links.map(file => {
      const duplicate = (titleCounts.get(file.title.toLocaleLowerCase("vi")) ?? 0) > 1;
      const location = duplicate ? file.location : undefined;
      const name = location ? `${file.title} (${location})` : file.title;
      return <li key={file.id} className="flex items-center gap-2 py-1">
        <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">
          {file.title}{location && <span className="block text-xs text-muted-foreground">{location}</span>}
        </span>
        <Button asChild variant="ghost" size="icon" className="size-10 text-muted-foreground">
          {file.download ? <a href={`/media/documents/${file.id}`} download aria-label={`Tải xuống ${name}`} title="Tải xuống">
            <Download aria-hidden="true" />
          </a> : <Link href={`/documents/${file.id}`} prefetch={false} target="_blank" rel="noopener noreferrer"
            aria-label={`Mở ${name} trong thẻ mới`} title="Mở trong thẻ mới">
            <ExternalLink aria-hidden="true" />
          </Link>}
        </Button>
        {onChoose && <Button type="button" variant="outline" size="sm" className="min-h-10"
          aria-label={`Chọn ${name}`} disabled={disabled} onClick={() => onChoose(file.id, name)}>Chọn</Button>}
      </li>;
    })}
  </ul>;
}

function displayPeriod(value: string) {
  return value.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1");
}

export function AiLibraryProposalPanel({ proposal, conversationId, requestId, result, archived, disabled, onBusy, onConfirmed }: {
  proposal: AiLibraryProposal;
  conversationId: number;
  requestId: string;
  result?: AiLibraryResult;
  archived: boolean;
  disabled: boolean;
  onBusy: (value: boolean) => void;
  onConfirmed: (value: AiLibraryResult) => void;
}) {
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function confirm() {
    if (inFlight.current || disabled || archived || result) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    onBusy(true);
    try {
      const reply = await confirmAiLibraryProposal({ conversationId, requestId });
      if (reply.success) onConfirmed({ id: reply.id, title: reply.title });
      else setError(reply.message);
    } catch {
      setError("Chưa nhận được kết quả. Bạn có thể xác nhận lại để kiểm tra bản sao.");
    } finally {
      inFlight.current = false;
      setPending(false);
      onBusy(false);
    }
  }

  return <section aria-label="Bản sao báo cáo tuần" className="min-w-0 space-y-4 p-4">
    <div>
      <h4 className="break-words text-base font-semibold">{proposal.filename}</h4>
      <p className="mt-1 break-words text-sm text-muted-foreground">{[proposal.areaLabel, proposal.folderId && proposal.folderLabel].filter(Boolean).join(" / ")}</p>
    </div>
    <dl className="grid gap-x-3 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
      <dt className="text-muted-foreground">Sao chép từ</dt>
      <dd className="min-w-0"><Link href={`/documents/${proposal.sourceId}?version=${proposal.sourceRevision}`} prefetch={false} target="_blank" rel="noopener noreferrer" className="break-words font-medium underline underline-offset-4">{proposal.sourceTitle}<span className="sr-only"> (mở trong thẻ mới)</span></Link></dd>
      <dt className="text-muted-foreground">Kỳ cũ</dt>
      <dd>{displayPeriod(proposal.sourceStart)} – {displayPeriod(proposal.sourceEnd)}</dd>
      <dt className="text-muted-foreground">Kỳ mới</dt>
      <dd>{displayPeriod(proposal.targetStart)} – {displayPeriod(proposal.targetEnd)}</dd>
    </dl>
    {proposal.changes.length > 0 && <Table className="table-fixed">
      <caption className="sr-only">Những ô thay đổi trong bản sao</caption>
      <TableHeader><TableRow>
        <TableHead scope="col">Ô Excel</TableHead><TableHead scope="col">Trước</TableHead><TableHead scope="col">Sau</TableHead>
      </TableRow></TableHeader>
      <TableBody>{proposal.changes.map(change => <TableRow key={`${change.sheet}!${change.cell}`}>
        <th scope="row" className="break-words p-2 text-left align-top font-medium">
          <span className="block text-xs font-normal text-muted-foreground">{change.sheet}</span>{change.cell}
        </th>
        <TableCell className="break-words whitespace-pre-wrap align-top text-muted-foreground">{displayPeriod(change.before)}</TableCell>
        <TableCell className="break-words whitespace-pre-wrap align-top">{displayPeriod(change.after)}</TableCell>
      </TableRow>)}</TableBody>
    </Table>}
    {result ? <div className="space-y-2 border-t pt-3">
      <p role="status" className="flex items-center gap-2 text-sm"><CheckCircle2 aria-hidden="true" className="size-4" />Đã tạo báo cáo tuần.</p>
      <Button asChild variant="outline" className="min-h-10"><Link href={`/documents/${result.id}`}>Mở báo cáo mới</Link></Button>
    </div> : archived ? <p className="text-sm text-muted-foreground">Khôi phục cuộc chat để tạo bản sao.</p> : <div className="space-y-2 border-t pt-3">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button tone="positive" type="button" className="min-h-10" onClick={confirm} disabled={disabled || pending}>
        {pending && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}{pending ? "Đang tạo…" : "Tạo bản sao"}
      </Button>
    </div>}
  </section>;
}
