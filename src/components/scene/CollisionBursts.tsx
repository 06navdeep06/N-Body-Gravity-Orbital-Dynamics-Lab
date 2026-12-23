"use client";

/**
 * Particle explosion at each collision site: subscribes to the store's
 * collision event log and spawns a short-lived expanding burst of points at
 * the merged body's position. Each burst fades out over ~2s and unmounts.
 *
 * Particle directions are randomized once per burst inside the store
 * subscription callback (never during render), so the component stays pure.
 */

import { useFrame } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { currentQualitySettings } from "@/lib/performance/profiler";
import { useA11yStore } from "@/lib/stores/a11y-store";
import type { CelestialBody } from "@/lib/physics/types";
import { useSimulationStore } from "@/lib/stores/simulation-store";

const PARTICLES_PER_BURST = 60;
const BURST_LIFETIME_S = 2;
/** Display radii per second: a burst suits its body in any unit system. */
const BURST_SPEED = 3.5;
/** Smallest burst, as a fraction of its distance from the camera. */
const MIN_APPARENT_SIZE = 0.004;
const POINT_PX = 3;

interface Burst {
  key: string;
  color: string;
  bornAt: number;
  origin: THREE.Vector3;
  /** Display radius of the merged body, where the sparks start. */
  size: number;
  /** Direction times relative speed, per particle. */
  directions: Float32Array;
}

type DisplayScale = { visualRadiusScale: number; maxDisplayRadius: number };

let sparkTexture: THREE.Texture | null = null;

/** Soft round dot; bare points are squares. */
function getSparkTexture(): THREE.Texture {
  if (sparkTexture) return sparkTexture;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  gradient.addColorStop(0, "#fff");
  gradient.addColorStop(0.35, "rgba(255,255,255,0.85)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 32, 32);
  sparkTexture = new THREE.CanvasTexture(canvas);
  return sparkTexture;
}

function makeBurst(key: string, { color, position, radius }: CelestialBody, view: DisplayScale): Burst {
  const directions = new Float32Array(PARTICLES_PER_BURST * 3);
  for (let i = 0; i < PARTICLES_PER_BURST; i++) {
    // Uniform random direction, randomized speed.
    const theta = Math.random() * Math.PI * 2;
    const cosPhi = Math.random() * 2 - 1;
    const sinPhi = Math.sqrt(1 - cosPhi * cosPhi);
    const speed = 0.15 + Math.random() * 0.85;
    directions[i * 3] = sinPhi * Math.cos(theta) * speed;
    directions[i * 3 + 1] = cosPhi * speed;
    directions[i * 3 + 2] = sinPhi * Math.sin(theta) * speed;
  }
  return {
    key,
    color,
    bornAt: performance.now(),
    origin: new THREE.Vector3(position.x, position.y, position.z),
    size: Math.min(radius * view.visualRadiusScale, view.maxDisplayRadius),
    directions,
  };
}

function BurstPoints({ burst, onExpired }: { burst: Burst; onExpired: (key: string) => void }) {
  const pointsRef = useRef<THREE.Points>(null);
  const materialRef = useRef<THREE.PointsMaterial>(null);

  useFrame(({ camera }) => {
    const points = pointsRef.current;
    const material = materialRef.current;
    if (!points || !material) return;

    const age = (performance.now() - burst.bornAt) / 1000;
    if (age > BURST_LIFETIME_S) {
      onExpired(burst.key);
      return;
    }
    // Sized to the body, but never so small on screen that sixty additive
    // sparks pile up into one blinding pixel.
    const size = Math.max(burst.size, camera.position.distanceTo(burst.origin) * MIN_APPARENT_SIZE);
    points.position.copy(burst.origin);
    points.scale.setScalar(size * (1 + BURST_SPEED * age));
    material.opacity = 0.7 * (1 - age / BURST_LIFETIME_S) ** 2;
  });

  return (
    <points ref={pointsRef} frustumCulled={false} raycast={() => null} renderOrder={7}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[burst.directions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        ref={materialRef}
        color={burst.color}
        map={getSparkTexture()}
        size={POINT_PX * Math.min(window.devicePixelRatio, 2)}
        sizeAttenuation={false}
        transparent
        opacity={0}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

export function CollisionBursts() {
  const [bursts, setBursts] = useState<Burst[]>([]);
  const seenRef = useRef(new Set<string>());

  useEffect(() => {
    return useSimulationStore.subscribe((state, prevState) => {
      if (state.collisionEvents === prevState.collisionEvents) return;
      // Purely decorative — suppressed entirely under reduced motion.
      if (useA11yStore.getState().reducedMotion) return;
      // Auto quality scaling drops particle effects before post-processing.
      if (!currentQualitySettings().particleEffects) return;
      const fresh: Burst[] = [];
      for (const event of state.collisionEvents) {
        const key = `${event.timestamp}-${event.bodyA}-${event.bodyB}`;
        if (seenRef.current.has(key)) continue;
        seenRef.current.add(key);
        fresh.push(makeBurst(key, event.mergedBody, state));
      }
      if (fresh.length > 0) setBursts((prev) => [...prev, ...fresh]);
    });
  }, []);

  const handleExpired = (key: string) => {
    setBursts((prev) => prev.filter((b) => b.key !== key));
  };

  return (
    <>
      {bursts.map((b) => (
        <BurstPoints key={b.key} burst={b} onExpired={handleExpired} />
      ))}
    </>
  );
}
