"use client";

/** Keyboard reference, opened with `?`. */

import { useEffect, useRef } from "react";
import { useUiStore } from "@/lib/stores/ui-store";

const SHORTCUTS: [string, string][] = [
  ["Space", "Play or pause"],
  ["R", "Restart the scenario"],
  [", / .", "Slower or faster"],
  ["S", "Scenarios"],
  ["1 to 9", "Open a scenario by number"],
  ["C", "Controls"],
  ["A", "Add a body"],
  ["Shift + drag", "Throw a new body into the scene"],
  ["F", "Follow the selected body"],
  ["Delete", "Remove the selected body"],
  ["T", "Trails"],
  ["L", "Names"],
  ["G", "Spacetime grid"],
  ["N", "Resonances"],
  ["W", "Gravitational waves"],
  ["H", "Hide everything but the scene"],
  ["Esc", "Close, then deselect"],
];

export function ShortcutsCheatsheet() {
  const open = useUiStore((s) => s.shortcutsOpen);
  const setOpen = useUiStore((s) => s.setShortcutsOpen);
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (open) ref.current?.showModal();
    else ref.current?.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label="Keyboard shortcuts"
      onClose={() => setOpen(false)}
      onClick={(event) => event.target === event.currentTarget && setOpen(false)}
      className="panel m-auto w-[min(26rem,calc(100vw-2rem))] p-0 text-zinc-100 backdrop:bg-black/50"
    >
      <div className="p-5">
        <h2 className="mb-3 text-base font-semibold text-white">Keyboard shortcuts</h2>
        <dl className="space-y-1.5 text-[13px]">
          {SHORTCUTS.map(([keys, action]) => (
            <div key={keys} className="flex items-baseline justify-between gap-6">
              <dt className="text-zinc-300">{action}</dt>
              <dd>
                <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-sans text-xs text-zinc-100">{keys}</kbd>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </dialog>
  );
}
