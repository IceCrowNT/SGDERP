import { useId, useState, type ReactNode } from "react";
import { CheckCircle2, CornerDownRight, Link2, Merge, PanelLeftClose, PanelLeftOpen, Play, Plus, Redo2, Split, Trash2, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { WORKFLOW_ASSIGNMENT_LABELS } from "@/lib/workflow-labels";
import {
  createDiagramNode, diagramChoices, diagramKindLabels, validateDiagram,
  type DiagramEdge, type DiagramKind, type DiagramNode, type WorkflowDiagram,
} from "@/lib/workflow-diagram";
import { diagramForStorage, DIAGRAM_COLUMN_GAP, DIAGRAM_NODE_HEIGHT, DIAGRAM_NODE_WIDTH, DIAGRAM_ROW_GAP } from "@/lib/workflow-diagram-layout";
import { diagramIcons, paletteMime, WorkflowDiagramCanvas } from "./WorkflowDiagramCanvas";
import { WorkflowFormFieldEditor } from "./WorkflowFormFieldEditor";

import { advanceParallelPreview, analyzeParallelGroups, type ParallelPreview } from "@/lib/workflow-parallel";

type Point = { x: number; y: number };
type Person = { id: number; name: string };
type Props = {
  diagram: WorkflowDiagram;
  people: Person[];
  onChange: (diagram: WorkflowDiagram) => void;
  disabled?: boolean;
  templateFields: ReactNode;
  templateActions: ReactNode;
  validationMessage: ReactNode;
};

const palette: DiagramKind[] = ["START", "TASK", "APPROVAL", "PARALLEL_SPLIT", "PARALLEL_JOIN", "CONDITION", "END"];

function newEdge(from: DiagramNode, to: DiagramNode): DiagramEdge {
  return {
    id: globalThis.crypto?.randomUUID?.() ?? `edge-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    from: from.id, to: to.id, label: from.kind === "APPROVAL" ? "Duyệt" : "",
  };
}

function availablePoint(nodes: DiagramNode[], x: number, startY: number): Point {
  let y = startY;
  while (nodes.some(node => Math.abs(node.x - x) < DIAGRAM_NODE_WIDTH + 12 && Math.abs(node.y - y) < DIAGRAM_NODE_HEIGHT + 12) || y > 24000) {
    y = y + DIAGRAM_ROW_GAP > 24000 ? 32 : y + DIAGRAM_ROW_GAP;
  }
  return { x, y };
}

export function WorkflowDiagramEditor({ diagram, people, onChange, templateFields, templateActions, validationMessage, disabled = false }: Props) {
  const [paletteCollapsed, setPaletteCollapsed] = useState(false);
  const [selection, setSelection] = useState<string | null>(() => diagram.nodes.find(n => n.kind === "APPROVAL" || n.kind === "TASK")?.id ?? null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [editingNode, setEditingNode] = useState(false);
  const [connectFrom, setConnectFrom] = useState<string | null>(null);
  const [check, setCheck] = useState(false);
  const [notice, setNotice] = useState("");
  const [trail, setTrail] = useState<ParallelPreview[]>([]);
  const [history, setHistory] = useState<{ back: WorkflowDiagram[]; forward: WorkflowDiagram[]; last: WorkflowDiagram }>({ back: [], forward: [], last: diagram });
  const fieldId = useId();

  const selected = diagram.nodes.find(node => node.id === selection);
  const selectedEdge = diagram.edges.find(edge => edge.id === selectedEdgeId);
  const simulation = trail.length > 0;
  const previewState = trail.at(-1);
  const activeNodes = diagram.nodes.filter(node => previewState?.active.includes(node.id));
  const issues = check ? validateDiagram(diagramForStorage(diagram)) : [];
  const choices = selected ? diagramChoices(diagram, selected.id) : [];

  const peopleOptions = people.map(p => ({ value: String(p.id), label: p.name }));

  function commit(next: WorkflowDiagram) {
    if (disabled || simulation) return;
    const back = history.last === diagram ? history.back.slice(-39) : [];
    setHistory({ back: [...back, diagram], forward: [], last: next });
    setNotice("");
    onChange(next);
  }

  function undo(redo: boolean) {
    const next = (redo ? history.forward : history.back).at(-1);
    if (!next || history.last !== diagram) return;
    setHistory({
      back: redo ? [...history.back, diagram] : history.back.slice(0, -1),
      forward: redo ? history.forward.slice(0, -1) : [...history.forward, diagram],
      last: next,
    });
    setConnectFrom(null);
    setNotice("");
    onChange(next);
  }

  function subtitle(node: DiagramNode) {
    if (node.kind === "TASK" || node.kind === "APPROVAL") {
      if (node.assignment === "SPECIFIC_EMPLOYEE") return people.find(p => p.id === node.employeeId)?.name ?? "Chọn nhân sự";
      return WORKFLOW_ASSIGNMENT_LABELS[node.assignment];
    }
    if (node.kind === "PARALLEL_SPLIT") return "Mở tất cả các nhánh";
    if (node.kind === "PARALLEL_JOIN") return "Đủ các nhánh mới đi tiếp";
    if (node.kind === "CONDITION") return "Chọn theo điều kiện";
    return node.kind === "END" ? (node.endStatus === "REJECTED" ? "Hồ sơ bị từ chối" : "Trả kết quả") : "Mở hồ sơ";
  }

  function add(kind: DiagramKind, position?: Point, context?: { sourceId?: string; edgeId?: string }) {
    if (simulation || cannotAdd(kind)) return;
    const { sourceId, edgeId } = context ?? {};
    const exactEdge = diagram.edges.find(edge => edge.id === edgeId);
    const anchor = diagram.nodes.find(n => n.id === (exactEdge?.from ?? sourceId)) ?? selected ?? diagram.nodes.find(n => n.kind === "START");
    const outgoing = exactEdge ? [exactEdge] : anchor ? diagramChoices(diagram, anchor.id) : [];
    const incoming = anchor?.kind === "END" ? diagram.edges.filter(edge => edge.to === anchor.id) : [];
    let nodes = diagram.nodes;
    let point = position;
    if (!point) {
      let x = anchor?.x ?? 32;
      const maxX = Math.min(0, ...nodes.map(node => node.x)) + 24000;
      let y = anchor ? anchor.y + DIAGRAM_ROW_GAP : 40;
      // In a linked path, open a row between the two steps. Keep custom column positions.
      const target = anchor?.kind === "END" && incoming.length === 1 ? anchor :
        outgoing.length === 1 ? nodes.find(n => n.id === outgoing[0].to) : undefined;
      if (exactEdge && target && anchor && target.y <= anchor.y) {
        // Return paths run outside the intervening rows. Keep the new step in that lane.
        const neighbors = nodes.filter(n => n.y <= anchor.y + DIAGRAM_NODE_HEIGHT && n.y + DIAGRAM_NODE_HEIGHT >= target.y);
        x = Math.min(maxX, Math.max(...neighbors.map(n => n.x)) + DIAGRAM_COLUMN_GAP);
        y = Math.round((anchor.y + target.y) / 2);
      } else if (kind !== "START" && kind !== "END" && anchor && target && target.y >= anchor.y) {
        // On a fork stay in the chosen destination column. On a merge keep the source column.
        if (exactEdge && target.kind !== "PARALLEL_JOIN") {
          const forwardSources = nodes.filter(n => n.y < target.y && diagram.edges.some(edge => edge.from === n.id && edge.to === target.id));
          if (anchor.kind === "PARALLEL_SPLIT" || forwardSources.length <= 1) x = target.x;
        }
        if (target === anchor) y = target.y;
        const room = y + DIAGRAM_ROW_GAP - target.y;
        if (room > 0 && nodes.every(n => n.y < target.y || n.y + room <= 24000)) {
          nodes = nodes.map(n => {
            const sameRow = n.y === target.y && (!exactEdge || n.id === target.id || Math.abs(n.x - x) < DIAGRAM_NODE_WIDTH + 12);
            return (sameRow || n.y > target.y) && (target === anchor || n.id !== anchor.id) ? { ...n, y: n.y + room } : n;
          });
        }
      }
      // Place extra branch endings alongside the next row so both targets stay in reach.
      const branchX = kind === "END" && outgoing.length ? Math.min(maxX, x + DIAGRAM_NODE_WIDTH + 80) : x;
      point = availablePoint(nodes, branchX, y);
    }
    const node = createDiagramNode(kind, point.x, point.y);
    let edges = diagram.edges;
    // A click inserts in the selected path. Dropping on the canvas creates a free-standing step.
    if (!position && kind !== "START") {
      if (anchor && anchor.kind !== "END" && kind !== "END" && outgoing.length === 1) {
        const target = diagram.nodes.find(n => n.id === outgoing[0].to);
        if (target) edges = edges.map(edge => edge.id === outgoing[0].id ? { ...edge, to: node.id } : edge).concat(newEdge(node, target));
      } else if (anchor && anchor.kind !== "END" && (!outgoing.length || sourceId)) {
        const edge = newEdge(anchor, node);
        if (outgoing.length) edge.label = `Nhánh ${outgoing.length + 1}`;
        edges = [...edges, edge];
      } else if (anchor?.kind === "END" && kind !== "END") {
        if (incoming.length === 1) edges = edges.map(edge => edge.id === incoming[0].id ? { ...edge, to: node.id } : edge).concat(newEdge(node, anchor));
      }
    }
    if (edges.length > 256) { setNotice("Sơ đồ đã đủ 256 đường nối."); return; }
    commit({ ...diagram, nodes: [...nodes, node], edges });
    setConnectFrom(null);
    openNode(node.id);
  }

  function patchNode(node: DiagramNode, patch: Partial<DiagramNode>) {
    commit({ ...diagram, nodes: diagram.nodes.map(n => n.id === node.id ? { ...n, ...patch } : n) });
  }

  function removeNode(id: string) {
    const nodes = diagram.nodes.filter(n => n.id !== id).map(node => node.joinId === id ? { ...node, joinId: undefined } : node);
    commit({ ...diagram, nodes, edges: diagram.edges.filter(e => e.from !== id && e.to !== id) });
    setSelectedEdgeId(null);
    setSelection(null);
    setConnectFrom(null);
  }

  function openEdge(id: string) {
    setSelectedEdgeId(id);
    setSelection(null);
    setEditingNode(true);
    setConnectFrom(null);
  }

  function removeEdge(id: string) {
    commit({ ...diagram, edges: diagram.edges.filter(edge => edge.id !== id) });
    setSelectedEdgeId(null);
    setEditingNode(false);
  }

  function openNode(id: string) {
    setSelectedEdgeId(null);
    setSelection(id);
    setEditingNode(true);
    setConnectFrom(null);
  }

  function startConnection(id: string) {
    setSelectedEdgeId(null);
    setSelection(id);
    setEditingNode(false);
    setConnectFrom(id);
    setNotice("");
  }

  function select(node: DiagramNode) {
    if (disabled || simulation) return;
    if (connectFrom) connect(connectFrom, node.id);
    else openNode(node.id);
  }

  function connect(fromId: string, toId: string) {
    if (disabled || simulation) return;
    const from = diagram.nodes.find(n => n.id === fromId);
    const node = diagram.nodes.find(n => n.id === toId);
    if (!from || !node || from.kind === "END") return;
    if (from.kind === "START" && diagramChoices(diagram, from.id).length) {
      setNotice("Bỏ đường nối hiện tại của bước bắt đầu trước khi nối lại.");
      return;
    }
    if (node.kind === "START" || node.id === from.id) { setNotice("Chọn một bước đích khác điểm bắt đầu và bước nguồn."); return; }
    if (diagram.edges.some(e => e.from === from.id && e.to === node.id)) { setNotice("Hai bước này đã có đường nối cùng chiều."); return; }
    if (diagram.edges.length >= 256) { setNotice("Sơ đồ đã đủ 256 đường nối."); return; }
    const siblings = diagramChoices(diagram, from.id);
    const edge = newEdge(from, node);
    if (from.kind === "CONDITION" || siblings.length) {
      edge.label = from.kind === "APPROVAL" && siblings.length === 1 ? "Từ chối" : `Nhánh ${siblings.length + 1}`;
      if (from.kind === "CONDITION" && !siblings.some(e => e.isDefault)) edge.isDefault = true;
    }
    const edges = diagram.edges.map(e => siblings.length === 1 && e.id === siblings[0].id && !e.label ? { ...e, label: "Nhánh 1" } : e);
    commit({ ...diagram, edges: [...edges, edge] });
    openNode(from.id);
  }

  function patchEdge(edge: DiagramEdge, patch: Partial<DiagramEdge>) {
    commit({ ...diagram, edges: diagram.edges.map(e => {
      if (e.id === edge.id) return { ...e, ...patch };
      if (patch.isDefault && e.from === edge.from) return { ...e, isDefault: false };
      return e;
    }) });
  }

  function requiredFieldsOption(source: DiagramNode, edge: DiagramEdge) {
    const requiresFields = source.formFields?.some(field => field.required);
    if (!edge.skipRequiredFields && !requiresFields && !source.qrSignature) return null;
    if (diagram.nodes.some(node => node.id === edge.to && node.kind === "END" && node.endStatus === "REJECTED")) return null;
    return <Label className="flex min-h-9 items-center gap-2 text-sm font-normal">
      <Checkbox disabled={disabled} checked={Boolean(edge.skipRequiredFields)}
        onCheckedChange={checked => patchEdge(edge, { skipRequiredFields: checked === true })}/>
      {source.qrSignature
        ? (requiresFields ? "Bỏ qua ký QR và các trường bắt buộc cho nhánh này" : "Bỏ qua ký QR cho nhánh này")
        : "Cho chuyển khi chưa điền đủ biểu mẫu"}
    </Label>;
  }

  function preview() {
    setConnectFrom(null);
    setNotice("");
    setCheck(true);
    if (validateDiagram(diagramForStorage(diagram)).length) return;
    setTrail([{ active: [diagram.nodes.find(n => n.kind === "START")!.id], arrived: {} }]);
  }

  const canUndo = !disabled && !simulation && diagram === history.last && history.back.length > 0;
  const canRedo = !disabled && !simulation && diagram === history.last && history.forward.length > 0;
  const isPersonStep = selected?.kind === "TASK" || selected?.kind === "APPROVAL";
  const edgeSource = diagram.nodes.find(n => n.id === selectedEdge?.from);
  const edgeInspector = selectedEdge && edgeSource && <aside className="space-y-3 p-3" aria-label="Thuộc tính đường nối">
    <div className="flex items-center justify-between gap-2">
      <h4 className="font-semibold">Đường nối</h4>
      <Button type="button" variant="ghost" size="icon" aria-label="Đóng thuộc tính đường nối" onClick={() => setEditingNode(false)}><X /></Button>
    </div>
    <p className="break-words text-sm">{edgeSource.name} → {diagram.nodes.find(n => n.id === selectedEdge.to)?.name}</p>
    <div className="space-y-1">
      <Label htmlFor={fieldId + "-edge-label"}>Nhãn đường nối</Label>
      <Input id={fieldId + "-edge-label"} maxLength={160} value={selectedEdge.label} disabled={disabled} onChange={e => patchEdge(selectedEdge, { label: e.target.value })}/>
    </div>
    {(edgeSource.kind === "TASK" || edgeSource.kind === "APPROVAL" || selectedEdge.requiredNoteLabel) && <div className="space-y-1">
      <Label htmlFor={fieldId + "-edge-note"}>Tên thông tin bắt buộc khi chuyển bước</Label>
      <Input id={fieldId + "-edge-note"} placeholder="Ví dụ: Mã vận đơn" maxLength={160} value={selectedEdge.requiredNoteLabel ?? ""} disabled={disabled}
        onChange={e => patchEdge(selectedEdge, { requiredNoteLabel: e.target.value.trim() ? e.target.value : undefined })}/>
      {requiredFieldsOption(edgeSource, selectedEdge)}
    </div>}
    {edgeSource.kind === "CONDITION" && <Button type="button" aria-pressed={Boolean(selectedEdge.isDefault)} variant="outline" disabled={disabled}
      onClick={() => patchEdge(selectedEdge, { isDefault: true })}>Nhánh mặc định</Button>}
    <Button type="button" variant="outline" disabled={disabled} onClick={() => removeEdge(selectedEdge.id)}>Bỏ đường nối</Button>
  </aside>;
  const nodeEditor = editingNode && !connectFrom && !simulation && edgeInspector ? edgeInspector : editingNode && !connectFrom && !simulation && selected ? <aside className="space-y-3 p-3" aria-label="Thuộc tính bước">
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-semibold">{diagramKindLabels[selected.kind]}</h4>
        <Button type="button" variant="ghost" size="icon" className="ml-auto" disabled={disabled} aria-label="Xóa bước đang chọn"
          title="Xóa bước đang chọn" onClick={() => removeNode(selected.id)}><Trash2 /></Button>
        <Button type="button" variant="ghost" size="icon" aria-label="Đóng thuộc tính bước" onClick={() => setEditingNode(false)}><X /></Button>
      </div>
      <div className="space-y-1">
        <Label htmlFor={fieldId + "-name"}>Tên bước <span aria-hidden="true">*</span></Label>
        <Input id={fieldId + "-name"} value={selected.name} maxLength={255} aria-required="true" disabled={disabled} onChange={e => patchNode(selected, { name: e.target.value })} />
      </div>
      {selected.kind === "PARALLEL_SPLIT" && <div className="space-y-2">
        <Label>Chờ tất cả tại</Label>
        <SearchableSelect label="Điểm chờ tất cả" placeholder="Chọn điểm hợp các nhánh" value={selected.joinId ?? ""}
          options={diagram.nodes.filter(n => n.kind === "PARALLEL_JOIN").map(n => ({ value: n.id, label: n.name }))}
          disabled={disabled} onValueChange={joinId => patchNode(selected, { joinId })} />
        <p className="text-xs text-muted-foreground">Tất cả nhánh chạy đồng thời và quay về điểm này. Đường nối sau điểm chờ xác định bước tiếp theo.</p>
      </div>}
      {isPersonStep && <div className="space-y-2">
        <Label htmlFor={fieldId + "-assignment"}>Người xử lý</Label>
        <Select value={selected.assignment} disabled={disabled}
          onValueChange={value => patchNode(selected, { assignment: value as DiagramNode["assignment"], employeeId: null })}>
          <SelectTrigger id={fieldId + "-assignment"} className="h-auto min-h-10 w-full whitespace-normal text-left *:data-[slot=select-value]:line-clamp-none"
            aria-describedby={selected.assignment === "PREVIOUS_ACTOR" ? fieldId + "-assignment-hint" : undefined}><SelectValue /></SelectTrigger>
          <SelectContent>{Object.entries(WORKFLOW_ASSIGNMENT_LABELS).map(([value, label]) =>
            <SelectItem key={value} value={value}>{label}</SelectItem>
          )}</SelectContent>
        </Select>
        {selected.assignment === "PREVIOUS_ACTOR" && <p id={fieldId + "-assignment-hint"} className="text-sm text-muted-foreground">
          Khi chuyển đến bước này, người xử lý bước trước chọn phòng ban và nhân sự. Nếu đây là bước đầu, người gửi chọn khi gửi hồ sơ.
        </p>}
        {selected.assignment === "SPECIFIC_EMPLOYEE" && <SearchableSelect label="Nhân sự cụ thể" placeholder="Chọn nhân sự" options={peopleOptions}
          value={selected.employeeId ? String(selected.employeeId) : ""} disabled={disabled}
          onValueChange={value => patchNode(selected, { employeeId: Number(value) })}/>}
        <div className="space-y-1">
          <Label htmlFor={fieldId + "-qr-signature"} className="flex min-h-10 items-center gap-2">
            <Checkbox id={fieldId + "-qr-signature"} checked={Boolean(selected.qrSignature)} disabled={disabled}
              aria-describedby={fieldId + "-qr-hint"}
              onCheckedChange={checked => patchNode(selected, { qrSignature: checked === true })} />
            Ký xác nhận bằng QR nhân sự
          </Label>
          <p id={fieldId + "-qr-hint"} className="text-xs text-muted-foreground">
            Phiếu ghi QR, họ tên và thời điểm của người thực sự ký tại bước này.
          </p>
        </div>
      </div>}
      <div className="space-y-1">
        <Label htmlFor={fieldId + "-instructions"}>{selected.kind === "CONDITION" ? "Điều kiện xét" : "Hướng dẫn"}</Label>
        <Textarea id={fieldId + "-instructions"} rows={2} value={selected.instructions} maxLength={2000} disabled={disabled}
          onChange={e => patchNode(selected, { instructions: e.target.value })}/>
      </div>
      {selected.kind === "END" && <div className="space-y-1">
        <Label>Trạng thái kết thúc</Label>
        <SearchableSelect label="Trạng thái kết thúc" value={selected.endStatus ?? "COMPLETED"} disabled={disabled}
          options={[{ value: "COMPLETED", label: "Hoàn thành" }, { value: "REJECTED", label: "Từ chối" }]}
          onValueChange={value => patchNode(selected, { endStatus: value === "REJECTED" ? "REJECTED" : "COMPLETED" })}/>
      </div>}
      {selected.kind !== "START" && <div className="space-y-1">
        <Label htmlFor={fieldId + "-output"}>Đầu ra</Label>
        <Textarea id={fieldId + "-output"} rows={2} maxLength={2000} value={selected.output} disabled={disabled}
          onChange={e => patchNode(selected, { output: e.target.value })}/>
      </div>}
      {(selected.kind === "START" || isPersonStep) && <WorkflowFormFieldEditor key={selected.id}
        startForm={selected.kind === "START"} title={selected.kind === "START" ? "Phiếu khởi tạo" : "Biểu mẫu tại bước"} fields={selected.formFields ?? []}
        disabled={disabled} onChange={formFields => patchNode(selected, { formFields })} />}
      {selected.kind !== "END" && <div className="space-y-2 border-t pt-3">
        <div className="flex items-center justify-between gap-1">
          <span className="text-sm font-medium">Bước tiếp theo</span>
          <Button type="button" variant="outline" size="sm" disabled={disabled || (selected.kind === "START" && choices.length > 0)} onClick={() => startConnection(selected.id)}><Link2/>Nối bước</Button>
        </div>
        {choices.map(edge => <div key={edge.id} className="space-y-2 rounded-md bg-muted/50 p-2">
          <div className="flex items-center justify-between gap-1">
            <span className="min-w-0 break-words text-sm">{diagram.nodes.find(n => n.id === edge.to)?.name}</span>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Bỏ nối đến ${diagram.nodes.find(n => n.id === edge.to)?.name}`} disabled={disabled}
              onClick={() => commit({ ...diagram, edges: diagram.edges.filter(e => e.id !== edge.id) })}><X /></Button>
          </div>
          <Input aria-label={`Nhãn đường nối đến ${diagram.nodes.find(n => n.id === edge.to)?.name}`} placeholder="Nhãn đường nối" maxLength={160}
            value={edge.label} disabled={disabled} onChange={e => patchEdge(edge, { label: e.target.value })}/>
          {(selected.kind === "TASK" || selected.kind === "APPROVAL" || edge.requiredNoteLabel) && <details className="text-sm">
            <summary className="cursor-pointer break-words">{edge.requiredNoteLabel ? `Bắt buộc nhập · ${edge.requiredNoteLabel}` : "Yêu cầu nhập khi chọn nhánh"}</summary>
            <Label className="mt-2" htmlFor={fieldId + edge.id}>Tên thông tin cần nhập</Label>
            <Input id={fieldId + edge.id} className="mt-1" placeholder="Ví dụ: Mã vận đơn" maxLength={160}
              value={edge.requiredNoteLabel ?? ""} disabled={disabled}
              onChange={e => patchEdge(edge, { requiredNoteLabel: e.target.value.trim() ? e.target.value : undefined })}/>
            {requiredFieldsOption(selected, edge)}
          </details>}
          {selected.kind === "CONDITION" && <Button type="button" aria-pressed={Boolean(edge.isDefault)} variant={edge.isDefault ? "secondary" : "outline"} size="sm"
            disabled={disabled} onClick={() => patchEdge(edge, { isDefault: true })}>{edge.isDefault ? <CheckCircle2/> : <Plus/>}Nhánh mặc định</Button>}
        </div>)}
      </div>}
    </aside> : null;
  function cannotAdd(kind: DiagramKind) {
    return disabled || diagram.nodes.length >= 64 || (kind === "START" && diagram.nodes.some(n => n.kind === "START"));
  }
  return (
    <section aria-label="Thiết kế sơ đồ" className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <header className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b bg-background px-2 py-2 md:flex-nowrap md:pr-14">
        <div className="flex w-full min-w-0 items-center gap-2 pr-12 md:w-auto md:flex-1 md:pr-0">{templateFields}</div>
        <div className="flex min-w-0 flex-1 items-center gap-0.5 md:flex-none">
          {!simulation && <DropdownMenu>
            <DropdownMenuTrigger asChild><Button className="size-10 md:hidden" type="button" variant="outline" size="icon" aria-label="Thêm khối" title="Thêm khối" disabled={disabled}><Plus /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="start" aria-label="Thư viện khối">
              {palette.map(kind => {
                const Icon = diagramIcons[kind];
                return <DropdownMenuItem key={kind} className="min-h-10" disabled={cannotAdd(kind)} onSelect={() => add(kind)}><Icon />{diagramKindLabels[kind]}</DropdownMenuItem>;
              })}
            </DropdownMenuContent>
          </DropdownMenu>}
          <Button type="button" variant="ghost" size="icon" className="size-10" aria-label="Hoàn tác" title="Hoàn tác" disabled={!canUndo} onClick={() => undo(false)}><Undo2 /></Button>
          <Button type="button" variant="ghost" size="icon" className="size-10" aria-label="Làm lại" title="Làm lại" disabled={!canRedo} onClick={() => undo(true)}><Redo2 /></Button>
          <Button type="button" variant="ghost" size="sm" className="h-10 min-w-10" aria-label="Kiểm tra" title="Kiểm tra" disabled={disabled || simulation} onClick={() => { setCheck(true); setNotice(""); }}><CheckCircle2 /><span className="hidden lg:inline">Kiểm tra</span></Button>
          {simulation
            ? <Button type="button" variant="secondary" size="sm" className="h-10 min-w-10" aria-label="Thoát mô phỏng" title="Thoát mô phỏng" onClick={() => { setTrail([]); setCheck(false); }}><X /><span className="hidden lg:inline">Thoát mô phỏng</span></Button>
            : <Button type="button" variant="secondary" size="sm" className="h-10 min-w-10" aria-label="Mô phỏng" title="Mô phỏng" disabled={disabled} onClick={preview}><Play /><span className="hidden lg:inline">Mô phỏng</span></Button>}
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1">{templateActions}</div>
      </header>
      {validationMessage}
      {check && !simulation && <div role="status" className="max-h-24 shrink-0 overflow-y-auto border-b px-3 py-1.5 text-sm">
        {issues.length ? <ul className="list-disc space-y-1 pl-5 text-destructive">{issues.map(issue => <li key={issue}>{issue}</li>)}</ul> : "Sơ đồ hợp lệ."}
      </div>}
      {connectFrom && !simulation && <div role="status" className="flex shrink-0 items-center justify-between gap-2 border-b bg-muted/50 px-3 text-sm">
        Chọn bước đích trên sơ đồ để nối từ “{diagram.nodes.find(n => n.id === connectFrom)?.name}”.
        <Button type="button" variant="ghost" onClick={() => { setConnectFrom(null); setNotice(""); }}>Hủy nối</Button>
      </div>}
      {notice && <p role="status" className="shrink-0 border-b px-3 py-1.5 text-sm text-destructive">{notice}</p>}
      <div className="flex min-h-0 min-w-0 flex-1">
        {!simulation && <aside aria-label="Thư viện khối" className={cn("hidden shrink-0 flex-col overflow-y-auto border-r bg-background p-1.5 md:flex", paletteCollapsed ? "w-14" : "w-44")}>
          <div className={cn("mb-1 flex items-center", paletteCollapsed ? "justify-center" : "justify-between pl-2")}>
            {!paletteCollapsed && <h3 className="text-sm font-semibold">Thư viện khối</h3>}
            <Button type="button" size="icon" variant="ghost" aria-expanded={!paletteCollapsed} onClick={() => setPaletteCollapsed(!paletteCollapsed)}
              aria-label={paletteCollapsed ? "Mở rộng thư viện khối" : "Thu gọn thư viện khối"} title={paletteCollapsed ? "Mở rộng thư viện khối" : "Thu gọn thư viện khối"}>
              {paletteCollapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            </Button>
          </div>
          {palette.map(kind => {
            const collapsedGatewayIcon = kind === "PARALLEL_SPLIT" ? Split : kind === "PARALLEL_JOIN" ? Merge : null;
            const Icon = (paletteCollapsed && collapsedGatewayIcon) || diagramIcons[kind];
            const blocked = cannotAdd(kind);
            return <Button key={kind} type="button" variant="ghost" className={cn("h-10 shrink-0", paletteCollapsed ? "w-10 px-0" : "justify-start px-2.5")}
              aria-label={`Thêm khối ${diagramKindLabels[kind]}`} title={`Thêm hoặc kéo khối ${diagramKindLabels[kind]} vào sơ đồ`}
              draggable={!blocked} disabled={blocked} onDragStart={event => { event.dataTransfer.setData(paletteMime, kind); event.dataTransfer.effectAllowed = "copy"; }}
              onClick={() => add(kind)}><Icon aria-hidden="true" />{!paletteCollapsed && diagramKindLabels[kind]}</Button>;
          })}
        </aside>}
        <div data-workflow-drawing-area className="flex min-h-0 min-w-0 flex-1 flex-col lg:flex-row">
          <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
            <WorkflowDiagramCanvas diagram={diagram} selectedId={simulation ? null : selection} progress={previewState ? {
                nodes: new Map<string, { state: "current" | "done"; label: string }>([...activeNodes.map(n => [n.id, { state: "current" as const, label: "Đang xử lý" }] as const),
                  ...analyzeParallelGroups(diagram).groups.filter(g => previewState.arrived[g.joinId]).map(g => [g.joinId,
                    { state: previewState.arrived[g.joinId].length === g.branches.length ? "done" as const : "current" as const,
                      label: `${previewState.arrived[g.joinId].length}/${g.branches.length} nhánh đã xong` }] as const)]),
                followedEdgeIds: new Set<string>(),
              } : undefined}
              connectFrom={connectFrom} disabled={disabled || simulation} stepSubtitle={subtitle} onSelect={select}
              workspace onRename={(id, name) => {
                const node = diagram.nodes.find(n => n.id === id);
                if (node) patchNode(node, { name });
              }} onStartConnection={startConnection} onConnect={connect}
              onDismissEditor={() => setEditingNode(false)} onDropKind={add} onSelectEdge={openEdge} selectedEdgeId={selectedEdgeId}
              onAppend={sourceId => add("TASK", undefined, { sourceId })} onInsert={edgeId => add("TASK", undefined, { edgeId })}
              onRemoveNode={removeNode} onRemoveEdge={removeEdge} onEditNode={openNode}
              onMove={(id, point) => {
                const node = diagram.nodes.find(n => n.id === id);
                if (node && (point.x !== node.x || point.y !== node.y)) patchNode(node, point);
              }}/>
          </div>
          {nodeEditor && <div className="max-h-[46%] shrink-0 overflow-y-auto overscroll-contain border-t bg-background lg:max-h-none lg:w-72 lg:border-t-0 lg:border-l">{nodeEditor}</div>}
          {simulation && previewState ? <aside aria-label="Mô phỏng" className="max-h-[46%] shrink-0 space-y-3 overflow-y-auto overscroll-contain border-t bg-background p-3 lg:max-h-none lg:w-72 lg:border-t-0 lg:border-l">
            <p className="text-sm font-semibold">Mô phỏng đường đi</p>
            <p className="text-xs text-muted-foreground">Mỗi nhánh xử lý độc lập. Chọn kết quả tại nhánh muốn thực hiện.</p>
            {analyzeParallelGroups(diagram).groups.filter(g => previewState.arrived[g.joinId]).map(group =>
              <p key={group.joinId} role="status" className="text-sm">{diagram.nodes.find(n => n.id === group.joinId)?.name} · {previewState.arrived[group.joinId].length}/{group.branches.length} nhánh đã xong</p>)}
            {activeNodes.map(active => <section key={active.id} className="space-y-2 border-t pt-3" aria-label={`Mô phỏng ${active.name}`}>
              <h4 className="font-medium">{active.name}</h4>
              <p className="text-sm text-muted-foreground">{subtitle(active)}</p>
              {active.instructions && <p className="whitespace-pre-wrap break-words text-sm">{active.instructions}</p>}
              {active.output && <p className="break-words text-sm">Đầu ra · {active.output}</p>}
              {diagramChoices(diagram, active.id).map(edge => <Button key={edge.id} variant="outline" type="button" className="h-auto min-h-10 w-full justify-start whitespace-normal text-left"
                onClick={() => setTrail([...trail, advanceParallelPreview(diagram, previewState, edge.id)])}><CornerDownRight/>{edge.label || "Tiếp tục"} · {diagram.nodes.find(n => n.id === edge.to)?.name}</Button>)}
            </section>)}
            {trail.length > 1 && <Button type="button" variant="ghost" onClick={() => setTrail(trail.slice(0, -1))}><Undo2/>Quay lại một bước</Button>}
          </aside> : null}
        </div>
      </div>
    </section>
  );
}
