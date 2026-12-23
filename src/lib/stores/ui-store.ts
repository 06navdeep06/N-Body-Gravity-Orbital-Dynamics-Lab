/** Which panels are open. Layout only; nothing here affects the simulation. */

import { create } from "zustand";

export type InspectorTab = "body" | "view" | "physics";

/** Overlay footprint in CSS pixels; the camera centres the scene in the rest. */
export interface ViewportInsets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface UiState {
  scenariosOpen: boolean;
  launcherOpen: boolean;
  inspectorOpen: boolean;
  tab: InspectorTab;
  shortcutsOpen: boolean;
  /** Everything but the scene is hidden, for recording or just looking. */
  chromeHidden: boolean;
  insets: ViewportInsets;
  /** The first frames are on screen, shaders compiled. */
  sceneReady: boolean;

  setScenariosOpen: (open: boolean) => void;
  setInspectorOpen: (open: boolean) => void;
  setLauncherOpen: (open: boolean) => void;
  /** Opens the inspector on a tab. */
  showTab: (tab: InspectorTab) => void;
  setShortcutsOpen: (open: boolean) => void;
  toggleChrome: () => void;
  setInsets: (insets: ViewportInsets) => void;
  markSceneReady: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  scenariosOpen: false,
  launcherOpen: false,
  sceneReady: false,
  inspectorOpen: false,
  tab: "view",
  shortcutsOpen: false,
  chromeHidden: false,
  insets: { left: 0, right: 0, top: 0, bottom: 0 },

  setScenariosOpen: (scenariosOpen) => set({ scenariosOpen }),
  setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),
  setLauncherOpen: (launcherOpen) => set({ launcherOpen }),
  markSceneReady: () => set({ sceneReady: true }),
  showTab: (tab) => set({ tab, inspectorOpen: true }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
  toggleChrome: () => set((s) => ({ chromeHidden: !s.chromeHidden })),
  setInsets: (insets) => set({ insets }),
}));
