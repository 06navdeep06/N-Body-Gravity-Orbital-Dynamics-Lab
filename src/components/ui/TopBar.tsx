"use client";

/** Title, scenario switcher and tools, over a scrim at the top of the scene. */

import {
  BarChart3,
  Code2,
  LayoutGrid,
  Orbit,
  Route,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { getPresetById } from "@/lib/presets";
import { useLocale } from "@/lib/i18n/use-locale";
import { useSimulationStore } from "@/lib/stores/simulation-store";
import { useUiStore } from "@/lib/stores/ui-store";
import { BodyLauncherButton } from "./BodyLauncherButton";
import { EnterVrButton } from "./EnterVrButton";
import { ExportMenu } from "./ExportMenu";
import { IconButton } from "./controls";
import { Logo } from "./Logo";
import { Menu } from "./Menu";

export function TopBar() {
  const { t } = useLocale();
  const inspectorOpen = useUiStore((s) => s.inspectorOpen);
  const scenariosOpen = useUiStore((s) => s.scenariosOpen);
  const setInspectorOpen = useUiStore((s) => s.setInspectorOpen);
  const setScenariosOpen = useUiStore((s) => s.setScenariosOpen);
  const preset = useSimulationStore((s) => getPresetById(s.presetId));
  const store = useSimulationStore.getState;

  return (
    <header className="scrim-top pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-3 px-3 pb-10 pt-[max(0.75rem,env(safe-area-inset-top))]">
      {/* The list has its own heading; two titles side by side would compete. */}
      <div className={scenariosOpen ? "lg:invisible" : undefined}>
        <div className="pointer-events-auto flex items-center gap-2">
          <Logo className="ml-1 size-7 shrink-0 text-white" />
          <IconButton
            icon={LayoutGrid}
            label={t("ui.scenarios")}
            shortcut="S"
            showLabel
            onClick={() => setScenariosOpen(true)}
          />
        </div>
        <div className="ml-1 mt-3 max-w-72 [text-shadow:0_1px_6px_#000] max-lg:mt-1.5">
          <h1 className="text-xl font-semibold leading-tight text-white max-lg:text-base">
            {preset?.name ?? t("ui.custom.name")}
          </h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-zinc-300 max-lg:hidden">
            {preset?.description ?? t("ui.custom.body")}
          </p>
        </div>
      </div>

      <div
        className={`pointer-events-auto flex items-center gap-0.5 transition-[margin] duration-200 ${
          inspectorOpen ? "lg:mr-[320px]" : ""
        }`}
      >
        <BodyLauncherButton />
        <Menu
          icon={Sparkles}
          label={t("ui.tools")}
          showLabel
          items={[
            {
              icon: Orbit,
              label: t("action.generate"),
              onSelect: () => store().setProceduralPanelOpen(true),
            },
            {
              icon: Code2,
              label: t("action.scenarioScript"),
              onSelect: () => store().setScriptEditorOpen(true),
            },
            {
              icon: Route,
              label: t("action.planTransfer"),
              onSelect: () => store().setTransferPlannerOpen(true),
            },
            {
              icon: BarChart3,
              label: t("action.analytics"),
              onSelect: () => store().setAnalyticsOpen(true),
            },
          ]}
        />
        <ExportMenu />
        <EnterVrButton />
        <IconButton
          icon={SlidersHorizontal}
          label={t("ui.controls")}
          shortcut="C"
          showLabel
          active={inspectorOpen}
          aria-expanded={inspectorOpen}
          onClick={() => setInspectorOpen(!inspectorOpen)}
        />
      </div>
    </header>
  );
}
