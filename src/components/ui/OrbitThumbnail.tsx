"use client";

/** A scenario's picture: its own bodies, integrated for about an orbit. */

import { useEffect, useRef } from "react";
import type { Preset } from "@/lib/stores/simulation-store";
import { traceOrbits, type TracePath } from "@/lib/presets/orbit-trace";

const WIDTH = 104;
const HEIGHT = 68;

const cache = new Map<string, TracePath[]>();

/**
 * Traces run one per idle slot. Together they take a few hundred
 * milliseconds, which would be a visible hitch if they all ran on open.
 */
const queue: (() => void)[] = [];
let draining = false;

function drain(): void {
  const job = queue.shift();
  if (!job) {
    draining = false;
    return;
  }
  job();
  setTimeout(drain, 16);
}

function enqueue(job: () => void): () => void {
  queue.push(job);
  if (!draining) {
    draining = true;
    setTimeout(drain, 0);
  }
  return () => {
    const index = queue.indexOf(job);
    if (index >= 0) queue.splice(index, 1);
  };
}

function draw(canvas: HTMLCanvasElement, paths: TracePath[]): void {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = WIDTH * ratio;
  canvas.height = HEIGHT * ratio;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.scale(ratio, ratio);
  ctx.translate(WIDTH / 2, HEIGHT / 2);
  const unit = WIDTH * 0.47;
  ctx.globalCompositeOperation = "lighter";

  for (const { points, color, kind } of paths) {
    if (kind === "hole") continue;
    const count = points.length / 2;
    ctx.strokeStyle = color;
    ctx.lineWidth = kind === "swarm" ? 0.7 : 1.1;
    // Three strokes from faint to full read as a fading trail.
    for (const [from, alpha] of [[0, 0.2], [0.4, 0.3], [0.72, 0.5]] as const) {
      ctx.globalAlpha = kind === "swarm" ? alpha * 0.7 : alpha;
      ctx.beginPath();
      for (let i = Math.floor(from * (count - 1)); i < count; i++) {
        ctx.lineTo(points[i * 2]! * unit, points[i * 2 + 1]! * unit);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    const size = kind === "star" ? 3.6 : kind === "swarm" ? 0.8 : 1.8;
    ctx.beginPath();
    ctx.arc(points[count * 2 - 2]! * unit, points[count * 2 - 1]! * unit, size, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalCompositeOperation = "source-over";
  for (const { points, kind } of paths) {
    if (kind !== "hole") continue;
    ctx.beginPath();
    ctx.arc(points[points.length - 2]! * unit, points[points.length - 1]! * unit, 5, 0, Math.PI * 2);
    ctx.fillStyle = "#000";
    ctx.strokeStyle = "#ffc48a";
    ctx.lineWidth = 1.6;
    ctx.fill();
    ctx.stroke();
  }
}

export function OrbitThumbnail({ preset }: { preset: Preset }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const paint = () => {
      let paths = cache.get(preset.id);
      if (!paths) cache.set(preset.id, (paths = traceOrbits(preset)));
      if (canvasRef.current) draw(canvasRef.current, paths);
    };
    if (cache.has(preset.id)) {
      paint();
      return;
    }
    return enqueue(paint);
  }, [preset]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{ width: WIDTH, height: HEIGHT }}
      className="shrink-0 rounded-md bg-black/60"
    />
  );
}
