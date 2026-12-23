"use client";

/**
 * Screen-space points for every body, in one draw call.
 *
 * Scales in these scenes span five orders of magnitude, so a sphere drawn at
 * any honest size is often smaller than a pixel. Each body therefore also gets
 * a dot of constant pixel size that fades out once its sphere is large enough
 * to stand on its own. Self-luminous bodies (galaxy stars, disk gas) are drawn
 * *only* here, as additive glows.
 */

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { colorBlindColor } from "@/lib/a11y/preferences";
import { useA11yStore } from "@/lib/stores/a11y-store";
import { useSimulationStore } from "@/lib/stores/simulation-store";

const CAPACITY = 4000;
const color = new THREE.Color();
const drawingBuffer = new THREE.Vector2();

function createPoints(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  for (const [name, size] of [
    ["position", 3],
    ["aColor", 3],
    ["aRadius", 1],
    ["aGlow", 1],
  ] as const) {
    const attribute = new THREE.BufferAttribute(new Float32Array(CAPACITY * size), size);
    attribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, attribute);
  }
  geometry.setDrawRange(0, 0);
  return geometry;
}

function createMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uHeight: { value: 900 }, uDpr: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aRadius;
      attribute float aGlow;
      uniform float uHeight;
      uniform float uDpr;
      varying vec3 vColor;
      varying float vGlow;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float apparent = aRadius * projectionMatrix[1][1] * uHeight * 0.5 / max(gl_Position.w, 1e-9);
        vGlow = aGlow;
        // A lit sphere takes over from its dot between 1.5 and 4 px of radius.
        float show = aGlow > 0.5 ? 1.0 : 1.0 - smoothstep(1.5 * uDpr, 4.0 * uDpr, apparent);
        vColor = aColor * show;
        gl_PointSize = aGlow > 0.5
          ? clamp(apparent * 5.0, 5.0 * uDpr, 16.0 * uDpr)
          : 7.0 * uDpr;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vGlow;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        if (r > 1.0) discard;
        float light = vGlow > 0.5
          ? exp(-r * r * 9.0) * 1.5 + exp(-r * 3.4) * 0.28 * (1.0 - r)
          : 1.0 - smoothstep(0.42, 0.72, r);
        gl_FragColor = vec4(vColor * light, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export function GlowPoints() {
  const pointsRef = useRef<THREE.Points>(null);
  const geometry = useMemo(() => createPoints(), []);
  const material = useMemo(() => createMaterial(), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  useFrame(({ gl }) => {
    const points = pointsRef.current;
    if (!points) return;
    const { system, visualRadiusScale, maxDisplayRadius } = useSimulationStore.getState();
    const colorBlind = useA11yStore.getState().colorBlindMode;
    const { attributes } = points.geometry;
    const position = attributes.position!.array as Float32Array;
    const tint = attributes.aColor!.array as Float32Array;
    const radius = attributes.aRadius!.array as Float32Array;
    const glow = attributes.aGlow!.array as Float32Array;

    let n = 0;
    for (const body of system.bodies) {
      if (n >= CAPACITY) break;
      if (body.isBlackHole) continue;
      position[n * 3] = body.position.x;
      position[n * 3 + 1] = body.position.y;
      position[n * 3 + 2] = body.position.z;
      color.set(colorBlind ? colorBlindColor(body.id) : body.color);
      tint[n * 3] = color.r;
      tint[n * 3 + 1] = color.g;
      tint[n * 3 + 2] = color.b;
      const scaled = body.radius * visualRadiusScale;
      radius[n] = maxDisplayRadius > 0 ? Math.min(scaled, maxDisplayRadius) : scaled;
      glow[n] = body.isLuminous ? 1 : 0;
      n++;
    }
    for (const name of ["position", "aColor", "aRadius", "aGlow"] as const) {
      const attribute = attributes[name] as THREE.BufferAttribute;
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, n * attribute.itemSize);
      attribute.needsUpdate = true;
    }
    points.geometry.setDrawRange(0, n);

    gl.getDrawingBufferSize(drawingBuffer);
    const { uniforms } = points.material as THREE.ShaderMaterial;
    uniforms.uHeight!.value = drawingBuffer.y;
    uniforms.uDpr!.value = gl.getPixelRatio();
  });

  // Every body moves every frame, so bounds would be stale before use.
  return (
    <points
      ref={pointsRef}
      geometry={geometry}
      material={material}
      frustumCulled={false}
      raycast={() => null}
      renderOrder={6}
    />
  );
}
