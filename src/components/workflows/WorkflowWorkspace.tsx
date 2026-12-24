"use client";
import { useState, useTransition, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { GitBranch, Plus, FileText, FolderOpen, ChevronRight } from "lucide-react";
import {
  getWorkflowWorkspace,
  changeWorkflowTemplate,
} from "@/actions/workflow";
import { canWorkflow } from "@/lib/role-catalog";
import { EmptyPanel } from "@/components/ui/feature-overview";
import { workflowDetailHref } from "@/lib/return-navigation";
import { workflowWorkspaceHref, workflowWorkspaceState } from "@/lib/workflow-navigation";
import type { WorkflowTemplateCommand } from "@/lib/validations/workflow";
import { Button } from "@/components/ui/button";
import { WorkflowStatusBadge } from "./WorkflowStatusBadge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { DraftDialogContent } from "./WorkflowForms";
import { WorkflowTemplateDesigner } from "./WorkflowTemplateDesigner";
import { WorkflowWordDownload } from "./WorkflowWordDownload";
import { WorkflowTemplateCatalog } from "./WorkflowTemplateCatalog";
type Data = Extract<
  Awaited<ReturnType<typeof getWorkflowWorkspace>>,
  { success: true }
>;
type Template = Data["templates"][number];
const templateCommands = {
  PUBLISH: {
    title: "Phát hành", tone: "positive",
    description: "Phát hành sẽ khóa nội dung mẫu và thay phiên bản đang phát hành cùng mã. Hồ sơ đang xử lý vẫn giữ bản cũ.",
  },
  RETIRE: {
    title: "Ngừng dùng", tone: "danger",
    description: "Ngừng nhận hồ sơ mới. Hồ sơ đang xử lý tiếp tục bình thường.",
  },
  COPY: {
    title: "Tạo phiên bản mới từ", tone: undefined,
    description: "Tạo bản nháp mới từ mẫu này. Bản hiện tại vẫn được giữ nguyên.",
  },
  DELETE: {
    title: "Xóa vĩnh viễn", tone: "danger",
    description: "Bạn sẽ xóa riêng phiên bản này và không thể khôi phục. Các phiên bản khác vẫn được giữ nguyên.",
  },
} as const;
const recordFilters = [
  { value: "mine", label: "Hồ sơ tôi gửi" },
  { value: "inbox", label: "Chờ tôi xử lý" },
  { value: "all", label: "Điều phối" },
] as const;
const subscribe = () => () => {};
export function WorkflowWorkspace({ data }: { data: Data }) {
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const router = useRouter();
  const search = useSearchParams();
  const [editing, setEditing] = useState<Template | null | undefined>();
  const [designerSaving, setDesignerSaving] = useState(false);
  const [designerDirty, setDesignerDirty] = useState(false);
  const [draft, setDraft] = useState<{ templateId?: number; returnHref: string } | null>(null);
  const [pending, start] = useTransition();
  const [confirmation, setConfirmation] = useState<{
    template: Template;
    command: WorkflowTemplateCommand;
  } | null>(null);
  const commandInfo = confirmation && templateCommands[confirmation.command];
  const deleting = confirmation?.command === "DELETE";
  const manage = canWorkflow(data.actions, "MANAGE");
  const { tab, templateId, catalog } = workflowWorkspaceState(search);
  const defaultTab = templateId || (data.canDesign && !data.templates.length) ? "templates" : "mine";
  const selected = tab === "all" && !manage ? "mine" : tab ?? defaultTab;
  const area = selected === "templates" || selected === "documents" ? selected : "records";
  const returnHref = workflowWorkspaceHref(selected === "mine" && !tab ? undefined : selected, templateId, catalog);
  const selectTab = (next: typeof selected) => {
    window.history.pushState(null, "", workflowWorkspaceHref(next));
  };
  const completedRecords = data.records.filter(record => record.status === "COMPLETED");
  const publishedTemplates = data.templates.filter(template => template.status === "PUBLISHED");
  const openTemplateVersion = (id: number) => router.replace(`/workflows?template=${id}#workflow-template-${id}`, { scroll: false });
  const confirmTemplateCommand = () => start(async () => {
    if (!confirmation) return;
    const { template, command } = confirmation;
    const result = await changeWorkflowTemplate({ id: template.id, version: template.version, command });
    if (!result.success) {
      toast.error(result.message);
      return;
    }
    toast.success(result.message);
    setConfirmation(null);
    if (command === "COPY") return openTemplateVersion(result.id);
    if (template.id === templateId && (command === "DELETE" || command === "RETIRE")) {
      return router.replace(workflowWorkspaceHref("templates", undefined, catalog), { scroll: false });
    }
    router.refresh();
  });
  const records = (mode: "mine" | "inbox" | "all") => {
    const inProgress = data.records.filter(record => record.status === "IN_PROGRESS");
    const inbox = inProgress.filter(record => data.employeeId !== null && record.assigneeIds.includes(data.employeeId));
    const rows = mode === "all" ? data.records : mode === "inbox" ? inbox : data.records.filter(record => record.requesterId === data.employeeId);
    return (
      <div className="space-y-3 mt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label="Lọc hồ sơ" className="flex flex-wrap gap-2">
            {recordFilters.filter(filter => filter.value !== "all" || manage).map(({ value, label }) => (
              <Button key={value} type="button" className="min-h-10" variant={mode === value ? "secondary" : "outline"}
                aria-pressed={mode === value} disabled={!ready} onClick={() => { if (value !== mode) selectTab(value); }}>
                {label}
              </Button>
            ))}
          </div>
          {data.canCreate && (
            <Button className="min-h-10" disabled={!ready || !publishedTemplates.length} onClick={() => setDraft({ returnHref })}>
              <Plus aria-hidden="true" />
              Tạo hồ sơ
            </Button>
          )}
        </div>
        <details className="text-sm text-muted-foreground">
          <summary className="w-fit cursor-pointer">{rows.length} hồ sơ · Trong tối đa 200 hồ sơ gần nhất</summary>
          <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
            <div className="flex gap-1.5"><dt>Hồ sơ được xem</dt><dd>{data.records.length}</dd></div>
            <div className="flex gap-1.5"><dt>Đang xử lý</dt><dd>{inProgress.length}</dd></div>
            <div className="flex gap-1.5"><dt>Chờ tôi xử lý</dt><dd>{inbox.length}</dd></div>
            <div className="flex gap-1.5"><dt>Mẫu đã phát hành</dt><dd>{publishedTemplates.length}</dd></div>
          </dl>
        </details>
        {!publishedTemplates.length && (
          <p className="rounded-xl border bg-muted/30 p-4 text-sm">
            Chưa có mẫu được phát hành. Quản trị hệ thống cần tạo mẫu, chọn
            người xử lý có quyền và phát hành trước khi gửi hồ sơ.
          </p>
        )}
        {!rows.length && (
          <EmptyPanel title="Chưa có hồ sơ." description={mode === "inbox" ? "Các bước được giao cho bạn sẽ xuất hiện tại đây." : "Hồ sơ trong phạm vi được xem sẽ xuất hiện tại đây."} />
        )}
        {rows.map((r) => (
          <Link
            key={r.id}
            href={workflowDetailHref(r.id, returnHref)}
            className="block rounded-xl border bg-card p-4 hover:border-primary/40 transition-all duration-200"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-start gap-2 font-semibold break-words"><FileText className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />{r.title}</h2>
              <WorkflowStatusBadge status={r.status} blocked={r.blocked} />
            </div>
            <p className="text-sm text-muted-foreground mt-2">
              {r.code} · {r.requester}
              {r.step && ` · ${r.step}`}
            </p>
          </Link>
        ))}
      </div>
    );
  };
  return (
    <div className="space-y-6 min-w-0">
      <header>
        <h1 className="text-2xl font-bold flex gap-2 items-center">
          <GitBranch aria-hidden="true" className="text-primary" />
          Quy trình
        </h1>
        <p className="text-muted-foreground mt-2 text-sm">Bản thử nghiệm</p>
      </header>
      <Tabs
        value={area}
        activationMode="manual"
        onValueChange={value => selectTab(value === "templates" || value === "documents" ? value : "mine")}
      >
        <TabsList className="flex max-w-full flex-wrap justify-start group-data-[orientation=horizontal]/tabs:h-auto [&_[role=tab]]:h-10">
          <TabsTrigger disabled={!ready} value="records">
            Hồ sơ
          </TabsTrigger>
          <TabsTrigger disabled={!ready} value="templates">
            Mẫu quy trình
          </TabsTrigger>
          <TabsTrigger disabled={!ready} value="documents">
            <FolderOpen aria-hidden="true" /> Kho tài liệu
          </TabsTrigger>
        </TabsList>
        <TabsContent value="records">{area === "records" && records(selected === "inbox" || selected === "all" ? selected : "mine")}</TabsContent>
        <TabsContent value="documents" className="mt-4 space-y-3">
          <h2 className="font-semibold">Biểu mẫu đầu ra</h2>
          <p className="text-sm text-muted-foreground">QR hồ sơ nằm ở góc dưới bên phải trên mỗi trang của phiếu và bản in tài liệu đính kèm.</p>
          {data.outputTemplate ? (
            <section className="flex flex-col gap-4 rounded-xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <FileText className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                <div className="min-w-0 space-y-1">
                  <h3 className="break-all font-medium">{data.outputTemplate.fileName}</h3>
                  <p className="text-sm text-muted-foreground">Mẫu dùng chung cho các quy trình. Phiếu đã điền nằm ở mục Kết quả xử lý của từng hồ sơ hoàn tất.</p>
                </div>
              </div>
              <WorkflowWordDownload href="/api/workflows/documents/template" fileName={data.outputTemplate.fileName} label="Tải mẫu Word" />
            </section>
          ) : data.outputLibraryUnavailable ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border p-4">
              <p className="text-sm">Tạm thời chưa đọc được kho biểu mẫu.</p>
              <Button type="button" variant="outline" className="min-h-10" onClick={() => router.refresh()}>Tải lại</Button>
            </div>
          ) : <EmptyPanel title="Kho chưa có biểu mẫu đầu ra." />}
          <h2 className="pt-3 font-semibold">Hồ sơ hoàn tất gần đây</h2>
          {completedRecords.length ? (
            <ul className="max-h-96 divide-y overflow-y-auto rounded-xl border bg-card">
              {completedRecords.map(record => <li key={record.id}>
                <Link href={workflowDetailHref(record.id, returnHref)} className="flex min-h-12 items-center gap-3 px-4 py-2 hover:bg-control-hover focus-visible:outline-ring focus-visible:-outline-offset-2">
                  <FileText aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1"><span className="block break-words text-sm font-medium">{record.title}</span>
                    <span className="text-xs text-muted-foreground">{record.code}</span></span>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>)}
            </ul>
          ) : <p className="text-sm text-muted-foreground">Chưa có hồ sơ hoàn tất trong danh sách của bạn.</p>}
        </TabsContent>
        <TabsContent value="templates" className="mt-4">
          <WorkflowTemplateCatalog
            key={`${data.canDesign}-${templateId ?? ""}`}
            templates={data.templates}
            people={data.people}
            canDesign={data.canDesign}
            canCreate={data.canCreate}
            ready={ready}
            initialTemplateId={templateId}
            initialFilter={catalog}
            onFilterChange={(filters, linkedId) => window.history.replaceState(null, "", workflowWorkspaceHref("templates", linkedId, filters))}
            onCreateTemplate={() => setEditing(null)}
            onUseTemplate={(id, filters) => setDraft({ templateId: id, returnHref: workflowWorkspaceHref("templates", id, filters) })}
            onEdit={setEditing}
            onCommand={(template, command) => setConfirmation({ template, command })}
          />
        </TabsContent>
      </Tabs>
      <Dialog
        open={editing !== undefined}
        onOpenChange={(open) => {
          if (!open && !designerSaving && (!designerDirty || window.confirm("Đóng trình thiết kế và bỏ các thay đổi chưa lưu?"))) {
            setDesignerDirty(false);
            setEditing(undefined);
          }
        }}
      >
        <DialogContent onEscapeKeyDown={event => {
          if (event.target instanceof HTMLElement && event.target.hasAttribute("data-workflow-inline-name")) event.preventDefault();
        }} className="flex h-dvh w-full max-w-full flex-col gap-0 overflow-hidden rounded-none p-0 sm:max-w-full [&>[data-slot=dialog-close]]:top-2 [&>[data-slot=dialog-close]]:right-2 [&>[data-slot=dialog-close]]:grid [&>[data-slot=dialog-close]]:size-10 [&>[data-slot=dialog-close]]:place-items-center">
          <DialogHeader className="sr-only">
            <DialogTitle>
              {editing ? "Sửa mẫu nháp" : "Tạo mẫu quy trình"}
            </DialogTitle>
            <DialogDescription className="sr-only">
              Thiết kế các bước, người xử lý và kết quả bàn giao.
            </DialogDescription>
          </DialogHeader>
          {editing !== undefined && (
            <WorkflowTemplateDesigner
              onDirtyChange={setDesignerDirty}
              onSavingChange={setDesignerSaving}
              people={data.people}
              departments={data.departments}
              existingCodes={data.templates.map(template => template.code)}
              initial={
                editing
                  ? {
                      id: editing.id,
                      version: editing.version,
                      code: editing.code,
                      name: editing.name,
                      description: editing.description,
                      ownerDepartmentId: editing.ownerDepartmentId,
                      diagram: editing.diagram,
                      steps: editing.steps.map(
                        ({
                          name,
                          instructions,
                          kind,
                          assignment,
                          employeeId,
                        }) => ({
                          name,
                          instructions,
                          kind,
                          assignment,
                          employeeId,
                        }),
                      ),
                    }
                  : undefined
              }
              done={(id) => {
                setDesignerDirty(false);
                setEditing(undefined);
                if (editing) router.refresh();
                else openTemplateVersion(id);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={draft !== null} onOpenChange={open => { if (!open) setDraft(null); }}>
        {draft && (
          <DraftDialogContent
            title="Tạo hồ sơ quy trình"
            templates={publishedTemplates}
            initial={draft.templateId ? { templateId: draft.templateId, title: "", content: "" } : undefined}
            done={(id) => {
              setDraft(null);
              router.push(workflowDetailHref(id, draft.returnHref));
            }}
          />
        )}
      </Dialog>
      <Dialog
        open={Boolean(confirmation)}
        onOpenChange={(open) => {
          if (!open && !pending) setConfirmation(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] w-[95vw] overflow-y-auto sm:max-w-lg">
          <DialogHeader className="min-w-0 break-words">
            <DialogTitle className="pr-6 leading-snug">
              {commandInfo?.title} {confirmation?.template.name} · v{confirmation?.template.revision}
            </DialogTitle>
            <DialogDescription>
              {deleting && <span className="mb-2 block font-medium text-foreground">Mã mẫu {confirmation.template.code}</span>}
              {commandInfo?.description}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" size="lg" disabled={pending} onClick={() => setConfirmation(null)}>Quay lại</Button>
            <Button tone={commandInfo?.tone} size="lg" disabled={pending} onClick={confirmTemplateCommand}>
              {deleting ? (pending ? "Đang xóa…" : "Xóa vĩnh viễn") : (pending ? "Đang lưu…" : "Xác nhận")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
