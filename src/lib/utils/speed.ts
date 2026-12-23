/** Playback speed, as a multiple of the scenario's own pace. */

import { useSimulationStore } from "@/lib/stores/simulation-store";

const SPEEDS = [0.1, 0.25, 0.5, 1, 2, 4, 8] as const;

export function speedLabel(multiple: number): string {
  return `${Number(multiple.toPrecision(2))}×`;
}

/** Moves to the next faster or slower stop. */
export function nudgeSpeed(direction: 1 | -1): void {
  const { stepsPerFrame, nominal, setStepsPerFrame } = useSimulationStore.getState();
  const current = stepsPerFrame / nominal.stepsPerFrame;
  const next =
    direction > 0
      ? SPEEDS.find((speed) => speed > current * 1.01)
      : SPEEDS.findLast((speed) => speed < current * 0.99);
  if (next !== undefined) setStepsPerFrame(next * nominal.stepsPerFrame);
}
