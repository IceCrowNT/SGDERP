import { CalendarDays, FileSignature, FolderKanban, ListTodo, type LucideIcon } from "lucide-react";
import { accountingRequests } from "@/lib/demo-modules";
import { cn } from "@/lib/utils";

const navigationTones = {
  neutral: "text-nav-neutral",
  green: "text-nav-green",
  violet: "text-nav-violet",
  ochre: "text-nav-ochre",
} as const;

export type NavigationTone = keyof typeof navigationTones;
export const demoNavigationTones = { "kinh-doanh": "violet", "ke-toan": "green", bql: "ochre" } as const;

// Hộp việc dùng cùng biểu tượng và màu với đường vào hồ sơ trên menu.
// ĐNTT lấy biểu tượng của mục Hồ sơ đề nghị và màu của nhóm Tài chính.
export const workIcons = {
  task: { icon: ListTodo, tone: "violet" },
  workflow: { icon: FolderKanban, tone: "violet" },
  plan: { icon: CalendarDays, tone: "ochre" },
  contract: { icon: FileSignature, tone: "green" },
  payment: { icon: accountingRequests.icon, tone: demoNavigationTones["ke-toan"] },
} as const;

export function NavigationIcon({ icon: Icon, tone, active = false, collapsed = false, className }: {
  icon: LucideIcon; tone: NavigationTone; active?: boolean; collapsed?: boolean; className?: string;
}) {
  return <Icon aria-hidden="true" strokeWidth={2} className={cn("shrink-0", collapsed ? "size-[22px]" : "size-5",
    active ? "text-nav-selected" : navigationTones[tone], className)} />;
}
