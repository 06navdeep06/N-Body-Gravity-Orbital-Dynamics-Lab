"use client";

/**
 * Arcs joining bodies in mean-motion resonance. Pairs are detected a little
 * over once a second; the arcs follow their bodies every frame.
 */

import { useEffect, useRef } from "react";
import { inferPrimaryBody } from "@/lib/physics/orbital-elements";
import { detectResonances, type ResonancePair } from "@/lib/physics/resonance";
import { resonanceColor } from "@/lib/render/resonance-color";
import { useSimulationStore } from "@/lib/stores/simulation-store";
import { LineLayer } from "./LineLayer";

const DETECT_INTERVAL_MS = 700;
const MAX_ARCS = 24;
const SEGMENTS = 32;

function Arcs() {
  const pairs = useRef<ResonancePair[]>([]);

  useEffect(() => {
    const detect = () => {
      const { system } = useSimulationStore.getState();
      const primary = inferPrimaryBody(system.bodies);
      pairs.current = primary
        ? detectResonances(system.bodies, primary, system.G).slice(0, MAX_ARCS)
        : [];
    };
    detect();
    const timer = setInterval(detect, DETECT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, []);

  return (
    <LineLayer
      capacity={MAX_ARCS * SEGMENTS}
      draw={(pen) => {
        const bodies = new Map(useSimulationStore.getState().system.bodies.map((b) => [b.id, b]));
        for (const pair of pairs.current) {
          const a = bodies.get(pair.bodyA)?.position;
          const b = bodies.get(pair.bodyB)?.position;
          if (!a || !b) continue;
          pen.color(resonanceColor(pair.ratio), 0.25 + 0.75 * pair.strength);
          // Bowed out of the orbital plane, so that crossing pairs stay legible.
          const lift = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * 0.6;
          const at = (t: number) =>
            [
              a.x + (b.x - a.x) * t,
              a.y + (b.y - a.y) * t + lift * t * (1 - t),
              a.z + (b.z - a.z) * t,
            ] as const;
          for (let i = 0; i < SEGMENTS; i++) {
            pen.segment(...at(i / SEGMENTS), ...at((i + 1) / SEGMENTS));
          }
        }
      }}
    />
  );
}

export function ResonanceWeb() {
  const show = useSimulationStore((s) => s.showResonances);
  return show ? <Arcs /> : null;
}
