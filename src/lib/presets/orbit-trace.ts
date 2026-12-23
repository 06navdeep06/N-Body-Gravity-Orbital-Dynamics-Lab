/**
 * Miniature orbit diagrams for the scenario list.
 *
 * Each picture is computed, not drawn: the preset's own bodies are integrated
 * for about one orbit with the simulation's own integrator and projected from
 * the scenario's own opening angle. If a preset changes, so does its picture.
 */

import { calculateAccelerationsWithGR } from "@/lib/physics/gr-correction";
import { FlatSystem } from "@/lib/physics/flat-system";
import { stepRK4 } from "@/lib/physics/rk4";
import type { CelestialBody, SystemState, Vector3D } from "@/lib/physics/types";
import type { Preset } from "@/lib/stores/simulation-store";

export interface TracePath {
  color: string;
  kind: "star" | "planet" | "hole" | "swarm";
  /** x, y pairs in [-1, 1], oldest first; y points down. */
  points: Float32Array;
}

const SAMPLES = 110;
const MAX_HEAVY = 7;
const MAX_LIGHT = 40;
/** RK4 needs about this many steps per orbit to draw a closed one. */
const STEPS_PER_ORBIT = 48;
const MAX_SUBSTEPS = 24;

const distance = (a: Vector3D, b: Vector3D) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** The heaviest bodies plus an even sample of the rest, minus moons. */
function chooseCast(preset: Preset): CelestialBody[] {
  const byMass = [...preset.state.bodies].sort((a, b) => b.mass - a.mass);
  const heaviest = byMass[0]!;
  const isMoon = (body: CelestialBody) =>
    byMass.some(
      (other) =>
        other !== heaviest &&
        other.mass > body.mass * 20 &&
        distance(other.position, body.position) < preset.view.radius * 0.03
    );
  const heavy = byMass.slice(0, MAX_HEAVY).filter((b) => b === heaviest || !isMoon(b));
  const rest = byMass.slice(MAX_HEAVY).filter((b) => !isMoon(b));
  const every = Math.max(1, Math.ceil(rest.length / MAX_LIGHT));
  return heavy.concat(rest.filter((_, i) => i % every === 0));
}

export function traceOrbits(preset: Preset): TracePath[] {
  const cast = chooseCast(preset);
  const { G, softening } = preset.state;
  const totalMass = cast.reduce((sum, b) => sum + b.mass, 0);
  const center = { x: 0, y: 0, z: 0 };
  const orbitTime = (r: number) => 2 * Math.PI * Math.sqrt(r ** 3 / (G * totalMass));

  const reaches = cast
    .map((b) => distance(b.position, center))
    .filter((r) => r > preset.view.radius * 1e-3)
    .sort((a, b) => a - b);
  const typical = Math.min(reaches[Math.floor(reaches.length / 2)] ?? 1, preset.view.radius);
  const swarm = cast.length > 20;
  // Full circles would merge a swarm into a solid disc; arcs show the motion.
  const duration = orbitTime(typical) * (swarm ? 0.16 : 0.94);

  const sampleDt = duration / SAMPLES;
  const fastest = orbitTime(reaches[0] ?? typical) / STEPS_PER_ORBIT;
  const substeps = Math.min(MAX_SUBSTEPS, Math.max(1, Math.ceil(sampleDt / fastest)));
  const dt = sampleDt / substeps;

  const az = ((preset.view.azimuth ?? 60) * Math.PI) / 180;
  // Seen from a little higher than in the scene, so flat orbits stay legible.
  const el = (Math.max(preset.view.elevation ?? 32, 24) * Math.PI) / 180;
  const project = (p: Vector3D, out: Float32Array, i: number) => {
    const right = -p.x * Math.sin(az) + p.z * Math.cos(az);
    const away = -(p.x * Math.cos(az) + p.z * Math.sin(az));
    out[i * 2] = -right / preset.view.radius;
    out[i * 2 + 1] = -(away * Math.sin(el) + p.y * Math.cos(el)) / preset.view.radius;
  };

  const paths: TracePath[] = cast.map((body) => ({
    color: body.isBlackHole ? "#000000" : body.color,
    kind: body.isBlackHole
      ? "hole"
      : swarm && body.mass < totalMass * 1e-3
        ? "swarm"
        : body.isLuminous !== false && (body.isFixed || body.mass > totalMass * 0.3)
          ? "star"
          : "planet",
    points: new Float32Array((SAMPLES + 1) * 2),
  }));

  let state: SystemState = { bodies: cast, timeStep: dt, G, softening };
  const record = (i: number) =>
    state.bodies.forEach((body, k) => project(body.position, paths[k]!.points, i));
  record(0);

  const relativistic = preset.enableGR
    ? calculateAccelerationsWithGR(preset.speedOfLight ?? 60)
    : null;
  const flat = relativistic ? null : new FlatSystem(state);
  for (let i = 1; i <= SAMPLES; i++) {
    for (let s = 0; s < substeps; s++) {
      if (relativistic) state = stepRK4(state, relativistic);
      else flat!.step(dt);
    }
    if (flat) state = flat.toState();
    record(i);
  }
  return paths;
}
