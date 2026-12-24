import { isPositiveId } from "./shared/navigation";

const workflowTabs = ["mine", "inbox", "all", "templates", "documents"] as const;
type WorkflowTab = (typeof workflowTabs)[number];
const catalogStatuses = ["ACTIVE", "ALL", "PUBLISHED", "DRAFT", "RETIRED"] as const;
export type WorkflowCatalogFilter = { query: string; status: (typeof catalogStatuses)[number] };

export function workflowWorkspaceState(params: Pick<URLSearchParams, "get">) {
  const tab = workflowTabs.find(value => value === params.get("tab"));
  const template = params.get("template");
  const templateId = (!tab || tab === "templates") && template && isPositiveId(template)
    ? Number(template) : undefined;
  const catalog = tab === "templates" || templateId ? {
    query: params.get("q") ?? "",
    status: catalogStatuses.find(status => status === params.get("status")) ?? "ACTIVE",
  } satisfies WorkflowCatalogFilter : undefined;
  return { tab, templateId, catalog };
}

export function workflowWorkspaceHref(tab?: WorkflowTab, templateId?: number, catalog?: WorkflowCatalogFilter) {
  const params = new URLSearchParams();
  if ((!tab || tab === "templates") && templateId && Number.isSafeInteger(templateId) && templateId > 0) {
    params.set("template", String(templateId));
  } else if (tab) {
    params.set("tab", tab);
  }
  if (catalog && (tab === "templates" || params.has("template"))) {
    if (catalog.query) params.set("q", catalog.query);
    if (catalog.status !== "ACTIVE") params.set("status", catalog.status);
  }
  return params.size ? `/workflows?${params}` : "/workflows";
}
