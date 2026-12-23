"use client";

/**
 * Each body's predicted Keplerian path about whatever holds it: a dashed
 * ellipse when bound, the hyperbola it is following when not.
 */

import {
  computeOrbitalElements,
  dominantBody,
  inferPrimaryBody,
} from "@/lib/physics/orbital-elements";
import { useSceneFrame } from "@/lib/render/use-scene-frame";
import { useSimulationStore } from "@/lib/stores/simulation-store";
import { LineLayer, type Pen } from "./LineLayer";

const MAX_PATHS = 150;
const SEGMENTS = 128;

function Paths() {
  const { radius: sceneRadius } = useSceneFrame();

  const draw = (pen: Pen) => {
    const { system, primaryBodyId } = useSimulationStore.getState();
    const { bodies, G } = system;
    const primary = bodies.find((b) => b.id === primaryBodyId) ?? inferPrimaryBody(bodies);
    if (!primary) return;

    let paths = 0;
    for (const body of bodies) {
      if (body.id === primary.id || body.isFixed) continue;
      if (++paths > MAX_PATHS) break;
      const holder = primaryBodyId ? primary : dominantBody(body, bodies, primary);
      const elements = computeOrbitalElements(body, holder, G);
      if (!elements) continue;

      const { semiMajorAxis: a, eccentricity: e, inclination, raan, argPeriapsis: w } = elements;
      // Perifocal axes in world space, by the standard 3-1-3 rotation.
      const [cO, sO, cW, sW] = [Math.cos(raan), Math.sin(raan), Math.cos(w), Math.sin(w)];
      const [cI, sI] = [Math.cos(inclination), Math.sin(inclination)];
      const px = cO * cW - sO * sW * cI;
      const py = sO * cW + cO * sW * cI;
      const pz = sW * sI;
      const qx = -cO * sW - sO * cW * cI;
      const qy = -sO * sW + cO * cW * cI;
      const qz = cW * sI;

      const semiLatus = a * (1 - e * e);
      const c = holder.position;
      const at = (theta: number) => {
        const r = semiLatus / (1 + e * Math.cos(theta));
        const p = r * Math.cos(theta);
        const q = r * Math.sin(theta);
        return [c.x + px * p + qx * q, c.y + py * p + qy * q, c.z + pz * p + qz * q] as const;
      };

      pen.color(body.color, 0.55);
      // An unbound path runs off to infinity; stop it well outside the scene.
      const far = sceneRadius * 6;
      const limit = e < 1 ? Math.PI : Math.acos(Math.min(1, Math.max(-1, (semiLatus / far - 1) / e)));
      for (let i = 0; i < SEGMENTS; i += 2) {
        pen.segment(
          ...at(-limit + (2 * limit * i) / SEGMENTS),
          ...at(-limit + (2 * limit * (i + 1)) / SEGMENTS)
        );
      }
    }
  };

  return <LineLayer capacity={(MAX_PATHS * SEGMENTS) / 2} draw={draw} />;
}

export function OrbitEllipse() {
  const show = useSimulationStore((s) => s.showOrbitEllipses);
  return show ? <Paths /> : null;
}
