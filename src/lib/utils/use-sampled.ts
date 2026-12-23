"use client";

/**
 * Reads simulation state at a human rate.
 *
 * The physics loop writes the store sixty times a second. A readout that
 * subscribes to it directly re-renders sixty times a second to show digits
 * nobody can read that fast; this samples instead, and refreshes at once when
 * the scene is replaced or edited.
 */

import { useEffect, useRef, useState } from "react";
import { useSimulationStore } from "@/lib/stores/simulation-store";

type SimulationState = ReturnType<typeof useSimulationStore.getState>;

export function useSampled<T>(select: (state: SimulationState) => T, hz = 8): T {
  const [value, setValue] = useState<T>(() => select(useSimulationStore.getState()));
  const selectRef = useRef(select);
  useEffect(() => {
    selectRef.current = select;
  });

  useEffect(() => {
    const sample = () => setValue(() => selectRef.current(useSimulationStore.getState()));
    sample();
    const timer = setInterval(sample, 1000 / hz);
    const unsubscribe = useSimulationStore.subscribe((state, previous) => {
      if (state.generation !== previous.generation || state.selectedBodyId !== previous.selectedBodyId) {
        sample();
      }
    });
    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, [hz]);

  return value;
}
