"use client";

/**
 * Owns the physics engines (CPU worker + optional WebGPU) and drives the
 * simulation loop.
 *
 * Backpressure: the loop only issues a new step once the previous one has
 * been answered (`pendingRef`) — applies to both backends. If an engine
 * falls behind, frames simply skip rather than piling up a queue.
 *
 * Pacing: `stepsPerFrame` means steps per 1/60 s of *wall time*, not per
 * rendered frame. The loop accrues the steps it owes from elapsed time, so a
 * scenario plays at the same speed on a 60 Hz laptop and a 144 Hz monitor,
 * and a slow render does not slow the physics down with it. The only thing
 * that shrinks a batch is the engine itself being too slow to deliver it.
 *
 * Backend selection: `computeBackend` is a *request*. The GPU is used only
 * when it initialized successfully; otherwise the loop silently stays on the
 * CPU worker and `activeBackend` reports what actually ran.
 */

import { useEffect, useRef } from "react";
import { createGpuEngine, type GpuEngine } from "@/lib/physics/gpu/gpu-engine";
import { calculateEnergyMetrics } from "@/lib/physics/rk4";
import type { CollisionEvent } from "@/lib/physics/collisions";
import { detectAndResolveCollisions } from "@/lib/physics/collisions";
import type { TidalDisruptionEvent } from "@/lib/physics/tidal-disruption";
import { detectAndResolveDisruptions } from "@/lib/physics/tidal-disruption";
import { gwAnalyser } from "@/lib/physics/gravitational-waves";
import { poincareRecorder } from "@/lib/physics/poincare";
import { analyticsRecorder } from "@/lib/analytics/recorder";
import { profiler } from "@/lib/performance/profiler";
import { orbitPredictor } from "@/lib/ml/orbit-predictor";
import type { PhysicsStepRequest, PhysicsWorkerResponse } from "@/lib/physics/worker-protocol";
import type { SystemState, Vector3D } from "@/lib/physics/types";
import {
  GPU_AUTO_THRESHOLD,
  useSimulationStore,
  type ComputeBackend,
} from "@/lib/stores/simulation-store";
import { useTimelineStore } from "@/lib/stores/timeline-store";

const HISTORY_PUSH_INTERVAL_MS = 200;
/** Trail samples per second of wall time; 600 points then span 20 s. */
const TRAIL_INTERVAL_MS = 1000 / 30;
/** Nominal tick that `stepsPerFrame` is defined against. */
const TICK_MS = 1000 / 60;
/**
 * Longest stretch of wall time a single batch may catch up on. Returning to a
 * background tab must not trigger a burst of thousands of steps.
 */
const MAX_CATCHUP_MS = 50;
/** A batch is trimmed to what the engine can finish in about this long. */
const TARGET_BATCH_MS = 28;
/** How often the FPS readout is refreshed. */
const FPS_INTERVAL_MS = 250;

/** Shared post-step bookkeeping for whichever engine produced the state. */
function applyResult(
  state: SystemState,
  options: {
    generation: number;
    stepMs: number;
    elapsedDt: number;
    collisionEvents?: CollisionEvent[];
    disruptionEvents?: TidalDisruptionEvent[];
    metricsPrecomputed?: ReturnType<typeof calculateEnergyMetrics>;
    lastHistoryPushRef: { current: number };
    lastTrailPushRef: { current: number };
  }
): void {
  const store = useSimulationStore.getState();
  // Stale result for a state that's since been replaced (preset switch,
  // timeline scrub) — discard rather than clobber the new one.
  if (options.generation !== store.generation) return;

  const metrics = options.metricsPrecomputed ?? calculateEnergyMetrics(state);
  const simTime = store.simTime + options.elapsedDt;
  const now = performance.now();

  let trailPoints: Record<string, Vector3D> | undefined;
  if (store.showTrails && now - options.lastTrailPushRef.current >= TRAIL_INTERVAL_MS) {
    options.lastTrailPushRef.current = now;
    trailPoints = {};
    for (const body of state.bodies) {
      if (!body.isFixed) trailPoints[body.id] = body.position;
    }
  }

  store.applyStep({
    system: state,
    energyMetrics: metrics,
    workerStepMs: options.stepMs,
    elapsedDt: options.elapsedDt,
    collisionEvents: options.collisionEvents,
    disruptionEvents: options.disruptionEvents,
    trailPoints,
  });

  if (store.showPhaseSpace) poincareRecorder.record(state, store.primaryBodyId);
  analyticsRecorder.record(state, metrics, simTime, store.selectedBodyId);
  if (store.showMlPredictions) {
    // Horizon matches MLTrajectory's per-step advance.
    orbitPredictor.observe(state, simTime, state.timeStep * 40);
  }
  if (store.showGwStrain) {
    gwAnalyser.speedOfLight = store.speedOfLight;
    gwAnalyser.push(state, state.G, simTime);
  }

  if (now - options.lastHistoryPushRef.current > HISTORY_PUSH_INTERVAL_MS) {
    options.lastHistoryPushRef.current = now;
    useTimelineStore.getState().pushState(state, simTime);
  }
}

export function usePhysicsWorker() {
  const workerRef = useRef<Worker | null>(null);
  const gpuRef = useRef<GpuEngine | null>(null);
  const pendingRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number>(0);
  const lastHistoryPushRef = useRef<number>(0);
  const requestIdRef = useRef(0);
  const lastTrailPushRef = useRef<number>(0);
  const lastFpsRef = useRef<number>(0);
  /** Fractional integration steps owed to the simulation. */
  const stepDebtRef = useRef(0);
  /** Smoothed engine cost of one step, in ms; 0 until measured. */
  const stepCostRef = useRef(0);
  const batchStepsRef = useRef(1);
  /** Where the adaptive-timestep controller left off, and for which scene. */
  const adaptiveRef = useRef<{ dt: number; generation: number; nominal: number } | null>(null);

  // --- CPU worker ---------------------------------------------------------
  useEffect(() => {
    const worker = new Worker(new URL("../lib/physics/physics.worker.ts", import.meta.url));
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<PhysicsWorkerResponse>) => {
      pendingRef.current = false;
      const data = event.data;

      if (data.type === "ERROR") {
        console.error("[physics worker]", data.message);
        return;
      }

      const cost = data.stepMs / Math.max(1, batchStepsRef.current);
      stepCostRef.current = stepCostRef.current === 0 ? cost : stepCostRef.current * 0.8 + cost * 0.2;
      adaptiveRef.current = {
        dt: data.adaptiveDt,
        generation: data.generation,
        nominal: data.state.timeStep,
      };

      applyResult(data.state, {
        generation: data.generation,
        stepMs: data.stepMs,
        elapsedDt: data.elapsedDt,
        collisionEvents: data.collisionEvents,
        disruptionEvents: data.disruptionEvents,
        metricsPrecomputed: data.metrics,
        lastHistoryPushRef,
        lastTrailPushRef,
      });
    };

    worker.onerror = (event) => {
      pendingRef.current = false;
      console.error("[physics worker] uncaught error:", event.message);
    };

    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  // --- WebGPU engine (best-effort) ----------------------------------------
  useEffect(() => {
    let cancelled = false;
    let engine: GpuEngine | null = null;

    void createGpuEngine().then((created) => {
      if (cancelled) {
        created?.destroy();
        return;
      }
      engine = created;
      gpuRef.current = created;
      useSimulationStore
        .getState()
        .setGpuInfo(
          created ? { adapterLabel: created.adapterLabel, maxBodies: created.getMaxBodies() } : null
        );
    });

    return () => {
      cancelled = true;
      engine?.destroy();
      gpuRef.current = null;
    };
  }, []);

  // --- Simulation loop ---------------------------------------------------
  useEffect(() => {
    function loop(now: number) {
      rafRef.current = requestAnimationFrame(loop);

      const frameMs = lastFrameTimeRef.current === 0 ? 0 : now - lastFrameTimeRef.current;
      lastFrameTimeRef.current = now;

      const store = useSimulationStore.getState();
      // Rolling 60-frame average rather than the instantaneous reciprocal:
      // a single long frame should not read as a permanent FPS collapse.
      const fps = profiler.frame(now);
      if (fps > 0 && now - lastFpsRef.current > FPS_INTERVAL_MS) {
        lastFpsRef.current = now;
        store.setFps(fps);
      }

      const bodyCount = store.system.bodies.length;
      if (!store.isRunning || bodyCount === 0) {
        stepDebtRef.current = 0;
        return;
      }

      // Accrue even while a batch is in flight, so its duration is made up.
      stepDebtRef.current = Math.min(
        stepDebtRef.current + (frameMs / TICK_MS) * store.stepsPerFrame,
        (MAX_CATCHUP_MS / TICK_MS) * store.stepsPerFrame
      );
      if (pendingRef.current) return;

      const affordable =
        stepCostRef.current > 0 ? Math.max(1, Math.floor(TARGET_BATCH_MS / stepCostRef.current)) : Infinity;
      const steps = Math.min(Math.floor(stepDebtRef.current), affordable);
      if (steps < 1) return;
      stepDebtRef.current -= steps;
      batchStepsRef.current = steps;

      const gpu = gpuRef.current;
      // Requested GPU, or auto-promoted for a big system — but only if the
      // device actually came up.
      const wantsGpu =
        gpu !== null &&
        (store.computeBackend === "gpu-webgpu" || bodyCount > GPU_AUTO_THRESHOLD) &&
        bodyCount <= gpu.getMaxBodies();
      const backend: ComputeBackend = wantsGpu ? "gpu-webgpu" : "cpu-worker";
      if (store.activeBackend !== backend) store.setActiveBackend(backend);

      if (wantsGpu && gpu) {
        pendingRef.current = true;
        const generation = store.generation;
        const state = store.system;
        const startedAt = performance.now();

        void gpu
          .step(state, steps)
          .then((stepped) => {
            // Collisions and disruptions stay on the CPU: both change the
            // body count, which would mean re-allocating GPU buffers
            // mid-dispatch.
            const { bodies, events } = detectAndResolveCollisions(stepped, Date.now());
            let finalState = events.length > 0 ? { ...stepped, bodies } : stepped;

            let disruptionEvents: TidalDisruptionEvent[] = [];
            if (useSimulationStore.getState().enableTidalDisruption) {
              const disruption = detectAndResolveDisruptions(finalState, Date.now());
              if (disruption.events.length > 0) {
                finalState = { ...finalState, bodies: disruption.bodies };
                disruptionEvents = disruption.events;
              }
            }

            applyResult(finalState, {
              generation,
              stepMs: performance.now() - startedAt,
              elapsedDt: state.timeStep * steps,
              collisionEvents: events,
              disruptionEvents,
              lastHistoryPushRef,
              lastTrailPushRef,
            });
          })
          .catch((error: unknown) => {
            console.error("[gpu-engine] step failed; falling back to CPU worker:", error);
            gpuRef.current?.destroy();
            gpuRef.current = null;
            useSimulationStore.getState().setGpuInfo(null);
          })
          .finally(() => {
            pendingRef.current = false;
          });
        return;
      }

      if (!workerRef.current) return;
      pendingRef.current = true;
      requestIdRef.current += 1;
      profiler.begin("physics");

      const request: PhysicsStepRequest = {
        type: "STEP",
        requestId: requestIdRef.current,
        generation: store.generation,
        state: store.system,
        steps,
        useOctree: store.useOctree,
        theta: store.theta,
        enableGR: store.enableGR,
        speedOfLight: store.speedOfLight,
        adaptiveTimestep: store.adaptiveTimestep,
        // Only meaningful for the same scene at the same requested timestep;
        // anything else restarts the controller from the top.
        adaptiveDt:
          adaptiveRef.current?.generation === store.generation &&
          adaptiveRef.current.nominal === store.system.timeStep
            ? adaptiveRef.current.dt
            : undefined,
        enableTidalDisruption: store.enableTidalDisruption,
      };
      workerRef.current.postMessage(request);
      profiler.end("physics");
    }

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);
}
