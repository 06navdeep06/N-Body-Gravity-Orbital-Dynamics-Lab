"use client";

/**
 * Deep-space background.
 *
 *  - Medium and Cinematic draw the analytic sky from `lib/render/sky`, or a
 *    deployed HDRI if the texture manifest lists one.
 *  - Low uses drei's `<Stars>` point cloud, which costs almost nothing.
 *
 * The manifest is consulted before drei's `<Environment>` is mounted because
 * that component throws to the nearest error boundary on a 404.
 */

import { Environment, Stars } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useLayoutEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { useQualityPreset } from "@/lib/render/quality-preset";
import { bakeNebula, createSkyMaterial, skyUniforms } from "@/lib/render/sky";
import { loadTextureManifest } from "@/lib/textures/texture-library";

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const TEXTURE_BASE = process.env.NEXT_PUBLIC_TEXTURE_BASE ?? `${BASE_PATH}/textures`;
const HDRI_URL = `${TEXTURE_BASE}/env/starfield.hdr`;

/** Image-based light from a deployed HDRI; space has very little of it. */
const ENVIRONMENT_INTENSITY = 0.35;

function useHasHdri(): boolean {
  const [present, setPresent] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void loadTextureManifest().then((manifest) => {
      if (!cancelled) setPresent(manifest?.env?.includes("starfield") ?? false);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return present;
}

/**
 * Keeps the shared sky uniforms alive. Mounted whatever the background is,
 * because the black-hole tracer samples the sky even when an HDRI is shown.
 */
function SkyUniforms() {
  const gl = useThree((s) => s.gl);

  useLayoutEffect(() => {
    const target = bakeNebula(gl);
    return () => {
      skyUniforms.uNebula.value = null;
      target.dispose();
    };
  }, [gl]);

  useFrame(({ camera, gl: renderer }) => {
    const fov = camera instanceof THREE.PerspectiveCamera ? camera.fov : 50;
    skyUniforms.uPixelAngle.value =
      (fov * Math.PI) / 180 / Math.max(1, renderer.domElement.height);
  });

  return null;
}

function AnalyticSky() {
  const material = useMemo(() => createSkyMaterial(), []);
  useEffect(() => () => material.dispose(), [material]);
  return (
    <mesh material={material} frustumCulled={false} renderOrder={-1000}>
      <planeGeometry args={[2, 2]} />
    </mesh>
  );
}

export function SpaceEnvironment() {
  const features = useQualityPreset();
  const hasHdri = useHasHdri();

  if (!features.environmentMap) {
    return <Stars radius={300} depth={80} count={3000} factor={4} fade speed={0.5} />;
  }

  return (
    <>
      <SkyUniforms />
      {hasHdri ? (
        <Suspense fallback={<AnalyticSky />}>
          <Environment
            files={HDRI_URL}
            background
            environmentIntensity={ENVIRONMENT_INTENSITY}
            backgroundIntensity={1}
          />
        </Suspense>
      ) : (
        <AnalyticSky />
      )}
    </>
  );
}
