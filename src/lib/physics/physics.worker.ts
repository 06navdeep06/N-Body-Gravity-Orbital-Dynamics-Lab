/**
 * Physics Web Worker.
 *
 * Runs RK4 integration off the main thread so the render loop never stalls
 * waiting on N-body math. Newtonian gravity runs on `FlatSystem` (direct
 * summation over typed arrays); above `OCTREE_CROSSOVER` bodies the
 * Barnes-Hut octree takes over when the request allows it. Collision
 * detection/merging runs after every step, and GR precession (when
 * enabled) forces direct summation since its pairwise correction isn't
 * compatible with the octree's far-field approximation.
 *
 * This file is type-checked against the "webworker" lib (see
 * tsconfig.worker.json) rather than "dom", since a dedicated worker's
 * global scope (self, postMessage, onmessage) is not a Window and the two
 * lib.d.ts sets declare incompatible globals if merged into one program.
 */

/// <reference lib="webworker" />

import type { CollisionEvent } from "./collisions";
import { detectAndResolveCollisions } from "./collisions";
import type { TidalDisruptionEvent } from "./tidal-disruption";
import { detectAndResolveDisruptions } from "./tidal-disruption";
import { calculateAccelerationsWithGR } from "./gr-correction";
import type { AccelerationFn } from "./rk4";
import { calculateEnergyMetrics, stepRK4 } from "./rk4";
import { calculateAccelerationsBarnesHut, DEFAULT_THETA } from "./octree";
import { FlatSystem, OCTREE_CROSSOVER } from "./flat-system";
import type { EnergyMetrics, SystemState } from "./types";
import type {
  PhysicsErrorResponse,
  PhysicsStepRequest,
  PhysicsStepResponse,
  PhysicsWorkerRequest,
} from "./worker-protocol";

const ctx = self as unknown as DedicatedWorkerGlobalScope;

/** Relative energy-drift bands driving adaptive-timestep adjustments. */
const ADAPTIVE_HIGH_DRIFT = 1e-5;
const ADAPTIVE_LOW_DRIFT = 1e-7;
const ADAPTIVE_MIN_DT_FACTOR = 1 / 64;

/**
 * The specialised force law for this request, or null when plain Newtonian
 * direct summation applies — which `FlatSystem` integrates far faster than
 * any object-based path.
 */
function pickAccelerationFn(request: PhysicsStepRequest): AccelerationFn | null {
  if (request.enableGR) {
    return calculateAccelerationsWithGR(request.speedOfLight ?? 60);
  }
  if ((request.useOctree ?? true) && request.state.bodies.length > OCTREE_CROSSOVER) {
    const theta = request.theta ?? DEFAULT_THETA;
    return (bodies, G, softening) => calculateAccelerationsBarnesHut(bodies, G, softening, theta);
  }
  return null;
}

/** Next timestep given the relative energy drift of the step just taken. */
function adaptDt(dt: number, minDt: number, maxDt: number, before: number, after: number): number {
  const reference = Math.abs(before) > 1e-12 ? Math.abs(before) : 1;
  const drift = Math.abs(after - before) / reference;
  if (drift > ADAPTIVE_HIGH_DRIFT) return Math.max(minDt, dt / 2);
  if (drift < ADAPTIVE_LOW_DRIFT) return Math.min(maxDt, dt * 2);
  return dt;
}

function handleStep(request: PhysicsStepRequest): void {
  const start = performance.now();
  const { requestId, generation } = request;
  const steps = request.steps ?? 1;
  const adaptive = request.adaptiveTimestep ?? false;

  const maxDt = request.state.timeStep;
  const minDt = maxDt * ADAPTIVE_MIN_DT_FACTOR;
  let dt = adaptive ? Math.min(maxDt, Math.max(minDt, request.adaptiveDt ?? maxDt)) : maxDt;

  const collisionEvents: CollisionEvent[] = [];
  const disruptionEvents: TidalDisruptionEvent[] = [];
  let elapsedDt = 0;

  /** Merges and shreds; returns the same reference when nothing happened. */
  const resolveEvents = (state: SystemState): SystemState => {
    let next = state;
    const collided = detectAndResolveCollisions(next, Date.now());
    if (collided.events.length > 0) {
      next = { ...next, bodies: collided.bodies };
      collisionEvents.push(...collided.events);
    }
    if (request.enableTidalDisruption) {
      const disruption = detectAndResolveDisruptions(next, Date.now());
      if (disruption.events.length > 0) {
        next = { ...next, bodies: disruption.bodies };
        disruptionEvents.push(...disruption.events);
      }
    }
    return next;
  };

  const accelerationFn = pickAccelerationFn(request);
  let state = request.state;
  let metrics: EnergyMetrics;

  if (accelerationFn) {
    let energy = adaptive ? calculateEnergyMetrics(state).totalEnergy : 0;
    for (let i = 0; i < steps; i++) {
      state = resolveEvents(stepRK4({ ...state, timeStep: dt }, accelerationFn));
      elapsedDt += dt;
      if (adaptive) {
        const after = calculateEnergyMetrics(state).totalEnergy;
        dt = adaptDt(dt, minDt, maxDt, energy, after);
        energy = after;
      }
    }
    metrics = calculateEnergyMetrics(state);
  } else {
    let flat = new FlatSystem(state);
    let energy = adaptive ? flat.energy().totalEnergy : 0;
    for (let i = 0; i < steps; i++) {
      flat.step(dt);
      elapsedDt += dt;
      // Disruption has no cheap gate, so it always needs real body objects.
      if (request.enableTidalDisruption || flat.hasOverlap()) {
        const before = flat.toState();
        const after = resolveEvents(before);
        if (after !== before) flat = new FlatSystem(after);
      }
      if (adaptive) {
        const after = flat.energy().totalEnergy;
        dt = adaptDt(dt, minDt, maxDt, energy, after);
        energy = after;
      }
    }
    metrics = flat.energy();
    state = flat.toState();
  }

  const response: PhysicsStepResponse = {
    type: "STEP_RESULT",
    requestId,
    generation,
    state: { ...state, timeStep: request.state.timeStep },
    metrics,
    collisionEvents,
    disruptionEvents,
    stepMs: performance.now() - start,
    adaptiveDt: dt,
    elapsedDt,
  };
  ctx.postMessage(response);
}

ctx.onmessage = (event: MessageEvent<PhysicsWorkerRequest>) => {
  const request = event.data;

  try {
    switch (request.type) {
      case "STEP":
        handleStep(request);
        break;
      default: {
        // Exhaustiveness guard: if PhysicsWorkerRequest grows a new variant
        // without a matching case above, this line fails to compile.
        const _exhaustive: never = request.type;
        void _exhaustive;
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const errorResponse: PhysicsErrorResponse = {
      type: "ERROR",
      requestId: request.requestId,
      message,
    };
    ctx.postMessage(errorResponse);
  }
};

export {};
