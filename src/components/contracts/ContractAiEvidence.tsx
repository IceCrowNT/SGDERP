"use client";

import { useRef, useState, type RefObject } from "react";
import { Loader2, Sparkles } from "lucide-react";
import type { UseFormReturn } from "react-hook-form";
import { readContractDraft, readNewContractDraft } from "@/actions/contract-ai";
import { Button } from "@/components/ui/button";
import type { ContractAiField, ContractEvidence, ContractReading, ContractReference } from "@/lib/contract-ai-extract";
import type { ContractDraftInput } from "@/lib/contract";
import type { ClauseResult, ClauseStep } from "@/lib/contract-ai-clauses";
import { createRequestId } from "@/lib/request-id";
import { contractSourceForm, contractUploadIssue, type ContractFileChoice } from "./ContractFilePicker";
import { formatAmount } from "./contract-view";
import { contractAutofill, differs } from "./contract-draft-suggestions";

type EvidenceProps = { name: ContractAiField; item: ContractEvidence; value?: string; accept: () => void; disabled: boolean };

function displayValue(name: ContractAiField, value: string) {
  return name === "amount" && /^\d+(\.\d+)?$/u.test(value) ? formatAmount(value)
    : ["signedOn", "validFrom", "validTo"].includes(name) && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split("-").reverse().join("/")
    : value;
}

export function SuggestedChange({ name, item, value, accept, disabled }: EvidenceProps) {
  if (!differs(name, value, item.value)) return null;
  return <div className="space-y-1.5 rounded-md border border-transfer-ink/20 bg-transfer-ink/5 p-2 [overflow-wrap:anywhere]">
    {value && <p><span className="text-muted-foreground">Đang dùng · </span>{displayValue(name, value)}</p>}
    <p className="font-medium text-transfer-ink">Trong tệp · {displayValue(name, item.value)}</p>
    <Button className="min-h-10 sm:min-h-8" size="sm" type="button" variant="outline" tone="info" disabled={disabled} onClick={accept}>
      Dùng gợi ý
    </Button>
  </div>;
}

export function ContractAiNotice({ automatic = false }: { automatic?: boolean }) {
  return <p className="text-xs leading-5 text-muted-foreground">
    {automatic ? "Khi bật AI, OpenAI tự đọc từng phần khi bạn chọn tệp." : "OpenAI sẽ rà soát từng phần của hợp đồng."} Mỗi lượt có thể tính phí.
    OpenAI có thể thấy dữ liệu nhạy cảm khi xuất hiện lần đầu. Các lượt sau dùng mã thay cho thông tin đã nhận diện.
  </p>;
}

function Evidence(props: EvidenceProps) {
  const { item } = props;
  return <div className="space-y-1 text-xs leading-5">
    <SuggestedChange {...props} />
    <details><summary className="cursor-pointer text-transfer-ink underline-offset-4 hover:underline">Nguồn · {item.location}</summary>
      <blockquote className="mt-1 border-l-2 pl-2 text-muted-foreground [overflow-wrap:anywhere]">{item.quote}</blockquote>
    </details>
  </div>;
}

type ReadStatus = "ready" | "reading" | "reviewing";
type ReadingState = ContractReading & { aiAvailable: boolean; reviewed: boolean; notice?: string };
type Source = { id: number; revision: number; fileId: number };
type NewSource = { file: ContractFileChoice; sha256?: string };
type ClauseState = "pending" | ClauseResult;

export function ReadingSummary({ reading, clauses }: { reading: ReadingState; clauses?: ClauseState }) {
  const suggested = Object.keys(reading.fields).length;
  const references = reading.references?.length ?? 0;
  const waiting = clauses === "pending";
  const report = clauses && !waiting && clauses.success ? clauses.report : undefined;
  return <>
    <span className={suggested ? "text-positive-ink" : waiting ? "text-transfer-ink" : "text-warning-ink"}>
      {reading.reviewed || clauses ? "OpenAI" : "ERP"} · {suggested ? suggested + " gợi ý điền"
        : waiting ? "Chưa có gợi ý từ thông tin chung" : "Chưa đủ căn cứ để tự điền. Bạn có thể nhập tay."}
    </span>
    {!!references && <span> · {references} thông tin tham khảo</span>}
    {!!reading.warnings.length && <span className="text-warning-ink"> · {reading.warnings.length} điểm cần kiểm tra</span>}
    {waiting && <span className="block text-transfer-ink">Đang rà soát các điều khoản…</span>}
    {report && !!report.checkedCount && <span className="text-transfer-ink"> · {report.findings.length} lưu ý về điều khoản</span>}
    {reading.notice && <span className="block text-warning-ink">{reading.notice}</span>}
    {clauses && !waiting && !clauses.success && <span className="block text-warning-ink">Chưa rà soát hết điều khoản.</span>}
  </>;
}

function mergeReadings(first: ReadingState, second: ContractReading): ReadingState {
  const references = new Map<string, ContractReference>();
  for (const item of [...(first.references ?? []), ...(second.references ?? [])]) {
    const { label, value, currency, period, location } = item;
    references.set(JSON.stringify([label, value, currency, period, location]), item);
  }
  return {
    ...first, fields: { ...first.fields, ...second.fields },
    references: [...references.values()],
    warnings: [...new Set([...first.warnings, ...second.warnings])],
  };
}

export function useContractReading(form: UseFormReturn<ContractDraftInput>, saving: RefObject<boolean>) {
  const [status, setStatus] = useState<ReadStatus>("ready");
  const [result, setResult] = useState<ReadingState>();
  const [error, setError] = useState("");
  const [upload, setUpload] = useState<NewSource>();
  const [clauses, setClauses] = useState<ClauseState>();
  const pending = useRef<Promise<void> | undefined>(undefined);
  const touched = useRef(new Set<ContractAiField>());
  const hasSelectedFile = useRef(false);
  const counter = useRef(0);
  const loading = status === "reading" || status === "reviewing";

  function clear() {
    counter.current++;
    touched.current.clear();
    hasSelectedFile.current = false;
    setStatus("ready");
    setResult(undefined);
    setError("");
    setUpload(undefined);
    setClauses(undefined);
  }

  function edited(field: ContractAiField) {
    touched.current.add(field);
  }

  function fill(reading: ContractReading) {
    if (saving.current) return;
    for (const [name, value] of contractAutofill(form.getValues(), touched.current, reading.fields)) {
      form.setValue(name, value, { shouldDirty: true, shouldValidate: !!form.getFieldState(name).error });
    }
  }

  async function showReading(turn: number, first: ReadingState, remaining?: Promise<ClauseStep>) {
    if (turn === counter.current) {
      setStatus("ready");
      setResult(first);
      fill(first);
      setClauses(remaining ? "pending" : undefined);
    }
    if (!remaining) return;
    // Vẫn chờ lượt cũ kết thúc khi đổi tệp để không chạy hai lượt cùng tài khoản.
    let answer: ClauseResult;
    try {
      let step = await remaining;
      while ("interim" in step) {
        if (turn === counter.current) {
          const current = { ...first, ...step.interim };
          setResult(current);
          fill(current);
        }
        step = await step.next;
      }
      answer = step;
    } catch {
      answer = { success: false, error: "Mất kết nối khi đọc điều khoản. Các ô đã điền vẫn được giữ lại." };
    }
    if (turn !== counter.current) return;
    setClauses(answer);
    if (answer.success) {
      const merged = mergeReadings(first, answer.report.reading);
      setResult(merged);
      fill(merged);
    }
  }

  // Khi đổi tệp hoặc mở lại bản nháp, chờ lượt AI cũ kết thúc và bỏ qua
  // các yêu cầu đã bị thay thế. Mỗi tài khoản chỉ có một lượt AI cùng lúc.
  async function queueReading(turn: number, run: () => Promise<void>) {
    const next = (pending.current ?? Promise.resolve()).then(() => turn === counter.current ? run() : undefined);
    pending.current = next;
    await next;
    if (pending.current === next) pending.current = undefined;
  }

  async function choose(file?: ContractFileChoice) {
    const turn = ++counter.current;
    setError("");
    setResult(undefined);
    setClauses(undefined);
    setUpload(file && { file });
    setStatus("ready");
    form.clearErrors("root");
    if (!file) return;
    const issue = contractUploadIssue(file);
    if (issue) {
      setError(issue);
      return;
    }
    // Chỉ bỏ mặc định nhập tay lần đầu. Sau đó cả ô được điền từ tệp cũng là dữ liệu người lập đang dùng.
    if (!hasSelectedFile.current && !touched.current.has("currency") && !touched.current.has("amount")
        && !form.getValues("amount") && form.getValues("currency") === "VND") {
      form.setValue("currency", "", { shouldDirty: true });
    }
    hasSelectedFile.current = true;
    setStatus("reading");
    await queueReading(turn, () => readFile(file, turn));
  }

  async function readFile(file: ContractFileChoice, turn: number) {
    try {
      const data = contractSourceForm(file);
      data.set("aiRequestId", createRequestId());
      const response = await readNewContractDraft(data);
      if (!response.success) {
        if (turn === counter.current) setError(response.error);
        return;
      }
      const { reading, reviewed, sha256, notice, clauses } = response;
      if (turn === counter.current) setUpload({ file, sha256 });
      await showReading(turn, { ...reading, reviewed, notice, aiAvailable: false }, clauses);
    } catch {
      if (turn === counter.current) setError("Chưa nhận được kết quả đọc. Kiểm tra kết nối rồi chọn lại tệp.");
    } finally {
      if (turn === counter.current) setStatus("ready");
    }
  }

  function sourceForm() {
    if (!upload?.sha256) return;
    const data = contractSourceForm(upload.file);
    data.set("sha256", upload.sha256);
    return data;
  }

  async function read(source: Source, ai = false) {
    const turn = ++counter.current;
    setError("");
    setStatus(ai ? "reviewing" : "reading");
    if (ai) return queueReading(turn, () => readSaved(source, turn, true));
    await readSaved(source, turn, false);
  }

  async function readSaved(source: Source, turn: number, ai: boolean) {
    try {
      const response = await readContractDraft({ ...source, ...(ai ? { aiRequestId: createRequestId() } : {}) });
      if (!response.success) {
        if (counter.current !== turn) return;
        setError(response.error);
        setStatus("ready");
        return;
      }
      const { reading, aiAvailable, reviewed, notice, clauses } = response;
      await showReading(turn, { ...reading, aiAvailable, reviewed, notice }, clauses);
    } catch {
      if (counter.current === turn) {
        setStatus("ready");
        setError("Chưa nhận được kết quả. Giữ nguyên nội dung đang nhập.");
      }
    }
  }

  function accept(name: ContractAiField) {
    const item = result?.fields[name];
    if (!item || saving.current || loading) return;
    edited(name);
    form.setValue(name, item.value, { shouldDirty: true, shouldValidate: true });
  }

  function evidence(name: ContractAiField, value?: string) {
    const item = result?.fields[name];
    return item && <Evidence name={name} item={item} value={value} disabled={form.formState.isSubmitting || loading} accept={() => accept(name)} />;
  }

  function panel(source: Source) {
    return <section className="space-y-2 rounded-xl border bg-muted/30 p-3 text-sm">
      {loading && <p role="status" className="flex items-center gap-2">
        <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />{status === "reading" ? "Đang đọc văn bản…" : "Đang đọc thông tin chung và các bên…"}
      </p>}
      {error && <p role="alert" className="text-negative-ink">{error}</p>}
      {result && <>
        {!loading && <p role="status" className="font-medium"><ReadingSummary reading={result} clauses={clauses} /></p>}
        {!!result.warnings.length && <details>
          <summary className="cursor-pointer font-medium text-muted-foreground">Cần kiểm tra ({result.warnings.length})</summary>
          <ul className="mt-1 list-disc space-y-1 pl-5">{result.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
        </details>}
        {!result.reviewed && result.aiAvailable && clauses !== "pending" && <>
          <ContractAiNotice />
          <Button type="button" variant="outline" tone="info" className="min-h-10"
            disabled={loading || form.formState.isSubmitting} onClick={() => void read(source, true)}>
            <Sparkles aria-hidden />Nhờ AI rà soát
          </Button>
        </>}
        {!result.aiAvailable && !result.reviewed && !result.notice && !clauses &&
          <p className="text-xs text-muted-foreground">Chưa thể dùng AI cho văn bản này.</p>}
      </>}
    </section>;
  }
  const blocked = loading || !!(upload && !upload.sha256);
  return { read, clear, edited, evidence, panel, loading, choose, upload, sourceForm, blocked, error, result, clauses, accept };
}
