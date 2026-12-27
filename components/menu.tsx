"use client";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { buttonStyle, cn } from "@/components/style";

export type MenuEntry = { label: string; Icon: LucideIcon; onSelect: () => void; danger?: boolean };

/** What is needed less often, behind one button. Each group gets a line above it, except the first. */
export function Menu({ label, groups, disabled }: { label: string; groups: MenuEntry[][]; disabled?: boolean }) {
  return (
    // Not modal: a modal menu hides the page from screen readers, although its controls can still be focused.
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger disabled={disabled} className={cn(buttonStyle(), "group")}>{label}<ChevronDown aria-hidden className="size-5 transition-transform duration-(--motion-fast) group-data-[state=open]:rotate-180" /></DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end" sideOffset={6} collisionPadding={12}
          // Escape closes the menu alone, not the page around it: React hands events of a portal to its parents.
          onKeyDown={(e) => { if (e.key === "Escape") e.stopPropagation(); }}
          className="z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-[min(14rem,calc(100vw-1.5rem))] max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-popover border border-line-strong bg-popover p-1 text-ink shadow-dialog data-[state=open]:animate-appear"
        >
          {groups.filter((g) => g.length > 0).map((group, i) => (
            <DropdownMenu.Group key={group[0].label}>
              {i > 0 && <DropdownMenu.Separator className="my-1 border-t border-line" />}
              {group.map(({ label: name, Icon, onSelect, danger }) => (
                <DropdownMenu.Item key={name} onSelect={onSelect} className={cn("flex min-h-11 cursor-pointer select-none items-center gap-3 rounded-[min(var(--radius-button),0.75rem)] px-3 py-2 -outline-offset-2 data-highlighted:bg-hover", danger && "text-error")}>
                  <Icon aria-hidden className="size-5 shrink-0" />{name}
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Group>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
