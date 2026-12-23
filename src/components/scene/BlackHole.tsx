"use client";

/**
 * Black hole rendering, in two tiers.
 *
 * Medium and Cinematic trace light through curved spacetime
 * (`<RayTracedHoles />`). Low draws a horizon sphere, a photon ring and a
 * flat Doppler-beamed disk:
 *   horizon r_s · photon sphere 1.5 r_s · disk 3 r_s → 10 r_s
 */

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useQualityPreset } from "@/lib/render/quality-preset";
import { useSimulationStore } from "@/lib/stores/simulation-store";
import { findBlackHoles } from "./black-hole-geometry";
import { RayTracedHoles } from "./RayTracedHoles";

const diskVertex = /* glsl */ `
  varying vec2 vLocal;
  varying vec2 vUv;
  void main() {
    vLocal = position.xy;
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Accretion-disk shader. Two effects stacked:
 *  - Keplerian shear: inner gas orbits faster (v ∝ 1/√r), so the procedural
 *    turbulence is advected at a radius-dependent rate.
 *  - Relativistic Doppler beaming: the limb rotating toward the camera is
 *    blueshifted and brightened, the receding limb redshifted and dimmed.
 */
const diskFragment = /* glsl */ `
  uniform float uTime;
  uniform float uInner;
  uniform float uOuter;
  uniform vec3 uApproach;   // in-plane direction rotating toward the camera
  uniform float uBeaming;   // strength of the Doppler asymmetry

  varying vec2 vLocal;

  // Cheap value-noise + fbm for hot turbulent gas.
  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p *= 2.03;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    float r = length(vLocal);
    if (r < uInner || r > uOuter) discard;

    float angle = atan(vLocal.y, vLocal.x);
    // Keplerian angular velocity ~ r^-1.5; advect the noise by it.
    // NB: "sample" is a reserved word in GLSL ES; never name a variable that.
    float omega = pow(max(r, 0.001), -1.5) * 22.0;
    vec2 noiseUv = vec2(angle * 2.2 + uTime * omega, r * 0.55);
    float gas = fbm(noiseUv * 3.0);

    // Radial brightness: hottest at the inner edge, fading outward.
    float t = clamp((r - uInner) / max(uOuter - uInner, 0.0001), 0.0, 1.0);
    float radial = pow(1.0 - t, 1.7);

    // Doppler factor: +1 on the approaching limb, -1 on the receding one.
    vec2 dir = normalize(vLocal);
    // Orbital velocity is perpendicular to the radius (counter-clockwise).
    vec2 vel = vec2(-dir.y, dir.x);
    float toward = dot(vel, normalize(uApproach.xz + vec2(1e-6)));
    float doppler = 1.0 + uBeaming * toward;

    // Blueshift the approaching side, redshift the receding side.
    vec3 hot  = vec3(1.0, 0.95, 0.82);
    vec3 blue = vec3(0.72, 0.86, 1.0);
    vec3 red  = vec3(1.0, 0.42, 0.14);
    vec3 tint = toward > 0.0 ? mix(hot, blue, toward * 0.85) : mix(hot, red, -toward * 0.9);

    // Beaming exponent kept moderate and brightness clamped: the disk is
    // additively blended, so an unbounded value blows out to flat white as
    // soon as two disks (a binary) overlap on screen.
    float brightness = clamp(radial * (0.30 + gas * 0.55) * pow(doppler, 2.2), 0.0, 1.0);
    float alpha = brightness * (0.3 + 0.7 * radial);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(tint * brightness, alpha);
  }
`;

function makeDiskMaterial(rs: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: diskVertex,
    fragmentShader: diskFragment,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uInner: { value: rs * 3 },
      uOuter: { value: rs * 10 },
      uApproach: { value: new THREE.Vector3(1, 0, 0) },
      uBeaming: { value: 0.55 },
    },
  });
}

function FlatBlackHole({ id }: { id: string }) {
  const groupRef = useRef<THREE.Group>(null);
  const diskRef = useRef<THREE.Mesh>(null);
  // Built for r_s = 1 and scaled by the group, so a merger that doubles the
  // mass needs no new geometry or shader.
  const material = useMemo(() => makeDiskMaterial(1), []);
  useEffect(() => () => material.dispose(), [material]);

  useFrame(({ camera }) => {
    const group = groupRef.current;
    const disk = diskRef.current;
    if (!group || !disk) return;
    const { system, speedOfLight, simTime } = useSimulationStore.getState();
    const hole = findBlackHoles(system.bodies, system.G, speedOfLight).find(
      ({ body }) => body.id === id
    );
    group.visible = hole !== undefined;
    if (!hole) return;
    group.position.copy(hole.body.position as THREE.Vector3);
    group.scale.setScalar(hole.rs);

    const { uniforms } = disk.material as THREE.ShaderMaterial;
    uniforms.uTime!.value = simTime;
    // Which in-plane direction currently rotates toward the camera, so the
    // beamed limb tracks the viewpoint instead of being baked in.
    const approach = uniforms.uApproach!.value as THREE.Vector3;
    approach.copy(camera.position).sub(group.position).setY(0);
    if (approach.lengthSq() > 1e-8) approach.normalize();
    else approach.set(1, 0, 0);
  });

  return (
    <group ref={groupRef}>
      {/* Event horizon: unlit, absolutely black. */}
      <mesh onClick={(event) => {
        event.stopPropagation();
        useSimulationStore.getState().selectBody(id);
      }}>
        <sphereGeometry args={[1, 32, 24]} />
        <meshBasicMaterial color="#000000" />
      </mesh>

      {/* Photon sphere at 1.5 r_s. */}
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.5, 0.045, 10, 96]} />
        <meshBasicMaterial color="#fff3d0" transparent opacity={0.9} blending={THREE.AdditiveBlending} />
      </mesh>

      {/* Accretion disk, 3 r_s → 10 r_s. */}
      <mesh ref={diskRef} material={material} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[22, 22, 1, 1]} />
      </mesh>
    </group>
  );
}

export function BlackHole() {
  // A string of ids, not the bodies: those are new objects on every step.
  const key = useSimulationStore((s) =>
    findBlackHoles(s.system.bodies, s.system.G, s.speedOfLight)
      .map(({ body }) => body.id)
      .join("\n")
  );
  const { holeTraceSteps } = useQualityPreset();
  if (!key) return null;

  const ids = key.split("\n");
  return holeTraceSteps > 0 ? (
    <RayTracedHoles ids={ids} steps={holeTraceSteps} />
  ) : (
    ids.map((id) => <FlatBlackHole key={id} id={id} />)
  );
}
