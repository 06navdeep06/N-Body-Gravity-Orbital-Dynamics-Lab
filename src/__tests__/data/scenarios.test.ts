/**
 * Does each scenario actually show what its description promises? These run
 * the presets forward, because every defect they guard against was invisible
 * in the initial conditions.
 */

import { FlatSystem } from "@/lib/physics/flat-system";
import type { SystemState } from "@/lib/physics/types";
import { getPresetById, PRESETS } from "@/lib/presets";
import { DEFAULT_SCENARIO_ID } from "@/lib/presets/open-scenario";

function distance(state: SystemState, a: string, b: string): number {
  const p = state.bodies.find((body) => body.name === a)!.position;
  const q = state.bodies.find((body) => body.name === b)!.position;
  return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
}

/** Integrates until `time`, returning the first time two bodies touch, or null. */
function run(state: SystemState, time: number, dt = state.timeStep) {
  const flat = new FlatSystem(state);
  const steps = Math.round(time / dt);
  for (let i = 0; i < steps; i++) {
    flat.step(dt);
    if (flat.hasOverlap()) return { contactAt: (i + 1) * dt, state: flat.toState() };
  }
  return { contactAt: null, state: flat.toState() };
}

describe("scenarios", () => {
  it("opens on a preset that exists", () => {
    expect(getPresetById(DEFAULT_SCENARIO_ID)).toBeDefined();
  });

  it("frames bodies the viewer can see", () => {
    for (const preset of PRESETS) {
      const inside = preset.state.bodies.filter(
        (b) => Math.hypot(b.position.x, b.position.y, b.position.z) <= preset.view.radius * 1.75
      );
      expect(inside.length).toBeGreaterThanOrEqual(Math.min(2, preset.state.bodies.length) - 1);
      expect(preset.view.radius).toBeGreaterThan(0);
    }
  });

  it("figure-8 completes three laps without its bodies touching", () => {
    const { state } = getPresetById("figure-eight")!;
    const period = 6.32591398;
    const { contactAt, state: after } = run(state, period * 3);
    expect(contactAt).toBeNull();
    // A choreography: after whole periods everyone is back where they began.
    for (const [i, body] of after.bodies.entries()) {
      expect(body.position.x).toBeCloseTo(state.bodies[i]!.position.x, 1);
      expect(body.position.z).toBeCloseTo(state.bodies[i]!.position.z, 1);
    }
  });

  it("keeps the Moon and Io bound for a year of solar-system time", () => {
    const { state } = getPresetById("real-solar-system")!;
    const { contactAt, state: after } = run(state, 1);
    expect(contactAt).toBeNull();
    expect(distance(after, "Earth", "Moon")).toBeLessThan(0.0035);
    expect(distance(after, "Jupiter", "Io")).toBeLessThan(0.0032);
    // Earth is back where it started: one year is one year.
    const earth = after.bodies.find((b) => b.name === "Earth")!.position;
    const start = state.bodies.find((b) => b.name === "Earth")!.position;
    expect(Math.hypot(earth.x - start.x, earth.z - start.z)).toBeLessThan(0.05);
  });

  it("keeps the exaggerated Sun inside Mercury's orbit", () => {
    const preset = getPresetById("real-solar-system")!;
    expect(preset.maxDisplayRadius!).toBeLessThan(0.3075);
  });

  it("Saturn's ring particles hold their orbits and leave the Cassini Division open", () => {
    const { state } = getPresetById("saturn-rings")!;
    const { state: after } = run(state, 12);
    const saturn = after.bodies[0]!;
    let inDivision = 0;
    for (const body of after.bodies) {
      if (!body.name.startsWith("Ring particle")) continue;
      const r = Math.hypot(body.position.x, body.position.y, body.position.z);
      expect(r).toBeGreaterThan(saturn.radius);
      expect(r).toBeLessThan(142);
      if (r > 118 && r < 121.7) inDivision++;
    }
    expect(inDivision).toBe(0);
  });

  it("galaxies pass through each other within half a minute of watching", () => {
    const preset = getPresetById("galaxy-collision")!;
    const perSecond = preset.state.timeStep * preset.stepsPerFrame! * 60;
    const separation = (s: SystemState) => distance(s, "Blue core", "Amber core");
    // The stars carry 0.5% of the mass, so the cores alone set the encounter.
    const flat = new FlatSystem({
      ...preset.state,
      bodies: preset.state.bodies.filter((b) => b.name.endsWith("core")),
    });
    let closest = Infinity;
    for (let t = 0; t < perSecond * 30; t += 0.016) {
      flat.step(0.016);
      closest = Math.min(closest, separation(flat.toState()));
    }
    expect(closest).toBeLessThan(18);
  });
});
