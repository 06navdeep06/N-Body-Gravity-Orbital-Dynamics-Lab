/**
 * Saturn's rings as individual particles, at true scale.
 *
 * Units: length = 1000 km (Mm), time = hours, G = 1, so "mass" is GM in
 * Mm³/h². Orbital periods then come out in hours directly — the inner edge of
 * the C ring laps the planet in under six, the A ring in about fourteen.
 *
 * Mimas and Enceladus are on their real orbits, and Prometheus and Pandora
 * shepherd the outer edge. The whole system is tipped by Saturn's 26.7° axial
 * tilt so that particles lie in the plane of the rendered rings.
 */

import type { CelestialBody, Vector3D } from "@/lib/physics/types";
import type { Preset } from "@/lib/stores/simulation-store";

const GM_SATURN = 491_586;
const SATURN_RADIUS = 58.232;
/** Matches the ring tilt in the "saturn" render profile. */
const TILT = 0.47;
const PARTICLES = 420;

/** [inner, outer, share of particles, colour] for each main ring, in Mm. */
const RINGS: readonly (readonly [number, number, number, string])[] = [
  [74.5, 92, 0.16, "#9c8f7c"], // C ring
  [92, 117.5, 0.52, "#f0dfbd"], // B ring
  [122.2, 136.8, 0.32, "#cdbd9c"], // A ring; the gap below it is the Cassini Division
];

const MOONS = [
  { name: "Prometheus", a: 139.38, gm: 0.0138, radius: 0.9, color: "#cfc8ba" },
  { name: "Pandora", a: 141.72, gm: 0.0118, radius: 0.9, color: "#cfc8ba" },
  { name: "Mimas", a: 185.54, gm: 32.4, radius: 2.2, color: "#d9d6d0" },
  { name: "Enceladus", a: 238.04, gm: 93.4, radius: 2.8, color: "#eef4f8" },
] as const;

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Point `along` the ring plane's axes, tipped about X by Saturn's tilt. */
function inRingPlane(u: number, v: number): Vector3D {
  return { x: u, y: v * Math.sin(TILT), z: -v * Math.cos(TILT) };
}

function circular(r: number, angle: number): { position: Vector3D; velocity: Vector3D } {
  const speed = Math.sqrt(GM_SATURN / r);
  return {
    position: inRingPlane(r * Math.cos(angle), r * Math.sin(angle)),
    velocity: inRingPlane(-speed * Math.sin(angle), speed * Math.cos(angle)),
  };
}

function buildBodies(): CelestialBody[] {
  const rng = mulberry32(60918);
  const bodies: CelestialBody[] = [
    {
      id: "sr-saturn",
      name: "Saturn",
      mass: GM_SATURN,
      position: { x: 0, y: 0, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
      color: "#ead6b8",
      radius: SATURN_RADIUS,
      isFixed: true,
      isLuminous: false,
    },
  ];

  MOONS.forEach((moon, i) => {
    bodies.push({
      id: `sr-${moon.name.toLowerCase()}`,
      name: moon.name,
      mass: moon.gm,
      ...circular(moon.a, 0.6 + i * 1.7),
      color: moon.color,
      radius: moon.radius,
    });
  });

  let index = 0;
  for (const [inner, outer, share, color] of RINGS) {
    const count = Math.round(PARTICLES * share);
    for (let i = 0; i < count; i++) {
      // Uniform per unit area rather than per unit radius.
      const r = Math.sqrt(inner * inner + rng() * (outer * outer - inner * inner));
      index += 1;
      bodies.push({
        id: `sr-ring-${index}`,
        name: `Ring particle ${index}`,
        mass: 1e-9,
        ...circular(r, rng() * Math.PI * 2),
        color,
        radius: 0.01,
        isLuminous: true,
      });
    }
  }

  return bodies;
}

export const SATURN_RINGS_PRESET: Preset = {
  id: "saturn-rings",
  category: "many-body",
  view: { radius: 190, elevation: 14, azimuth: 28 },
  stepsPerFrame: 2,
  name: "Saturn's Rings",
  description:
    "420 ring particles at true scale, each on its own orbit. The inner edge laps the planet in under six hours, the outer edge in about fourteen, and the empty band is the Cassini Division.",
  state: { bodies: buildBodies(), timeStep: 0.02, G: 1, softening: 0.01 },
  timeUnit: { label: "h", earthDaysPerUnit: 1 / 24 },
};
