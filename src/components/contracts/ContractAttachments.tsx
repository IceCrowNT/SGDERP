"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { ChevronDown, Download, Ellipsis, FileImage, FileSpreadsheet, FileText, FileUp, Paperclip, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { removeContractAttachment, uploadContractAttachment } from "@/actions/contract-attachments";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { ContractAttachment, ContractDetailData } from "@/lib/contract";
import { createRequestId } from "@/lib/request-id";
import { DOCUMENT_LIMITS } from "@/lib/shared/document-limits";
import { cn } from "@/lib/utils";
import { contractSourceForm } from "./ContractFilePicker";
import { ContractPdfWarning, readContractPdfWarning } from "./ContractPreviewSync";
import { formatContractDate } from "./contract-view";

type Props = {
  data: ContractDetailData;
  busy: boolean;
  setWorking: (working: boolean) => void;
  onSaved: () => void;
};

const accepted = [".pdf", ".docx", ".xlsx", ".jpg", ".jpeg", ".png"];

export function useContractAttachments({data, busy, setWorking, onSaved}: Props) {
  const {id, attachmentTurnId:turnId, attachments = []} = data;
  const input = useRef<HTMLInputElement>(null);
  const previous = useRef<number | undefined>(undefined);
  const saving = useRef(false);

  function choose(previousId?:number) {
    if (!input.current || busy || turnId === undefined) return;
    previous.current = previousId;
    input.current.multiple = previousId === undefined;
    input.current.click();
  }

  async function save(action:File[] | number) {
    if (turnId === undefined || busy || saving.current) return;
    saving.current = true;
    setWorking(true);
    const notice = toast.loading(typeof action === "number" ? "Đang gỡ tệp…" : "Đang tải tài liệu lên…");
    let saved = 0;
    try {
      if (typeof action === "number") {
        const result = await removeContractAttachment({id, turnId, fileId:action, requestId:createRequestId()});
        if (!result.success) return toast.error(result.error);
        saved++;
        toast.success("Đã gỡ tệp.");
      } else {
        const previousId = previous.current;
        for (const [index, file] of action.entries()) {
          if (!file.size || file.size > DOCUMENT_LIMITS.files.maxBytes || !accepted.some(ext => file.name.toLowerCase().endsWith(ext))) {
            toast.error(`${file.name} · Chọn PDF, DOCX, XLSX hoặc ảnh JPG, PNG có nội dung, tối đa 10 MB.`);
            continue;
          }
          if (action.length > 1) toast.loading(`Đang tải tài liệu ${index+1}/${action.length}…`, {id:notice});
          const result = await uploadContractAttachment({id, turnId, previousId, requestId:createRequestId()}, contractSourceForm(file));
          if (!result.success) toast.error(`${file.name} · ${result.error}`);
          else saved++;
        }
        if (saved) toast.success(previousId !== undefined ? "Đã thêm bản mới." : `Đã thêm ${saved} tệp vào hồ sơ.`);
      }
    } catch {
      toast.error("Chưa nhận được kết quả. Kiểm tra kết nối và mở lại hồ sơ trước khi thử lại.");
    } finally {
      toast.dismiss(notice);
      if (saved) onSaved();
      saving.current = false;
      setWorking(false);
    }
  }

  const actions = turnId !== undefined ? {busy, choose, remove:(fileId:number) => save(fileId)} : undefined;
  // Bộ chọn nằm ngoài popover và các tab để đóng menu khi mở hộp chọn mà vẫn nhận được tệp.
  return {
    picker: turnId !== undefined && <Input key={turnId} type="file" className="hidden" ref={input} accept={accepted.join(",")} aria-label="Chọn tài liệu kèm theo"
      onChange={event => {
        const files = Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value = "";
        if (files.length) save(files);
      }} />,
    uploadAction: turnId !== undefined && <div className="mt-1 border-t pt-1">
      <p className="px-3 py-1 text-xs font-semibold text-muted-foreground">Tài liệu kèm theo</p>
      <PopoverPrimitive.Close asChild>
        <Button variant="ghost" tone="info" className="min-h-10 w-full justify-start" disabled={busy} onClick={() => choose()}>
          <Paperclip aria-hidden />Thêm tệp
        </Button>
      </PopoverPrimitive.Close>
    </div>,
    section: (turnId !== undefined || attachments.length > 0) && <AttachmentList id={id} files={attachments} actions={actions} />,
  };
}

type Actions = {busy:boolean; choose:(previousId?:number) => void; remove:(fileId:number) => void};

export function AttachmentList({id, files, actions}:{id:number; files:ContractAttachment[]; actions?:Actions}) {
  const groups = new Map<string,ContractAttachment[]>();
  for (const file of files) {
    const group = groups.get(file.groupId);
    if (group) group.push(file);
    else groups.set(file.groupId, [file]);
  }

  return <section aria-label="Tài liệu kèm theo" className="mt-5 border-t pt-3 @max-[55rem]:pb-12">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 font-semibold">
        <Paperclip className="size-4 text-transfer-ink" aria-hidden />Tài liệu kèm theo
      </h2>
      {actions && <Button variant="outline" tone="info" className="min-h-10 gap-1 has-[>svg]:px-2"
        disabled={actions.busy} onClick={() => actions.choose()}><Plus aria-hidden />Thêm tệp</Button>}
    </div>
    {groups.size ? <ul className="mt-1 divide-y">
      {Array.from(groups, ([key, [latest, ...history]]) => <li key={key} className="py-2">
        <AttachmentRow key={latest.id} id={id} file={latest} actions={actions} />
        {!!history.length && <details className="group/history ml-2">
          <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1 rounded-sm text-sm text-transfer-ink hover:underline [&::-webkit-details-marker]:hidden">
            <ChevronDown aria-hidden className="size-4 group-open/history:rotate-180" />{history.length} bản trước
          </summary>
          <ol className="space-y-2 border-l pl-2">
            {history.map(file => <li key={file.id}><AttachmentRow id={id} file={file} actions={actions} older /></li>)}
          </ol>
        </details>}
      </li>)}
    </ul> : <p className="mt-2 text-xs text-muted-foreground">PDF, Word, Excel, JPG, PNG · Tối đa 10 MB mỗi tệp</p>}
  </section>;
}

function AttachmentRow({id, file, actions, older}:{id:number; file:ContractAttachment; actions?:Actions; older?:boolean}) {
  const url = `/api/contracts/${id}/files/${file.id}`;
  const Icon = file.preview === "image" ? FileImage : /\.xlsx$/i.test(file.name) ? FileSpreadsheet : FileText;
  const metadata = `${file.author} · ${formatContractDate(file.createdAt, true)}`;
  const historyLabel = file.legalHistory === "previous" ? "Lượt trước" : file.legalHistory === "replaced" ? "Bản trước" : null;
  const legalLabel = file.legalSource && ["Bản Word " + (file.legalRole ?? "Pháp chế"), file.legalTracked && "Có Track Changes", historyLabel]
    .filter(Boolean).join(" · ");
  const showPreview = !file.legalSource && file.preview;
  return <div>
    <div className="flex items-center">
      <Dialog>
        <DialogTrigger asChild>
          <Button variant="ghost" tone="info" className="h-auto min-h-10 min-w-0 flex-1 justify-start text-left whitespace-normal has-[>svg]:px-1"
            title={file.name} aria-label={`Xem ${file.name}`}>
            <Icon aria-hidden /><span className="line-clamp-2 [overflow-wrap:anywhere]">{file.name}</span>
          </Button>
        </DialogTrigger>
        <DialogContent showCloseButton={false} className={cn("max-w-[calc(100%-1rem)] gap-0 overflow-hidden p-0",
          showPreview && "h-[90dvh] grid-rows-[auto_minmax(0,1fr)] sm:max-w-5xl")}>
          <div className="flex min-w-0 items-center gap-1 border-b p-2 sm:gap-3 sm:p-3">
            <div className="min-w-0 flex-1 pl-1">
              <DialogTitle className="truncate text-base" title={file.name}>{file.name}</DialogTitle>
              <DialogDescription className="mt-1 text-xs [overflow-wrap:anywhere]">{metadata}</DialogDescription>
            </div>
            <Button asChild tone="info" variant="outline" className="min-h-10">
              <a href={url} download={file.name} aria-label="Tải xuống" title="Tải xuống">
                <Download aria-hidden /><span className="hidden sm:inline">Tải xuống</span>
              </a>
            </Button>
            <DialogClose asChild>
              <Button variant="ghost" size="icon-lg" title="Đóng" aria-label="Đóng"><X aria-hidden /></Button>
            </DialogClose>
          </div>
          {legalLabel ? <p className="p-5 text-sm">
            <strong className="mb-1 block">{legalLabel}</strong>
            {file.legalTracked ? "Tải tệp gốc xuống và mở trong Word để xem dấu chỉnh sửa." : "Tải xuống để xem bản Word đã nộp."}
          </p> : <Preview file={file} url={url} />}
        </DialogContent>
      </Dialog>
      <Button asChild variant="ghost" size="icon-lg">
        <a href={url} download={file.name} aria-label={`Tải xuống ${file.name}`} title="Tải xuống"><Download aria-hidden /></a>
      </Button>
      {!file.legalSource && actions && (!older || file.canRemove) && <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-lg" title="Tùy chọn" aria-label={`Tùy chọn ${file.name}`} disabled={actions.busy}>
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {!older && <DropdownMenuItem className="min-h-10" disabled={actions.busy} onSelect={() => actions.choose(file.id)}>
            <FileUp aria-hidden />Tải bản mới lên
          </DropdownMenuItem>}
          {file.canRemove && <DropdownMenuItem variant="destructive" className="min-h-10" disabled={actions.busy} onSelect={() => actions.remove(file.id)}>
            <Trash2 aria-hidden />Gỡ tệp
          </DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>}
    </div>
    {legalLabel && <p className="mb-1 pl-7 text-xs font-medium text-transfer-ink">{legalLabel}</p>}
    <p className="pl-7 text-xs text-muted-foreground [overflow-wrap:anywhere]">{metadata}</p>
    {historyLabel && !!file.legalNotes?.length && <details className="group/notes ml-7">
      <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1 rounded text-xs font-medium text-transfer-ink hover:underline focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <ChevronDown aria-hidden className="size-3.5 group-open/notes:rotate-180" />{file.legalNotes.filter(note => !note.deleted).length} ý kiến
      </summary>
      <ol className="space-y-3 border-l-2 pl-2 text-sm [overflow-wrap:anywhere]">
        {file.legalNotes.map(note => <li key={note.id} className="space-y-1">
          <p className="text-xs text-muted-foreground">
            {note.author} · {note.anchor ? "Trang " + note.anchor.page : note.parentId ? "Phản hồi" : "Ý kiến chung"}
          </p>
          {note.anchor?.quote && <blockquote className="whitespace-pre-wrap text-muted-foreground">“{note.anchor.quote}”</blockquote>}
          {note.suggestion && <p className="whitespace-pre-wrap"><strong>Sửa thành </strong>{note.suggestion.replacement}</p>}
          {note.body && <p className="whitespace-pre-wrap">{note.body}</p>}
        </li>)}
      </ol>
    </details>}
  </div>;
}

function Preview({file, url}:{file:ContractAttachment; url:string}) {
  const [loaded, setLoaded] = useState<{src:string; warning:string}>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!file.preview) return;
    const controller = new AbortController();
    let objectUrl:string | undefined;
    async function load() {
      try {
        if (file.preview === "pdf" && navigator.pdfViewerEnabled === false) throw new Error();
        const response = await fetch(url + "?preview=1", {cache:"no-store", signal:controller.signal});
        const type = response.headers.get("content-type")?.split(";")[0];
        if (!response.ok || (file.preview === "pdf" ? type !== "application/pdf" : type !== "image/jpeg" && type !== "image/png")) throw new Error();
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        if (!blob.size) throw new Error();
        objectUrl = URL.createObjectURL(blob);
        setLoaded({src:objectUrl, warning:readContractPdfWarning(response.headers)});
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    load();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file.preview, url]);

  if (!file.preview || failed) return <p role="status" className="self-center p-6 text-center text-sm">Chưa có bản xem trước. Bạn có thể tải tệp xuống để xem.</p>;
  if (!loaded) return <Skeleton className="m-3" role="status" aria-label="Đang mở tài liệu" />;
  return file.preview === "image"
    ? <div className="relative min-h-0 bg-muted"><Image unoptimized src={loaded.src} alt={file.name} fill className="object-contain" onError={() => setFailed(true)} /></div>
    : <div className="flex min-h-0 min-w-0 flex-col">
      <ContractPdfWarning message={loaded.warning} />
      <iframe title={file.name} className="min-h-0 w-full min-w-0 flex-1" src={loaded.src} />
    </div>;
}
