"use client";

/**
 * Lyapunov-exponent readout for the selected body, shown inside the body
 * inspector. Measurement is on demand (it costs 2× the sim's integration
 * work for a few thousand steps) rather than continuous.
 */

import { Activity, Loader2 } from "lucide-react";
import { requestLyapunov } from "@/hooks/useAnalysisWorker";
import { useAnalysisStore } from "@/lib/stores/analysis-store";
import { formatQuantity } from "@/lib/utils/format";
import { Section } from "./controls";

const CLASSIFICATION_STYLE = {
  regular: { color: "#4ade80", label: "Regular" },
  "weakly-chaotic": { color: "#facc15", label: "Weakly chaotic" },
  "strongly-chaotic": { color: "#f87171", label: "Strongly chaotic" },
} as const;

export function ChaosIndicator({ bodyId }: { bodyId: string }) {
  const result = useAnalysisStore((s) => s.lyapunov[bodyId]);
  const pending = useAnalysisStore((s) => s.lyapunovPending === bodyId);

  return (
    <Section title="Chaos">
      {result === undefined && (
        <p className="text-xs leading-snug text-zinc-400">
          Nudges this body by one part in 10⁸ and measures how fast the two paths separate.
        </p>
      )}
      {result === null && (
        <p className="text-xs leading-snug text-zinc-400">
          Couldn&apos;t measure: the body is pinned, or it collided during the run.
        </p>
      )}
      {result && (
        <dl className="text-[13px]">
          <div className="flex items-center gap-2 py-[3px] text-zinc-100">
            <span
              aria-hidden="true"
              className="size-2 rounded-full"
              style={{ backgroundColor: CLASSIFICATION_STYLE[result.classification].color }}
            />
            {CLASSIFICATION_STYLE[result.classification].label}
          </div>
          <div className="flex justify-between py-[3px]" title="Growth rate of the separation, over the later half of the run.">
            <dt className="text-zinc-400">Lyapunov exponent</dt>
            <dd>{formatQuantity(result.lateExponent)}</dd>
          </div>
          <div className="flex justify-between py-[3px]" title="Time for a small error to grow by a factor of e.">
            <dt className="text-zinc-400">Predictable for</dt>
            <dd>{Number.isFinite(result.lyapunovTime) ? formatQuantity(result.lyapunovTime) : "∞"}</dd>
          </div>
          <div className="flex justify-between py-[3px]">
            <dt className="text-zinc-400">Time measured</dt>
            <dd>{formatQuantity(result.elapsedTime)}</dd>
          </div>
        </dl>
      )}
      <button
        type="button"
        onClick={() => requestLyapunov(bodyId)}
        disabled={pending}
        className="mt-2 flex min-h-10 items-center gap-2 rounded-lg bg-zinc-800 px-3 text-[13px] text-zinc-100 hover:bg-zinc-700 disabled:text-zinc-400 lg:min-h-8"
      >
        {pending ? <Loader2 size={14} className="animate-spin" /> : <Activity size={14} />}
        {pending ? "Measuring…" : result ? "Measure again" : "Measure"}
      </button>
    </Section>
  );
}
