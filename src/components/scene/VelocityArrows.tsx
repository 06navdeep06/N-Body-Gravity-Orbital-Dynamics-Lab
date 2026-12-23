"use client";

/** Velocity arrows, all on one scale: twice the speed is twice the length. */

import { useRef } from "react";
import { useSceneFrame } from "@/lib/render/use-scene-frame";
import { useSimulationStore } from "@/lib/stores/simulation-store";
import { LineLayer, type Pen } from "./LineLayer";

const MAX_ARROWS = 400;
/** Length of the fastest body's arrow, in scene radii. */
const LONGEST = 0.32;

function Arrows() {
  const { radius } = useSceneFrame();
  const reference = useRef(0);

  const draw = (pen: Pen) => {
    const { bodies } = useSimulationStore.getState().system;
    const shown = bodies.slice(0, MAX_ARROWS);
    const fastest = shown.reduce(
      (max, { velocity: v }) => Math.max(max, Math.hypot(v.x, v.y, v.z)),
      0
    );
    if (fastest <= 0) return;
    // Falls slowly: otherwise every arrow would breathe with one eccentric orbit.
    reference.current = Math.max(fastest, reference.current * 0.998);
    const scale = (LONGEST * radius) / reference.current;

    for (const { position: p, velocity: v, color } of shown) {
      const speed = Math.hypot(v.x, v.y, v.z);
      const length = speed * scale;
      if (length < radius * 1e-3) continue;
      const [dx, dy, dz] = [v.x / speed, v.y / speed, v.z / speed];
      const [tx, ty, tz] = [p.x + dx * length, p.y + dy * length, p.z + dz * length];
      pen.color(color, 1);
      pen.segment(p.x, p.y, p.z, tx, ty, tz);

      // Barbs lie flat in the orbital plane; for a vertical arrow use x instead.
      const flat = Math.hypot(dx, dz);
      const [sx, sz] = flat > 1e-3 ? [-dz / flat, dx / flat] : [1, 0];
      const barb = Math.min(length * 0.3, radius * 0.03);
      for (const side of [-0.5, 0.5]) {
        pen.segment(
          tx, ty, tz,
          tx - dx * barb + sx * barb * side,
          ty - dy * barb,
          tz - dz * barb + sz * barb * side
        );
      }
    }
  };

  return <LineLayer capacity={MAX_ARROWS * 3} draw={draw} />;
}

export function VelocityArrows() {
  const show = useSimulationStore((s) => s.showVelocityArrows);
  return show ? <Arrows /> : null;
}
