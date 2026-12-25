"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { assignContractReview, commentContract, decideContractTurn, negotiateContract, reviewContract, submitContract } from "@/actions/contract-review";
import { signContract } from "@/actions/contract-sign";
import { contractVersionName, finalRoleLabels, rolesInScope, type ContractAnchor, type ContractComment, type ContractDetailData, type ContractPhase4, type ContractScope } from "@/lib/contract";
import { createRequestId } from "@/lib/request-id";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormRequiredHint } from "@/components/ui/form";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { assessmentStep } from "./ContractAssessment";
import { ReviewTurns } from "./ContractNegotiation";
import { nextReassessmentRole, scopeLabels } from "./contract-progress";
import { detailHref, negotiationNotice, reviewDocumentName } from "./contract-view";

export type ContractAction =
  | {type: "submit" | "assign" | "recall" | "reassess" | "final"}
  | {type: "sign"; versionId: number; recipientCount: number; fromQr: boolean}
  | {type: "approve" | "return"; turn?: ContractPhase4["turns"][number]}
  | {type: "comment"; anchor?: ContractAnchor; parent?: ContractComment};

type Props = {
  data: ContractDetailData;
  action: ContractAction;
  onClose: () => void;
  onSaved: (commentId?: number) => void;
  onReplyLockChange: (locked: boolean) => void;
};

type Input = {text: string; recipient: string; scope: ContractScope | ""};

function recipientKey(candidate: ContractDetailData["legalCandidates"][number]) {
  return candidate.accountId + "/" + candidate.employeeId;
}

export function ContractActionDialog({data, action, onClose, onSaved, onReplyLockChange}: Props) {
  const router = useRouter();
  const pending = useRef(false);
  const requestId = useRef("");
  const [revision] = useState(data.revision);
  const isComment = action.type === "comment";
  const assigning = action.type === "assign";
  const reassess = action.type === "reassess";
  const negotiationEdits = reassess ? data.comments.filter(c =>
    c.roleCode === "NGUOI_LAP" && c.canDelete && !c.deleted && c.suggestion?.status === "open").length : 0;
  const signing = action.type === "sign";
  const version = assigning ? contractVersionName(data)
    : isComment && data.canNegotiate && data.phase4?.stage === "external"
      ? contractVersionName(data, 0) : reviewDocumentName(data);
  const legalDraft = data.legalWord?.turnId && data.legalWord.draft;
  const turn = "turn" in action ? action.turn : undefined;
  const parallel = !!turn && data.status === "DUYET_DONG_THOI";
  // Chỉ các phiếu đồng duyệt mới độc lập khi vai trò khác vừa duyệt.
  const changed = (turn && !data.phase4?.turns.some(t => t.id === turn.id && t.mine && t.state === "pending")) ||
    (revision !== data.revision && !(turn && data.status === "DUYET_DONG_THOI")) ||
    (signing && (!data.signing?.canSign || action.recipientCount !== data.signing.recipientCount));
  const delegatedTo = data.status === "THAM_DINH_LAI" ? data.phase4?.turns.find(t => t.role === "PHAP_CHE")?.name : data.assignees.join(", ");
  const assessment = assessmentStep(data);
  const nextRole = turn && data.status === "THAM_DINH_LAI" && data.phase4
    ? nextReassessmentRole(data.phase4, turn) : assessment?.nextRole;
  const parent = isComment ? action.parent : undefined;
  const anchor = isComment ? action.anchor : undefined;
  const required = isComment || action.type === "return";
  const resubmit = data.status === "BO_SUNG";
  const firstSubmission = action.type === "submit" && data.status === "NHAP";
  const [showNote, setShowNote] = useState(false);
  const title = {
    submit: resubmit ? "Trình lại từ đầu" : "Trình duyệt hợp đồng",
    reassess: "Gửi thẩm định lại",
    final: "Chuyển duyệt đồng thời?",
    sign: "Ký nháy và bàn giao bản số?",
    approve: turn ? "Duyệt · " + turn.label : assessment?.title ?? "Duyệt hợp đồng",
    assign: data.canRecall ? "Giao lại thẩm định" : "Giao thẩm định",
    recall: "Thu hồi việc thẩm định",
    return: turn ? (parallel ? "Từ chối · " : "Yêu cầu sửa · ") + turn.label : "Trả bổ sung",
    comment: parent ? "Trả lời ý kiến" : anchor ? "Ghi ý kiến" : "Thêm ý kiến chung",
  }[action.type];
  const label = {
    submit: resubmit ? "Giải trình hoặc thay đổi" : "Lời nhắn cho người duyệt",
    reassess: "Nội dung cần thẩm định lại",
    final: "Lời nhắn cho người duyệt",
    sign: "",
    approve: data.status === "THAM_DINH_PHAP_CHE" || data.status === "THAM_DINH_LAI" ? "Ý kiến thẩm định" : "Ý kiến khi duyệt",
    assign: "Lời nhắn cho người thẩm định",
    recall: "Lý do thu hồi",
    return: parallel ? "Lý do từ chối" : turn ? "Lý do yêu cầu sửa" : "Lý do trả bổ sung",
    comment: parent ? "Nội dung trả lời" : "Nội dung ý kiến",
  }[action.type];
  const button = {
    submit: "Xác nhận trình", approve: "Xác nhận duyệt", return: parallel ? "Từ chối" : turn ? "Gửi yêu cầu sửa" : "Xác nhận trả",
    reassess: "Gửi thẩm định lại", final: "Chuyển duyệt đồng thời",
    sign: "Xác nhận ký nháy",
    assign: "Xác nhận giao", recall: "Xác nhận thu hồi",
    comment: parent ? "Gửi trả lời" : "Gửi ý kiến",
  }[action.type];
  const form = useForm<Input>({
    resolver: zodResolver(z.object({
      text: z.string().trim().min(required ? 1 : 0, action.type === "return"
        ? parallel ? "Nhập lý do từ chối." : turn ? "Nhập lý do yêu cầu sửa." : "Nhập lý do để người lập bổ sung." : "Vui lòng nhập nội dung.")
        .max(3000, "Nội dung tối đa 3.000 ký tự."),
      recipient: z.string().min(assigning ? 1 : 0, "Chọn người thẩm định."),
      scope: z.enum(["", "PHAP_CHE", "KE_TOAN", "CA_HAI"]).refine(value => !reassess || !!value, "Chọn phạm vi thẩm định lại."),
    })),
    defaultValues: {text: "", recipient: "", scope: ""},
  });
  const {isSubmitting, isDirty, errors} = form.formState;
  useEffect(() => {
    if (!parent) return;
    onReplyLockChange(isDirty || isSubmitting);
    return () => onReplyLockChange(false);
  }, [parent, isDirty, isSubmitting, onReplyLockChange]);

  async function save({text, recipient, scope}: Input) {
    if (pending.current || changed) return;
    const candidate = assigning ? data.legalCandidates.find(person => recipientKey(person) === recipient) : undefined;
    pending.current = true;
    try {
      requestId.current ||= createRequestId();
      const common = {id: data.id, revision};
      const note = text || undefined;
      const decision = {...common, requestId: requestId.current, note};
      const review = {...decision, legalRecipientCount: data.legalRecipientCount};
      let result;
      if (action.type === "comment") {
        result = await commentContract({...common, body: text, version: data.version, parentId: parent?.id, anchor});
      } else if (action.type === "submit") {
        result = await submitContract(review);
      } else if (action.type === "assign") {
        if (!candidate) {
          form.setError("recipient", {message: "Người nhận không còn trong danh sách. Hãy chọn lại."}, {shouldFocus: true});
          return;
        }
        result = await assignContractReview({...decision, decision: "assign", accountId: candidate.accountId, employeeId: candidate.employeeId});
      } else if (action.type === "recall") {
        result = await assignContractReview({...decision, decision: "recall"});
      } else if (action.type === "reassess") {
        if (!scope) {
          form.setError("scope", {message: "Chọn phạm vi thẩm định lại."}, {shouldFocus: true});
          return;
        }
        result = await negotiateContract({...decision, decision: "reassess", scope});
      } else if (action.type === "final") {
        result = await negotiateContract({...decision, decision: action.type});
      } else if (action.type === "sign") {
        result = await signContract({...common, versionId: action.versionId, recipientCount: action.recipientCount, requestId: requestId.current});
      } else if (turn) {
        result = await decideContractTurn({...decision, decision: action.type, turnId: turn.id});
      } else {
        result = await reviewContract({...review, decision: action.type,
          ...(assessment && action.type === "approve" && {nextRecipientCount: data.nextRecipientCount})});
      }
      if (!result.success) {
        const personError = result.fieldErrors?.accountId?.[0] ?? result.fieldErrors?.employeeId?.[0];
        const textError = result.fieldErrors?.note?.[0] ?? result.fieldErrors?.body?.[0];
        const scopeError = result.fieldErrors?.scope?.[0];
        if (scopeError) form.setError("scope", {message: scopeError}, {shouldFocus: true});
        if (assigning && personError) form.setError("recipient", {message: personError}, {shouldFocus: true});
        if (textError) form.setError("text", {message: textError}, {shouldFocus: !personError});
        if (!(assigning && personError) && !textError && !scopeError) form.setError("root", {message: result.error});
        return;
      }
      toast.success({
        submit: "Đã trình hợp đồng.", return: turn ? "Đã trả hồ sơ về bước thương thảo." : "Đã trả hồ sơ về người lập.",
        reassess: "Đã gửi thẩm định lại.", final: "Đã chuyển duyệt đồng thời.",
        sign: "Đã ký nháy " + version.toLowerCase() + " và chuyển bản số đến Kế toán.",
        approve: turn ? "Đã duyệt với vai trò " + turn.label + "."
          : assessment?.nextRole ? "Đã chuyển hồ sơ đến " + assessment.nextRole + "."
          : assessment ? "Đã duyệt thẩm định." : "Đã duyệt hợp đồng.",
        assign: candidate ? "Đã giao thẩm định cho " + candidate.name + "." : "Đã giao thẩm định.",
        recall: "Đã thu hồi. Bạn có thể trực tiếp thẩm định hoặc giao lại.",
        comment: parent ? "Đã gửi trả lời." : "Đã gửi ý kiến.",
      }[action.type]);
      onSaved(isComment ? result.id : undefined);
      if (action.type === "sign" && action.fromQr) router.replace(detailHref(data.id, data.backHref));
      else router.refresh();
    } catch {
      form.setError("root", {message: "Chưa xác nhận được kết quả. Hãy kiểm tra kết nối và hồ sơ trước khi gửi lại."});
    } finally {
      pending.current = false;
    }
  }

  const fields = <Form {...form}>
    <form className={parent ? "cursor-auto space-y-2 border-t pt-2" : "min-w-0 space-y-3"} noValidate onSubmit={event => void form.handleSubmit(save)(event)}>
      {reassess && <FormField control={form.control} name="scope" render={({field}) => <FormItem className="min-w-0">
        <FormLabel required>Phạm vi thẩm định lại</FormLabel>
        <Select value={field.value} onValueChange={field.onChange} disabled={isSubmitting}>
          <FormControl><SelectTrigger ref={field.ref} className="min-h-10 w-full" aria-required onBlur={field.onBlur}>
            <SelectValue placeholder="Chọn bên thẩm định" />
          </SelectTrigger></FormControl>
          <SelectContent>{Object.entries(scopeLabels).map(([key,label]) =>
            <SelectItem value={key} key={key} className="min-h-10">{label}</SelectItem>)}</SelectContent>
        </Select>
        <FormMessage />
        {field.value && <p className="text-sm text-muted-foreground">
          {[...rolesInScope(field.value).map(role => finalRoleLabels[role]), "Người lập"].join(" → ")}
        </p>}
      </FormItem>}/>}
      {assigning && <FormField control={form.control} name="recipient" render={({field}) => <FormItem className="min-w-0">
        <FormLabel required>Người thẩm định</FormLabel>
        <FormControl>
          <SearchableSelect label="Người thẩm định" placeholder="Chọn người thẩm định" aria-required
            searchPlaceholder="Tìm tên hoặc tài khoản…" disabled={isSubmitting}
            ref={field.ref} value={field.value} onValueChange={field.onChange} onBlur={field.onBlur}
            options={data.legalCandidates.map(person => ({
              value: recipientKey(person), label: person.name,
              description: [person.username, person.department].filter(Boolean).join(" · "),
            }))} />
        </FormControl>
        <FormMessage />
      </FormItem>}/>}
      {!signing && !(parallel && action.type === "approve") && <FormField control={form.control} name="text" render={({field, fieldState}) =>
        firstSubmission && !showNote && !field.value && !fieldState.error
          ? <Button type="button" variant="link" tone="info" className="min-h-10 max-w-full px-0 whitespace-normal"
              disabled={isSubmitting} onClick={() => setShowNote(true)}>
              <Plus aria-hidden />Thêm lời nhắn cho người duyệt
            </Button>
          : <FormItem>
              <FormLabel required={required}>{label}</FormLabel>
              <FormControl><Textarea {...field} autoFocus={firstSubmission && showNote} rows={parent ? 2 : 4} aria-required={required} readOnly={isSubmitting}
                placeholder={required ? "Nhập nội dung…" : "Không bắt buộc"} maxLength={3000} /></FormControl>
              <FormMessage />
            </FormItem>}/>}
      {(required || assigning || reassess) && <FormRequiredHint />}
      {changed && <p role="alert" className="text-sm text-negative-ink">Hồ sơ đã thay đổi. Hãy kiểm tra lại trước khi xác nhận.</p>}
      {errors.root?.message && <p role="alert" className="text-sm text-negative-ink">{errors.root.message}</p>}
      <DialogFooter className="flex-row flex-wrap justify-end">
        <Button className="min-h-10" type="button" variant="outline" disabled={isSubmitting} onClick={onClose}>Hủy</Button>
        <Button className="min-h-10" type="submit" disabled={isSubmitting || changed}
          tone={signing || action.type === "approve" ? "positive" : action.type === "return" || action.type === "recall" ? "warning" : "info"}>
          {isSubmitting && <Loader2 aria-hidden className="animate-spin" />}{signing && isSubmitting ? "Đang tạo bản in…" : button}
        </Button>
      </DialogFooter>
    </form>
  </Form>;
  if (parent) return fields;

  return <Dialog open onOpenChange={open => { if (!open && !pending.current) onClose(); }}>
    <DialogContent showCloseButton={false} className="max-h-[85dvh] w-[95vw] max-w-[95vw] overflow-y-auto p-4 sm:max-w-lg sm:p-6"
      onInteractOutside={event => { if (isDirty || pending.current) event.preventDefault(); }}>
      <DialogHeader className="min-w-0 text-left">
        <DialogTitle className="leading-snug">{title}</DialogTitle>
        <DialogDescription className="[overflow-wrap:anywhere]">
          {data.code} · {data.title}
          {action.type !== "submit" && !reassess && <> · {version} · Đợt {data.round}</>}
        </DialogDescription>
      </DialogHeader>
      {action.type === "submit" && <div className="min-w-0 space-y-2 rounded-lg border bg-muted/40 p-3 text-sm [overflow-wrap:anywhere]">
        <p className="font-medium">{data.legalWord?.draft?.name ?? data.workingFile?.name}</p>
        {resubmit && <p>Trình lại từ cấp duyệt đầu tiên{data.legalWord?.draft ? " với " + version.replace(/^Bản/, "bản") :
          data.mandatoryChanges ? ` với toàn bộ ${data.mandatoryChanges} chỉnh sửa` : ""}.</p>}
        {data.approvalPath.map((step, i) => <p key={i}>
          {step.role} · {step.name}{step.auto && <span className="text-muted-foreground"> · Tự duyệt</span>}
        </p>)}
      </div>}
      {action.type === "final" && data.phase4 && <div className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]">
        <p>Bạn xác nhận giữ nguyên nội dung sau thương thảo và gửi bản này cho bốn vai trò cùng duyệt. Khi đủ bốn phiếu, hồ sơ chuyển sang ký nháy.</p>
        <div className="rounded-lg border bg-muted/40 p-3"><ReviewTurns phase={data.phase4} preview /></div>
      </div>}
      {signing && data.signing && <div className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]">
        <div className="space-y-1 rounded-lg border bg-muted/40 p-3">
          <p>Người ký nháy · <strong>{data.author}</strong></p>
          <p>Bản trình ký · Hợp đồng{data.signing.attachmentCount > 0 && " và " + data.signing.attachmentCount + " tệp đính kèm"}</p>
        </div>
        <p>Kế toán sẽ nhận ngay bản ký nháy có QR nhân sự của bạn.</p>
        {typeof window !== "undefined" && ["localhost", "127.0.0.1", "[::1]", "0.0.0.0"].includes(window.location.hostname) &&
          <p className="text-warning-ink">QR sẽ trỏ về máy này. Để quét được từ thiết bị khác, hãy mở ERP bằng địa chỉ dùng chung trước khi ký.</p>}
      </div>}
      {reassess && <div className="min-w-0 space-y-1 rounded-lg border bg-muted/40 p-3 text-sm [overflow-wrap:anywhere]">
        <p className="font-medium">{data.workingFile?.name}</p>
        <p>{data.phase4?.stage === "external" || negotiationEdits ? "Bản sau thương thảo" : version} · Đợt {data.round + 1}</p>
        {negotiationEdits > 0 && <p>{negotiationEdits} chỉnh sửa trên ERP sẽ được gộp vào bản gửi thẩm định lại.</p>}
        {data.phase4?.stage === "external" && <p className="text-muted-foreground">
          {negotiationNotice(data.negotiationDraft) ?? data.negotiationDraft?.edits.length + " thay đổi trên bản nháp."}
        </p>}
      </div>}
      {action.type === "return" && <p className="min-w-0 text-sm [overflow-wrap:anywhere]">
        {turn ? <>Dừng đợt này và trả hồ sơ cho {data.author} để thương thảo, thẩm định lại.</>
          : <>Hồ sơ sẽ trở về {data.author}. Lần trình lại bắt đầu từ cấp duyệt đầu tiên.</>}
        {legalDraft && <> Người lập sẽ nhận <strong>{legalDraft.name}</strong>.</>}
      </p>}
      {assigning && <p className="min-w-0 text-sm [overflow-wrap:anywhere]">
        {data.canRecall && <>Lượt của <strong>{delegatedTo}</strong> sẽ kết thúc. </>}
        Người được giao có thể đọc các bản đã trình và trực tiếp kết luận thẩm định Pháp chế.
        {legalDraft && <> Bản nháp riêng của bạn không được chuyển cho người nhận.</>}
      </p>}
      {action.type === "recall" && <p className="min-w-0 text-sm [overflow-wrap:anywhere]">
        Lượt của <strong>{delegatedTo}</strong> sẽ kết thúc. Hồ sơ trở về bạn để thẩm định hoặc giao lại.
      </p>}
      {action.type === "approve" && <p className="min-w-0 text-sm [overflow-wrap:anywhere]">
        {turn && data.status === "DUYET_DONG_THOI"
          ? <>Bạn xác nhận bản này với vai trò <strong>{turn.label}</strong>. Chỉ khi đủ bốn vai trò duyệt, người lập mới được ký nháy.</>
          : legalDraft ?
            <>Bàn giao <strong>{legalDraft.name}</strong> cho <strong>{nextRole ?? data.author}</strong>{!nextRole && " để thương thảo"}.</>
          : nextRole ? <>Bạn đồng ý với bản này và chuyển hồ sơ đến <strong>{nextRole}</strong>.</>
          : assessment || turn ? <>Chuyển hồ sơ cho <strong>{data.author}</strong> để thương thảo.</>
          : data.status === "CHO_DUYET_KHDT" ? <>Bạn duyệt với vai trò Trưởng phòng KHĐT và chuyển hồ sơ đến <strong>Ban QLDA</strong>.</>
          : data.status === "CHO_DUYET_BQLDA" ? <>Bạn duyệt với vai trò Ban QLDA và chuyển hồ sơ đến <strong>Pháp chế</strong>.</>
          : <>Bạn xác nhận nội dung bản này để chuyển hồ sơ sang bước tiếp theo.</>}
      </p>}
      {!data.legalRecipientCount && (action.type === "submit" || (action.type === "approve" && !assessment && !turn)) &&
        <p className="rounded-lg bg-warning/10 p-3 text-sm text-warning-ink">
          Chưa có tài khoản Pháp chế đủ quyền nhận hồ sơ. Vui lòng liên hệ quản trị viên.
        </p>}
      {anchor && <blockquote className="max-h-32 min-w-0 overflow-auto rounded-r-md border-l-2 border-transfer bg-muted/50 p-3 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
        <strong className="mb-1 block">Trang {anchor.page}</strong>
        {anchor.quote ?? "Vùng được đánh dấu"}
      </blockquote>}
      {fields}
    </DialogContent>
  </Dialog>;
}
