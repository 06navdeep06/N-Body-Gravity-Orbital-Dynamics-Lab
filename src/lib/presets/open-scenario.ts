/**
 * The one way to open or restart a scenario.
 *
 * Loading a preset touches more than the simulation store: rewind history,
 * the analytics and phase-space recorders and the wave analyser all hold data
 * about the *previous* system, and each caller used to clear a different
 * subset of them.
 */

import { analyticsRecorder } from "@/lib/analytics/recorder";
import { gwAnalyser } from "@/lib/physics/gravitational-waves";
import { poincareRecorder } from "@/lib/physics/poincare";
import type { SystemState } from "@/lib/physics/types";
import { useA11yStore } from "@/lib/stores/a11y-store";
import { useSimulationStore } from "@/lib/stores/simulation-store";
import { useTimelineStore } from "@/lib/stores/timeline-store";
import { readStateFromURL } from "@/lib/utils/share";
import { getPresetById } from "./index";

/** The scenario a first-time visitor lands on. */
export const DEFAULT_SCENARIO_ID = "black-hole-accretion";

/** The last non-preset scene, so Reset can return to it. */
let customScene: SystemState | null = null;

export function clearRecordings(): void {
  useTimelineStore.getState().clearHistory();
  analyticsRecorder.clear();
  poincareRecorder.clear();
  gwAnalyser.reset();
}

/** Points the address bar at a preset, so the URL is always shareable. */
function writePresetToURL(id: string | null): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  url.searchParams.delete("state");
  if (id) url.searchParams.set("preset", id);
  else url.searchParams.delete("preset");
  window.history.replaceState(window.history.state, "", url);
}

/** Starts motion unless the visitor asked their system for less of it. */
function autoplay(): void {
  if (!useA11yStore.getState().reducedMotion) useSimulationStore.getState().play();
}

export function openScenario(id: string): boolean {
  const preset = getPresetById(id);
  if (!preset) return false;
  useSimulationStore.getState().loadPreset(preset);
  clearRecordings();
  writePresetToURL(id);
  autoplay();
  return true;
}

/** Opens a generated or scripted system. */
export function openCustomSystem(system: SystemState): void {
  loadCustom(system);
  writePresetToURL(null);
}

function loadCustom(system: SystemState): void {
  customScene = system;
  useSimulationStore.getState().setSystem(system);
  clearRecordings();
  autoplay();
}

/** What the address asks for: a shared system, a named scenario, or the default. */
export function openFromURL(): void {
  // A shared link stays in the address bar, so reloading opens it again.
  const shared = readStateFromURL();
  if (shared) {
    loadCustom(shared);
    return;
  }
  const requested = new URLSearchParams(window.location.search).get("preset");
  if (requested && openScenario(requested)) return;
  openScenario(DEFAULT_SCENARIO_ID);
}

/** Back to the start of whatever is loaded, keeping the play/pause state. */
export function restartScenario(): void {
  const store = useSimulationStore.getState();
  const wasRunning = store.isRunning;
  const preset = getPresetById(store.presetId);
  if (preset) store.loadPreset(preset);
  else if (customScene) store.setSystem(customScene);
  else return;
  clearRecordings();
  if (wasRunning) useSimulationStore.getState().play();
  else useSimulationStore.getState().pause();
}
