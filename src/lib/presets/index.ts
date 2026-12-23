/**
 * Built-in starting configurations. All presets share the convention that
 * orbital motion lies in the XZ plane (Y up), so bodies visibly orbit when
 * viewed from above and the default camera angle reads clearly.
 */

import { circularOrbitVelocity } from "@/lib/utils/orbital-velocity";
import { REAL_SOLAR_SYSTEM_PRESET } from "@/lib/data/solar-system";
import { BLACK_HOLE_PRESETS } from "./black-holes";
import { SATURN_RINGS_PRESET } from "./saturn-rings";
import type { Preset } from "@/lib/stores/simulation-store";
import type { CelestialBody } from "@/lib/physics/types";

/** Deterministic PRNG (mulberry32) so generated presets (belt, galaxy) are reproducible. */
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

let bodyCounter = 0;
function id(prefix: string): string {
  bodyCounter += 1;
  return `${prefix}-${bodyCounter}`;
}

function tangentialVelocity(radius: number, speed: number, clockwise = false): { x: number; y: number; z: number } {
  const sign = clockwise ? 1 : -1;
  return { x: 0, y: 0, z: sign * speed };
}

// ---------------------------------------------------------------------------
// 1. Sun & Planet — simplest possible circular orbit.
// ---------------------------------------------------------------------------
function sunAndPlanet(): Preset {
  const G = 1;
  const sunMass = 1000;
  const r = 20;
  const v = circularOrbitVelocity(sunMass, r, G);

  const bodies: CelestialBody[] = [
    { id: id("sun"), name: "Sun", mass: sunMass, position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, color: "#fbbf24", radius: 3, isFixed: true },
    { id: id("planet"), name: "Planet", mass: 1, position: { x: r, y: 0, z: 0 }, velocity: tangentialVelocity(r, v), color: "#60a5fa", radius: 0.6 },
  ];

  return {
    id: "sun-planet",
    category: "orbits",
    view: { radius: 23, elevation: 28 },
    name: "Sun & Planet",
    description: "The simplest two-body circular orbit.",
    state: { bodies, timeStep: 0.01, G, softening: 0.05 },
  };
}

// ---------------------------------------------------------------------------
// 2. Binary Star — two comparable masses orbiting their common barycenter.
// ---------------------------------------------------------------------------
function binaryStar(): Preset {
  const G = 1;
  const m1 = 500;
  const m2 = 300;
  const d = 15;
  const r1 = (m2 / (m1 + m2)) * d;
  const r2 = (m1 / (m1 + m2)) * d;
  const vRel = Math.sqrt((G * (m1 + m2)) / d);
  const v1 = (m2 / (m1 + m2)) * vRel;
  const v2 = (m1 / (m1 + m2)) * vRel;

  const bodies: CelestialBody[] = [
    { id: id("starA"), name: "Star A", mass: m1, position: { x: -r1, y: 0, z: 0 }, velocity: tangentialVelocity(r1, v1), color: "#f97316", radius: 2.2 },
    { id: id("starB"), name: "Star B", mass: m2, position: { x: r2, y: 0, z: 0 }, velocity: tangentialVelocity(r2, v2, true), color: "#f43f5e", radius: 1.8 },
  ];

  return {
    id: "binary-star",
    category: "orbits",
    view: { radius: 13, elevation: 34 },
    stepsPerFrame: 3,
    name: "Binary Star",
    description: "Two stars orbiting their common center of mass.",
    state: { bodies, timeStep: 0.008, G, softening: 0.05 },
  };
}

// ---------------------------------------------------------------------------
// 3. Figure-8 — the Chenciner-Montgomery equal-mass three-body choreography.
// ---------------------------------------------------------------------------
/**
 * The bodies pass within 0.69 of each other, so radii summing to 0.70 made
 * them merge on the first pass and ended the choreography. This leaves a wide
 * margin and still reads clearly at the scenario's framing.
 */
const FIGURE_EIGHT_RADIUS = 0.07;

function figureEight(): Preset {
  const p1 = { x: 0.97000436, z: -0.24308753 };
  const v3 = { x: -0.93240737, z: -0.86473146 };

  const bodies: CelestialBody[] = [
    { id: id("f8-a"), name: "Body A", mass: 1, position: { x: p1.x, y: 0, z: p1.z }, velocity: { x: -v3.x / 2, y: 0, z: -v3.z / 2 }, color: "#34d399", radius: FIGURE_EIGHT_RADIUS },
    { id: id("f8-b"), name: "Body B", mass: 1, position: { x: -p1.x, y: 0, z: -p1.z }, velocity: { x: -v3.x / 2, y: 0, z: -v3.z / 2 }, color: "#a78bfa", radius: FIGURE_EIGHT_RADIUS },
    { id: id("f8-c"), name: "Body C", mass: 1, position: { x: 0, y: 0, z: 0 }, velocity: { x: v3.x, y: 0, z: v3.z }, color: "#fb7185", radius: FIGURE_EIGHT_RADIUS },
  ];

  return {
    id: "figure-eight",
    category: "orbits",
    view: { radius: 1.35, elevation: 62, azimuth: 90 },
    stepsPerFrame: 9,
    name: "Figure-8 Choreography",
    description: "Three equal masses tracing a closed figure-8 orbit.",
    state: { bodies, timeStep: 0.002, G: 1, softening: 0.01 },
  };
}

// ---------------------------------------------------------------------------
// 4. Mini Solar System — a sun with four planets at increasing radii.
// ---------------------------------------------------------------------------
function miniSolarSystem(): Preset {
  const G = 1;
  const sunMass = 2000;
  const planets = [
    { name: "Mercury", radius: 8, mass: 0.4, size: 0.35, color: "#a8a29e" },
    { name: "Venus", radius: 14, mass: 0.8, size: 0.5, color: "#f59e0b" },
    { name: "Earth", radius: 22, mass: 1, size: 0.55, color: "#3b82f6" },
    { name: "Mars", radius: 32, mass: 0.3, size: 0.4, color: "#ef4444" },
  ];

  const bodies: CelestialBody[] = [
    { id: id("sun"), name: "Sun", mass: sunMass, position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, color: "#fbbf24", radius: 3.5, isFixed: true },
    ...planets.map((p) => {
      const v = circularOrbitVelocity(sunMass, p.radius, G);
      const body: CelestialBody = {
        id: id(p.name.toLowerCase()),
        name: p.name,
        mass: p.mass,
        position: { x: p.radius, y: 0, z: 0 },
        velocity: tangentialVelocity(p.radius, v),
        color: p.color,
        radius: p.size,
      };
      return body;
    }),
  ];

  return {
    id: "mini-solar-system",
    category: "orbits",
    view: { radius: 34, elevation: 30 },
    name: "Mini Solar System",
    description: "A sun with four planets on circular orbits.",
    state: { bodies, timeStep: 0.006, G, softening: 0.05 },
  };
}

// ---------------------------------------------------------------------------
// 5. Asteroid Belt — a sun plus ~80 small bodies in a ring. Stresses the
//    instanced-rendering / octree performance path.
// ---------------------------------------------------------------------------
function asteroidBelt(): Preset {
  const G = 1;
  const sunMass = 3000;
  const rng = mulberry32(1337);
  const bodies: CelestialBody[] = [
    { id: id("sun"), name: "Sun", mass: sunMass, position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, color: "#fde047", radius: 4, isFixed: true },
  ];

  // A Jupiter-analog outside the belt. Kirkwood gaps are *caused* by
  // resonances with a massive perturber, so without one there is nothing for
  // the gap analysis to find.
  const jupiterRadius = 45;
  const jupiterSpeed = circularOrbitVelocity(sunMass, jupiterRadius, G);
  bodies.push({
    id: id("jupiter"),
    name: "Jupiter",
    mass: 30,
    position: { x: jupiterRadius, y: 0, z: 0 },
    velocity: { x: 0, y: 0, z: -jupiterSpeed },
    color: "#d8ca9d",
    radius: 1.6,
  });

  // Belt spanning ~18–32, which brackets the 3:1 (a≈21.6) through
  // 2:1 (a≈28.3) resonances with Jupiter at a=45.
  const count = 120;
  for (let i = 0; i < count; i++) {
    const angle = rng() * Math.PI * 2;
    const radius = 18 + rng() * 14;
    const speed = circularOrbitVelocity(sunMass, radius, G) * (0.99 + rng() * 0.02);
    const mass = 0.01 + rng() * 0.05;
    const size = 0.08 + rng() * 0.1;

    bodies.push({
      id: id("asteroid"),
      name: `Asteroid ${i + 1}`,
      mass,
      position: { x: radius * Math.cos(angle), y: (rng() - 0.5) * 0.6, z: radius * Math.sin(angle) },
      velocity: { x: speed * Math.sin(angle), y: 0, z: -speed * Math.cos(angle) },
      color: "#a8a29e",
      radius: size,
    });
  }

  return {
    id: "asteroid-belt",
    category: "many-body",
    view: { radius: 46, elevation: 34 },
    name: "Asteroid Belt",
    description:
      "120 asteroids share a star with a Jupiter-like planet. Turn on Resonances in the View tab to look for the Kirkwood gaps its pull carves.",
    state: { bodies, timeStep: 0.006, G, softening: 0.1 },
  };
}

// ---------------------------------------------------------------------------
// 6. Galaxy Collision — two star clusters on a collision course.
// ---------------------------------------------------------------------------
function galaxyCollision(): Preset {
  const G = 1;
  const rng = mulberry32(2024);
  const bodies: CelestialBody[] = [];

  function makeGalaxy(options: {
    name: string;
    centerX: number;
    driftZ: number;
    coreMass: number;
    coreColor: string;
    /** Star colours from the centre outwards. */
    starColors: readonly string[];
    count: number;
    /** Tilt of the disk about the X axis, in radians. */
    tilt: number;
  }) {
    const { name, centerX, driftZ, coreMass, coreColor, starColors, count, tilt } = options;
    bodies.push({
      id: id("core"),
      name: `${name} core`,
      mass: coreMass,
      position: { x: centerX, y: 0, z: 0 },
      velocity: { x: 0, y: 0, z: driftZ },
      color: coreColor,
      radius: 1.3,
    });

    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);
    for (let i = 0; i < count; i++) {
      const angle = rng() * Math.PI * 2;
      // Denser towards the centre, like a real disk.
      const t = Math.pow(rng(), 1.35);
      const radius = 3.5 + t * 15;
      const speed = circularOrbitVelocity(coreMass, radius, G);
      const u = radius * Math.cos(angle);
      const v = radius * Math.sin(angle);
      const vu = speed * Math.sin(angle);
      const vv = -speed * Math.cos(angle);
      const lift = (rng() - 0.5) * 0.8;
      const band = Math.min(starColors.length - 1, Math.floor((t + (rng() - 0.5) * 0.3) * starColors.length));
      bodies.push({
        id: id("star"),
        name: `${name} star ${i + 1}`,
        mass: 0.05 + rng() * 0.15,
        position: { x: centerX + u, y: v * sinT + lift * cosT, z: v * cosT - lift * sinT },
        velocity: { x: vu, y: vv * sinT, z: driftZ + vv * cosT },
        color: starColors[Math.max(0, band)]!,
        radius: 0.05,
        isLuminous: true,
      });
    }
  }

  makeGalaxy({
    name: "Blue",
    centerX: -34,
    driftZ: 2.4,
    coreMass: 4000,
    coreColor: "#cfe0ff",
    starColors: ["#fff3dc", "#dbe7ff", "#a9c8ff", "#7fb0ff"],
    count: 190,
    tilt: 0.25,
  });
  makeGalaxy({
    name: "Amber",
    centerX: 34,
    driftZ: -2.7,
    coreMass: 3500,
    coreColor: "#ffd9a0",
    starColors: ["#fff0d0", "#ffd7a0", "#ffb066", "#ff8a5c"],
    count: 170,
    tilt: -0.75,
  });

  return {
    id: "galaxy-collision",
    category: "many-body",
    view: { radius: 50, elevation: 42 },
    stepsPerFrame: 2,
    name: "Galaxy Collision",
    description:
      "Two disk galaxies, 362 bodies in all, fall past each other. Tides pull long tails out of both disks before the cores close in.",
    state: { bodies, timeStep: 0.006, G, softening: 0.3 },
  };
}

// ---------------------------------------------------------------------------
// 7. Mercury Precession — eccentric orbit with GR precession enabled.
// ---------------------------------------------------------------------------
function mercuryPrecession(): Preset {
  const G = 1;
  const starMass = 5000;
  const a = 15;
  const e = 0.2;
  const periapsis = a * (1 - e);
  const vPeriapsis = Math.sqrt(((G * starMass) / a) * ((1 + e) / (1 - e)));

  const bodies: CelestialBody[] = [
    { id: id("star"), name: "Star", mass: starMass, position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, color: "#fde68a", radius: 3, isFixed: true },
    { id: id("mercury"), name: "Mercury", mass: 0.5, position: { x: periapsis, y: 0, z: 0 }, velocity: tangentialVelocity(periapsis, vPeriapsis), color: "#94a3b8", radius: 0.4 },
  ];

  return {
    id: "mercury-precession",
    category: "relativity",
    view: { radius: 19, elevation: 55 },
    stepsPerFrame: 3,
    name: "Mercury Precession",
    description: "An eccentric orbit (e≈0.2) under post-Newtonian gravity. The ellipse itself slowly rotates, the effect that gave Einstein his first test of general relativity.",
    state: { bodies, timeStep: 0.004, G, softening: 0.02 },
    enableGR: true,
    speedOfLight: 300,
  };
}

export const PRESETS: Preset[] = [
  sunAndPlanet(),
  binaryStar(),
  figureEight(),
  miniSolarSystem(),
  asteroidBelt(),
  SATURN_RINGS_PRESET,
  galaxyCollision(),
  mercuryPrecession(),
  REAL_SOLAR_SYSTEM_PRESET,
  ...BLACK_HOLE_PRESETS,
];

export function getPresetById(presetId: string): Preset | undefined {
  return PRESETS.find((p) => p.id === presetId);
}
