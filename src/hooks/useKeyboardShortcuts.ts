"use client";

/**
 * Global keyboard shortcuts, listed for users in <ShortcutsCheatsheet />.
 * Ignored while typing, and Space is left alone on a focused button so that
 * it still presses the button.
 */

import { useEffect } from "react";
import { PRESETS } from "@/lib/presets";
import { openScenario, restartScenario } from "@/lib/presets/open-scenario";
import { useSimulationStore } from "@/lib/stores/simulation-store";
import { useUiStore } from "@/lib/stores/ui-store";
import { nudgeSpeed } from "@/lib/utils/speed";

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement) return !["range", "checkbox", "color"].includes(target.type);
  return ["TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable;
}

function closeTopmost(): void {
  const ui = useUiStore.getState();
  const simulation = useSimulationStore.getState();
  if (ui.chromeHidden) ui.toggleChrome();
  else if (ui.launcherOpen) ui.setLauncherOpen(false);
  else if (ui.scenariosOpen) ui.setScenariosOpen(false);
  else simulation.selectBody(null);
}

const ACTIONS: Record<string, () => void> = {
  r: restartScenario,
  s: () => useUiStore.getState().setScenariosOpen(!useUiStore.getState().scenariosOpen),
  c: () => useUiStore.getState().setInspectorOpen(!useUiStore.getState().inspectorOpen),
  a: () => useUiStore.getState().setLauncherOpen(true),
  h: () => useUiStore.getState().toggleChrome(),
  "?": () => useUiStore.getState().setShortcutsOpen(true),
  ",": () => nudgeSpeed(-1),
  ".": () => nudgeSpeed(1),
  f: () => {
    const { selectedBodyId, cameraMode, setCameraMode } = useSimulationStore.getState();
    if (selectedBodyId) setCameraMode(cameraMode === "follow" ? "free" : "follow");
  },
  g: () => useSimulationStore.getState().toggleShowSpacetimeGrid(),
  t: () => useSimulationStore.getState().toggleShowTrails(),
  l: () => useSimulationStore.getState().toggleShowLabels(),
  n: () => useSimulationStore.getState().toggleShowResonances(),
  w: () => useSimulationStore.getState().toggleShowGwStrain(),
  escape: closeTopmost,
  delete: removeSelected,
  backspace: removeSelected,
};

function removeSelected(): void {
  const { selectedBodyId, removeBody } = useSimulationStore.getState();
  if (selectedBodyId) removeBody(selectedBodyId);
}

export function useKeyboardShortcuts() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
      if (document.querySelector("dialog[open]")) return;

      if (event.key === " ") {
        if (event.target instanceof HTMLButtonElement) return;
        event.preventDefault();
        useSimulationStore.getState().togglePlay();
        return;
      }
      const action = ACTIONS[event.key.toLowerCase()];
      if (action) {
        event.preventDefault();
        action();
        return;
      }
      const preset = /^[1-9]$/.test(event.key) ? PRESETS[Number(event.key) - 1] : undefined;
      if (preset) openScenario(preset.id);
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
