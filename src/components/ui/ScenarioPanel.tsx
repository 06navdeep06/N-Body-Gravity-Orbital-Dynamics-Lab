"use client";

/** Every scenario, grouped, each with a computed picture of its orbits. */

import { X } from "lucide-react";
import { PRESETS } from "@/lib/presets";
import { openScenario } from "@/lib/presets/open-scenario";
import { useLocale } from "@/lib/i18n/use-locale";
import { useSimulationStore, type ScenarioCategory } from "@/lib/stores/simulation-store";
import { useUiStore } from "@/lib/stores/ui-store";
import { isCompact } from "@/lib/utils/viewport";
import { IconButton } from "./controls";
import { OrbitThumbnail } from "./OrbitThumbnail";

const CATEGORIES = [
  { id: "relativity", label: "ui.category.relativity" },
  { id: "orbits", label: "ui.category.orbits" },
  { id: "many-body", label: "ui.category.many" },
] as const satisfies readonly { id: ScenarioCategory; label: string }[];

export function ScenarioPanel() {
  const open = useUiStore((s) => s.scenariosOpen);
  const setOpen = useUiStore((s) => s.setScenariosOpen);
  const presetId = useSimulationStore((s) => s.presetId);
  const { t } = useLocale();

  if (!open) return null;

  return (
    <nav
      aria-label={t("ui.scenarios")}
      className="panel pointer-events-auto fixed inset-2 z-40 flex flex-col motion-safe:animate-[slide-from-left_200ms_cubic-bezier(0.2,0.8,0.2,1)] sm:right-auto sm:w-[360px] lg:inset-y-3 lg:left-3"
    >
      <header className="flex shrink-0 items-center justify-between py-2 pl-4 pr-2">
        <h2 className="text-base font-semibold text-white">{t("ui.scenarios")}</h2>
        <IconButton icon={X} label={t("action.close")} shortcut="Esc" onClick={() => setOpen(false)} />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {CATEGORIES.map((category) => (
          <section key={category.id} className="pb-2">
            <h3 className="px-2 pb-1 pt-2 text-[13px] text-zinc-400">{t(category.label)}</h3>
            <ul>
              {PRESETS.filter((preset) => preset.category === category.id).map((preset) => {
                const current = preset.id === presetId;
                return (
                  <li key={preset.id}>
                    <button
                      type="button"
                      aria-current={current ? "true" : undefined}
                      onClick={() => {
                        openScenario(preset.id);
                        // On a phone the list covers the scene it just opened.
                        if (isCompact()) setOpen(false);
                      }}
                      className={`flex w-full gap-3 rounded-lg p-2 text-left transition-colors ${
                        current ? "bg-zinc-800/80" : "hover:bg-hover"
                      }`}
                    >
                      <OrbitThumbnail preset={preset} />
                      <span className="min-w-0">
                        <span
                          className={`block text-[13px] font-medium ${current ? "text-sky-400" : "text-zinc-100"}`}
                        >
                          {preset.name}
                        </span>
                        <span className="mt-0.5 line-clamp-3 text-xs leading-snug text-zinc-400">
                          {preset.description}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </nav>
  );
}
