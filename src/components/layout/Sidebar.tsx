"use client"

import { useEffect, useId, useRef, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import { demoModules } from "@/lib/demo-modules"
import { canViewSystemOverview } from "@/lib/system-access"
import { canManageAccounts } from "@/lib/account-access"
import type { SessionUser } from "@/lib/auth"
import { canTask } from "@/lib/support-task-permissions"
import { canAdministerAi, canAnnualPlan } from "@/lib/role-catalog"
import {
  LayoutDashboard,
  Users,
  Building2,
  ListTodo,
  FolderKanban,
  FileSignature,
  CalendarDays,
  BookOpenCheck,
  ShieldCheck,
  History,
  Bot,
  ChevronDown,
  Cuboid,
  Settings,
  MapPin,
  Package,
  type LucideIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

export interface SubMenuItem {
  label: string
  shortLabel?: string
  href: string
  icon: LucideIcon
  badge?: string
  requiredModule?: string
}

const navigationTones = {
  neutral: "text-nav-neutral",
  green: "text-nav-green",
  violet: "text-nav-violet",
  ochre: "text-nav-ochre",
} as const

type NavigationTone = keyof typeof navigationTones

function NavigationIcon({ icon: Icon, tone, active, collapsed = false }: {
  icon: LucideIcon; tone: NavigationTone; active: boolean; collapsed?: boolean
}) {
  return <Icon aria-hidden="true" strokeWidth={2} className={cn("shrink-0", collapsed ? "size-[22px]" : "size-5",
    active ? "text-nav-selected" : navigationTones[tone])} />
}

export interface MenuGroup {
  showInMenu?: boolean
  tone: NavigationTone
  id: string
  title: string
  href?: string
  shortLabel?: string
  icon: LucideIcon
  requiredModule?: string
  defaultOpen?: boolean
  items: SubMenuItem[]
}

// 1. Menu Tổng quan chính độc lập ở trên cùng
export const mainOverviewItem: SubMenuItem = {
  label: "Bàn làm việc",
  href: "/",
  icon: LayoutDashboard,
}

// 2. Các nhóm Sub-menu theo từng Phân hệ nghiệp vụ
export const menuGroups: MenuGroup[] = [
  {
    id: "building", tone: "green", title: "Bản đồ 3D", icon: Cuboid, requiredModule: "LOCATIONS",
    items: [{ label: "Bản đồ 3D", href: "/office-3d", icon: Cuboid }],
  },
  {
    id: "hr", tone: "violet",
    title: "Nhân sự",
    href: "/hr",
    icon: Users,
    requiredModule: "HR",
    defaultOpen: true,
    items: [
      { label: "Tổng quan nhân sự", href: "/hr", icon: LayoutDashboard },
      { label: "Hồ sơ nhân sự", href: "/employees", icon: Users },
      { label: "Cơ cấu phòng ban", href: "/departments", icon: Building2 },
    ],
  },
  ...demoModules.map((module): MenuGroup => {
    const href = `/demo/${module.slug}`
    return {
      tone: ({ "kinh-doanh": "violet", "ke-toan": "green", bql: "ochre" } as const)[module.slug],
      id: module.slug, showInMenu: module.showInMenu, title: module.title, href, icon: module.icon,
      items: [
        { label: `Tổng quan ${module.title}`, href, icon: LayoutDashboard, badge: module.slug === "ke-toan" ? undefined : "Mẫu" },
        ...(module.slug === "ke-toan" ? [{ label: "Quản lý SOP", href: "/accounting/sops", icon: BookOpenCheck, requiredModule: "ACCOUNTING_SOP" }] : []),
        ...module.sections.map(item => ({ label: item.title, href: "href" in item ? item.href : `${href}/${item.slug}`, icon: item.icon })),
      ],
    }
  }),
  {
    id: "tasks", tone: "violet",
    title: "Công việc",
    href: "/tasks/overview",
    icon: ListTodo,
    defaultOpen: false,
    items: [
      { label: "Tổng quan công việc", href: "/tasks/overview", icon: LayoutDashboard },
      { label: "Công việc của tôi", href: "/tasks", icon: ListTodo },
      { label: "Việc phòng ban", href: "/tasks/department", icon: FolderKanban },
    ],
  },
  {
    id: "annual-plans", tone: "ochre", title: "Kế hoạch năm", icon: CalendarDays,
    items: [{ label: "Kế hoạch năm", href: "/plans", icon: CalendarDays }],
  },
  {
    id: "contracts", tone: "green", title: "Hợp đồng", icon: FileSignature,
    items: [{label: "Hợp đồng", href: "/contracts", icon: FileSignature}],
  },
  {
    id: "workflow", tone: "violet", title: "Quy trình", icon: FolderKanban, requiredModule: "WORKFLOW", defaultOpen: true,
    items: [{label: "Quy trình", href: "/workflows", icon: FolderKanban, badge: "Thử"}],
  },
  {
    id: "system", tone: "neutral",
    href: "/system",
    title: "Quản trị hệ thống",
    shortLabel: "Quản trị",
    icon: Settings,
    defaultOpen: true,
    items: [
      { label: "Tổng quan quản trị", href: "/system", icon: LayoutDashboard },
      { label: "Tài khoản đăng nhập", href: "/accounts", icon: Users },
      { label: "Vai trò và phân quyền", href: "/roles", icon: ShieldCheck, requiredModule: "ROLES" },
      { label: "Vị trí & không gian", href: "/locations", icon: MapPin, requiredModule: "LOCATIONS" },
      { label: "Quản trị AI", href: "/settings/ai", icon: Bot },
      { label: "Nhật ký hoạt động", href: "/audit-logs", icon: History, requiredModule: "AUDIT" },
    ],
  },
]

export function getVisibleMenuGroups(session?: SessionUser | null) {
  const plan = canAnnualPlan(session?.annualPlanActions)
  const ticket = canTask(session?.taskActions)
  return menuGroups.filter(group => group.showInMenu !== false).map(group => ({ ...group, items: group.items.filter(item => {
    if (!session || session.mustChangePassword) return false;
    if (group.id === "contracts") return Boolean(session.contractActions?.length || session.hasContractRecords);
    if (group.id === "tasks") return ticket || plan;
    if (group.id === "annual-plans") return plan;
    if (item.href === "/system") return canViewSystemOverview(session);
    if (item.href === "/accounts") return canManageAccounts(session);
    if (item.href === "/settings/ai") return canAdministerAi(session);
    const moduleCode = item.requiredModule ?? group.requiredModule;
    return !moduleCode || ["VIEW", "MANAGE"].includes(session?.permissions[moduleCode] ?? "");
  }) })).filter(group => group.items.length > 0);
}

const selectedNavigation = "bg-primary/10 text-nav-selected font-semibold hover:bg-primary/15 hover:text-nav-selected focus-visible:text-nav-selected before:absolute before:left-0 before:top-1/2 before:h-5 before:w-0.5 before:-translate-y-1/2 before:rounded-full before:bg-primary";

interface NavigationLinksProps {
  session?: SessionUser | null
  onNavigate?: () => void
  collapsed?: boolean
}

export function NavigationLinks({ session, onNavigate, collapsed = false }: NavigationLinksProps) {
  const pathname = usePathname()
  const navigationId = useId()
  const [flyout, setFlyout] = useState<string | null>(null)

  // Explicit choices are retained while navigating. Unvisited groups follow the current route.
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({})
  const toggleGroup = (id: string, currentlyOpen: boolean) => {
    setOpenGroups(prev => ({ ...prev, [id]: !currentlyOpen }))
  }

  const visibleGroups = getVisibleMenuGroups(session)

  const isMainActive = pathname === "/"
  const canViewAssets = !session?.mustChangePassword && ["ASSETS", "INVENTORY", "DOCUMENTS"].some(module => ["VIEW", "MANAGE"].includes(session?.permissions[module] ?? ""));
  const assetAreaActive = ["/asset-management", "/assets", "/inventory", "/documents"].some(path => pathname === path || pathname.startsWith(path + "/"));

  const itemLink = (item: SubMenuItem, active: boolean, tone: NavigationTone) => {
    const link = (
      <Link href={item.href} onClick={onNavigate}
        aria-current={active ? "page" : undefined} aria-label={collapsed ? item.label : undefined}
        className={cn("relative flex min-h-10 items-center gap-3 rounded-lg py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          collapsed ? "min-h-14 flex-col justify-center gap-1 px-1" : "px-3",
          active ? selectedNavigation : "text-foreground/85 hover:bg-muted hover:text-foreground")}>
        <NavigationIcon icon={item.icon} tone={tone} active={active} collapsed={collapsed} />
        {collapsed && <span className="w-full text-center text-[11px] leading-tight">{item.shortLabel ?? item.label}</span>}
        {!collapsed && <span className="min-w-0 flex-1">{item.label}</span>}
        {!collapsed && item.badge && <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[11px] font-normal text-muted-foreground">{item.badge}</span>}
      </Link>
    )
    return <div key={item.href}>{link}</div>
  }

  return (
    <nav aria-label="Điều hướng chính" className={cn("flex-1 space-y-1 overflow-y-auto", collapsed ? "p-2" : "p-3")}>
      {itemLink(mainOverviewItem, isMainActive, "neutral")}
      {visibleGroups.filter(group => group.id === "building").map(group => itemLink(group.items[0], matchesRoute(pathname, group.items[0].href), group.tone))}
      {canViewAssets && itemLink({ label: "Tài sản & vật tư", shortLabel: "Tài sản", href: "/asset-management", icon: Package }, assetAreaActive, "green")}
      {visibleGroups.filter(group => group.id !== "building").map(group => {
        const active = group.items.some(item => matchesRoute(pathname, item.href))
        // Single-destination groups do not require a redundant expand/collapse step.
        if (group.items.length === 1) return <div key={group.id}>{itemLink(group.items[0], active, group.tone)}</div>
        if (collapsed) return <RailGroup key={`${group.id}-${pathname}`} group={group} active={active} pathname={pathname}
          open={flyout === group.id} onOpenChange={open => setFlyout(current => open ? group.id : current === group.id ? null : current)} onNavigate={onNavigate} />
        const isOpen = openGroups[group.id] ?? (active || Boolean(group.defaultOpen))
        return (
          <div key={group.id}>
            {group.href ? <div className="flex items-center rounded-lg">
              <Link href={group.href} onClick={onNavigate} aria-current={pathname === group.href ? "page" : undefined}
                className={cn("relative flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring", pathname === group.href && selectedNavigation)}>
                <NavigationIcon icon={group.icon} tone={group.tone} active={active} /><span>{group.title}</span>
              </Link>
              <Button variant="ghost" size="icon" aria-label={`Mở/đóng nhóm ${group.title}`} aria-expanded={isOpen} aria-controls={`${navigationId}-${group.id}`} onClick={() => toggleGroup(group.id, isOpen)} className="size-10 shrink-0 hover:bg-muted hover:text-foreground">
                <ChevronDown aria-hidden="true" className={cn("size-4 text-muted-foreground", !isOpen && "-rotate-90")} />
              </Button>
            </div> : <>
            <Button variant="ghost" onClick={() => toggleGroup(group.id, isOpen)}
              aria-expanded={isOpen} aria-controls={`${navigationId}-${group.id}`}
              className="min-h-10 h-auto w-full justify-between gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-foreground hover:bg-muted hover:text-foreground dark:hover:bg-muted">
              <NavigationIcon icon={group.icon} tone={group.tone} active={active} />
              <span className="flex-1 text-left">{group.title}</span>
              <ChevronDown aria-hidden="true" className={cn("size-4 shrink-0 text-muted-foreground transition-transform", !isOpen && "-rotate-90")} />
            </Button>
            </>}
            <div id={`${navigationId}-${group.id}`} hidden={!isOpen} className="ml-3 space-y-0.5 border-l border-border pl-2">
              {group.items.map(item => itemLink(item, matchesRoute(pathname, item.href) && !group.items.some(other => other.href.length > item.href.length && matchesRoute(pathname, other.href)), group.tone))}
            </div>
          </div>
        )
      })}
    </nav>
  )
}

/** Keep hover menus non-modal: opening them must not steal focus from the page. */
function RailGroup({ group, active, pathname, open, onOpenChange, onNavigate }: {
  group: MenuGroup; active: boolean; pathname: string; open: boolean
  onOpenChange: (open: boolean) => void; onNavigate?: () => void
}) {
  const opening = useRef<ReturnType<typeof setTimeout> | null>(null)
  const closing = useRef<ReturnType<typeof setTimeout> | null>(null)
  const hoverOnly = useRef(false)
  const trigger = useRef<HTMLElement | null>(null)
  const content = useRef<HTMLDivElement>(null)
  const clearTimers = () => { if (opening.current) clearTimeout(opening.current); if (closing.current) clearTimeout(closing.current) }
  useEffect(() => () => clearTimers(), [])
  const leave = () => {
    clearTimers()
    if (hoverOnly.current) closing.current = setTimeout(() => onOpenChange(false), 300)
  }
  return (
    <Popover modal={false} open={open} onOpenChange={value => { clearTimers(); onOpenChange(value) }}>
      <div onPointerEnter={event => {
        if (event.pointerType !== "mouse") return
        clearTimers()
        if (!open) opening.current = setTimeout(() => { hoverOnly.current = true; onOpenChange(true) }, 200)
      }} onPointerLeave={leave} onPointerDown={() => { clearTimers(); hoverOnly.current = false }}
        onKeyDown={event => {
          clearTimers(); hoverOnly.current = false
          if (event.key === "ArrowDown") {
            event.preventDefault()
            if (!open) onOpenChange(true)
            else content.current?.querySelector<HTMLElement>('a[href]')?.focus()
          }
        }}>
        {group.href ? <PopoverAnchor asChild>
          <Link ref={node => { trigger.current = node }} href={group.href} aria-label={group.title} aria-current={pathname === group.href ? "page" : undefined}
            aria-haspopup="dialog" aria-expanded={open} onClick={() => { clearTimers(); onOpenChange(false); onNavigate?.() }}
            className={cn("relative flex min-h-14 w-full flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-sm font-medium hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring", active ? selectedNavigation : "text-foreground")}>
            <NavigationIcon icon={group.icon} tone={group.tone} active={active} collapsed /><span className="w-full text-center text-[11px] leading-tight">{group.shortLabel ?? group.title}</span>
          </Link>
        </PopoverAnchor> : <PopoverTrigger asChild>
          <Button ref={node => { trigger.current = node }} variant="ghost" aria-label={group.title}
            className={cn("relative h-auto min-h-14 w-full flex-col justify-center gap-1 whitespace-normal rounded-lg px-1 py-2 hover:bg-muted hover:text-foreground dark:hover:bg-muted", active ? selectedNavigation : "text-foreground")}>
            <NavigationIcon icon={group.icon} tone={group.tone} active={active} collapsed /><span className="w-full text-center text-[11px] leading-tight">{group.shortLabel ?? group.title}</span>
          </Button>
        </PopoverTrigger>}
      </div>
      <PopoverContent ref={content} side="right" align="start" sideOffset={8} className="w-64" aria-label={group.title}
        onPointerEnter={clearTimers} onPointerLeave={leave}
        onKeyDown={event => {
          clearTimers(); hoverOnly.current = false
          if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return
          const links = Array.from(content.current?.querySelectorAll<HTMLAnchorElement>('a[href]') ?? [])
          if (!links.length) return
          event.preventDefault()
          const index = links.indexOf(document.activeElement as HTMLAnchorElement)
          const next = event.key === "Home" ? 0 : event.key === "End" ? links.length - 1 : (index + (event.key === "ArrowDown" ? 1 : -1) + links.length) % links.length
          links[next].focus()
        }}
        onOpenAutoFocus={event => { if (hoverOnly.current) event.preventDefault() }}
        onCloseAutoFocus={event => { if (hoverOnly.current || group.href) event.preventDefault() }}
        onEscapeKeyDown={() => { clearTimers(); hoverOnly.current = false; trigger.current?.focus() }}>
        <p className="border-b px-3 py-2 text-sm font-semibold">{group.title}</p>
        {group.items.map(item => {
          const selected = matchesRoute(pathname, item.href) && !group.items.some(other => other.href.length > item.href.length && matchesRoute(pathname, other.href))
          return <Link key={item.href} className={cn("relative m-1 flex min-h-10 items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-muted hover:text-foreground focus-visible:bg-muted focus-visible:text-foreground focus-visible:outline-2 focus-visible:outline-ring", selected && selectedNavigation)} href={item.href} onClick={() => { clearTimers(); onOpenChange(false); onNavigate?.() }} aria-current={selected ? "page" : undefined}>
              <NavigationIcon icon={item.icon} tone={group.tone} active={selected} /><span className="flex-1">{item.label}</span>
              {item.badge && <span className="text-xs text-muted-foreground">{item.badge}</span>}
            </Link>
        })}
      </PopoverContent>
    </Popover>
  )
}

/** Segment boundaries avoid selecting unrelated routes with the same prefix. */
export function matchesRoute(pathname: string, href: string) {
  return pathname === href || (href !== "/" && pathname.startsWith(href + "/"))
}

export function getPageContext(pathname: string) {
  if (pathname === "/" || matchesRoute(pathname, "/profile")) return "Không gian cá nhân"
  if (["/asset-management", "/assets", "/inventory", "/documents"].some(path => matchesRoute(pathname, path))) return "Tài sản & vật tư"
  return menuGroups.find(group => group.items.some(item => matchesRoute(pathname, item.href)))?.title ?? "SDG ERP"
}

export function Sidebar({ session, collapsed }: { session?: SessionUser | null; collapsed: boolean }) {
  return (
    <aside id="desktop-navigation" aria-label="Menu ứng dụng" className={cn("hidden lg:flex border-r border-border/50 bg-background/80 backdrop-blur-xl h-[calc(100dvh-4rem)] sticky top-16 flex-col shrink-0 z-30", collapsed ? "w-22" : "w-64")}>
      <NavigationLinks session={session} collapsed={collapsed} />
    </aside>
  )
}
