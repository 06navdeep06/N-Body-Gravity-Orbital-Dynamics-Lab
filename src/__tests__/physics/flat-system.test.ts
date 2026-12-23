/**
 * `FlatSystem` is an optimisation, so its contract is "indistinguishable from
 * the reference implementation" — every test here compares the two.
 */

import { detectAndResolveCollisions } from "@/lib/physics/collisions";
import { FlatSystem } from "@/lib/physics/flat-system";
import { calculateEnergyMetrics, stepRK4 } from "@/lib/physics/rk4";
import type { SystemState } from "@/lib/physics/types";
import { PRESETS, getPresetById } from "@/lib/presets";

function largestPositionError(a: SystemState, b: SystemState): number {
  let worst = 0;
  a.bodies.forEach((body, i) => {
    const other = b.bodies[i]!;
    const size = Math.max(1, Math.hypot(body.position.x, body.position.y, body.position.z));
    worst = Math.max(
      worst,
      Math.hypot(
        body.position.x - other.position.x,
        body.position.y - other.position.y,
        body.position.z - other.position.z
      ) / size
    );
  });
  return worst;
}

describe("FlatSystem", () => {
  it.each(PRESETS.map((p) => [p.id, p] as const))("matches stepRK4 on %s", (_id, preset) => {
    const flat = new FlatSystem(preset.state);
    let reference = preset.state;
    for (let i = 0; i < 12; i++) {
      flat.step(preset.state.timeStep);
      reference = stepRK4(reference);
    }
    expect(largestPositionError(reference, flat.toState())).toBeLessThan(1e-11);
  });

  it("reports the same conserved quantities as calculateEnergyMetrics", () => {
    for (const preset of PRESETS) {
      const expected = calculateEnergyMetrics(preset.state);
      const actual = new FlatSystem(preset.state).energy();
      expect(actual.totalEnergy / expected.totalEnergy).toBeCloseTo(1, 10);
      expect(actual.kineticEnergy / expected.kineticEnergy).toBeCloseTo(1, 10);
      const scale = Math.max(1e-12, Math.abs(expected.angularMomentum.y));
      expect((actual.angularMomentum.y - expected.angularMomentum.y) / scale).toBeCloseTo(0, 10);
    }
  });

  it("flags an overlap exactly when the merge pass would find one", () => {
    const base = getPresetById("sun-planet")!.state;
    const at = (x: number): SystemState => ({
      ...base,
      bodies: base.bodies.map((b, i) => (i === 1 ? { ...b, position: { x, y: 0, z: 0 } } : b)),
    });
    for (const x of [20, 3.7, 3.5, 1]) {
      expect(new FlatSystem(at(x)).hasOverlap()).toBe(
        detectAndResolveCollisions(at(x)).events.length > 0
      );
    }
  });

  it("holds pinned bodies still and passes them through untouched", () => {
    const { state } = getPresetById("mini-solar-system")!;
    const flat = new FlatSystem(state);
    for (let i = 0; i < 50; i++) flat.step(state.timeStep);
    expect(flat.toState().bodies[0]).toBe(state.bodies[0]);
  });
});
