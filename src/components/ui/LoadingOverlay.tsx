"use client";

/** Covers the scene until its first frames are drawn and shaders compiled. */

import { useEffect, useState } from "react";
import { useLocale } from "@/lib/i18n/use-locale";
import { useUiStore } from "@/lib/stores/ui-store";
import { Logo } from "./Logo";

/** Reveal anyway after this long: without WebGL the first frame never comes. */
const GIVE_UP_MS = 12_000;

export function LoadingOverlay() {
  const { t } = useLocale();
  const ready = useUiStore((s) => s.sceneReady);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setGone(true), ready ? 700 : GIVE_UP_MS);
    return () => clearTimeout(timer);
  }, [ready]);

  if (gone) return null;
  return (
    <div
      role="status"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center gap-5 bg-[#020306] transition-opacity duration-500 ${
        ready ? "pointer-events-none opacity-0" : ""
      }`}
    >
      {/* Transform-only, so it keeps turning while the main thread compiles. */}
      <div className="relative size-24">
        <Logo className="absolute inset-0 m-auto size-9 text-white" />
        <div className="absolute inset-0 animate-[spin_2.4s_linear_infinite] rounded-full border border-white/15">
          <span className="absolute left-1/2 top-0 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-sky-500" />
        </div>
      </div>
      <p className="text-[13px] text-zinc-300">{t("app.title")}</p>
    </div>
  );
}
