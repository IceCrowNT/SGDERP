"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Download, Ellipsis, LayoutTemplate, Save, Settings2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuPortal, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { FormRequiredHint } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Textarea } from "@/components/ui/textarea";
import { saveWorkflowTemplate } from "@/actions/workflow";
import { WorkflowDiagramTemplateSchema, type WorkflowTemplateInput } from "@/lib/validations/workflow";
import { diagramForLegacyTemplate, diagramFromSteps, workflowDesignFileSchema, type WorkflowDesignFile, type WorkflowDiagram } from "@/lib/workflow-diagram";
import { diagramForStorage, verticalDiagram } from "@/lib/workflow-diagram-layout";
import workflowSamples from "@/lib/workflow-samples.json";
import { WorkflowDiagramEditor } from "./WorkflowDiagramEditor";
import type { PersonOption } from "./WorkflowForms";

const samples = workflowDesignFileSchema.array().parse(workflowSamples);

const firstStep: WorkflowTemplateInput["steps"][number] = {
  name: "Duyệt yêu cầu", instructions: "", kind: "APPROVAL",
  assignment: "REQUESTER_DEPARTMENT_HEAD", employeeId: null,
};

export function WorkflowTemplateDesigner({ initial, people, departments, existingCodes, done, onDirtyChange, onSavingChange }: {
  initial?: Omit<WorkflowTemplateInput, "steps"> & { steps: Parameters<typeof diagramFromSteps>[0]; diagram: WorkflowDiagram | null };
  people: PersonOption[];
  departments: { id: number; name: string; code: string }[];
  existingCodes: string[];
  done: (id: number) => void;
  onDirtyChange: (dirty: boolean) => void;
  onSavingChange: (saving: boolean) => void;
}) {
  const [diagram, setDiagram] = useState(() => {
    if (!initial) return diagramFromSteps([firstStep]);
    return initial.diagram ? verticalDiagram(initial.diagram) : diagramForLegacyTemplate(initial.steps);
  });
  const [importRevision, setImportRevision] = useState(0);
  const [code, setCode] = useState(initial?.code ?? "");
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [ownerDepartmentId, setOwnerDepartmentId] = useState(initial?.ownerDepartmentId ?? null);
  const [error, setError] = useState("");
  const [invalidField, setInvalidField] = useState<string | number>();
  const errorId = useId();
  const [dirty, setDirty] = useState(false);
  const [pending, start] = useTransition();
  const [infoOpen, setInfoOpen] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!dirty) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [dirty]);

  function dirtyChange(value: boolean) {
    setDirty(value);
    onDirtyChange(value);
    setInvalidField(undefined);
    setError("");
  }
  function editDiagram(next: WorkflowDiagram) {
    setDiagram(next);
    dirtyChange(true);
  }
  function exportDiagram() {
    const payload = { format: "sdg-workflow-diagram", version: 1, code, name, description, diagram: diagramForStorage(diagram) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = (code.trim() || "so-do-quy-trinh") + ".json";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function loadDesign(design: WorkflowDesignFile, suggestCode = false) {
    if (dirty && !window.confirm("Thay thiết kế đang sửa bằng thiết kế đã chọn?")) return;
    if (!initial?.id) {
      let nextCode = design.code;
      if (suggestCode) {
        let suffix = 2;
        while (existingCodes.includes(nextCode)) nextCode = `${design.code}_${suffix++}`;
      }
      setCode(nextCode);
    }
    setName(design.name);
    setDescription(design.description);
    setImportRevision(revision => revision + 1);
    editDiagram(verticalDiagram(design.diagram));
  }
  async function importDiagram(file: File) {
    try {
      if (file.size > 2 * 1024 * 1024) throw Error("Tệp thiết kế vượt giới hạn 2 MB.");
      const data = workflowDesignFileSchema.safeParse(JSON.parse(await file.text()));
      if (!data.success) throw Error("Chọn tệp JSON đã xuất từ trình thiết kế quy trình.");
      loadDesign(data.data);
    } catch (err) {
      setError(err instanceof SyntaxError ? "Tệp JSON không đọc được." : err instanceof Error ? err.message : "Không thể mở tệp.");
    }
  }
  function save() {
    const input = WorkflowDiagramTemplateSchema.safeParse({ id: initial?.id, version: initial?.version, code, name, description, ownerDepartmentId, diagram: diagramForStorage(diagram) });
    if (!input.success) {
      const issue = input.error.issues[0];
      setInvalidField(issue?.path[0]);
      setError(issue?.message ?? "Kiểm tra thông tin mẫu.");
      if (issue?.path[0] === "code" || issue?.path[0] === "description") setInfoOpen(true);
      if (issue?.path[0] === "name") nameInput.current?.focus();
      return;
    }
    setError("");
    setInvalidField(undefined);
    onSavingChange(true);
    start(async () => {
      try {
        const result = await saveWorkflowTemplate(input.data);
        if (!result.success) {
          setError(result.message);
          return;
        }
        toast.success(result.message);
        done(result.id);
      } catch {
        setError("Chưa xác nhận được kết quả lưu. Hãy kiểm tra kết nối và tải lại danh sách mẫu trước khi thử lại.");
      } finally {
        onSavingChange(false);
      }
    });
  }
  const templateFields = <>
    <label className="flex min-w-0 flex-1 items-center gap-2 md:max-w-lg">
      <span className="sr-only shrink-0 text-sm text-muted-foreground xl:not-sr-only">Tên mẫu <span className="text-destructive" aria-hidden="true">*</span></span>
      <Input ref={nameInput} aria-label="Tên mẫu" value={name} maxLength={255} placeholder="Tên mẫu quy trình" disabled={pending} aria-required
        aria-invalid={invalidField === "name"} aria-describedby={invalidField === "name" ? errorId : undefined}
        className="h-10 font-semibold" onChange={e => { setName(e.target.value); dirtyChange(true); }} />
    </label>
    {dirty && <span title="Có thay đổi chưa lưu" className="size-2 shrink-0 rounded-full bg-chart-warning"><span className="sr-only">Có thay đổi chưa lưu</span></span>}
    <Popover open={infoOpen} onOpenChange={setInfoOpen}>
      <PopoverTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-10 shrink-0" aria-label="Thông tin mẫu" title="Thông tin mẫu"><Settings2 /></Button></PopoverTrigger>
      <PopoverContent className="grid w-80 max-w-[calc(100vw-2rem)] gap-3 p-4" aria-label="Thông tin mẫu">
        <label className="grid gap-1 text-sm"><span>Mã mẫu {!initial?.id && <span className="text-destructive" aria-hidden="true">*</span>}</span>
          <Input aria-label="Mã mẫu" value={code} maxLength={50} readOnly={Boolean(initial?.id)} disabled={pending} aria-required={!initial?.id} aria-invalid={invalidField === "code"} aria-describedby={invalidField === "code" ? errorId : undefined}
            onChange={e => { setCode(e.target.value); dirtyChange(true); }} />
        </label>
        <div className="grid gap-1 text-sm">
          <span>Phòng chủ quản</span>
          <SearchableSelect label="Phòng chủ quản" value={String(ownerDepartmentId ?? "")} disabled={pending}
            searchPlaceholder="Tìm phòng ban…" options={[{ value: "", label: "Chưa gán phòng" },
              ...departments.map(d => ({ value: String(d.id), label: d.name, description: d.code }))]}
            onValueChange={value => { setOwnerDepartmentId(value ? Number(value) : null); dirtyChange(true); }} />
        </div>
        <label className="grid gap-1 text-sm">Mô tả mẫu
          <Textarea value={description} maxLength={4000} disabled={pending} onChange={e => { setDescription(e.target.value); dirtyChange(true); }} />
        </label>
        <FormRequiredHint />
      </PopoverContent>
    </Popover>
  </>;
  const templateActions = <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-10" aria-label="Tùy chọn mẫu" title="Tùy chọn mẫu" disabled={pending}><Ellipsis /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {!initial?.id && <DropdownMenuSub>
          <DropdownMenuSubTrigger><LayoutTemplate />Dùng mẫu tham khảo</DropdownMenuSubTrigger>
          <DropdownMenuPortal><DropdownMenuSubContent className="max-w-[min(19rem,90vw)]">
            {samples.map(sample => <DropdownMenuItem key={sample.code} onSelect={() => loadDesign(sample, true)}>{sample.name}</DropdownMenuItem>)}
          </DropdownMenuSubContent></DropdownMenuPortal>
        </DropdownMenuSub>}
        <DropdownMenuItem onSelect={() => fileInput.current?.click()}><Upload />Nhập thiết kế</DropdownMenuItem>
        <DropdownMenuItem onSelect={exportDiagram}><Download />Xuất thiết kế</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={e => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (file) void importDiagram(file);
    }} />
    <Button tone="info" type="button" disabled={pending} onClick={save} className="h-10" aria-label={pending ? "Đang lưu…" : "Lưu mẫu nháp"}>
      <Save /><span className="sm:hidden">Lưu</span><span className="hidden sm:inline">{pending ? "Đang lưu…" : "Lưu mẫu nháp"}</span>
    </Button>
  </>;
  return (
    <section aria-label="Thiết kế mẫu quy trình" className="flex min-h-0 min-w-0 flex-1 flex-col">
      <WorkflowDiagramEditor key={importRevision} diagram={diagram} people={people} disabled={pending} onChange={editDiagram}
        templateFields={templateFields} templateActions={templateActions}
        validationMessage={error && <p id={errorId} role="alert" className="shrink-0 border-b px-3 py-1.5 text-sm text-destructive">{error}</p>} />
    </section>
  );
}
