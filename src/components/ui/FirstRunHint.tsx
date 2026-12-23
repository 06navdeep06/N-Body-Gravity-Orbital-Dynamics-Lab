"use client";

/** Three gestures, shown once, gone as soon as the scene is touched. */

import { useEffect, useState } from "react";
import { useLocale } from "@/lib/i18n/use-locale";

const STORAGE_KEY = "hasSeenOnboarding";

export function FirstRunHint() {
  const { t } = useLocale();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let seen = true;
    try {
      seen = localStorage.getItem(STORAGE_KEY) !== null;
    } catch {
      // Storage unavailable: stay quiet rather than repeat on every visit.
    }
    if (seen) return;
    const show = setTimeout(() => setVisible(true), 1500);
    const dismiss = (event: Event) => {
      const target = event.target as Element;
      if (!target.closest("canvas, .body-label")) return;
      setVisible(false);
      try {
        localStorage.setItem(STORAGE_KEY, "1");
      } catch {
        // Shown again next time; harmless.
      }
    };
    window.addEventListener("pointerdown", dismiss);
    window.addEventListener("wheel", dismiss, { passive: true });
    return () => {
      clearTimeout(show);
      window.removeEventListener("pointerdown", dismiss);
      window.removeEventListener("wheel", dismiss);
    };
  }, []);

  if (!visible) return null;
  return (
    <ul className="pointer-events-none mx-auto mb-3 flex w-fit flex-wrap justify-center gap-x-6 gap-y-1 px-4 text-[13px] text-zinc-200 [text-shadow:0_1px_4px_#000]">
      <li>{t("ui.hint.drag")}</li>
      <li>{t("ui.hint.click")}</li>
      <li className="max-lg:hidden">{t("ui.hint.launch")}</li>
    </ul>
  );
}
