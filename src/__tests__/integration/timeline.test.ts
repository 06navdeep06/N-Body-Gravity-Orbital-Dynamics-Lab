import { getPresetById } from "@/lib/presets";
import { useSimulationStore } from "@/lib/stores/simulation-store";
import { MAX_HISTORY, useTimelineStore } from "@/lib/stores/timeline-store";
import { nudgeSpeed } from "@/lib/utils/speed";

const { state } = getPresetById("sun-planet")!;

beforeEach(() => {
  useTimelineStore.getState().clearHistory();
  useSimulationStore.getState().loadPreset(getPresetById("sun-planet")!);
});

describe("timeline", () => {
  it("restores the simulated time together with the state", () => {
    const { pushState } = useTimelineStore.getState();
    for (let i = 0; i < 5; i++) pushState(state, i * 0.5);
    const entry = useTimelineStore.getState().scrubTo(2)!;
    expect(entry.simTime).toBe(1);
    useSimulationStore.getState().restoreState(entry.state, entry.simTime);
    expect(useSimulationStore.getState().simTime).toBe(1);
    expect(useSimulationStore.getState().trails).toEqual({});
  });

  it("drops the abandoned future when recording resumes after a rewind", () => {
    const { pushState } = useTimelineStore.getState();
    for (let i = 0; i < 5; i++) pushState(state, i);
    useTimelineStore.getState().scrubTo(1);
    pushState(state, 1.5);
    expect(useTimelineStore.getState().history.map((h) => h.simTime)).toEqual([0, 1, 1.5]);
  });

  it("stays within its limit", () => {
    const { pushState } = useTimelineStore.getState();
    for (let i = 0; i < MAX_HISTORY + 20; i++) pushState(state, i);
    expect(useTimelineStore.getState().history.length).toBeLessThanOrEqual(MAX_HISTORY);
  });
});

describe("speed", () => {
  it("steps relative to the scenario's own pace and stops at the ends", () => {
    const multiple = () => {
      const { stepsPerFrame, nominal } = useSimulationStore.getState();
      return stepsPerFrame / nominal.stepsPerFrame;
    };
    nudgeSpeed(1);
    expect(multiple()).toBeCloseTo(2);
    for (let i = 0; i < 12; i++) nudgeSpeed(-1);
    expect(multiple()).toBeGreaterThan(0);
    expect(multiple()).toBeLessThan(1);
    useSimulationStore.getState().loadPreset(getPresetById("sun-planet")!);
    expect(multiple()).toBe(1);
  });
});
