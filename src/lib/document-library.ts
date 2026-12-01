import type { SessionUser } from "@/lib/auth";

type Actor = Pick<SessionUser, "userId" | "departmentId" | "departmentName" | "permissions">;

export function documentAreas(actor: Actor) {
  if (!["VIEW", "MANAGE"].includes(actor.permissions.DOCUMENTS ?? "")) return [];
  const manage = actor.permissions.DOCUMENTS === "MANAGE";
  const areas = [{ tab: "chung", key: "chung", label: "Dùng chung", write: manage, remove: manage }];
  if (actor.departmentId) {
    areas.push({ tab: "phong", key: `phong-${actor.departmentId}`, label: actor.departmentName || "Phòng ban",
      write: manage || actor.permissions.DOCUMENT_COLLAB === "MANAGE", remove: manage });
  }
  areas.push({ tab: "ca-nhan", key: `user-${actor.userId}`, label: "Cá nhân", write: true, remove: true });
  return areas;
}

export function documentReadScope(actor: Actor & { companyId: number }, trash = false) {
  return { company_id: actor.companyId, deleted_at: trash ? { not: null } : null,
    khu_vuc: { in: documentAreas(actor).filter(area => !trash || area.remove).map(area => area.key) } };
}

export function documentListUrl(tab: string, folder: number | null, q = "", page = 1, trash = false) {
  const params = new URLSearchParams({ area: tab });
  if (trash) params.set("trash", "1");
  if (folder) params.set("folder", String(folder));
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  return "/documents?" + params.toString();
}

export function folderId(value: unknown): number | null {
  if (value == null || value === "") return null;
  if (typeof value !== "string" || !/^[1-9]\d{0,9}$/.test(value) || Number(value) > 2147483647)
    throw Error("Thư mục không hợp lệ.");
  return Number(value);
}

// New names include the original extension. Older display titles may be free-form.
export function documentFilename(title: string, original: string) {
  const extension = original.slice(original.lastIndexOf(".")).toLowerCase();
  return title.toLowerCase().endsWith(extension) && !/[\\/:*?"<>|]/.test(title)
    && !Array.from(title).some(char => char.charCodeAt(0) < 32) ? title : original;
}
