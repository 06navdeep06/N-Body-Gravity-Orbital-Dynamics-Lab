/**
 * Timeline management: a capped history of recent SystemStates (for
 * scrubbing/rewind) plus user-named snapshots (for indefinite save/restore).
 * Kept separate from `simulation-store` so pushing a new history entry every
 * few frames doesn't force every store subscriber to re-render.
 */

import { create } from "zustand";
import type { SystemState } from "@/lib/physics/types";

export const MAX_HISTORY = 1000;

/** A system state and the simulation time it was recorded at. */
export interface HistoryEntry {
  state: SystemState;
  simTime: number;
}

export interface Snapshot extends HistoryEntry {
  name: string;
  timestamp: number;
}

interface TimelineState {
  history: HistoryEntry[];
  /** Index into `history` the user is currently viewing. -1 when history is empty. */
  historyIndex: number;
  snapshots: Snapshot[];

  pushState: (state: SystemState, simTime: number) => void;
  scrubTo: (index: number) => HistoryEntry | null;
  clearHistory: () => void;

  saveSnapshot: (name: string, state: SystemState, simTime: number) => void;
  loadSnapshot: (index: number) => Snapshot | null;
  deleteSnapshot: (index: number) => void;
}

export const useTimelineStore = create<TimelineState>((set, get) => ({
  history: [],
  historyIndex: -1,
  snapshots: [],

  pushState: (state, simTime) =>
    set((s) => {
      // Resuming from a rewound position starts a new future: everything
      // recorded after that point no longer follows from what is on screen.
      const past = s.history.slice(
        s.historyIndex + 1 >= MAX_HISTORY ? 1 : 0,
        s.historyIndex + 1
      );
      past.push({ state, simTime });
      return { history: past, historyIndex: past.length - 1 };
    }),

  scrubTo: (index) => {
    const entry = get().history[index];
    if (!entry) return null;
    set({ historyIndex: index });
    return entry;
  },

  clearHistory: () => set({ history: [], historyIndex: -1 }),

  saveSnapshot: (name, state, simTime) =>
    set((s) => ({
      snapshots: [...s.snapshots, { name, state, simTime, timestamp: Date.now() }],
    })),

  loadSnapshot: (index) => get().snapshots[index] ?? null,

  deleteSnapshot: (index) =>
    set((s) => ({ snapshots: s.snapshots.filter((_, i) => i !== index) })),
}));
