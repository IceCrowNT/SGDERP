import { Fragment, useMemo, useState } from "react";
import { Ban, Check, ChevronDown, ChevronRight, Copy, FilePlus2, GitBranch, MoreHorizontal, Pencil, Plus, Search, Trash2 } from "lucide-react";
import type { getWorkflowWorkspace } from "@/actions/workflow";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyPanel } from "@/components/ui/feature-overview";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { matchesSearchText } from "@/lib/search-text";
import type { WorkflowCatalogFilter } from "@/lib/workflow-navigation";
import type { WorkflowTemplateCommand } from "@/lib/validations/workflow";
import { cn } from "@/lib/utils";
import { diagramForLegacyTemplate } from "@/lib/workflow-diagram";
import { WORKFLOW_STATUS } from "@/lib/workflow-labels";
import { WorkflowRunDiagram, templateNodeSubtitle } from "./WorkflowRunDiagram";

type Workspace = Extract<Awaited<ReturnType<typeof getWorkflowWorkspace>>, { success: true }>;
type Template = Workspace["templates"][number];
const statusFilters = {
  ACTIVE: "Đang dùng và nháp",
  PUBLISHED: "Đang phát hành",
  DRAFT: "Có bản nháp",
  RETIRED: "Đã ngừng dùng",
  ALL: "Tất cả trạng thái",
} as const;
type CatalogProps = {
  templates: Template[];
  people: Workspace["people"];
  canDesign: boolean;
  canCreate: boolean;
  ready: boolean;
  initialTemplateId?: number;
  initialFilter?: WorkflowCatalogFilter;
  onFilterChange: (value: WorkflowCatalogFilter, linkedId?: number) => void;
  onCreateTemplate: () => void;
  onUseTemplate: (id: number, filters: WorkflowCatalogFilter) => void;
  onEdit: (template: Template) => void;
  onCommand: (template: Template, command: WorkflowTemplateCommand) => void;
};

function groupTemplates(templates: Template[]) {
  const byCode = new Map<string, Template[]>();
  for (const template of templates) {
    const versions = byCode.get(template.code);
    if (versions) versions.push(template);
    else byCode.set(template.code, [template]);
  }
  return Array.from(byCode, ([code, versions]) => {
    versions.sort((a, b) => b.revision - a.revision);
    const published = versions.find(version => version.status === "PUBLISHED");
    const drafts = versions.filter(version => version.status === "DRAFT");
    return { code, versions, published, drafts };
  });
}

function VersionDetail({ versions, template, rowName, people, canDesign, ready, onEdit, onCommand, onSelect, openDiagram }: {
  versions: Template[];
  template: Template;
  rowName: string;
  onSelect: (id: number) => void;
  openDiagram: boolean;
} & Pick<CatalogProps, "people" | "canDesign" | "ready" | "onEdit" | "onCommand">) {
  const [showDiagram, setShowDiagram] = useState(openDiagram);
  const diagramId = `workflow-template-diagram-${template.id}`;
  return <section id={`workflow-template-${template.id}`} aria-label={`${template.name} · v${template.revision}`}
    className="min-w-0 scroll-mt-24 space-y-3 border-t bg-muted/25 px-3 py-4 sm:px-5">
    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
      {versions.length > 1 ? <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="text-sm font-medium">Phiên bản</span>
        <SearchableSelect label="Phiên bản mẫu" className="w-full sm:w-auto" disabled={!ready}
          value={String(template.id)} onValueChange={value => onSelect(Number(value))} searchPlaceholder="Tìm phiên bản…"
          options={versions.map(version => ({
            value: String(version.id), label: `v${version.revision} · ${WORKFLOW_STATUS[version.status]}`,
            description: version.name !== rowName ? version.name : undefined, keywords: version.name,
          }))} />
      </div> : <p className="text-sm font-medium">Phiên bản v{template.revision} · {WORKFLOW_STATUS[template.status]}</p>}
      {canDesign && <div className="flex flex-wrap items-center gap-2">
        {template.status === "DRAFT" && <>
          <Button type="button" variant="outline" className="min-h-10" disabled={!ready} onClick={() => onEdit(template)}>
            <Pencil aria-hidden="true" />Sửa bản nháp
          </Button>
          <Button type="button" tone="positive" className="min-h-10" disabled={!ready} onClick={() => onCommand(template, "PUBLISH")}>
            <Check aria-hidden="true" />Phát hành v{template.revision}
          </Button>
        </>}
        {template.status !== "DRAFT" && <Button type="button" variant="outline" className="min-h-10" disabled={!ready} onClick={() => onCommand(template, "COPY")}>
          <Copy aria-hidden="true" />Tạo phiên bản mới
        </Button>}
        {(template.status !== "RETIRED" || template.canDelete) && <DropdownMenu>
          <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon-lg" disabled={!ready} aria-label={`Thao tác với phiên bản v${template.revision}`}>
            <MoreHorizontal aria-hidden="true" />
          </Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {template.status === "DRAFT" && <DropdownMenuItem className="min-h-10" onSelect={() => onCommand(template, "COPY")}>
              <Copy aria-hidden="true" />Tạo phiên bản mới
            </DropdownMenuItem>}
            {template.status === "PUBLISHED" && <DropdownMenuItem className="min-h-10" onSelect={() => onCommand(template, "RETIRE")}>
              <Ban aria-hidden="true" />Ngừng dùng
            </DropdownMenuItem>}
            {template.canDelete && <DropdownMenuItem className="min-h-10" variant="destructive" onSelect={() => onCommand(template, "DELETE")}>
              <Trash2 aria-hidden="true" />Xóa vĩnh viễn
            </DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>}
      </div>}
    </div>
    <p className="text-sm"><span className="text-muted-foreground">Phòng chủ quản · </span>{template.ownerDepartmentName ?? "Chưa gán phòng"}</p>
    {template.description && <p className="max-w-prose whitespace-pre-line break-words text-sm text-muted-foreground">{template.description}</p>}
    <Button type="button" variant="ghost" className="min-h-10" disabled={!ready} aria-expanded={showDiagram}
      aria-controls={showDiagram ? diagramId : undefined} onClick={() => setShowDiagram(open => !open)}>
      <GitBranch aria-hidden="true" />{showDiagram ? "Thu gọn sơ đồ" : "Xem sơ đồ"} · {template.diagram ? `${template.diagram.nodes.length} khối` : `${template.steps.length} bước`}
    </Button>
    {showDiagram && <div id={diagramId} className="min-w-0">
      <WorkflowRunDiagram key={template.id} fitToWidth diagram={template.diagram ?? diagramForLegacyTemplate(template.steps)}
        subtitle={node => templateNodeSubtitle(node, people.find(person => person.id === node.employeeId)?.name
          ?? template.steps.find(step => step.employeeId === node.employeeId)?.employeeName)} />
    </div>}
  </section>;
}

export function WorkflowTemplateCatalog({
  templates, people, canDesign, canCreate, ready, initialTemplateId, initialFilter, onFilterChange, onCreateTemplate, onUseTemplate, onEdit, onCommand,
}: CatalogProps) {
  const [query, setQuery] = useState(initialFilter?.query ?? "");
  const groups = useMemo(() => groupTemplates(templates), [templates]);
  const [filter, setFilter] = useState<keyof typeof statusFilters>(() => {
    if (!canDesign) return "ACTIVE";
    const status = initialFilter?.status ?? "ACTIVE";
    if (status === "ACTIVE" && initialTemplateId && groups.some(group =>
      !group.published && !group.drafts.length && group.versions.some(version => version.id === initialTemplateId)
    )) return "RETIRED";
    return status;
  });
  const [selectedId, setSelectedId] = useState<number | null>(initialTemplateId ?? null);
  const rows = groups.flatMap(group => {
    const current = group.published ?? group.drafts[0] ?? group.versions[0];
    const preferred = filter === "DRAFT" ? group.drafts[0] : current;
    if (!preferred || (filter === "PUBLISHED" && !group.published)) return [];
    if (filter === "ACTIVE" && current.status === "RETIRED") return [];
    if (filter === "RETIRED" && current.status !== "RETIRED") return [];
    const candidateVersions = filter === "DRAFT" ? group.drafts : filter === "PUBLISHED" ? [preferred] : group.versions;
    const matches = (template: Template) => matchesSearchText(`${template.name} ${template.code}`, query);
    const matched = matches(current) || matches(preferred) ? preferred : candidateVersions.find(matches);
    return matched ? [{ ...group, current, matched }] : [];
  });
  return <div className="min-w-0 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">Mẫu quy trình</h2>
      {canDesign && <Button type="button" className="min-h-10" disabled={!ready} onClick={onCreateTemplate}>
        <Plus aria-hidden="true" />{templates.length ? "Tạo mẫu" : "Tạo mẫu đầu tiên"}
      </Button>}
    </div>
    {initialTemplateId && !templates.some(template => template.id === initialTemplateId) && (
      <p role="status" className="text-sm text-muted-foreground">Mẫu đã chọn không còn trong danh sách bạn được xem.</p>
    )}
    {templates.length === 0 ? <EmptyPanel title={canDesign ? "Chưa có mẫu quy trình" : "Chưa có mẫu đã phát hành"}
      description={canDesign ? "Tạo bản nháp đầu tiên để thiết kế các bước xử lý." : "Mẫu sẽ xuất hiện tại đây sau khi được phát hành."} /> : <>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" aria-label="Tìm theo tên hoặc mã mẫu" placeholder="Tìm theo tên hoặc mã mẫu" className="min-h-10 pl-9"
            value={query} onChange={event => {
              setQuery(event.target.value);
              setSelectedId(null);
              onFilterChange({ query: event.target.value, status: filter }, initialTemplateId);
            }} />
        </div>
        {canDesign && <Select value={filter} onValueChange={value => {
          const status = value as keyof typeof statusFilters;
          setFilter(status);
          setSelectedId(null);
          onFilterChange({ query, status });
        }} disabled={!ready}>
          <SelectTrigger aria-label="Lọc trạng thái" className="min-h-10 w-full sm:w-48"><SelectValue>{statusFilters[filter]}</SelectValue></SelectTrigger>
          <SelectContent>
            {Object.entries(statusFilters).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
          </SelectContent>
        </Select>}
      </div>
      {rows.length === 0 ? <EmptyPanel title="Không tìm thấy mẫu phù hợp" description="Thử đổi từ khóa hoặc bộ lọc." /> :
        <table aria-label="Danh mục mẫu quy trình" className="block w-full overflow-hidden rounded-xl border bg-card md:table md:table-fixed md:border-separate md:border-spacing-0">
          <thead className="hidden bg-muted/50 text-left text-xs font-medium text-muted-foreground md:table-header-group">
            <tr><th scope="col" className="px-4 py-2 font-medium">Tên mẫu</th><th scope="col" className="w-2/5 px-4 py-2 font-medium">Trạng thái</th>
              {canCreate && <th scope="col" className="w-32"><span className="sr-only">Tạo hồ sơ</span></th>}</tr>
          </thead>
          <tbody className="block md:table-row-group">
            {rows.map(({ code, versions, published, drafts, current, matched }, index) => {
              const selected = versions.find(version => version.id === selectedId);
              const matchedName = matched.name !== current.name ? `v${matched.revision} · ${matched.name}` : undefined;
              return <Fragment key={code}>
                <tr className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 p-3 md:table-row", index > 0 && "border-t", selected && "bg-muted/40")}>
                  <td className="min-w-0 basis-full md:border-t md:px-3 md:py-1">
                    <Button type="button" variant="ghost" disabled={!ready} aria-label={current.name} aria-expanded={!!selected}
                      aria-describedby={matchedName ? `workflow-template-match-${matched.id}` : undefined}
                      aria-controls={selected ? `workflow-template-${selected.id}` : undefined}
                      className="h-auto min-h-10 w-full justify-start gap-2 px-1 py-2 text-left whitespace-normal hover:bg-muted hover:text-foreground"
                      onClick={() => setSelectedId(selected ? null : matched.id)}>
                      {selected ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
                      <span className="min-w-0"><span className="block break-words font-semibold">{current.name}</span>
                        <span className="block break-all text-xs font-normal text-muted-foreground">{code}</span>
                        {matchedName && <span id={`workflow-template-match-${matched.id}`} className="block break-words text-sm font-normal text-muted-foreground">{matchedName}</span>}
                      </span>
                    </Button>
                  </td>
                  <td className="min-w-0 flex-auto pl-1 md:border-t md:px-4 md:py-2"><div className="flex flex-wrap items-center gap-1.5">
                    {published && <Badge variant="complete">Đang phát hành · v{published.revision}</Badge>}
                    {drafts.length > 0 && <Badge variant="secondary">{drafts.length} bản nháp</Badge>}
                    {!published && !drafts.length && <Badge variant="outline">Đã ngừng dùng</Badge>}
                  </div></td>
                  {canCreate && <td className="text-right md:border-t md:px-3 md:py-2">
                    {published && <Button type="button" size="sm" className="min-h-10" variant="outline" disabled={!ready}
                      onClick={() => onUseTemplate(published.id, { query, status: filter })}><FilePlus2 aria-hidden="true" />Dùng mẫu</Button>}
                  </td>}
                </tr>
                {selected && <tr className="block md:table-row"><td className="block p-0 md:table-cell" colSpan={canCreate ? 3 : 2}>
                  <VersionDetail versions={versions} template={selected} rowName={current.name} people={people} canDesign={canDesign} ready={ready}
                    onEdit={onEdit} onCommand={onCommand} onSelect={setSelectedId} openDiagram={selected.id === initialTemplateId} />
                </td></tr>}
              </Fragment>;
            })}
          </tbody>
        </table>}
    </>}
  </div>;
}
