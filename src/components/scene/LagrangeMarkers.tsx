"use client";

/**
 * The five Lagrange points of one pair: the selected body and whatever it
 * orbits, or else the two heaviest bodies.
 */

import { Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type * as THREE from "three";
import { computeLagrangePoints } from "@/lib/physics/lagrange";
import { dominantBody, inferPrimaryBody } from "@/lib/physics/orbital-elements";
import type { CelestialBody, Vector3D } from "@/lib/physics/types";
import { useSimulationStore } from "@/lib/stores/simulation-store";
import { LineLayer, type Pen } from "./LineLayer";

const LABELS = ["L1", "L2", "L3", "L4", "L5"] as const;
/** L4 and L5 can hold a body; the three on the axis cannot. */
const COLORS = ["#ffd166", "#ffd166", "#ffd166", "#7ee2a8", "#7ee2a8"] as const;

function findPair(): [CelestialBody, CelestialBody] | null {
  const { system, selectedBodyId } = useSimulationStore.getState();
  const { bodies } = system;
  const primary = inferPrimaryBody(bodies);
  if (!primary) return null;
  const others = bodies.filter((b) => b.id !== primary.id);
  const secondary =
    others.find((b) => b.id === selectedBodyId) ??
    others.reduce<CelestialBody | null>((max, b) => (!max || b.mass > max.mass ? b : max), null);
  return secondary ? [dominantBody(secondary, bodies, primary), secondary] : null;
}

function Markers() {
  const points = useRef<Vector3D[]>([]);
  const labels = useRef<(THREE.Group | null)[]>([]);

  useFrame(() => {
    const pair = findPair();
    points.current = pair
      ? computeLagrangePoints(...pair, useSimulationStore.getState().system.G)
      : [];
    labels.current.forEach((label, i) => {
      const point = points.current[i];
      if (!label) return;
      label.visible = point !== undefined;
      if (point) label.position.set(point.x, point.y, point.z);
    });
  });

  const draw = (pen: Pen, camera: THREE.Camera) => {
    points.current.forEach((p, i) => {
      const { x, y, z } = camera.position;
      const arm = Math.hypot(p.x - x, p.y - y, p.z - z) * 0.008;
      pen.color(COLORS[i]!, 1);
      pen.segment(p.x - arm, p.y, p.z, p.x + arm, p.y, p.z);
      pen.segment(p.x, p.y - arm, p.z, p.x, p.y + arm, p.z);
      pen.segment(p.x, p.y, p.z - arm, p.x, p.y, p.z + arm);
    });
  };

  return (
    <>
      <LineLayer capacity={LABELS.length * 3} draw={draw} />
      {LABELS.map((label, i) => (
        <group
          key={label}
          ref={(group) => {
            labels.current[i] = group;
          }}
        >
          <Html zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
            <span
              className="block translate-x-2 -translate-y-5 text-xs font-medium [text-shadow:0_0_4px_#000]"
              style={{ color: COLORS[i] }}
            >
              {label}
            </span>
          </Html>
        </group>
      ))}
    </>
  );
}

export function LagrangeMarkers() {
  const show = useSimulationStore((s) => s.showLagrangePoints);
  return show ? <Markers /> : null;
}
