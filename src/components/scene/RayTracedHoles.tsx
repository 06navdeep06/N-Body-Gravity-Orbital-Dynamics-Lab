"use client";

/**
 * Black holes drawn by following light.
 *
 * Every pixel near a hole integrates a photon path backwards from the camera
 * through Schwarzschild spacetime. In isotropic "Cartesian" form a null
 * geodesic obeys
 *
 *     a = -(3/2) r_s h² x / r⁵ ,   h = |x × v| (conserved)
 *
 * which is exact for one hole. Nothing below is painted on: the shadow, the
 * photon ring, the arc of disk over the top (its far side, seen by light that
 * climbed over the hole) and the smeared stars all fall out of the paths.
 *
 *  - The disk is an infinitely thin sheet in the orbital plane, crossed by the
 *    bent ray as many times as physics says. Its light is shifted by
 *    g = √(1 − 3GM/rc²) / (1 − β·n): gravity reddens it, orbital motion
 *    brightens the approaching side.
 *  - Rays that escape look up the sky in the direction they left.
 *
 * Approximation: with two holes the accelerations are summed. No closed-form
 * binary metric exists, and this reproduces the look of numerical-relativity
 * renderings (two shadows, each with the other's distorted image beside it).
 *
 * "Lensing" off sets the acceleration to zero, which shows the same disk
 * through straight-line rays — the difference is the lesson.
 */

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { NOISE_GLSL, noiseTexture } from "@/lib/render/noise-texture";
import { SKY_GLSL, skyUniforms } from "@/lib/render/sky";
import { useSimulationStore } from "@/lib/stores/simulation-store";
import { findBlackHoles } from "./black-hole-geometry";

/** Draws after ordinary bodies, before trails and glows. */
export const HOLE_RENDER_ORDER = 3;

/** Lens influence and disk extent, in Schwarzschild radii. */
const LENS_RADIUS = 13;
const DISK_INNER = 3; // innermost stable circular orbit
const DISK_OUTER = 9.5;

/** Step count the step lengths below were tuned for. */
const REFERENCE_STEPS = 150;

const vertexShader = /* glsl */ `
  uniform vec3 uCentre;
  uniform float uScale;
  uniform float uLensRadius;
  varying vec3 vWorld;

  void main() {
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    float reach = uLensRadius * uScale;

    if (!isOrthographic) {
      // A sphere's silhouette is wider than its radius in perspective.
      float ratio = min(reach / max(distance(cameraPosition, uCentre), 1e-6), 0.97);
      reach /= sqrt(1.0 - ratio * ratio);
    }
    vWorld = uCentre + (right * position.x + up * position.y) * reach;
    gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uCentre;      // world position of the lens centre
  uniform float uScale;      // world length of one unit here (r_s of hole A)
  uniform float uLensRadius; // extent of the traced region, in units
  uniform vec4 uHoleA;       // xyz relative to centre, w = r_s, in units
  uniform vec4 uHoleB;       // w = 0 when there is no companion
  uniform float uInner;      // disk edges, in units
  uniform float uOuter;
  uniform float uDiskMass;   // total r_s the disk orbits
  uniform float uPhase;      // orbital phase of the disk's inner edge, radians
  uniform float uBend;       // 1 = general relativity, 0 = straight lines
  varying vec3 vWorld;

  ${SKY_GLSL}

${NOISE_GLSL}

  /** Planckian locus (Tanner Helland's fit), 1000–40000 K, linearised. */
  vec3 blackbody(float kelvin) {
    float t = clamp(kelvin, 1000.0, 40000.0) / 100.0;
    vec3 c;
    c.r = t <= 66.0 ? 1.0 : clamp(1.2929362 * pow(t - 60.0, -0.1332047592), 0.0, 1.0);
    c.g = t <= 66.0 ? clamp(0.3900816 * log(t) - 0.6318414, 0.0, 1.0)
                    : clamp(1.1298909 * pow(t - 60.0, -0.0755148492), 0.0, 1.0);
    c.b = t >= 66.0 ? 1.0 : (t <= 19.0 ? 0.0 : clamp(0.5432068 * log(t - 10.0) - 1.1962540, 0.0, 1.0));
    return pow(c, vec3(2.2));
  }

  /** Gas density: streaks drawn out along the orbits by differential rotation. */
  float gas(float r, float angle) {
    float rate = pow(r / uInner, -1.5);
    float total = 0.0;
    // Winding never stops, so a single pattern would shear into invisible
    // hairlines. Two copies half a cycle apart fade in and out instead.
    for (int k = 0; k < 2; k++) {
      float cycle = fract(uPhase / 25.13274 + float(k) * 0.5);
      float weight = 1.0 - abs(cycle * 2.0 - 1.0);
      float a = angle + (cycle - 0.5) * 25.13274 * rate;
      vec2 c = vec2(cos(a), sin(a));
      float seed = float(k) * 19.0;
      float n = noise(vec3(c * 1.7, r * 2.1 + seed)) * 0.42
              + noise(vec3(c * 3.4, r * 5.3 + seed)) * 0.33
              + noise(vec3(c * 6.0, r * 12.0 + seed)) * 0.25;
      total += n * weight;
    }
    return total;
  }

  /** Emission and opacity (premultiplied) where a ray pierces the disk. */
  vec4 disk(vec3 hit, vec3 direction) {
    float r = length(hit.xz);
    if (r < uInner || r > uOuter) return vec4(0.0);
    float t = (r - uInner) / (uOuter - uInner);

    float g = gas(r, atan(hit.z, hit.x));
    float edge = smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.45, 1.0, t));
    float density = edge * smoothstep(0.16, 0.78, g + 0.22 * (1.0 - t));

    // Circular-orbit speed measured by a local observer; the gas moves in the
    // same sense as every body on a prograde orbit in these scenes.
    float beta = clamp(sqrt(0.5 * uDiskMass / max(r - uDiskMass, 0.5)), 0.0, 0.7);
    vec3 orbital = vec3(hit.z, 0.0, -hit.x) / r;
    float towards = dot(orbital, -direction);
    float shift = sqrt(max(1.0 - 1.5 * uDiskMass / r, 0.02)) / (1.0 - beta * towards * uBend);

    // Thin-disk temperature profile, T ~ r^-3/4.
    float kelvin = 6800.0 * pow(uInner / r, 0.75);
    vec3 color = blackbody(kelvin * shift);
    float brightness = pow(uInner / r, 1.7) * pow(shift, 3.0) * 2.7;
    float alpha = clamp(density * 1.25, 0.0, 0.97);
    return vec4(color * brightness * (0.35 + 0.9 * g) * alpha, alpha);
  }

  void main() {
    vec3 direction, origin;
    if (isOrthographic) {
      direction = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
      origin = (vWorld - uCentre) / uScale - direction * uLensRadius * 2.0;
    } else {
      direction = normalize(vWorld - cameraPosition);
      origin = (cameraPosition - uCentre) / uScale;
    }

    float along = -dot(origin, direction);
    float impact = length(origin + direction * along);
    float chord = uLensRadius * uLensRadius - impact * impact;
    if (chord <= 0.0) discard;
    if (along + sqrt(chord) < 0.0) discard;

    vec3 p = origin + direction * max(along - sqrt(chord), 0.0);
    vec3 v = direction;
    vec3 color = vec3(0.0);
    float opacity = 0.0;
    bool captured = false;

    for (int i = 0; i < MAX_STEPS; i++) {
      vec3 toA = p - uHoleA.xyz;
      float rA = length(toA);
      if (rA < uHoleA.w) { captured = true; break; }
      vec3 hA = cross(toA, v);
      vec3 pull = -1.5 * uHoleA.w * dot(hA, hA) * toA / pow(rA, 5.0);
      float nearest = rA / uHoleA.w;

      if (uHoleB.w > 0.0) {
        vec3 toB = p - uHoleB.xyz;
        float rB = length(toB);
        if (rB < uHoleB.w) { captured = true; break; }
        vec3 hB = cross(toB, v);
        pull -= 1.5 * uHoleB.w * dot(hB, hB) * toB / pow(rB, 5.0);
        nearest = min(nearest, rB / uHoleB.w);
      }

      if (dot(p, p) > uLensRadius * uLensRadius && dot(p, v) > 0.0) break;

      // Short steps where the path curves hardest, long ones out in the open.
      float dt = STEP_SCALE * clamp(0.11 * (nearest - 0.55), 0.045, 0.75);
      v = normalize(v + pull * uBend * dt);
      vec3 next = p + v * dt;

      if (p.y * next.y < 0.0) {
        vec4 light = disk(mix(p, next, p.y / (p.y - next.y)), v);
        color += (1.0 - opacity) * light.rgb;
        opacity += (1.0 - opacity) * light.a;
        if (opacity > 0.985) break;
      }
      p = next;
    }

    // Fade the bending out before the edge of the traced region, so the
    // lensed sky meets the ordinary background without a seam.
    float lens = 1.0 - smoothstep(uLensRadius * 0.42, uLensRadius * 0.97, impact);
    float cover = captured ? 1.0 : lens;
    vec3 sky = captured ? vec3(0.0) : skyColor(normalize(mix(direction, v, lens)));

    color += (1.0 - opacity) * sky * cover;
    opacity += (1.0 - opacity) * cover;
    gl_FragColor = vec4(color, opacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function createMaterial(steps: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    defines: {
      MAX_STEPS: steps,
      // Fewer steps have to be longer to cover the same path.
      STEP_SCALE: (REFERENCE_STEPS / steps).toFixed(3),
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    uniforms: {
      ...skyUniforms,
      uNoise: { value: noiseTexture() },
      uCentre: { value: new THREE.Vector3() },
      uScale: { value: 1 },
      uLensRadius: { value: LENS_RADIUS },
      uHoleA: { value: new THREE.Vector4(0, 0, 0, 1) },
      uHoleB: { value: new THREE.Vector4(0, 0, 0, 0) },
      uInner: { value: DISK_INNER },
      uOuter: { value: DISK_OUTER },
      uDiskMass: { value: 1 },
      uPhase: { value: 0 },
      uBend: { value: 1 },
    },
  });
}

/** One traced region holding a lone hole or a pair. */
function HoleLens({ ids, steps }: { ids: readonly string[]; steps: number }) {
  const meshRef = useRef<THREE.Mesh>(null);
  const maskRefs = useRef<(THREE.Mesh | null)[]>([]);
  const material = useMemo(() => createMaterial(steps), [steps]);
  useEffect(() => () => material.dispose(), [material]);

  const phase = useRef({ value: 0, simTime: 0 });
  const scratch = useMemo(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3() }), []);

  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const { system, speedOfLight, showLensing, simTime } = useSimulationStore.getState();
    const holes = findBlackHoles(system.bodies, system.G, speedOfLight).filter((hole) =>
      ids.includes(hole.body.id)
    );
    const [first, second] = holes;
    mesh.visible = first !== undefined;
    maskRefs.current.forEach((mask, i) => {
      if (mask) mask.visible = holes[i] !== undefined;
    });
    if (!first) return;

    const u = (mesh.material as THREE.ShaderMaterial).uniforms;
    const unit = first.rs;
    const centre = u.uCentre!.value as THREE.Vector3;
    const { a, b } = scratch;
    a.copy(first.body.position as THREE.Vector3);
    centre.copy(a);

    let totalRs = 1;
    let separation = 0;
    if (second) {
      b.copy(second.body.position as THREE.Vector3);
      const m1 = first.body.mass;
      const m2 = second.body.mass;
      centre.set(0, 0, 0).addScaledVector(a, m1).addScaledVector(b, m2).divideScalar(m1 + m2);
      totalRs += second.rs / unit;
      separation = a.distanceTo(b) / unit;
      (u.uHoleB!.value as THREE.Vector4).set(
        (b.x - centre.x) / unit,
        (b.y - centre.y) / unit,
        (b.z - centre.z) / unit,
        second.rs / unit
      );
    } else {
      (u.uHoleB!.value as THREE.Vector4).set(0, 0, 0, 0);
    }
    (u.uHoleA!.value as THREE.Vector4).set(
      (a.x - centre.x) / unit,
      (a.y - centre.y) / unit,
      (a.z - centre.z) / unit,
      1
    );

    // A binary clears a cavity roughly the size of its orbit; what gas is left
    // circles both holes outside it.
    const inner = second ? Math.max(DISK_INNER * totalRs * 0.8, separation * 1.12) : DISK_INNER;
    const outer = second ? Math.max(inner * 1.75, DISK_OUTER * totalRs * 0.75) : DISK_OUTER;
    u.uInner!.value = inner;
    u.uOuter!.value = outer;
    u.uDiskMass!.value = totalRs;
    u.uScale!.value = unit;
    u.uLensRadius!.value = Math.max(LENS_RADIUS, outer * 1.3);
    u.uBend!.value = showLensing ? 1 : 0;

    // The disk turns on simulation time, so it pauses, rewinds and speeds up
    // with everything else, in step with the particles orbiting inside it.
    const innerRate = Math.sqrt((system.G * first.body.mass * totalRs) / (inner * unit) ** 3);
    const elapsed = Math.max(0, simTime - phase.current.simTime);
    phase.current.simTime = simTime;
    phase.current.value = (phase.current.value + elapsed * innerRate) % (Math.PI * 8 * 1000);
    u.uPhase!.value = phase.current.value;

    holes.forEach((hole, i) => {
      const mask = maskRefs.current[i];
      if (!mask) return;
      mask.position.copy(hole.body.position as THREE.Vector3);
      // The shadow's apparent radius is √27/2 r_s, not the horizon's.
      mask.scale.setScalar(hole.rs * (showLensing ? 2.5 : 1));
    });
  });

  return (
    <>
      <mesh
        ref={meshRef}
        material={material}
        frustumCulled={false}
        renderOrder={HOLE_RENDER_ORDER}
        onClick={(event) => {
          event.stopPropagation();
          const id = ids[0];
          if (id) useSimulationStore.getState().selectBody(id);
        }}
        // The quad is positioned in the shader; the pick targets are the masks.
        raycast={() => null}
      >
        <planeGeometry args={[2, 2]} />
      </mesh>
      {/* Depth-only stand-ins for each shadow, so trails and glows drawn later
          vanish behind the hole. They double as click targets. */}
      {ids.map((id, i) => (
        <mesh
          key={id}
          ref={(mesh) => {
            maskRefs.current[i] = mesh;
          }}
          renderOrder={HOLE_RENDER_ORDER + 0.5}
          onClick={(event) => {
            event.stopPropagation();
            useSimulationStore.getState().selectBody(id);
          }}
        >
          <sphereGeometry args={[1, 32, 24]} />
          <meshBasicMaterial colorWrite={false} transparent />
        </mesh>
      ))}
    </>
  );
}

/** A pair is traced together; any other number of holes one by one. */
export function RayTracedHoles({ ids, steps }: { ids: readonly string[]; steps: number }) {
  if (ids.length === 2) return <HoleLens key={ids.join()} ids={ids} steps={steps} />;
  return ids.map((id) => <HoleLens key={id} ids={[id]} steps={steps} />);
}
