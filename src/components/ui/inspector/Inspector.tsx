"use client";

/** Right-hand panel on wide screens, bottom sheet on narrow ones. */

import { X } from "lucide-react";
import type { KeyboardEvent } from "react";
import { useLocale } from "@/lib/i18n/use-locale";
import { useUiStore, type InspectorTab } from "@/lib/stores/ui-store";
import { IconButton } from "../controls";
import { BodyTab } from "./BodyTab";
import { PhysicsTab } from "./PhysicsTab";
import { ViewTab } from "./ViewTab";

const TABS = [
  { id: "body", label: "ui.tab.body", Panel: BodyTab },
  { id: "view", label: "ui.tab.view", Panel: ViewTab },
  { id: "physics", label: "ui.tab.physics", Panel: PhysicsTab },
] as const satisfies readonly { id: InspectorTab; label: string; Panel: () => React.ReactNode }[];

export function Inspector() {
  const { t } = useLocale();
  const open = useUiStore((s) => s.inspectorOpen);
  const tab = useUiStore((s) => s.tab);
  const showTab = useUiStore((s) => s.showTab);
  const setOpen = useUiStore((s) => s.setInspectorOpen);

  if (!open) return null;
  const { Panel } = TABS.find(({ id }) => id === tab)!;

  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    const index = TABS.findIndex(({ id }) => id === tab);
    const next = TABS[(index + step + TABS.length) % TABS.length]!.id;
    showTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  };

  return (
    <aside
      aria-label={t("ui.controls")}
      className="panel pointer-events-auto fixed inset-x-0 bottom-0 z-30 flex h-[56dvh] flex-col max-lg:rounded-b-none max-lg:pb-[env(safe-area-inset-bottom)] motion-safe:animate-[sheet-in_200ms_cubic-bezier(0.2,0.8,0.2,1)] lg:inset-y-3 lg:left-auto lg:right-3 lg:h-auto lg:w-[312px] lg:motion-safe:animate-[slide-from-right_200ms_cubic-bezier(0.2,0.8,0.2,1)]"
    >
      <div className="flex shrink-0 items-center border-b border-line pl-2 pr-1.5">
        <div role="tablist" aria-label={t("ui.controls")} className="flex flex-1" onKeyDown={onKeyDown}>
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              id={`tab-${id}`}
              type="button"
              role="tab"
              aria-selected={id === tab}
              aria-controls="inspector-panel"
              tabIndex={id === tab ? 0 : -1}
              onClick={() => showTab(id)}
              className={`relative h-12 px-3 text-[13px] font-medium transition-colors after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full ${
                id === tab ? "text-white after:bg-sky-500" : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              {t(label)}
            </button>
          ))}
        </div>
        <IconButton icon={X} label={t("action.close")} onClick={() => setOpen(false)} />
      </div>
      <div
        key={tab}
        id="inspector-panel"
        role="tabpanel"
        aria-labelledby={`tab-${tab}`}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4"
      >
        <Panel />
      </div>
    </aside>
  );
}
