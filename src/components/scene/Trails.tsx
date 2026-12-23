"use client";

/**
 * Every body's trail as screen-space ribbons in one instanced draw call.
 *
 * Trails fade from the body backwards, which makes direction of motion
 * readable in a still frame, and blend additively so crossing orbits build up
 * light instead of hiding each other. The newest segment always reaches the
 * body's live position: trail points are sampled less often than frames.
 *
 * Capped at MAX_SEGMENTS; past that each trail is thinned evenly so no single
 * body can starve the others.
 */

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { colorBlindColor } from "@/lib/a11y/preferences";
import { currentQualitySettings } from "@/lib/performance/profiler";
import { useA11yStore } from "@/lib/stores/a11y-store";
import { useSimulationStore } from "@/lib/stores/simulation-store";

const MAX_SEGMENTS = 20000;
/** Trails of luminous swarms are short streaks; full ones would be fog. */
const SWARM_POINTS = 16;
const SWARM_BRIGHTNESS = 0.3;

const color = new THREE.Color();

function createTrailObject(): LineSegments2 {
  const geometry = new LineSegmentsGeometry();
  geometry.setPositions(new Float32Array(MAX_SEGMENTS * 6));
  geometry.setColors(new Float32Array(MAX_SEGMENTS * 6));
  geometry.instanceCount = 0;
  const material = new LineMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    linewidth: 1.6,
  });
  const lines = new LineSegments2(geometry, material);
  lines.frustumCulled = false;
  lines.renderOrder = 4;
  lines.raycast = () => {};
  return lines;
}

export function Trails() {
  const ref = useRef<LineSegments2>(null);
  const lines = useMemo(() => createTrailObject(), []);
  const size = useThree((s) => s.size);

  useEffect(
    () => () => {
      lines.geometry.dispose();
      lines.material.dispose();
    },
    [lines]
  );

  useEffect(() => {
    ref.current?.material.resolution.set(size.width, size.height);
  }, [size]);

  useFrame(() => {
    const object = ref.current;
    if (!object) return;
    const { trails, system, showTrails } = useSimulationStore.getState();
    if (!showTrails) {
      object.visible = false;
      return;
    }

    const colorBlind = useA11yStore.getState().colorBlindMode;
    const budget = Math.floor(MAX_SEGMENTS * currentQualitySettings().trailLengthFactor);
    const start = object.geometry.getAttribute("instanceStart") as THREE.InterleavedBufferAttribute;
    const startColor = object.geometry.getAttribute(
      "instanceColorStart"
    ) as THREE.InterleavedBufferAttribute;
    const positions = start.data.array as Float32Array;
    const colors = startColor.data.array as Float32Array;

    let total = 0;
    for (const body of system.bodies) {
      const length = trails[body.id]?.length ?? 0;
      total += body.isLuminous ? Math.min(length, SWARM_POINTS) : length;
    }
    const stride = Math.max(1, Math.ceil(total / budget));

    let n = 0;
    for (const body of system.bodies) {
      const points = trails[body.id];
      if (!points || points.length === 0) continue;
      const first = body.isLuminous ? Math.max(0, points.length - SWARM_POINTS) : 0;
      const span = points.length - first;
      const strength = body.isLuminous ? SWARM_BRIGHTNESS : 0.85;
      color.set(colorBlind ? colorBlindColor(body.id) : body.color);

      // Newest to oldest, starting at the body itself.
      let ahead = body.position;
      let fadeAhead = 1;
      for (let i = points.length - 1; i >= first && n < budget; i -= stride) {
        const point = points[i]!;
        const fade = Math.pow((i - first) / span, 1.6);
        const o = n * 6;
        positions[o] = ahead.x;
        positions[o + 1] = ahead.y;
        positions[o + 2] = ahead.z;
        positions[o + 3] = point.x;
        positions[o + 4] = point.y;
        positions[o + 5] = point.z;
        const a = fadeAhead * strength;
        const b = fade * strength;
        colors[o] = color.r * a;
        colors[o + 1] = color.g * a;
        colors[o + 2] = color.b * a;
        colors[o + 3] = color.r * b;
        colors[o + 4] = color.g * b;
        colors[o + 5] = color.b * b;
        ahead = point;
        fadeAhead = fade;
        n++;
      }
    }

    object.visible = n > 0;
    object.geometry.instanceCount = n;
    for (const { data } of [start, startColor]) {
      data.clearUpdateRanges();
      data.addUpdateRange(0, n * 6);
      data.needsUpdate = true;
    }
  });

  return <primitive ref={ref} object={lines} />;
}
