"use client";

/**
 * Real-time Poincaré section / phase-space plot, drawn on a plain 2D
 * canvas that polls the shared `poincareRecorder` every animation frame
 * (no React re-renders in the draw path).
 *
 * Tabs:
 *  - "Poincaré": one dot per section crossing (r vs v_r). Regular orbits
 *    trace closed curves; chaos fills regions.
 *  - "Phase": continuous (r, r-dot) trajectory per body.
 */

import { Eraser } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { poincareRecorder, type SectionMode } from "@/lib/physics/poincare";
import { useSimulationStore } from "@/lib/stores/simulation-store";
import { beginPlot } from "@/lib/utils/canvas";
import { PlotCard, Segmented } from "./controls";

const W = 320;
const H = 240;
const PAD = 36;

type Tab = "poincare" | "phase";

function drawDiagram(canvas: HTMLCanvasElement, tab: Tab): void {
  const ctx = beginPlot(canvas, W, H);
  if (!ctx) return;

  const entries = poincareRecorder.entries();

  // Common bounds across all bodies for a shared axis.
  let rMin = Infinity, rMax = -Infinity, vMin = Infinity, vMax = -Infinity;
  for (const [, buffers] of entries) {
    const pts = tab === "poincare" ? buffers.section : buffers.phase;
    for (const p of pts) {
      if (p.r < rMin) rMin = p.r;
      if (p.r > rMax) rMax = p.r;
      if (p.vr < vMin) vMin = p.vr;
      if (p.vr > vMax) vMax = p.vr;
    }
  }

  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = 1;
  ctx.strokeRect(PAD, 8, W - PAD - 8, H - PAD - 8);

  ctx.fillStyle = "#a8a29e";
  ctx.font = "11px sans-serif";
  ctx.fillText("v_r", 4, 14);
  ctx.fillText("r", W - 12, H - 8);

  if (!Number.isFinite(rMin) || rMax - rMin < 1e-12) {
    ctx.fillStyle = "#a8a29e";
    ctx.font = "11px sans-serif";
    ctx.fillText(
      tab === "poincare" ? "Waiting for orbits to cross the section" : "Waiting for motion",
      PAD + 12,
      H / 2
    );
    return;
  }

  const rPadding = (rMax - rMin) * 0.08 || 0.1;
  const vPadding = (vMax - vMin) * 0.08 || 0.1;
  rMin -= rPadding; rMax += rPadding;
  vMin -= vPadding; vMax += vPadding;

  const toX = (r: number) => PAD + ((r - rMin) / (rMax - rMin)) * (W - PAD - 8);
  const mapY = (v: number) => 8 + (1 - (v - vMin) / (vMax - vMin)) * (H - PAD - 8);

  // v_r = 0 axis line.
  if (vMin < 0 && vMax > 0) {
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.moveTo(PAD, mapY(0));
    ctx.lineTo(W - 8, mapY(0));
    ctx.stroke();
  }

  ctx.fillStyle = "#a8a29e";
  ctx.font = "11px sans-serif";
  ctx.fillText(rMin.toFixed(2), PAD, H - 12);
  ctx.fillText(rMax.toFixed(2), W - 44, H - 12);
  ctx.fillText(vMax.toFixed(2), 2, 24);
  ctx.fillText(vMin.toFixed(2), 2, H - PAD);

  for (const [, buffers] of entries) {
    if (tab === "poincare") {
      ctx.fillStyle = buffers.color;
      for (const p of buffers.section) {
        ctx.fillRect(toX(p.r) - 1, mapY(p.vr) - 1, 2, 2);
      }
    } else {
      const pts = buffers.phase;
      if (pts.length < 2) continue;
      ctx.strokeStyle = buffers.color;
      ctx.lineWidth = 1;
      ctx.globalAlpha = 0.8;
      ctx.beginPath();
      ctx.moveTo(toX(pts[0]!.r), mapY(pts[0]!.vr));
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(toX(pts[i]!.r), mapY(pts[i]!.vr));
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }
}

export function PhaseSpaceDiagram() {
  const show = useSimulationStore((s) => s.showPhaseSpace);
  const toggleShow = useSimulationStore((s) => s.toggleShowPhaseSpace);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [tab, setTab] = useState<Tab>("poincare");
  const [mode, setMode] = useState<SectionMode>("x-axis");

  useEffect(() => {
    if (!show) return;
    let raf = 0;
    let lastVersion = -1;
    let lastTab: Tab | null = null;

    const loop = () => {
      raf = requestAnimationFrame(loop);
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (poincareRecorder.version === lastVersion && tab === lastTab) return;
      lastVersion = poincareRecorder.version;
      lastTab = tab;
      drawDiagram(canvas, tab);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [show, tab]);

  useEffect(() => {
    poincareRecorder.setMode(mode);
  }, [mode]);

  if (!show) return null;

  return (
    <PlotCard
      title="Phase space"
      onClose={toggleShow}
      actions={
        <button
          type="button"
          onClick={() => poincareRecorder.clear()}
          aria-label="Clear recorded points"
          title="Clear recorded points"
          className="flex size-9 items-center justify-center rounded-md text-zinc-400 hover:bg-hover hover:text-white lg:size-7"
        >
          <Eraser size={15} />
        </button>
      }
    >
      <div className="flex items-center gap-2 px-3 pb-2">
        <div className="flex-1">
          <Segmented
            label="Plot type"
            value={tab}
            onChange={setTab}
            options={[
              { id: "poincare", label: "Poincaré" },
              { id: "phase", label: "Phase" },
            ]}
          />
        </div>
        {tab === "poincare" && (
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as SectionMode)}
            aria-label="Section surface"
            title="+x works for flat systems; y = 0 needs tilted orbits."
            className="h-10 rounded-md bg-zinc-900 px-1.5 text-xs text-zinc-200 lg:h-8"
          >
            <option value="x-axis">at +x axis</option>
            <option value="y-plane">at y = 0</option>
          </select>
        )}
      </div>
      <canvas ref={canvasRef} width={W} height={H} className="block w-full" />
    </PlotCard>
  );
}
