"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { useUiStore } from "@/lib/stores/ui-store";

/** Frames to wait: the first draws nothing, the second compiles shaders. */
const FRAMES = 4;

/** Tells the loading overlay when there is something to see. */
export function FirstFrame() {
  const frames = useRef(0);
  useFrame(() => {
    frames.current += 1;
    if (frames.current === FRAMES) useUiStore.getState().markSceneReady();
  });
  return null;
}
