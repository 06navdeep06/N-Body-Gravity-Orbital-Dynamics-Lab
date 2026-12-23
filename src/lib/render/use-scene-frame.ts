import { useMemo } from "react";
import { frameBodies, type SceneFrame } from "@/lib/render/framing";
import { useSimulationStore } from "@/lib/stores/simulation-store";

/**
 * Centre and size of the scene as it was opened. Overlays scale by this, so
 * they fit an AU-sized system and a galaxy alike, and stay put when a body
 * escapes.
 */
export function useSceneFrame(): SceneFrame {
  const epoch = useSimulationStore((s) => s.sceneEpoch);
  return useMemo(() => {
    void epoch;
    const { system, view } = useSimulationStore.getState();
    return view?.radius
      ? { center: { x: 0, y: 0, z: 0 }, radius: view.radius }
      : frameBodies(system.bodies);
  }, [epoch]);
}
