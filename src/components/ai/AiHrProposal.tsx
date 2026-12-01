"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2 } from "lucide-react";
import { getAiHrPrivateProfile } from "@/actions/ai-hr-read";
import { confirmAiHrProposal } from "@/actions/ai-hr-write";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { AiHrProposal, AiHrResult } from "@/lib/ai-hr-write";
import type { ChatMessage } from "@/lib/ai-chat";

export function AiHrLinks({ links }: { links: NonNullable<ChatMessage["hrLinks"]> }) {
  const [selected, setSelected] = useState<(typeof links)[number] | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  return <>
    <ul aria-label="Hồ sơ nhân sự và phòng ban" className="mt-2 max-h-52 divide-y overflow-y-auto rounded-lg border bg-background px-2">
      {links.map(link => <li key={`${link.kind}-${link.id}`}>
        {link.kind === "employee" ?
          <Button type="button" variant="ghost" className="h-auto min-h-10 w-full justify-start whitespace-normal px-2 text-left"
            aria-label={`Xem hồ sơ ${link.label}`} aria-haspopup="dialog" onClick={event => { opener.current = event.currentTarget; setSelected(link); }}>
            <span className="shrink-0 text-xs text-muted-foreground">Nhân sự</span><span className="min-w-0 break-words">{link.label}</span>
          </Button> :
          <Button asChild variant="ghost" className="h-auto min-h-10 w-full justify-start whitespace-normal px-2 text-left">
            <Link href={`/departments?departmentId=${link.id}`}>
              <span className="shrink-0 text-xs text-muted-foreground">Phòng ban</span><span className="min-w-0 break-words">{link.label}</span>
            </Link>
          </Button>}
      </li>)}
    </ul>
    <Dialog open={Boolean(selected)} onOpenChange={open => { if (!open) setSelected(null); }}>
      <DialogContent className="max-h-[85vh] w-[95vw] overflow-y-auto" onCloseAutoFocus={event => { event.preventDefault(); opener.current?.focus(); }}>
        <DialogHeader>
          <DialogTitle>Hồ sơ nhân sự</DialogTitle>
          <DialogDescription>{selected?.label}</DialogDescription>
        </DialogHeader>
        {selected && <PrivateProfile key={selected.id} id={selected.id} />}
      </DialogContent>
    </Dialog>
  </>;
}

function PrivateProfile({ id }: { id: number }) {
  const [profile, setProfile] = useState<Awaited<ReturnType<typeof getAiHrPrivateProfile>> | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let open = true;
    getAiHrPrivateProfile(id)
      .then(result => { if (open) setProfile(result); })
      .catch(() => { if (open) setProfile({ success: false, message: "Chưa tải được hồ sơ. Hãy thử lại." }); });
    return () => { open = false; };
  }, [id, attempt]);

  if (!profile) return <div role="status" className="space-y-3">
    <span className="sr-only">Đang tải hồ sơ</span>
    <Skeleton className="h-5 w-3/5" /><Skeleton className="h-5 w-4/5" />
  </div>;
  if (!profile.success) return <div className="space-y-2">
    <p role="alert" className="text-sm text-destructive">{profile.message}</p>
    <Button type="button" variant="outline" className="min-h-10" onClick={() => { setProfile(null); setAttempt(value => value + 1); }}>Tải lại hồ sơ</Button>
  </div>;
  return <>
    <dl className="grid gap-3 text-sm sm:grid-cols-2">
      {profile.fields.map(field => <div key={field.label} className="min-w-0">
        <dt className="text-muted-foreground">{field.label}</dt>
        <dd className="mt-1 whitespace-pre-wrap break-words">{field.value || "Chưa cập nhật"}</dd>
      </div>)}
    </dl>
    <Button asChild variant="outline" className="min-h-10 justify-self-start"><Link href={`/employees?employeeId=${id}`}>Mở trong Nhân sự</Link></Button>
  </>;
}

type Props = {
  proposal: AiHrProposal;
  conversationId: number;
  requestId: string;
  result?: AiHrResult;
  archived: boolean;
  disabled: boolean;
  onBusy: (busy: boolean) => void;
  onAdjust: () => void;
  onConfirmed: (result: AiHrResult) => void;
  onCredentials: (credentials: { username: string; password: string }) => void;
};

export function AiHrProposalPanel({
  proposal, conversationId, requestId, result, archived, disabled, onBusy, onAdjust, onConfirmed, onCredentials,
}: Props) {
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const hasPrevious = proposal.changes.some(change => change.before !== null);
  const endsEmployment = (proposal.kind === "employee" || proposal.kind === "account") && proposal.values.employmentStatus === "LEFT";

  async function confirm() {
    if (inFlight.current || result || archived || disabled) return;
    inFlight.current = true;
    setPending(true);
    onBusy(true);
    setError("");
    try {
      const response = await confirmAiHrProposal({ conversationId, requestId });
      if (!response.success) {
        setError(response.message);
        return;
      }
      if (response.credentials) onCredentials(response.credentials);
      onConfirmed({ id: response.id, message: response.message });
    } catch {
      setError("Chưa nhận được kết quả. Bạn có thể xác nhận lại để kiểm tra thay đổi này.");
    } finally {
      inFlight.current = false;
      setPending(false);
      onBusy(false);
    }
  }

  return <section aria-label="Đề xuất nhân sự" className="min-w-0 space-y-4 p-4">
    <h4 className="break-words text-base font-semibold">{proposal.title}</h4>
    {proposal.changes.length > 0 && <Table className="w-full table-fixed">
      <caption className="sr-only">Nội dung đề xuất nhân sự</caption>
      <TableHeader><TableRow>
        <TableHead scope="col">Thông tin</TableHead>
        {hasPrevious && <TableHead scope="col">Trước</TableHead>}
        <TableHead scope="col">{hasPrevious ? "Sau" : "Giá trị"}</TableHead>
      </TableRow></TableHeader>
      <TableBody>{proposal.changes.map((change, index) => <TableRow key={index}>
        <th scope="row" className="p-2 text-left align-top font-medium whitespace-normal break-words">{change.label}</th>
        {hasPrevious && <TableCell className="align-top whitespace-pre-wrap break-words text-muted-foreground">{change.before ?? "Chưa có"}</TableCell>}
        <TableCell className="align-top whitespace-pre-wrap break-words">{change.after ?? (proposal.kind === "deleteDepartment" ? "Xóa" : "Để trống")}</TableCell>
      </TableRow>)}</TableBody>
    </Table>}
    {result ? <div className="space-y-2 border-t pt-3">
      <p role="status" className="flex items-start gap-2 text-sm font-medium">
        <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{result.message}
      </p>
      {proposal.kind !== "deleteDepartment" && <Button asChild variant="outline" className="min-h-10">
        <Link href={proposal.kind === "department" ? `/departments?departmentId=${result.id}` : `/employees?employeeId=${result.id}`}>
          {proposal.kind === "department" ? "Mở phòng ban" : "Mở hồ sơ nhân sự"}
        </Link>
      </Button>}
    </div> : archived ? <p className="text-sm text-muted-foreground">Khôi phục cuộc chat để xác nhận đề xuất này.</p> : <div className="space-y-3 border-t pt-3">
      {proposal.warning && <p className="text-sm font-medium">{proposal.warning}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" tone={proposal.kind === "deleteDepartment" || endsEmployment ? "danger" : "positive"} className="min-h-10" disabled={disabled || pending} onClick={confirm}>
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {pending ? "Đang xử lý…" : proposal.label}
        </Button>
        <Button type="button" variant="outline" className="min-h-10" disabled={disabled || pending} onClick={onAdjust}>Chỉnh qua chat</Button>
      </div>
    </div>}
  </section>;
}
