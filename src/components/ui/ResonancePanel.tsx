"use client";

/**
 * Lists detected mean-motion resonances and, for populations large enough to
 * be a belt, draws a semi-major-axis histogram with the strong resonance
 * locations marked — the Kirkwood-gap picture. Bars at a depleted resonance
 * are tinted red.
 */

import { useEffect, useRef, useState } from "react";
import { inferPrimaryBody } from "@/lib/physics/orbital-elements";
import {
  analyzeKirkwoodGaps,
  detectResonances,
  type KirkwoodAnalysis,
  type ResonancePair,
} from "@/lib/physics/resonance";
import { useSimulationStore } from "@/lib/stores/simulation-store";
import { beginPlot } from "@/lib/utils/canvas";
import { resonanceColor } from "@/lib/render/resonance-color";
import { PlotCard } from "./controls";

const REFRESH_MS = 800;
const W = 300;
const H = 130;
const PAD_L = 26;
const PAD_B = 22;

const MIN_POPULATION = 40;

function drawHistogram(canvas: HTMLCanvasElement, analysis: KirkwoodAnalysis): void {
  const ctx = beginPlot(canvas, W, H);
  if (!ctx) return;

  const plotW = W - PAD_L - 8;
  const plotH = H - PAD_B - 10;
  const maxCount = Math.max(1, ...analysis.bins.map((b) => b.count));
  const span = analysis.maxA - analysis.minA || 1;
  const toX = (a: number) => PAD_L + ((a - analysis.minA) / span) * plotW;

  // Which bins sit under a depleted resonance (tinted red).
  const depletedAxes = analysis.resonances.filter((r) => r.depleted).map((r) => r.semiMajorAxis);
  const binWidthValue = span / analysis.bins.length;

  const barW = Math.max(1, plotW / analysis.bins.length - 1);
  for (const bin of analysis.bins) {
    const h = (bin.count / maxCount) * plotH;
    const nearDepleted = depletedAxes.some((a) => Math.abs(a - bin.center) < binWidthValue * 1.5);
    ctx.fillStyle = nearDepleted ? "rgba(248,113,113,0.85)" : "rgba(125,211,252,0.75)";
    ctx.fillRect(toX(bin.center) - barW / 2, H - PAD_B - h, barW, h);
  }

  // Resonance markers.
  ctx.font = "11px sans-serif";
  for (const res of analysis.resonances) {
    const x = toX(res.semiMajorAxis);
    ctx.strokeStyle = res.depleted ? "rgba(248,113,113,0.95)" : "rgba(250,204,21,0.6)";
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    ctx.moveTo(x, 10);
    ctx.lineTo(x, H - PAD_B);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = res.depleted ? "#fca5a5" : "#fde68a";
    ctx.fillText(res.label, x - 7, 8);
  }

  // Axes.
  ctx.strokeStyle = "rgba(140,150,170,0.5)";
  ctx.beginPath();
  ctx.moveTo(PAD_L, 10);
  ctx.lineTo(PAD_L, H - PAD_B);
  ctx.lineTo(W - 8, H - PAD_B);
  ctx.stroke();

  ctx.fillStyle = "#a8a29e";
  ctx.font = "11px sans-serif";
  ctx.fillText(analysis.minA.toFixed(1), PAD_L - 4, H - PAD_B + 11);
  ctx.fillText(analysis.maxA.toFixed(1), W - 32, H - PAD_B + 11);
  ctx.fillText(`a (vs ${analysis.perturberName})`, PAD_L + plotW / 2 - 34, H - 4);
  ctx.save();
  ctx.translate(9, H / 2 + 12);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText("count", 0, 0);
  ctx.restore();
}

export function ResonancePanel() {
  const show = useSimulationStore((s) => s.showResonances);
  const toggleShow = useSimulationStore((s) => s.toggleShowResonances);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pairs, setPairs] = useState<ResonancePair[]>([]);
  const [analysis, setAnalysis] = useState<KirkwoodAnalysis | null>(null);
  const [nameById, setNameById] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!show) return;
    const refresh = () => {
      const { system } = useSimulationStore.getState();
      const primary = inferPrimaryBody(system.bodies);
      if (!primary) {
        setPairs([]);
        setAnalysis(null);
        return;
      }
      setPairs(detectResonances(system.bodies, primary, system.G).slice(0, 12));
      // A histogram of a handful of planets says nothing about gaps.
      setAnalysis(
        system.bodies.length >= MIN_POPULATION
          ? analyzeKirkwoodGaps(system.bodies, primary, system.G)
          : null
      );
      setNameById(Object.fromEntries(system.bodies.map((b) => [b.id, b.name])));
    };
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(timer);
  }, [show]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas && analysis) drawHistogram(canvas, analysis);
  }, [analysis]);

  if (!show) return null;

  return (
    <PlotCard title="Resonances" onClose={toggleShow}>
      <div className="max-h-40 overflow-y-auto px-2.5 py-2">
        {pairs.length === 0 ? (
          <p className="text-xs text-zinc-400">
            No two orbits are within 2% of a simple ratio right now.
          </p>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className="text-zinc-500">
                <th className="text-left font-normal">Ratio</th>
                <th className="text-left font-normal">Bodies</th>
                <th className="text-right font-normal">Strength</th>
              </tr>
            </thead>
            <tbody>
              {pairs.map((p) => (
                <tr key={`${p.bodyA}-${p.bodyB}`} className="text-zinc-300">
                  <td className="py-0.5 pr-2" style={{ color: resonanceColor(p.ratio) }}>
                    {p.ratio[0]}:{p.ratio[1]}
                  </td>
                  <td className="truncate py-0.5" title={`${nameById[p.bodyA]} ↔ ${nameById[p.bodyB]}`}>
                    {nameById[p.bodyA] ?? p.bodyA} ↔ {nameById[p.bodyB] ?? p.bodyB}
                  </td>
                  <td className="py-0.5 text-right">{p.strength.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {analysis && (
        <div className="border-t border-zinc-800 px-2.5 pb-2 pt-1.5">
          <div className="mb-1 text-xs text-zinc-400">
            Asteroids by orbit size. Emptied resonances are red.
          </div>
          <canvas ref={canvasRef} width={W} height={H} className="block w-full" />
        </div>
      )}
    </PlotCard>
  );
}
