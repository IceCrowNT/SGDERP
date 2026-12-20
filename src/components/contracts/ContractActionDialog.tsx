"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { assignContractReview, commentContract, decideContractTurn, negotiateContract, reviewContract, submitContract } from "@/actions/contract-review";
import { versionLabel, type ContractAnchor, type ContractComment, type ContractDetailData, type ContractPhase4, type ContractScope } from "@/lib/contract";
import { createRequestId } from "@/lib/request-id";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormRequiredHint } from "@/components/ui/form";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { assessmentStep } from "./ContractAssessment";
import { ReviewTurns } from "./ContractNegotiation";
import { scopeLabels } from "./contract-progress";

export type ContractAction =
  | {type: "submit" | "assign" | "recall" | "reassess" | "final"}
  | {type: "approve" | "return"; turn?: ContractPhase4["turns"][number]}
  | {type: "comment"; anchor?: ContractAnchor; parent?: ContractComment};

type Props = {
  data: ContractDetailData;
  action: ContractAction;
  onClose: () => void;
  onSaved: (commentId?: number) => void;
};

type Input = {text: string; recipient: string; scope: ContractScope | ""};

function recipientKey(candidate: ContractDetailData["legalCandidates"][number]) {
  return candidate.accountId + "/" + candidate.employeeId;
}

export function ContractActionDialog({data, action, onClose, onSaved}: Props) {
  const router = useRouter();
  const pending = useRef(false);
  const requestId = useRef("");
  const [revision] = useState(data.revision);
  const isComment = action.type === "comment";
  const assigning = action.type === "assign";
  const reassess = action.type === "reassess";
  const version = versionLabel(data.version);
  const nextVersion = versionLabel(data.version + 1);
  const turn = "turn" in action ? action.turn : undefined;
  // Một người khác có thể đã duyệt song song trong lúc người dùng nhập ý kiến.
  const changed = turn ? !data.phase4?.turns.some(t => t.id === turn.id && t.mine && t.state === "pending")
    : revision !== data.revision;
  const delegatedTo = data.status === "THAM_DINH_LAI" ? data.phase4?.turns.find(t => t.role === "PHAP_CHE")?.name : data.assignees.join(", ");
  const assessment = assessmentStep(data);
  const parent = isComment ? action.parent : undefined;
  const anchor = isComment ? action.anchor : undefined;
  const required = isComment || action.type === "return";
  const resubmit = data.status === "BO_SUNG";
  const title = {
    submit: resubmit ? "Trình lại từ đầu" : "Trình duyệt hợp đồng",
    reassess: "Gửi thẩm định lại",
    final: "Chuyển duyệt đồng thời?",
    approve: turn ? "Duyệt · " + turn.label : assessment?.title ?? "Duyệt hợp đồng",
    assign: data.canRecall ? "Giao lại thẩm định" : "Giao thẩm định",
    recall: "Thu hồi việc thẩm định",
    return: turn ? "Yêu cầu sửa · " + turn.label : "Trả bổ sung",
    comment: parent ? "Trả lời ý kiến" : "Thêm ý kiến",
  }[action.type];
  const label = {
    submit: resubmit ? "Giải trình hoặc thay đổi" : "Lời nhắn cho người duyệt",
    reassess: "Nội dung cần thẩm định lại",
    final: "Lời nhắn cho người duyệt",
    approve: data.status === "THAM_DINH_PHAP_CHE" ? "Ý kiến thẩm định" : "Ý kiến khi duyệt",
    assign: "Lời nhắn cho người thẩm định",
    recall: "Lý do thu hồi",
    return: turn ? "Lý do yêu cầu sửa" : "Lý do trả bổ sung",
    comment: parent ? "Nội dung trả lời" : "Nội dung ý kiến",
  }[action.type];
  const button = {
    submit: "Xác nhận trình", approve: "Xác nhận duyệt", return: turn ? "Gửi yêu cầu sửa" : "Xác nhận trả",
    reassess: "Gửi thẩm định lại", final: "Chuyển duyệt đồng thời",
    assign: "Xác nhận giao", recall: "Xác nhận thu hồi",
    comment: parent ? "Gửi trả lời" : "Gửi ý kiến",
  }[action.type];
  const form = useForm<Input>({
    resolver: zodResolver(z.object({
      text: z.string().trim().min(required ? 1 : 0, action.type === "return"
        ? turn ? "Nhập lý do yêu cầu sửa." : "Nhập lý do để người lập bổ sung." : "Vui lòng nhập nội dung.")
        .max(3000, "Nội dung tối đa 3.000 ký tự."),
      recipient: z.string().min(assigning ? 1 : 0, "Chọn người thẩm định."),
      scope: z.enum(["", "PHAP_CHE", "KE_TOAN", "CA_HAI"]).refine(value => !reassess || !!value, "Chọn phạm vi thẩm định lại."),
    })),
    defaultValues: {text: "", recipient: "", scope: ""},
  });
  const {isSubmitting, isDirty, errors} = form.formState;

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
        approve: turn ? "Đã duyệt với vai trò " + turn.label + "."
          : assessment?.nextRole ? "Đã chuyển hồ sơ đến " + assessment.nextRole + "."
          : assessment ? "Đã chốt mức 1 và chuyển về người lập." : "Đã duyệt hợp đồng.",
        assign: candidate ? "Đã giao thẩm định cho " + candidate.name + "." : "Đã giao thẩm định.",
        recall: "Đã thu hồi. Bạn có thể trực tiếp thẩm định hoặc giao lại.",
        comment: parent ? "Đã gửi trả lời." : "Đã gửi ý kiến.",
      }[action.type]);
      onSaved(isComment ? result.id : undefined);
      router.refresh();
    } catch {
      form.setError("root", {message: "Chưa xác nhận được kết quả. Hãy kiểm tra kết nối và hồ sơ trước khi gửi lại."});
    } finally {
      pending.current = false;
    }
  }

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
        <p className="font-medium">{data.workingFile?.name}</p>
        {resubmit ? <p>{data.mandatoryChanges
          ? <>ERP áp dụng toàn bộ {data.mandatoryChanges} chỉnh sửa của các bên thẩm định trên {version} để trình {nextVersion}.</>
          : <>Chỉ giải trình thì giữ {version}. Nếu văn bản bổ sung có thay đổi, ERP tạo {nextVersion}.</>}
          {" "}Hồ sơ được trình lại từ cấp duyệt đầu tiên.</p>
          : <p>Bản trình đầu tiên là V0.</p>}
        {data.approvalPath.map((step, i) => <p key={i}>
          {step.role} · {step.name}{step.auto && <span className="text-muted-foreground"> · Tự duyệt</span>}
        </p>)}
      </div>}
      {action.type === "final" && data.phase4 && <div className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]">
        <p>Bạn xác nhận giữ nguyên {version} sau thương thảo và gửi bản này cho bốn vai trò duyệt. Khi đủ bốn phiếu, hồ sơ chuyển sang ký nháy.</p>
        <div className="rounded-lg border bg-muted/40 p-3"><ReviewTurns phase={data.phase4} preview /></div>
      </div>}
      {reassess && <div className="min-w-0 space-y-1 rounded-lg border bg-muted/40 p-3 text-sm [overflow-wrap:anywhere]">
        <p className="font-medium">{data.workingFile?.name}</p>
        <p>{data.phase4?.stage === "external" ? <>ERP tạo {nextVersion} từ tệp này để thẩm định lại và giữ nguyên {version}.</> : <>ERP gửi chính {version} để thẩm định lại theo yêu cầu sửa.</>}
          {" "}Sau thẩm định, hồ sơ trở về bước thương thảo.</p>
      </div>}
      {action.type === "return" && <p className="min-w-0 text-sm [overflow-wrap:anywhere]">
        {turn ? <>Dừng đợt này và trả hồ sơ cho {data.author} để thương thảo, thẩm định lại. Lịch sử các quyết định được giữ nguyên.</>
          : <>Hồ sơ sẽ trở về {data.author}. Lần trình lại bắt đầu từ cấp duyệt đầu tiên.</>}
      </p>}
      {assigning && <p className="min-w-0 text-sm [overflow-wrap:anywhere]">
        {data.canRecall && <>Lượt của <strong>{delegatedTo}</strong> sẽ kết thúc. </>}
        Người được giao sẽ đọc được mọi phiên bản và trực tiếp kết luận thẩm định Pháp chế trên {version}.
      </p>}
      {action.type === "recall" && <p className="min-w-0 text-sm [overflow-wrap:anywhere]">
        Lượt của <strong>{delegatedTo}</strong> sẽ kết thúc. Hồ sơ trở về bạn để thẩm định hoặc giao lại.
      </p>}
      {action.type === "approve" && <p className="min-w-0 text-sm [overflow-wrap:anywhere]">
        {turn ? <>Bạn xác nhận {version} với vai trò <strong>{turn.label}</strong>. {data.status === "DUYET_DONG_THOI"
          ? "Chỉ khi đủ bốn vai trò duyệt, người lập mới được ký nháy."
          : turn.role === "KE_TOAN_TRUONG" ? "Chuyển tiếp đến Trưởng phòng Kế toán." : "Sau khi các bên đã thẩm định xong, hồ sơ sẽ về người lập để thương thảo."}</>
          : assessment?.nextRole ? <>Bạn đồng ý với {version} và chuyển hồ sơ đến <strong>{assessment.nextRole}</strong>.</>
          : assessment ? <>Bạn xác nhận {version} là <strong>bản chốt mức 1</strong>. Hồ sơ sẽ chuyển cho {data.author} để xác nhận chỉnh sửa và xuất PDF đi thương thảo.</>
          : data.status === "CHO_DUYET_KHDT" ? <>Bạn duyệt {version} với vai trò Trưởng phòng KHĐT và chuyển hồ sơ đến <strong>Ban QLDA</strong>.</>
          : data.status === "CHO_DUYET_BQLDA" ? <>Bạn duyệt {version} với vai trò Ban QLDA và chuyển hồ sơ đến <strong>Pháp chế</strong>.</>
          : <>Bạn xác nhận nội dung {version} để chuyển hồ sơ sang bước tiếp theo.</>}
      </p>}
      {action.type === "approve" && assessment?.nextRole && <p className="rounded-lg bg-warning/10 p-3 text-sm text-warning-ink">
        <strong>{data.nextRecipientCount} tài khoản</strong> có quyền duyệt ở bước {assessment.nextRole} sẽ nhận hồ sơ.
        {data.nextRecipientCount > 1 && " Hãy kiểm tra quyền nếu số người nhận vượt dự kiến."}
      </p>}
      {(action.type === "submit" || (action.type === "approve" && !assessment && !turn)) && <p className="rounded-lg bg-warning/10 p-3 text-sm text-warning-ink">
        {data.legalRecipientCount ? <>
          Khi duyệt xong nội bộ, <strong>{data.legalRecipientCount} tài khoản Pháp chế</strong> sẽ nhận hồ sơ theo quyền hiện tại.
          {data.legalRecipientCount > 1 && " Hãy kiểm tra quyền nếu số người nhận vượt dự kiến."}
        </> : "Chưa có tài khoản Pháp chế đủ quyền nhận hồ sơ. Vui lòng liên hệ quản trị viên."}
      </p>}
      {(anchor || parent) && <blockquote className="max-h-32 min-w-0 overflow-auto rounded-r-md border-l-2 border-transfer bg-muted/50 p-3 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
        <strong className="mb-1 block">{parent?.author ?? ("Trang " + anchor?.page)}</strong>
        {parent?.suggestion ? parent.suggestion.replacement : parent?.body ?? anchor?.quote ?? "Vùng được đánh dấu"}
      </blockquote>}
      <Form {...form}>
        <form className="min-w-0 space-y-3" noValidate onSubmit={event => void form.handleSubmit(save)(event)}>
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
              {field.value === "PHAP_CHE" ? "Chỉ gửi Pháp chế thẩm định lại."
                : <>{field.value === "CA_HAI" && "Pháp chế và Kế toán xử lý song song. "}Kế toán trưởng duyệt trước Trưởng phòng Kế toán.</>}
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
          <FormField control={form.control} name="text" render={({field}) => <FormItem>
            <FormLabel required={required}>{label}</FormLabel>
            <FormControl><Textarea {...field} rows={4} aria-required={required} readOnly={isSubmitting}
              placeholder={required ? "Nhập nội dung…" : "Không bắt buộc"} maxLength={3000} /></FormControl>
            <FormMessage />
          </FormItem>}/>
          {(required || assigning || reassess) && <FormRequiredHint />}
          {changed && <p role="alert" className="text-sm text-negative-ink">Hồ sơ đã thay đổi. Hãy đóng hộp thoại và kiểm tra lại trước khi xác nhận.</p>}
          {errors.root?.message && <p role="alert" className="text-sm text-negative-ink">{errors.root.message}</p>}
          <DialogFooter className="flex-row flex-wrap justify-end">
            <Button className="min-h-10" type="button" variant="outline" disabled={isSubmitting} onClick={onClose}>Hủy</Button>
            <Button className="min-h-10" type="submit" disabled={isSubmitting || changed}
              tone={action.type === "approve" ? "positive" : action.type === "return" || action.type === "recall" ? "warning" : "info"}>
              {isSubmitting && <Loader2 aria-hidden className="animate-spin" />}{button}
            </Button>
          </DialogFooter>
        </form>
      </Form>
    </DialogContent>
  </Dialog>;
}
