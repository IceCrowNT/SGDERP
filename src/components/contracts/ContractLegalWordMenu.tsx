"use client";

import { useRef, useState } from "react";
import { FileDown, FileUp, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { discardLegalWord, issueLegalWord, uploadLegalWord } from "@/actions/contract-legal-word";
import { Button } from "@/components/ui/button";
import { contractWordType, type ContractDetailData } from "@/lib/contract";
import { createRequestId } from "@/lib/request-id";
import { contractSourceForm, contractUploadIssue } from "./ContractFilePicker";
import { ContractWordOverwriteDialog } from "./ContractWordOverwriteDialog";
import { ownsReviewDraft } from "./contract-view";

type Operation = "issue" | "upload" | "discard";
type Props = {
  data: ContractDetailData;
  turnId?: number;
  busy: boolean;
  canStart: () => boolean;
  setWorking: (working: boolean) => void;
  onSaved: (uploaded: boolean) => void;
};

export function useLegalWordMenu({data, turnId, busy, canStart, setWorking, onSaved}: Props) {
  const input = useRef<HTMLInputElement>(null);
  const saving = useRef(false);
  const [pending, setPending] = useState<Operation>();
  const [overwrite, setOverwrite] = useState<{file:File; turnId:number; revision:number}>();
  const {id, version, revision, legalWord} = data;
  const draft = ownsReviewDraft(legalWord);
  const role = legalWord?.sessionRole ?? "Pháp chế";
  // Bản đã cấp để đối chiếu của người trước không mở thao tác nộp ở lượt mới.
  const canUpload = legalWord?.canUpload ?? (!!legalWord?.issued && (!legalWord.draft || draft));
  const uploadLabel = draft ? "Thay bản nháp" : "Tải bản Word đã sửa lên";
  // canDelete đối chiếu người tạo, bản đang xem và lượt đang mở ở máy chủ.
  const hasNotes = data.comments.some(c => c.turnId === turnId && c.canDelete && !c.deleted);

  async function run(action: "issue" | "discard" | File, confirmed = false) {
    if (!turnId || saving.current || !canStart()) return;
    const file = typeof action === "string" ? undefined : action;
    if (file && (!/\.docx$/i.test(file.name) || contractUploadIssue(file))) {
      toast.error("Chọn tệp Word (.docx) có nội dung, tối đa 10 MB.");
      return;
    }
    if (file && !confirmed && (draft || hasNotes)) {
      setOverwrite({file, turnId, revision});
      return;
    }
    saving.current = true;
    setPending(typeof action === "string" ? action : "upload");
    setWorking(true);
    try {
      const request = {id, version, revision, turnId, requestId:createRequestId()};
      const result = action === "issue" ? await issueLegalWord(request)
        : action === "discard" ? await discardLegalWord(request) : await uploadLegalWord(request, contractSourceForm(action, confirmed));
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      if (action === "issue") {
        try {
          if (!result.fileId) throw new Error();
          const response = await fetch(`/api/contracts/${id}/files/${result.fileId}`, {cache:"no-store"});
          if (!response.ok || !response.headers.get("content-type")?.startsWith(contractWordType)) throw new Error();
          const url = URL.createObjectURL(await response.blob());
          const link = document.createElement("a");
          link.href = url;
          const filename = response.headers.get("content-disposition")?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
          link.download = filename ? decodeURIComponent(filename) : `HD-${id}-${role}-v${version}.docx`;
          link.click();
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch {
          toast.error("Đã tạo bản Word. Hãy chọn lại “Tải Word”.");
        }
      } else toast.success((file ? "Đã lưu bản nháp " : "Đã gỡ bản nháp ") + role + ".");
      onSaved(!!file);
    } catch {
      toast.error("Chưa nhận được kết quả. Kiểm tra kết nối và mở lại hồ sơ trước khi thử lại.");
    } finally {
      saving.current = false;
      setPending(undefined);
      setWorking(false);
    }
  }

  if (!turnId) return {};
  const download = !draft && <Button variant="ghost" tone="info" className="min-h-10 justify-start" disabled={busy}
    onClick={() => run("issue")}>
    {pending === "issue" ? <Loader2 aria-hidden className="animate-spin" /> : <FileDown aria-hidden />}Tải Word
  </Button>;
  const actions = (canUpload || draft) && <>
    {canUpload && <>
      <input hidden ref={input} type="file" accept={".docx," + contractWordType} aria-label={uploadLabel}
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) run(file);
        }} />
      <Button variant="ghost" tone="info" className="min-h-10 justify-start" disabled={busy}
        onClick={() => { if (canStart()) input.current?.click(); }}>
        {pending === "upload" ? <><Loader2 aria-hidden className="animate-spin" />Đang xử lý bản Word…</>
          : <><FileUp aria-hidden />{uploadLabel}</>}
      </Button>
    </>}
    {draft && <Button variant="ghost" tone="danger" className="min-h-10 justify-start" disabled={busy}
      onClick={() => run("discard")}>
      {pending === "discard" ? <><Loader2 aria-hidden className="animate-spin" />Đang gỡ bản nháp…</>
        : <><Trash2 aria-hidden />Gỡ bản nháp</>}
    </Button>}
  </>;
  const overwriteDialog = <ContractWordOverwriteDialog
    file={overwrite?.turnId === turnId && overwrite.revision === revision ? overwrite.file : undefined}
    description={[
      draft && "Tệp này sẽ thay bản nháp hiện tại.",
      hasNotes && "ERP sẽ xóa các ghi chú và chỉnh sửa bạn đã lưu trong lượt này.",
    ].filter(Boolean).join(" ")}
    onCancel={() => setOverwrite(undefined)}
    onConfirm={file => { setOverwrite(undefined); void run(file, true); }} />;
  return {download, actions, overwriteDialog};
}
