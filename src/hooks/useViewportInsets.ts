"use client";

/** Reports how much of the scene the open panels cover, for the camera. */

import { useEffect } from "react";
import { useUiStore } from "@/lib/stores/ui-store";
import { COMPACT_QUERY } from "@/lib/utils/viewport";

export function useViewportInsets(): void {
  const scenariosOpen = useUiStore((s) => s.scenariosOpen);
  const inspectorOpen = useUiStore((s) => s.inspectorOpen);
  const chromeHidden = useUiStore((s) => s.chromeHidden);

  useEffect(() => {
    const query = window.matchMedia(COMPACT_QUERY);
    const update = () => {
      const { setInsets } = useUiStore.getState();
      if (chromeHidden) setInsets({ left: 0, right: 0, top: 0, bottom: 0 });
      else if (query.matches) {
        setInsets({
          left: 0,
          right: 0,
          top: 72,
          bottom: inspectorOpen ? window.innerHeight * 0.56 : 116,
        });
      } else {
        setInsets({
          left: scenariosOpen ? 372 : 0,
          right: inspectorOpen ? 324 : 0,
          top: 48,
          bottom: 72,
        });
      }
    };
    update();
    query.addEventListener("change", update);
    window.addEventListener("resize", update);
    return () => {
      query.removeEventListener("change", update);
      window.removeEventListener("resize", update);
    };
  }, [scenariosOpen, inspectorOpen, chromeHidden]);
}
