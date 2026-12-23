"use client";

/**
 * A batch of line segments redrawn every frame in one draw call. Overlays
 * describe their lines with a pen; nothing re-renders in React.
 */

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

export interface Pen {
  /** `strength` dims the colour: the lines are additive, so darker is fainter. */
  color(color: THREE.ColorRepresentation, strength: number): void;
  segment(ax: number, ay: number, az: number, bx: number, by: number, bz: number): void;
  /** Circle spanned by two unit vectors; `dash` draws every other segment. */
  circle(center: Vec, radius: number, u: Vec, v: Vec, segments: number, dash?: boolean): void;
}

interface Vec {
  x: number;
  y: number;
  z: number;
}

const scratch = new THREE.Color();

export function LineLayer({
  capacity,
  draw,
}: {
  /** Most segments drawn at once; any beyond it are dropped. */
  capacity: number;
  draw: (pen: Pen, camera: THREE.Camera, elapsed: number) => void;
}) {
  const ref = useRef<THREE.LineSegments>(null);

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    for (const name of ["position", "color"]) {
      const attribute = new THREE.BufferAttribute(new Float32Array(capacity * 6), 3);
      g.setAttribute(name, attribute.setUsage(THREE.DynamicDrawUsage));
    }
    g.setDrawRange(0, 0);
    return g;
  }, [capacity]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame(({ camera, clock }) => {
    const lines = ref.current;
    if (!lines) return;
    const position = lines.geometry.attributes.position as THREE.BufferAttribute;
    const color = lines.geometry.attributes.color as THREE.BufferAttribute;
    let count = 0;

    const pen: Pen = {
      color: (value, strength) => scratch.set(value).multiplyScalar(strength),
      segment: (ax, ay, az, bx, by, bz) => {
        if (count + 2 > capacity * 2) return;
        position.setXYZ(count, ax, ay, az);
        position.setXYZ(count + 1, bx, by, bz);
        color.setXYZ(count, scratch.r, scratch.g, scratch.b);
        color.setXYZ(count + 1, scratch.r, scratch.g, scratch.b);
        count += 2;
      },
      circle: (c, r, u, v, segments, dash = false) => {
        for (let i = 0; i < segments; i += dash ? 2 : 1) {
          const a = (i / segments) * Math.PI * 2;
          const b = ((i + 1) / segments) * Math.PI * 2;
          const [ca, sa, cb, sb] = [Math.cos(a) * r, Math.sin(a) * r, Math.cos(b) * r, Math.sin(b) * r];
          pen.segment(
            c.x + u.x * ca + v.x * sa,
            c.y + u.y * ca + v.y * sa,
            c.z + u.z * ca + v.z * sa,
            c.x + u.x * cb + v.x * sb,
            c.y + u.y * cb + v.y * sb,
            c.z + u.z * cb + v.z * sb
          );
        }
      },
    };
    draw(pen, camera, clock.elapsedTime);

    position.needsUpdate = true;
    color.needsUpdate = true;
    lines.geometry.setDrawRange(0, count);
  });

  return (
    <lineSegments ref={ref} geometry={geometry} frustumCulled={false} raycast={() => null} renderOrder={6}>
      <lineBasicMaterial vertexColors transparent depthWrite={false} blending={THREE.AdditiveBlending} />
    </lineSegments>
  );
}
