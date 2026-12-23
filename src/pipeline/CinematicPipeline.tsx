"use client";

/**
 * The post-processing stack: one EffectComposer for the whole app.
 *
 *   1. Bloom        only what exceeds display white: stars, disks, dense glows.
 *   2. Vignette     (Cinematic)
 *   3. Tone mapping mandatory, because the composer turns the renderer's own off.
 *
 * Gravitational lensing is not here: black holes bend light in the scene
 * itself (`<RayTracedHoles />`), not by warping the finished frame.
 *
 * There is deliberately no depth of field. Everything in these scenes is
 * effectively at infinity, and blurring by distance turned background stars
 * into discs and made planetary systems look like tabletop models.
 */

import { Bloom, EffectComposer, ToneMapping, Vignette } from "@react-three/postprocessing";
import { BlendFunction, ToneMappingMode } from "postprocessing";
import type { ReactElement } from "react";
import { useQualityPreset } from "@/lib/render/quality-preset";

/**
 * Just above display white. Emitters are drawn brighter than 1 and lit
 * surfaces stay below it, so this selects "things that shine" without a
 * selection buffer.
 */
const BLOOM_THRESHOLD = 1.0;

export function CinematicPipeline() {
  const features = useQualityPreset();
  if (!features.postProcessing) return null;
  const cinematic = features.preset === "cinematic";

  // EffectComposer types its children as elements, not as ReactNode, so
  // conditional passes are collected into an array.
  const passes: ReactElement[] = [];
  if (features.bloom) {
    passes.push(
      <Bloom
        key="bloom"
        luminanceThreshold={BLOOM_THRESHOLD}
        luminanceSmoothing={0.3}
        intensity={cinematic ? 0.85 : 0.65}
        mipmapBlur
        radius={0.72}
      />
    );
  }
  if (cinematic) {
    passes.push(
      <Vignette key="vignette" offset={0.28} darkness={0.5} blendFunction={BlendFunction.NORMAL} />
    );
  }
  passes.push(<ToneMapping key="tonemapping" mode={ToneMappingMode.ACES_FILMIC} />);

  return (
    <EffectComposer multisampling={cinematic ? 4 : 0} enableNormalPass={false}>
      {passes}
    </EffectComposer>
  );
}
