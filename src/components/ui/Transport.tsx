"use client";

/** Play, rewind, speed and the few numbers worth watching all the time. */

import { Bookmark, Pause, Play, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { restartScenario } from "@/lib/presets/open-scenario";
import { useLocale } from "@/lib/i18n/use-locale";
import { useSimulationStore } from "@/lib/stores/simulation-store";
import { useTimelineStore } from "@/lib/stores/timeline-store";
import { formatQuantity, formatSimTime } from "@/lib/utils/format";
import { nudgeSpeed, speedLabel } from "@/lib/utils/speed";
import { useSampled } from "@/lib/utils/use-sampled";
import { IconButton } from "./controls";

function scrub(index: number): void {
  const simulation = useSimulationStore.getState();
  simulation.pause();
  const entry = useTimelineStore.getState().scrubTo(index);
  if (entry) simulation.restoreState(entry.state, entry.simTime);
}

function Scrubber() {
  const { t } = useLocale();
  const length = useTimelineStore((s) => s.history.length);
  const index = useTimelineStore((s) => s.historyIndex);
  const last = Math.max(0, length - 1);
  const position = last > 0 ? Math.max(0, index) / last : 1;
  return (
    <input
      type="range"
      aria-label={t("ui.rewound")}
      min={0}
      max={Math.max(1, last)}
      value={last > 0 ? Math.max(0, index) : 1}
      disabled={length < 2}
      onChange={(event) => scrub(Number(event.target.value))}
      style={{ "--fill": `${position * 100}%` } as React.CSSProperties}
      className="min-w-0 flex-1"
    />
  );
}

function Clock() {
  const { t } = useLocale();
  const label = useSampled((s) => formatSimTime(s.simTime, s.timeUnit));
  const rewound = useTimelineStore((s) => s.history.length > 0 && s.historyIndex < s.history.length - 1);
  return (
    <span className="w-[7.5rem] shrink-0 whitespace-nowrap text-[13px] text-zinc-100 max-sm:w-auto">
      {label}
      {rewound && <span className="ml-1.5 text-sky-400">{t("ui.rewound")}</span>}
    </span>
  );
}

function SpeedControl() {
  const { t } = useLocale();
  const label = useSimulationStore((s) => speedLabel(s.stepsPerFrame / s.nominal.stepsPerFrame));
  const button =
    "flex h-11 w-9 items-center justify-center rounded-md text-base text-zinc-300 hover:bg-hover hover:text-white lg:h-9 lg:w-7";
  return (
    <div role="group" aria-label={t("ui.speed")} className="flex shrink-0 items-center">
      <button type="button" className={button} aria-label={t("ui.slower")} title={`${t("ui.slower")} (,)`} onClick={() => nudgeSpeed(-1)}>
        −
      </button>
      <span aria-live="polite" className="w-11 text-center text-[13px] text-zinc-100">
        {label}
      </span>
      <button type="button" className={button} aria-label={t("ui.faster")} title={`${t("ui.faster")} (.)`} onClick={() => nudgeSpeed(1)}>
        +
      </button>
    </div>
  );
}

function Snapshots() {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const snapshots = useTimelineStore((s) => s.snapshots);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [open]);

  const save = () => {
    const { system, simTime, timeUnit } = useSimulationStore.getState();
    useTimelineStore.getState().saveSnapshot(formatSimTime(simTime, timeUnit), system, simTime);
  };

  const restore = (index: number) => {
    const snapshot = useTimelineStore.getState().loadSnapshot(index);
    if (!snapshot) return;
    const simulation = useSimulationStore.getState();
    simulation.pause();
    simulation.restoreState(snapshot.state, snapshot.simTime);
    setOpen(false);
  };

  return (
    <div
      ref={rootRef}
      className="relative"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.stopPropagation();
        setOpen(false);
      }}
    >
      <IconButton
        icon={Bookmark}
        label={t("ui.snapshots")}
        active={open}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      />
      {open && (
        <div className="panel absolute bottom-full right-0 z-30 mb-3 w-64 p-3">
          <button
            type="button"
            onClick={save}
            className="min-h-10 w-full rounded-lg bg-zinc-800 text-[13px] font-medium text-zinc-100 hover:bg-zinc-700"
          >
            {t("ui.snapshots.save")}
          </button>
          {snapshots.length === 0 ? (
            <p className="mt-2.5 text-xs leading-relaxed text-zinc-400">{t("ui.snapshots.empty")}</p>
          ) : (
            <ul className="mt-2 max-h-52 overflow-y-auto">
              {snapshots.map((snapshot, i) => (
                <li key={snapshot.timestamp} className="flex items-center rounded-md hover:bg-hover">
                  <button
                    type="button"
                    onClick={() => restore(i)}
                    className="min-h-10 min-w-0 flex-1 truncate px-2 text-left text-[13px] text-zinc-200"
                  >
                    {snapshot.name}
                    <span className="ml-2 text-xs text-zinc-500">
                      {snapshot.state.bodies.length} {t("ui.bodies").toLowerCase()}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`${t("inspector.removeBody")}: ${snapshot.name}`}
                    onClick={() => useTimelineStore.getState().deleteSnapshot(i)}
                    className="flex size-10 items-center justify-center text-zinc-500 hover:text-red-400"
                  >
                    <Trash2 size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function Readouts() {
  const { t } = useLocale();
  const { bodies, fps, drift } = useSampled((s) => {
    const { energyMetrics, referenceEnergy } = s;
    return {
      bodies: s.system.bodies.length,
      fps: Math.round(s.fps),
      drift:
        energyMetrics && referenceEnergy
          ? Math.abs((energyMetrics.totalEnergy - referenceEnergy) / referenceEnergy)
          : null,
    };
  }, 3);
  const items: [string, string, string, string][] = [
    [t("ui.bodies"), String(bodies), "w-9", ""],
    [
      t("ui.drift"),
      drift === null ? "–" : drift < 1e-12 ? "0" : formatQuantity(drift, 3),
      "w-[4.6rem]",
      "Change in total energy since the start, as a fraction. Smaller means a more accurate integration.",
    ],
    [t("dashboard.fps"), String(fps), "w-8", ""],
  ];
  return (
    <dl className="flex shrink-0 items-center gap-4 border-l border-line pl-4 @max-3xl:hidden">
      {items.map(([label, value, width, title]) => (
        <div key={label} title={title || undefined}>
          <dt className="text-xs leading-4 text-zinc-400">{label}</dt>
          <dd className={`${width} text-[13px] leading-4 text-zinc-100`}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Transport() {
  const { t } = useLocale();
  const isRunning = useSimulationStore((s) => s.isRunning);
  const togglePlay = useSimulationStore((s) => s.togglePlay);

  return (
    // Measured against its own width: open side panels narrow it, not the window.
    <div className="@container mx-auto w-full max-w-[1040px]">
    <div className="panel pointer-events-auto flex items-center gap-2 px-2 py-1.5 max-sm:flex-wrap max-sm:gap-y-0 lg:gap-3">
      <button
        type="button"
        onClick={togglePlay}
        aria-label={isRunning ? t("control.pause") : t("control.play")}
        title={`${isRunning ? t("control.pause") : t("control.play")} (Space)`}
        className="flex size-11 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-zinc-950 transition-colors hover:bg-white lg:size-10"
      >
        {isRunning ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" className="ml-0.5" />}
      </button>
      <IconButton icon={RotateCcw} label={t("control.reset")} shortcut="R" onClick={restartScenario} />
      <Clock />
      <div className="flex min-w-0 flex-1 items-center max-sm:order-last max-sm:basis-full max-sm:px-2">
        <Scrubber />
      </div>
      <div className="flex items-center max-sm:ml-auto">
        <SpeedControl />
        <Snapshots />
      </div>
      <Readouts />
    </div>
    </div>
  );
}
