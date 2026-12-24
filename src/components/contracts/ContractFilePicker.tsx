"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, FileText, FileUp, Loader2, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { importContractFile, listContractTemplates } from "@/actions/contract-files";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { createRequestId } from "@/lib/request-id";
import { DOCUMENT_LIMITS } from "@/lib/shared/document-limits";
import { cn } from "@/lib/utils";
import { ContractWordOverwriteDialog } from "./ContractWordOverwriteDialog";

type Template = { id: number; name: string; revision: number; location: string };
export type ContractFileChoice = File | Template;
type Props = {
  contractId: number;
  revision: number;
  replacing: boolean;
  negotiatedVersion?: number;
  confirmOverwrite?: boolean;
  menuInput?: RefObject<HTMLInputElement | null>;
  onWorking?: (working:boolean) => void;
  disabled?: boolean;
  onImported: (fileId: number, fromUpload: boolean) => void;
} | {
  onPick: (source: ContractFileChoice) => void;
  replacing: boolean;
  disabled: boolean;
};

export function contractSourceForm(source: ContractFileChoice, overwrite = false) {
  const form = new FormData();
  if ("location" in source) {
    form.set("templateId", String(source.id));
    form.set("templateRevision", String(source.revision));
  } else {
    form.set("file", source);
    if (overwrite) form.set("overwrite", "true");
  }
  return form;
}

export function contractUploadIssue(source: ContractFileChoice) {
  return !("location" in source) && (!/\.(docx|pdf)$/i.test(source.name) || !source.size || source.size > DOCUMENT_LIMITS.files.maxBytes)
    ? "Chọn tệp Word (.docx) hoặc PDF có nội dung, tối đa 10 MB." : "";
}

export function ContractFilePicker(props: Props) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [library, setLibrary] = useState(false);
  const [choice, setChoice] = useState<ContractFileChoice>();
  const [overwrite, setOverwrite] = useState<{file:File; revision:number}>();
  const [error, setError] = useState("");
  const picking = "onPick" in props;
  const disabled = props.disabled || busy;
  const negotiated = picking ? undefined : props.negotiatedVersion;
  const menuInput = picking ? undefined : props.menuInput;
  const { replacing } = props;
  const supplement = replacing && !picking && !negotiated;
  const buttonClass = cn("min-h-10", picking && "max-sm:grow max-sm:gap-1 max-sm:has-[>svg]:px-2");

  async function save(source: ContractFileChoice, confirmed = false) {
    if (pending.current || picking || disabled || (replacing && "location" in source)) return;
    pending.current = true;
    setBusy(true);
    props.onWorking?.(true);
    setError("");
    try {
      const form = contractSourceForm(source, confirmed);
      if (negotiated) form.set("purpose", "negotiated");
      form.set("contractId", String(props.contractId));
      form.set("revision", String(props.revision));
      form.set("requestId", createRequestId());
      const result = await importContractFile(form);
      if (!result.success) {
        setError(result.error);
        return;
      }
      props.onImported(result.fileId, !("location" in source));
      setLibrary(false);
      setChoice(undefined);
      router.refresh();
      toast.success(negotiated
        ? result.sameAsBaseline ? "Tệp trùng với bản đi thương thảo. Đã giữ nguyên bản chốt." : "Đã tải bản sau thương thảo."
        : replacing ? "Đã tải bản bổ sung. Hãy kiểm tra và trình lại từ đầu." : "Đã thêm văn bản vào hồ sơ.");
    } catch {
      setError("Chưa xác nhận được kết quả. Kiểm tra kết nối và mở lại hồ sơ trước khi thử lại.");
    } finally {
      setBusy(false);
      props.onWorking?.(false);
      pending.current = false;
    }
  }

  function select(source: ContractFileChoice) {
    if (pending.current || disabled) return;
    if (picking) {
      setLibrary(false);
      props.onPick(source);
      return;
    }
    const issue = contractUploadIssue(source);
    setError(issue);
    if (issue) return;
    if (negotiated && props.confirmOverwrite && !("location" in source)) {
      setOverwrite({file:source, revision:props.revision});
    } else if (replacing) setChoice(source);
    else void save(source);
  }

  const modal = library || !!choice;
  return <>
    <Input type="file" className="hidden" ref={menuInput ?? input} tabIndex={-1} aria-label="Chọn tệp hợp đồng" disabled={disabled}
      accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) select(file);
      }} />
    {!menuInput && <Button type="button" className={buttonClass} variant={picking || replacing ? "outline" : "default"}
      tone={picking ? "info" : undefined} disabled={disabled} onClick={() => input.current?.click()}>
      {busy ? <Loader2 className="animate-spin" aria-hidden /> : <FileUp aria-hidden />}
      {busy ? "Đang lưu tệp…" : picking ? (replacing ? "Đổi tệp" : "Chọn tệp") : supplement ? "Tải bản bổ sung" : "Tải tệp lên"}
    </Button>}
    {!negotiated && !supplement && <Button type="button" className={buttonClass} variant="outline" disabled={disabled}
      onClick={() => { setLibrary(true); setError(""); }}>
      <BookOpen aria-hidden /><span><span className={picking && replacing ? "max-sm:sr-only" : undefined}>Chọn từ </span>Tài liệu</span>
    </Button>}
    {menuInput && busy && <p role="status" className="flex items-center gap-2 p-3 text-sm text-transfer-ink">
      <Loader2 aria-hidden className="size-4 animate-spin" />Đang tải bản sau thương thảo…
    </p>}
    {error && !modal && <p role="alert" className={cn("w-full text-sm text-negative-ink", menuInput && "p-3")}>{error}</p>}
    {!picking && !!negotiated && <ContractWordOverwriteDialog
      file={overwrite?.revision === props.revision ? overwrite.file : undefined}
      description="Tệp mới sẽ thay bản sau thương thảo đang làm. ERP sẽ xóa các ghi chú và chỉnh sửa bạn đã lưu trong lượt này, nếu có."
      onCancel={() => setOverwrite(undefined)}
      onConfirm={file => { setOverwrite(undefined); void save(file, true); }} />}
    <Dialog open={modal} onOpenChange={open => {
      if (!open && !pending.current) { setLibrary(false); setChoice(undefined); setError(""); }
    }}>
      <DialogContent className="max-h-[85dvh] w-[95vw] max-w-[95vw] overflow-y-auto p-4 sm:max-w-xl sm:p-6" showCloseButton={false}>
        <DialogHeader className="min-w-0 text-left">
          <DialogTitle>{negotiated ? "Tải bản sau thương thảo?" : choice ? "Tải bản bổ sung?" : "Chọn mẫu từ Tài liệu"}</DialogTitle>
          <DialogDescription className="[overflow-wrap:anywhere]">
            {choice && negotiated
              ? <>Nếu <strong className="text-foreground">{choice.name}</strong> khác bản đã đem đi thương thảo, bạn cần gửi thẩm định lại.</>
              : choice
              ? <>Tệp <strong className="text-foreground">{choice.name}</strong> sẽ được dùng khi trình lại từ đầu.</>
              : "Chọn mẫu để lập hợp đồng."}
          </DialogDescription>
        </DialogHeader>
        {library && !choice && <Library contractId={picking ? null : props.contractId} disabled={disabled} select={select} />}
        {error && <p role="alert" className="text-sm text-negative-ink">{error}</p>}
        <DialogFooter className="flex-row flex-wrap justify-end">
          <Button className="min-h-10" disabled={busy} variant="outline" onClick={() => {
            if (!choice) setLibrary(false);
            setChoice(undefined);
            setError("");
          }}>{choice && library ? "Quay lại" : "Hủy"}</Button>
          {choice && <Button tone="info" className="min-h-10" disabled={disabled} onClick={() => void save(choice)}>
            {busy && <Loader2 className="animate-spin" aria-hidden />}Xác nhận tải lên
          </Button>}
          {!choice && busy && <span role="status" className="self-center text-sm">Đang sao chép…</span>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}

function Library({contractId, select, disabled}: {contractId: number | null; select: (item: Template) => void; disabled: boolean}) {
  const [term, setTerm] = useState("");
  const [retry, setRetry] = useState(0);
  const [items, setItems] = useState<Template[]>();
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const result = await listContractTemplates(contractId, term.trim());
        if (!active) return;
        if (result.success) setItems(result.templates);
        else setError(result.error);
      } catch {
        if (active) setError("Không tải được danh sách tài liệu.");
      }
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [term, retry, contractId]);

  return <div className="min-w-0 space-y-3">
    <div className="relative">
      <Search className="absolute top-3 left-3 size-4 text-muted-foreground" aria-hidden />
      <Input value={term} disabled={disabled} onChange={event => {
        setItems(undefined); setError(""); setTerm(event.target.value);
      }} className="h-10 pl-9" aria-label="Tìm tài liệu" maxLength={100} placeholder="Tìm theo tên tệp Word hoặc PDF" />
    </div>
    <div className="max-h-[45dvh] overflow-auto rounded-lg border text-sm">
      {error ? <p role="alert" className="p-3 text-negative-ink">{error}
        <Button type="button" variant="link" tone="info" onClick={() => { setError(""); setRetry(r => r+1); }}><RefreshCw aria-hidden />Thử lại</Button>
      </p> : !items ? <p role="status" className="flex items-center gap-2 p-4"><Loader2 aria-hidden className="size-4 animate-spin" />Đang tìm tài liệu…</p>
        : !items.length ? <p className="p-4 text-muted-foreground">Không tìm thấy tệp Word hoặc PDF phù hợp trong các thư mục bạn có thể xem.</p>
        : <ul className="divide-y">{items.map(item =>
          <li key={item.id}><Button variant="ghost" className="h-auto min-h-12 w-full justify-start rounded-none text-left whitespace-normal"
            disabled={disabled} onClick={() => select(item)}>
            <FileText className="text-transfer-ink" aria-hidden />
            <span className="min-w-0 [overflow-wrap:anywhere]">{item.name}
              <span className="mt-0.5 block text-sm font-normal text-muted-foreground">{item.location}</span>
            </span>
          </Button></li>)}</ul>}
    </div>
  </div>;
}
