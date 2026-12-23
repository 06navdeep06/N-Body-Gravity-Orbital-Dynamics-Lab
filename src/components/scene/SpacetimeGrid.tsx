"use client";

/**
 * The "rubber sheet": a grid pulled down by the summed potential of every
 * body. Displacement and lines are both computed on the GPU, so the only
 * per-frame upload is the list of bodies.
 *
 * Lines are drawn analytically in the fragment shader rather than as a
 * wireframe: they stay one pixel wide at any zoom, show squares instead of
 * triangles, and fade out before they get dense enough to shimmer.
 */

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { currentQualitySettings } from "@/lib/performance/profiler";
import { useSceneFrame } from "@/lib/render/use-scene-frame";
import { useSimulationStore } from "@/lib/stores/simulation-store";

const MAX_BODIES = 64;
/** All in scene radii, so the sheet suits an AU or a galaxy alike. */
const HALF_SIZE = 3;
const CELL = 0.125;
const WELL_DEPTH = 0.42;
const WELL_WIDTH = 0.11;

const vertexShader = /* glsl */ `
  uniform vec3 uBodyPos[${MAX_BODIES}];
  uniform float uBodyMass[${MAX_BODIES}];
  uniform int uCount;
  uniform float uUnit;
  varying vec2 vPlane;
  varying float vDepth;

  void main() {
    // position.xz spans -1..1; everything here is in scene radii.
    vec2 plane = position.xz * ${HALF_SIZE.toFixed(1)};
    vec2 world = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz + plane * uUnit;
    float potential = 0.0;
    for (int i = 0; i < ${MAX_BODIES}; i++) {
      if (i >= uCount) break;
      vec2 away = (world - uBodyPos[i].xz) / uUnit;
      potential += uBodyMass[i] * ${WELL_WIDTH.toFixed(3)} / sqrt(dot(away, away) + ${(WELL_WIDTH ** 2).toFixed(5)});
    }
    vPlane = plane;
    vDepth = potential;
    vec4 local = vec4(plane.x, -potential * ${WELL_DEPTH.toFixed(2)}, plane.y, 1.0);
    gl_Position = projectionMatrix * modelViewMatrix * local;
  }
`;

const fragmentShader = /* glsl */ `
  varying vec2 vPlane;
  varying float vDepth;

  float lines(vec2 p) {
    vec2 width = fwidth(p);
    vec2 toLine = abs(fract(p - 0.5) - 0.5) / max(width, 1e-6);
    float line = 1.0 - min(min(toLine.x, toLine.y), 1.0);
    return line * (1.0 - smoothstep(0.25, 0.6, max(width.x, width.y)));
  }

  void main() {
    float edge = 1.0 - smoothstep(${(HALF_SIZE * 0.35).toFixed(2)}, ${HALF_SIZE.toFixed(2)}, length(vPlane));
    float minor = lines(vPlane / ${CELL.toFixed(4)});
    float major = lines(vPlane / ${(CELL * 4).toFixed(4)});
    float depth = clamp(vDepth, 0.0, 1.0);
    vec3 flatColor = vec3(0.40, 0.50, 0.66);
    vec3 deepColor = vec3(1.0, 0.42, 0.20);
    vec3 color = mix(flatColor, deepColor, smoothstep(0.12, 0.85, depth));
    float alpha = (minor * 0.22 + major * 0.22) * (1.0 + depth * 1.6) * edge;
    if (alpha < 0.002) discard;
    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }
`;

function createMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uBodyPos: { value: Array.from({ length: MAX_BODIES }, () => new THREE.Vector3()) },
      uBodyMass: { value: new Float32Array(MAX_BODIES) },
      uCount: { value: 0 },
      uUnit: { value: 1 },
    },
  });
}

function Sheet() {
  const meshRef = useRef<THREE.Mesh>(null);
  const material = useMemo(() => createMaterial(), []);
  useEffect(() => () => material.dispose(), [material]);

  const segments = currentQualitySettings().spacetimeGridSegments * 2;
  const geometry = useMemo(
    () => new THREE.PlaneGeometry(2, 2, segments, segments).rotateX(-Math.PI / 2),
    [segments]
  );
  useEffect(() => () => geometry.dispose(), [geometry]);

  const { center, radius } = useSceneFrame();

  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const { bodies } = useSimulationStore.getState().system;
    const heaviest =
      bodies.length > MAX_BODIES
        ? [...bodies].sort((a, b) => b.mass - a.mass).slice(0, MAX_BODIES)
        : bodies;
    const maxMass = heaviest.reduce((max, b) => Math.max(max, b.mass), 0) || 1;

    const u = (mesh.material as THREE.ShaderMaterial).uniforms;
    const positions = u.uBodyPos!.value as THREE.Vector3[];
    const masses = u.uBodyMass!.value as Float32Array;
    heaviest.forEach((body, i) => {
      positions[i]!.set(body.position.x, body.position.y, body.position.z);
      // Depth is relative to the heaviest body, whatever the unit system.
      masses[i] = body.mass / maxMass;
    });
    u.uCount!.value = heaviest.length;
    u.uUnit!.value = radius;
  });

  return (
    <mesh
      ref={meshRef}
      geometry={geometry}
      material={material}
      position={[center.x, center.y - radius * 0.02, center.z]}
      scale={radius}
      frustumCulled={false}
      raycast={() => null}
      renderOrder={-1}
    />
  );
}

export function SpacetimeGrid() {
  const show = useSimulationStore((s) => s.showSpacetimeGrid);
  return show ? <Sheet /> : null;
}
