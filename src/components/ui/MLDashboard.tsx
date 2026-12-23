"use client";

/**
 * Training telemetry for the in-browser orbit predictor.
 *
 * Deliberately honest about what the numbers mean: loss and RMSE are in the
 * model's *normalized* units (positions scaled by semi-major axis), so they
 * are comparable across presets but are not distances in simulation units.
 */

import { RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { orbitPredictor, REPLAY_CAPACITY, type MlStats } from "@/lib/ml/orbit-predictor";
import { useSimulationStore } from "@/lib/stores/simulation-store";
import { PlotCard } from "./controls";

const POLL_MS = 500;

function Stat({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div className="flex items-center justify-between" title={title}>
      <span className="text-zinc-500">{label}</span>
      <span className="font-mono text-zinc-200">{value}</span>
    </div>
  );
}

export function MLDashboard() {
  const show = useSimulationStore((s) => s.showMlPredictions);
  const toggle = useSimulationStore((s) => s.toggleShowMlPredictions);
  const [stats, setStats] = useState<MlStats | null>(null);

  useEffect(() => {
    if (!show) return;
    const poll = () => setStats(orbitPredictor.stats());
    // Deferred rather than called inline — a synchronous setState in an
    // effect body triggers a cascading re-render.
    const initial = setTimeout(poll, 0);
    const timer = setInterval(poll, POLL_MS);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, [show]);

  if (!show) return null;

  const fill = stats ? Math.min(100, (stats.samples / REPLAY_CAPACITY) * 100) : 0;

  return (
    <PlotCard title="Neural prediction" onClose={toggle}>
      <div className="space-y-1 px-2.5 py-2 text-xs">
        {!stats || !stats.ready ? (
          <p className="text-zinc-500">Loading TensorFlow.js…</p>
        ) : (
          <>
            <Stat label="backend" value={stats.backend ?? "—"} />
            <Stat label="parameters" value={stats.parameters.toLocaleString()} />
            <Stat
              label="samples"
              value={`${stats.samples.toLocaleString()} / ${REPLAY_CAPACITY.toLocaleString()}`}
              title="Replay buffer occupancy. Training starts once a full batch (256) is available."
            />
            <div className="h-1 w-full overflow-hidden rounded bg-zinc-800">
              <div className="h-full bg-violet-500" style={{ width: `${fill}%` }} />
            </div>
            <Stat label="train steps" value={stats.trainSteps.toLocaleString()} />
            <Stat
              label="loss (MSE)"
              value={stats.loss !== null ? stats.loss.toExponential(3) : "—"}
              title="Rolling mean of the last 50 batch losses, in normalized units."
            />
            <Stat
              label="RMSE"
              value={stats.rmse !== null ? stats.rmse.toExponential(3) : "—"}
              title="Root of the batch MSE, in units of the orbit's semi-major axis — not simulation distance."
            />
          </>
        )}
      </div>

      <div className="border-t border-zinc-800 px-2.5 py-1.5">
        <button
          onClick={() => orbitPredictor.reset()}
          className="flex w-full items-center justify-center gap-1.5 rounded bg-zinc-800 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
        >
          <RotateCcw size={10} />
          Reset model
        </button>
        <p className="mt-1.5 text-xs leading-snug text-zinc-500">
          A 3×128 MLP learning the propagator online. It will not beat RK4 — the value is seeing
          where a learned model diverges from the analytic and simulated paths.
        </p>
      </div>
    </PlotCard>
  );
}
