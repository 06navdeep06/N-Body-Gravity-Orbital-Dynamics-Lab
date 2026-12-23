import { findBlackHoles } from "@/components/scene/black-hole-geometry";
import {
  computeOrbitalElements,
  dominantBody,
  inferPrimaryBody,
  zUp,
} from "@/lib/physics/orbital-elements";
import type { CelestialBody } from "@/lib/physics/types";
import { getPresetById } from "@/lib/presets";
import { frameBodies } from "@/lib/render/framing";

const { bodies, G } = getPresetById("real-solar-system")!.state;
const named = (name: string) => bodies.find((b) => b.name === name)!;
const sun = inferPrimaryBody(bodies)!;

describe("dominantBody", () => {
  it.each([
    ["Moon", "Earth"],
    ["Io", "Jupiter"],
    ["Callisto", "Jupiter"],
    ["Earth", "Sun"],
    ["Pluto", "Sun"],
  ])("%s belongs to %s", (body, holder) => {
    expect(dominantBody(named(body), bodies, sun).name).toBe(holder);
  });

  it("gives the Moon a month, not a year", () => {
    const moon = named("Moon");
    const elements = computeOrbitalElements(moon, dominantBody(moon, bodies, sun), G)!;
    const days = elements.period * 365.25;
    expect(days).toBeGreaterThan(25);
    expect(days).toBeLessThan(30);
  });
});

describe("zUp", () => {
  it("measures inclination from the plane scenes lie in", () => {
    const earth = computeOrbitalElements(zUp(named("Earth")), zUp(sun), G)!;
    expect((earth.inclination * 180) / Math.PI).toBeCloseTo(0, 1);
    expect(earth.semiMajorAxis).toBeCloseTo(1, 2);
  });
});

describe("findBlackHoles", () => {
  it("goes by the tag, however compact an ordinary body is", () => {
    const make = (id: string, isBlackHole?: boolean): CelestialBody => ({
      id,
      name: id,
      mass: 1000,
      radius: 0.01,
      color: "#ffffff",
      position: { x: 0, y: 0, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
      isBlackHole,
    });
    const found = findBlackHoles([make("dense"), make("hole", true)], 1, 60);
    expect(found.map((h) => h.body.id)).toEqual(["hole"]);
  });
});

describe("frameBodies", () => {
  it("is not thrown off by one escaping body", () => {
    const ring = Array.from({ length: 60 }, (_, i) => ({
      ...named("Earth"),
      id: `r${i}`,
      position: { x: Math.cos(i), y: 0, z: Math.sin(i) },
    }));
    const escaper = { ...ring[0]!, id: "gone", mass: 1e-12, position: { x: 5000, y: 0, z: 0 } };
    expect(frameBodies([...ring, escaper]).radius).toBeLessThan(2);
  });
});
