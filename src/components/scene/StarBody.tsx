"use client";

/** A star: animated photosphere plus corona. */

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { colorBlindColor } from "@/lib/a11y/preferences";
import type { CelestialBody } from "@/lib/physics/types";
import { createCoronaMaterial, createStarMaterial } from "@/lib/render/star-material";
import { useA11yStore } from "@/lib/stores/a11y-store";
import { useSimulationStore } from "@/lib/stores/simulation-store";

export function StarBody({ body, displayRadius }: { body: CelestialBody; displayRadius: number }) {
  const groupRef = useRef<THREE.Group>(null);
  const colorBlindMode = useA11yStore((s) => s.colorBlindMode);
  const color = colorBlindMode ? colorBlindColor(body.id) : body.color;

  const surface = useMemo(() => createStarMaterial(color), [color]);
  const corona = useMemo(() => createCoronaMaterial(color), [color]);
  useEffect(() => () => surface.dispose(), [surface]);
  useEffect(() => () => corona.dispose(), [corona]);

  const surfaceRef = useRef<THREE.Mesh>(null);
  const coronaRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    const group = groupRef.current;
    if (!group) return;
    const live = useSimulationStore.getState().system.bodies.find((b) => b.id === body.id);
    group.visible = live !== undefined;
    if (live) group.position.copy(live.position as THREE.Vector3);

    const time = useA11yStore.getState().reducedMotion ? 0 : clock.elapsedTime;
    const surfaceMaterial = surfaceRef.current?.material as THREE.ShaderMaterial | undefined;
    if (surfaceMaterial) surfaceMaterial.uniforms.uTime!.value = time;
    const coronaMaterial = coronaRef.current?.material as THREE.ShaderMaterial | undefined;
    if (coronaMaterial) {
      coronaMaterial.uniforms.uTime!.value = time;
      coronaMaterial.uniforms.uRadius!.value = displayRadius;
    }
  });

  return (
    <group ref={groupRef}>
      <mesh
        ref={surfaceRef}
        material={surface}
        scale={displayRadius}
        // After a black hole's lens, which paints over whatever is behind it.
        renderOrder={4}
        onClick={(event) => {
          event.stopPropagation();
          useSimulationStore.getState().selectBody(body.id);
        }}
      >
        <sphereGeometry args={[1, 64, 40]} />
      </mesh>
      {/* Sized in its own vertex shader, so frustum culling can't judge it. */}
      <mesh ref={coronaRef} material={corona} frustumCulled={false} raycast={() => null} renderOrder={5}>
        <planeGeometry args={[2, 2]} />
      </mesh>
    </group>
  );
}
