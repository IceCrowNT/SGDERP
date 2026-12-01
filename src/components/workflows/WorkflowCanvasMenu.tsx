import { useRef } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export type CanvasMenu = {
  left: number;
  top: number;
  title: string;
  returnTo: Element;
  items: { label: string; run: () => void; disabled?: boolean; destructive?: boolean }[];
};

export function WorkflowCanvasMenu({ menu, close }: { menu: CanvasMenu; close: () => void }) {
  const restoreOnEscape = useRef(false);
  return <DropdownMenu open onOpenChange={open => { if (!open) close(); }} modal={false}>
    <DropdownMenuTrigger asChild>
      <button type="button" aria-hidden="true" tabIndex={-1} className="pointer-events-none fixed size-px opacity-0"
        style={{ top: menu.top, left: menu.left }} />
    </DropdownMenuTrigger>
    <DropdownMenuContent sideOffset={0} align="start" collisionPadding={8} className="max-w-[min(18rem,calc(100vw-1rem))]" aria-label={menu.title}
      onEscapeKeyDown={() => { restoreOnEscape.current = true; }}
      onCloseAutoFocus={event => {
        event.preventDefault();
        if (restoreOnEscape.current || document.activeElement?.closest('[role="menu"]') || document.activeElement === document.body) {
          const target = menu.returnTo;
          if (target.isConnected && (target instanceof HTMLElement || target instanceof SVGElement)) target.focus({ preventScroll: true });
        }
      }}>
      <DropdownMenuLabel className="break-words">{menu.title}</DropdownMenuLabel>
      {menu.items.map(item => <DropdownMenuItem key={item.label} disabled={item.disabled}
        variant={item.destructive ? "destructive" : "default"} className="min-h-9" onSelect={item.run}>{item.label}</DropdownMenuItem>)}
    </DropdownMenuContent>
  </DropdownMenu>;
}
