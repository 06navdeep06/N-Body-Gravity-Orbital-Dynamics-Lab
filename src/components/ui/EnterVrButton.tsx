"use client";

/** Renders nothing unless the browser reports immersive-vr support. */

import { Glasses } from "lucide-react";
import { useEffect, useState } from "react";
import { isImmersiveVrSupported, xrStore } from "@/lib/xr/xr-store";
import { IconButton } from "./controls";

export function EnterVrButton() {
  const [supported, setSupported] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void isImmersiveVrSupported().then((ok) => {
      if (!cancelled) setSupported(ok);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!supported) return null;
  return <IconButton icon={Glasses} label="Enter VR" showLabel onClick={() => void xrStore.enterVR()} />;
}
