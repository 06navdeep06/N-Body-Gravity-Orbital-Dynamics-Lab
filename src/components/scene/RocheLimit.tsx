"use client";

/**
 * A ring at the Roche limit of each heavy body. It brightens while something
 * is inside, where tides would pull a loose body apart.
 */

import { rocheLimitForSystem } from "@/lib/physics/tidal";
import { useSimulationStore } from "@/lib/stores/simulation-store";
import { LineLayer, type Pen } from "./LineLayer";

const MASS_FRACTION_THRESHOLD = 0.05;
const MAX_RINGS = 8;
const SEGMENTS = 160;
const X = { x: 1, y: 0, z: 0 };
const Z = { x: 0, y: 0, z: 1 };

function drawRings(pen: Pen, _camera: unknown, elapsed: number): void {
  const { bodies } = useSimulationStore.getState().system;
  const totalMass = bodies.reduce((sum, b) => sum + b.mass, 0);
  if (totalMass <= 0) return;

  bodies
    .filter((b) => b.mass / totalMass > MASS_FRACTION_THRESHOLD)
    .slice(0, MAX_RINGS)
    .forEach((body) => {
      const limit = rocheLimitForSystem(body, bodies);
      if (limit <= body.radius) return;
      const { x, y, z } = body.position;
      const breached = bodies.some(
        ({ id, mass, position: p }) =>
          id !== body.id && mass < body.mass && Math.hypot(p.x - x, p.y - y, p.z - z) < limit
      );
      pen.color("#ff4d4d", breached ? 0.85 + 0.15 * Math.sin(elapsed * 5) : 0.4);
      pen.circle(body.position, limit, X, Z, SEGMENTS);
    });
}

export function RocheLimit() {
  const show = useSimulationStore((s) => s.showRocheLimits);
  return show ? <LineLayer capacity={MAX_RINGS * SEGMENTS} draw={drawRings} /> : null;
}
