"use client";

/**
 * Live gravitational-wave strain trace: h₊ and h× against time, plus the
 * instantaneous frequency, amplitude and radiated power. As a binary
 * inspirals the trace chirps — frequency and amplitude both climb.
 *
 * Polls the shared `gwAnalyser` each animation frame (version-gated) rather
 * than re-rendering React on every sample.
 */

import { useEffect, useRef, useState } from "react";
import { gwAnalyser } from "@/lib/physics/gravitational-waves";
import { useSimulationStore } from "@/lib/stores/simulation-store";
import { beginPlot } from "@/lib/utils/canvas";
import { formatQuantity } from "@/lib/utils/format";
import { PlotCard } from "./controls";

const W = 320;
const H = 150;
const PAD_L = 52;
const PAD_B = 16;

function draw(canvas: HTMLCanvasElement): void {
  const ctx = beginPlot(canvas, W, H);
  if (!ctx) return;

  const samples = gwAnalyser.samples;
  const plotW = W - PAD_L - 8;
  const plotH = H - PAD_B - 10;

  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = 1;
  ctx.strokeRect(PAD_L, 8, plotW, plotH);

  if (samples.length < 2) {
    ctx.fillStyle = "#a8a29e";
    ctx.font = "11px sans-serif";
    ctx.fillText("Needs two bodies in close orbit", PAD_L + 10, H / 2);
    return;
  }

  let maxAbs = 0;
  for (const s of samples) {
    maxAbs = Math.max(maxAbs, Math.abs(s.hPlus), Math.abs(s.hCross));
  }
  if (maxAbs <= 0) maxAbs = 1;

  const toX = (i: number) => PAD_L + (i / (samples.length - 1)) * plotW;
  const toY = (h: number) => 8 + plotH / 2 - (h / maxAbs) * (plotH / 2) * 0.92;

  // Zero line.
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.beginPath();
  ctx.moveTo(PAD_L, toY(0));
  ctx.lineTo(W - 8, toY(0));
  ctx.stroke();

  const series: [string, (i: number) => number][] = [
    ["#7dd3fc", (i) => samples[i]!.hPlus],
    ["#f0abfc", (i) => samples[i]!.hCross],
  ];
  for (const [color, get] of series) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(toX(0), toY(get(0)));
    for (let i = 1; i < samples.length; i++) ctx.lineTo(toX(i), toY(get(i)));
    ctx.stroke();
  }

  ctx.font = "11px sans-serif";
  ctx.fillStyle = "#a8a29e";
  ctx.fillText(`+${maxAbs.toExponential(1)}`, 6, 16);
  ctx.fillText(`−${maxAbs.toExponential(1)}`, 6, H - PAD_B - 3);
  ctx.fillStyle = "#7dd3fc";
  ctx.fillText("h+", PAD_L + 4, H - 4);
  ctx.fillStyle = "#f0abfc";
  ctx.fillText("h×", PAD_L + 24, H - 4);
  ctx.fillStyle = "#a8a29e";
  ctx.fillText("time →", W - 46, H - 4);
}

export function GWStrainPlot() {
  const show = useSimulationStore((s) => s.showGwStrain);
  const toggleShow = useSimulationStore((s) => s.toggleShowGwStrain);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [readout, setReadout] = useState<{
    frequency: number;
    amplitude: number;
    luminosity: number;
    separation: number;
  } | null>(null);

  useEffect(() => {
    if (!show) return;
    let raf = 0;
    let lastVersion = -1;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (gwAnalyser.version === lastVersion) return;
      lastVersion = gwAnalyser.version;
      const canvas = canvasRef.current;
      if (canvas) draw(canvas);
      const latest = gwAnalyser.latest();
      setReadout(
        latest
          ? {
              frequency: latest.frequency,
              amplitude: Math.hypot(latest.hPlus, latest.hCross),
              luminosity: latest.luminosity,
              separation: latest.separation,
            }
          : null
      );
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [show]);

  if (!show) return null;

  return (
    <PlotCard title="Gravitational waves" onClose={toggleShow}>
      <canvas ref={canvasRef} width={W} height={H} className="block w-full" />
      <dl className="grid grid-cols-2 gap-x-4 gap-y-0.5 px-3 pb-2.5 pt-1.5 text-xs">
        {(
          [
            ["Frequency", readout?.frequency],
            ["Strain", readout?.amplitude],
            ["Power", readout?.luminosity],
            ["Separation", readout?.separation],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex justify-between gap-2">
            <dt className="text-zinc-400">{label}</dt>
            <dd>{value === undefined ? "–" : formatQuantity(value, 3)}</dd>
          </div>
        ))}
      </dl>
    </PlotCard>
  );
}
