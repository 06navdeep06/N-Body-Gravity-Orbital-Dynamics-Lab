"use client";

/** A button that opens a short list of actions. */

import type { LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { IconButton } from "./controls";

export interface MenuItem {
  icon: LucideIcon;
  label: string;
  onSelect: () => void;
}

export function Menu({
  icon,
  label,
  items,
  active,
  showLabel,
}: {
  icon: LucideIcon;
  label: string;
  items: readonly MenuItem[];
  active?: boolean;
  showLabel?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    rootRef.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (!open) return;
    if (event.key === "Escape") {
      event.stopPropagation();
      setOpen(false);
      rootRef.current?.querySelector("button")?.focus();
      return;
    }
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const entries = [...rootRef.current!.querySelectorAll<HTMLElement>("[role=menuitem]")];
    const index = entries.indexOf(document.activeElement as HTMLElement);
    entries[(index + step + entries.length) % entries.length]?.focus();
  };

  return (
    <div ref={rootRef} className="relative" onKeyDown={onKeyDown}>
      <IconButton
        icon={icon}
        label={label}
        showLabel={showLabel}
        active={open || active}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      />
      {open && (
        <div role="menu" className="panel absolute right-0 top-full z-50 mt-2 w-56 p-1">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
              className="flex min-h-11 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] text-zinc-200 hover:bg-hover hover:text-white lg:min-h-9"
            >
              <item.icon size={16} strokeWidth={1.8} className="text-zinc-400" />
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
