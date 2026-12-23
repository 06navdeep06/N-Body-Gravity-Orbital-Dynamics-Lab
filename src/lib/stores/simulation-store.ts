/**
 * Central Zustand store for simulation state: the current `SystemState`,
 * run/pause control, rendering toggles, and the last physics results
 * (energy metrics, collision events) reported by the worker.
 *
 * The physics worker itself is *not* driven from here — `usePhysicsWorker`
 * owns the worker lifecycle and writes results back into this store, so
 * this file stays a plain data container with no side effects.
 */

import { create } from "zustand";
import type { CollisionEvent } from "@/lib/physics/collisions";
import type { TidalDisruptionEvent } from "@/lib/physics/tidal-disruption";
import type { CelestialBody, EnergyMetrics, SystemState, Vector3D } from "@/lib/physics/types";

export const MAX_TRAIL_LENGTH = 600;
export const MAX_COLLISION_LOG = 20;

export type CameraMode = "free" | "follow" | "topdown" | "flyby" | "corotating" | "dolly";

/** Which engine advances the physics. */
export type ComputeBackend = "cpu-worker" | "gpu-webgpu";

/** Body count above which the GPU path is auto-selected when available. */
export const GPU_AUTO_THRESHOLD = 500;

/** Integration steps per 1/60 s of wall time when a scenario doesn't specify. */
export const DEFAULT_STEPS_PER_FRAME = 4;

/** Everything one batch of physics steps produced, applied in a single update. */
export interface StepResult {
  system: SystemState;
  energyMetrics: EnergyMetrics;
  workerStepMs: number;
  elapsedDt: number;
  collisionEvents?: CollisionEvent[];
  disruptionEvents?: TidalDisruptionEvent[];
  /** Newest trail sample per body; omit on batches that shouldn't record one. */
  trailPoints?: Record<string, Vector3D>;
}

/** Simulation-unit speed of light used when a preset doesn't specify one. */
export const DEFAULT_SPEED_OF_LIGHT = 60;

/** A computed transfer awaiting execution; rendered as an arc in the scene. */
export interface PlannedTransfer {
  departureId: string;
  arrivalId: string;
  primaryId: string;
  r1: number;
  r2: number;
  deltaV1: number;
  deltaV2: number;
  transferTime: number;
}

/** Panels and scene overlays a scenario can switch on when it loads. */
export type ScenarioOverlay = "showGwStrain" | "showRocheLimits" | "showSpacetimeGrid";

export type ScenarioCategory = "orbits" | "many-body" | "relativity";

/** Opening shot for a scenario; the camera fits `radius` to the free viewport. */
export interface ScenarioView {
  /** Radius around the scene centre, in sim units, that must be visible. */
  radius: number;
  /** Camera height above the orbital plane, in degrees. */
  elevation?: number;
  /** Camera bearing around the vertical axis, in degrees. */
  azimuth?: number;
}

export interface Preset {
  id: string;
  name: string;
  description: string;
  category: ScenarioCategory;
  view: ScenarioView;
  /** Integration steps per 1/60 s of wall time. Defaults to `DEFAULT_STEPS_PER_FRAME`. */
  stepsPerFrame?: number;
  overlays?: ScenarioOverlay[];
  state: SystemState;
  /** Optional store overrides applied when this preset loads (e.g. Mercury Precession enabling GR). */
  enableGR?: boolean;
  speedOfLight?: number;
  /** Visual-only multiplier applied to body radii at render time (Real Solar System). */
  visualRadiusScale?: number;
  /** Cap on displayed radius in sim units (0 = uncapped) so the Sun doesn't swallow inner planets at high exaggeration. */
  maxDisplayRadius?: number;
  /** How to convert simulation time units to human time for display. */
  timeUnit?: { label: string; earthDaysPerUnit: number };
  /** Turns on tidal disruption when this preset loads. */
  enableTidalDisruption?: boolean;
}

export interface NominalSettings {
  timeStep: number;
  G: number;
  softening: number;
  stepsPerFrame: number;
}

function nominalFor(system: SystemState, stepsPerFrame = DEFAULT_STEPS_PER_FRAME): NominalSettings {
  return { timeStep: system.timeStep, G: system.G, softening: system.softening, stepsPerFrame };
}

interface SimulationState {
  system: SystemState;
  presetId: string;
  /**
   * Bumped whenever `system` is replaced/mutated by anything other than
   * the physics worker's own step results (preset load, timeline scrub,
   * snapshot restore, add/remove body). The worker hook stamps each
   * request with the generation it was issued under and discards any
   * response whose generation has since gone stale — otherwise a slow
   * in-flight response for the *previous* preset can land after a preset
   * switch and silently overwrite the new one.
   */
  generation: number;
  /**
   * Bumped when the scene is replaced by a *different* scene (preset,
   * generator, script, share link) — the camera reframes on it. Edits and
   * timeline scrubs leave it alone so the user keeps their viewpoint.
   */
  sceneEpoch: number;
  /**
   * The scene's own settings, before any slider moved. Controls work relative
   * to these: units differ so much between scenes that no absolute range fits.
   */
  nominal: NominalSettings;
  /** The loaded scenario's opening shot, or null to fit the bodies. */
  view: ScenarioView | null;
  /** Total energy when the scene was loaded or last edited; drift is measured from it. */
  referenceEnergy: number | null;

  isRunning: boolean;
  stepsPerFrame: number;
  useOctree: boolean;
  theta: number;
  adaptiveTimestep: boolean;
  enableTidalDisruption: boolean;

  selectedBodyId: string | null;
  primaryBodyId: string | null;

  showTrails: boolean;
  showVelocityArrows: boolean;
  showOrbitEllipses: boolean;
  showLagrangePoints: boolean;
  showFormulaOverlay: boolean;
  showSpacetimeGrid: boolean;
  showHillSpheres: boolean;
  showRocheLimits: boolean;
  showPhaseSpace: boolean;
  showResonances: boolean;
  showChaosMap: boolean;
  showGwStrain: boolean;
  showLensing: boolean;
  showMlPredictions: boolean;
  showLabels: boolean;
  /** Overlays currently on because the scenario asked for them. */
  scenarioOverlays: ScenarioOverlay[];

  /** Requested backend; `activeBackend` is what actually ended up running. */
  computeBackend: ComputeBackend;
  activeBackend: ComputeBackend;
  gpuAdapterLabel: string | null;
  gpuMaxBodies: number | null;

  scriptEditorOpen: boolean;
  proceduralPanelOpen: boolean;
  analyticsOpen: boolean;

  cameraMode: CameraMode;
  /** Visual-only radius multiplier (see Preset.visualRadiusScale). */
  visualRadiusScale: number;
  maxDisplayRadius: number;
  /** Accumulated simulation time since the preset was loaded, in sim time units. */
  simTime: number;
  timeUnit: { label: string; earthDaysPerUnit: number } | null;

  plannedTransfer: PlannedTransfer | null;
  transferPlannerOpen: boolean;

  enableGR: boolean;
  speedOfLight: number;

  trails: Record<string, Vector3D[]>;
  energyMetrics: EnergyMetrics | null;
  collisionEvents: CollisionEvent[];
  disruptionEvents: TidalDisruptionEvent[];
  fps: number;
  workerStepMs: number;

  // --- actions ---
  /** Replaces the scene with one that is no preset (generator, script, share link). */
  setSystem: (system: SystemState) => void;
  /** Rewinds the *same* scene to an earlier state (timeline scrub, snapshot restore). */
  restoreState: (system: SystemState, simTime: number) => void;
  /** Applies a physics worker's step result — does NOT bump `generation` (it's not an external reset). */
  applyPhysicsResult: (system: SystemState) => void;
  /** Applies one batch of physics steps as a single store update. */
  applyStep: (result: StepResult) => void;
  addBody: (body: CelestialBody) => void;
  removeBody: (id: string) => void;
  updateBody: (id: string, patch: Partial<CelestialBody>) => void;

  selectBody: (id: string | null) => void;
  setPrimaryBody: (id: string | null) => void;

  play: () => void;
  pause: () => void;
  togglePlay: () => void;

  loadPreset: (preset: Preset) => void;

  setTimeStep: (dt: number) => void;
  setG: (g: number) => void;
  setSoftening: (s: number) => void;
  setStepsPerFrame: (n: number) => void;
  setUseOctree: (v: boolean) => void;
  setTheta: (theta: number) => void;
  setAdaptiveTimestep: (v: boolean) => void;
  setEnableTidalDisruption: (v: boolean) => void;

  toggleShowTrails: () => void;
  toggleShowVelocityArrows: () => void;
  toggleShowOrbitEllipses: () => void;
  toggleShowLagrangePoints: () => void;
  toggleShowFormulaOverlay: () => void;
  toggleShowSpacetimeGrid: () => void;
  toggleShowHillSpheres: () => void;
  toggleShowRocheLimits: () => void;
  toggleShowPhaseSpace: () => void;
  toggleShowResonances: () => void;
  toggleShowChaosMap: () => void;
  toggleShowGwStrain: () => void;
  toggleShowLensing: () => void;
  toggleShowMlPredictions: () => void;
  toggleShowLabels: () => void;

  setComputeBackend: (backend: ComputeBackend) => void;
  setGpuInfo: (info: { adapterLabel: string; maxBodies: number } | null) => void;
  setActiveBackend: (backend: ComputeBackend) => void;
  setScriptEditorOpen: (open: boolean) => void;
  setProceduralPanelOpen: (open: boolean) => void;
  setAnalyticsOpen: (open: boolean) => void;
  toggleEnableGR: () => void;
  setSpeedOfLight: (c: number) => void;

  setCameraMode: (mode: CameraMode) => void;
  setVisualRadiusScale: (s: number) => void;
  setPlannedTransfer: (t: PlannedTransfer | null) => void;
  setTransferPlannerOpen: (open: boolean) => void;

  appendTrailPoints: (points: Record<string, Vector3D>) => void;
  clearTrails: () => void;

  setFps: (fps: number) => void;
}

const DEFAULT_SYSTEM: SystemState = {
  bodies: [],
  timeStep: 0.01,
  G: 1,
  softening: 0.05,
};

/** Appends one point per body, dropping the oldest once a trail is full. */
function extendTrails(
  trails: Record<string, Vector3D[]>,
  points: Record<string, Vector3D>
): Record<string, Vector3D[]> {
  const next = { ...trails };
  for (const id in points) {
    const existing = next[id];
    const kept = existing
      ? existing.slice(existing.length >= MAX_TRAIL_LENGTH ? existing.length - MAX_TRAIL_LENGTH + 1 : 0)
      : [];
    kept.push(points[id]!);
    next[id] = kept;
  }
  return next;
}

function overlayFlags(
  keys: ScenarioOverlay[],
  value: boolean
): Partial<Record<ScenarioOverlay, boolean>> {
  return Object.fromEntries(keys.map((key) => [key, value]));
}

export const useSimulationStore = create<SimulationState>((set) => ({
  system: DEFAULT_SYSTEM,
  presetId: "empty",
  generation: 0,
  sceneEpoch: 0,
  nominal: nominalFor(DEFAULT_SYSTEM),
  view: null,
  referenceEnergy: null,

  isRunning: false,
  stepsPerFrame: DEFAULT_STEPS_PER_FRAME,
  useOctree: true,
  theta: 0.5,
  adaptiveTimestep: false,
  enableTidalDisruption: false,

  selectedBodyId: null,
  primaryBodyId: null,

  showTrails: true,
  showVelocityArrows: false,
  showOrbitEllipses: false,
  showLagrangePoints: false,
  showFormulaOverlay: false,
  showSpacetimeGrid: false,
  showHillSpheres: false,
  showRocheLimits: false,
  showPhaseSpace: false,
  showResonances: false,
  showChaosMap: false,
  showGwStrain: false,
  showLensing: true,
  showMlPredictions: false,
  showLabels: true,
  scenarioOverlays: [],

  computeBackend: "cpu-worker",
  activeBackend: "cpu-worker",
  gpuAdapterLabel: null,
  gpuMaxBodies: null,

  scriptEditorOpen: false,
  proceduralPanelOpen: false,
  analyticsOpen: false,

  cameraMode: "free",
  visualRadiusScale: 1,
  maxDisplayRadius: 0,
  simTime: 0,
  timeUnit: null,

  plannedTransfer: null,
  transferPlannerOpen: false,

  enableGR: false,
  speedOfLight: DEFAULT_SPEED_OF_LIGHT,

  trails: {},
  energyMetrics: null,
  collisionEvents: [],
  disruptionEvents: [],
  fps: 0,
  workerStepMs: 0,

  // An externally supplied state (generator, script, share link, snapshot)
  // is no longer any preset, so clear `presetId` — otherwise the sidebar
  // keeps naming a preset that is not what is loaded.
  setSystem: (system) =>
    set((s) => ({
      system,
      presetId: "custom",
      nominal: nominalFor(system),
      stepsPerFrame: DEFAULT_STEPS_PER_FRAME,
      cameraMode: "free",
      generation: s.generation + 1,
      sceneEpoch: s.sceneEpoch + 1,
      view: null,
      referenceEnergy: null,
      selectedBodyId: null,
      primaryBodyId: null,
      trails: {},
      simTime: 0,
      collisionEvents: [],
      disruptionEvents: [],
      energyMetrics: null,
    })),

  restoreState: (system, simTime) =>
    set((s) => ({
      system,
      simTime,
      generation: s.generation + 1,
      // Trails drawn after this moment belong to a future that no longer
      // applies, and energy has to be re-read from the restored state.
      trails: {},
      energyMetrics: null,
    })),

  applyPhysicsResult: (system) => set({ system }),

  applyStep: (result) =>
    set((s) => ({
      system: {
        ...result.system,
        // The user may have moved these sliders while the batch was in
        // flight. The worker echoes the values it was sent; the store's are
        // newer and must win, or the drag snaps back.
        timeStep: s.system.timeStep,
        G: s.system.G,
        softening: s.system.softening,
      },
      energyMetrics: result.energyMetrics,
      // Mergers and disruptions genuinely change mechanical energy, so the
      // drift readout restarts from there instead of blaming the integrator.
      referenceEnergy:
        s.referenceEnergy === null || result.collisionEvents?.length || result.disruptionEvents?.length
          ? result.energyMetrics.totalEnergy
          : s.referenceEnergy,
      workerStepMs: result.workerStepMs,
      simTime: s.simTime + result.elapsedDt,
      collisionEvents: result.collisionEvents?.length
        ? [...result.collisionEvents, ...s.collisionEvents].slice(0, MAX_COLLISION_LOG)
        : s.collisionEvents,
      disruptionEvents: result.disruptionEvents?.length
        ? [...result.disruptionEvents, ...s.disruptionEvents].slice(0, MAX_COLLISION_LOG)
        : s.disruptionEvents,
      trails: result.trailPoints ? extendTrails(s.trails, result.trailPoints) : s.trails,
    })),

  addBody: (body) =>
    set((s) => ({
      system: { ...s.system, bodies: [...s.system.bodies, body] },
      generation: s.generation + 1,
      referenceEnergy: null,
    })),

  removeBody: (id) =>
    set((s) => ({
      system: { ...s.system, bodies: s.system.bodies.filter((b) => b.id !== id) },
      selectedBodyId: s.selectedBodyId === id ? null : s.selectedBodyId,
      generation: s.generation + 1,
      referenceEnergy: null,
    })),

  updateBody: (id, patch) =>
    set((s) => ({
      system: {
        ...s.system,
        bodies: s.system.bodies.map((b) => (b.id === id ? { ...b, ...patch } : b)),
      },
      // Without this the batch already in flight lands a frame later and
      // silently reverts the edit.
      generation: s.generation + 1,
      referenceEnergy: null,
    })),

  selectBody: (id) => set({ selectedBodyId: id }),
  setPrimaryBody: (id) => set({ primaryBodyId: id }),

  play: () => set({ isRunning: true }),
  pause: () => set({ isRunning: false }),
  togglePlay: () => set((s) => ({ isRunning: !s.isRunning })),

  loadPreset: (preset) =>
    set((s) => ({
      // Overlays the outgoing scenario switched on leave with it; ones the
      // user switched on by hand stay.
      ...overlayFlags(s.scenarioOverlays, false),
      ...overlayFlags(preset.overlays ?? [], true),
      scenarioOverlays: (preset.overlays ?? []).filter((key) => !s[key] || s.scenarioOverlays.includes(key)),
      sceneEpoch: s.sceneEpoch + 1,
      view: preset.view,
      nominal: nominalFor(preset.state, preset.stepsPerFrame),
      referenceEnergy: null,
      stepsPerFrame: preset.stepsPerFrame ?? DEFAULT_STEPS_PER_FRAME,
      cameraMode: "free",
      system: preset.state,
      presetId: preset.id,
      selectedBodyId: null,
      primaryBodyId: null,
      trails: {},
      collisionEvents: [],
      disruptionEvents: [],
      energyMetrics: null,
      isRunning: false,
      enableGR: preset.enableGR ?? false,
      enableTidalDisruption: preset.enableTidalDisruption ?? false,
      // Reset rather than carrying over: c controls the Schwarzschild radius
      // used for black-hole rendering, so a leftover value from a black-hole
      // preset would make an ordinary star in the next preset render as one.
      speedOfLight: preset.speedOfLight ?? DEFAULT_SPEED_OF_LIGHT,
      visualRadiusScale: preset.visualRadiusScale ?? 1,
      maxDisplayRadius: preset.maxDisplayRadius ?? 0,
      simTime: 0,
      timeUnit: preset.timeUnit ?? null,
      plannedTransfer: null,
      generation: s.generation + 1,
    })),

  setTimeStep: (dt) => set((s) => ({ system: { ...s.system, timeStep: dt } })),
  setG: (g) => set((s) => ({ system: { ...s.system, G: g }, referenceEnergy: null })),
  setSoftening: (softening) =>
    set((s) => ({ system: { ...s.system, softening }, referenceEnergy: null })),
  // Fractions are fine: the loop accrues owed steps and runs whole ones.
  setStepsPerFrame: (n) => set({ stepsPerFrame: Math.max(0.05, n) }),
  setUseOctree: (useOctree) => set({ useOctree }),
  setTheta: (theta) => set({ theta }),
  setAdaptiveTimestep: (adaptiveTimestep) => set({ adaptiveTimestep }),
  setEnableTidalDisruption: (enableTidalDisruption) => set({ enableTidalDisruption }),

  toggleShowTrails: () => set((s) => ({ showTrails: !s.showTrails })),
  toggleShowVelocityArrows: () => set((s) => ({ showVelocityArrows: !s.showVelocityArrows })),
  toggleShowOrbitEllipses: () => set((s) => ({ showOrbitEllipses: !s.showOrbitEllipses })),
  toggleShowLagrangePoints: () => set((s) => ({ showLagrangePoints: !s.showLagrangePoints })),
  toggleShowFormulaOverlay: () => set((s) => ({ showFormulaOverlay: !s.showFormulaOverlay })),
  toggleShowSpacetimeGrid: () => set((s) => ({ showSpacetimeGrid: !s.showSpacetimeGrid })),
  toggleShowHillSpheres: () => set((s) => ({ showHillSpheres: !s.showHillSpheres })),
  toggleShowRocheLimits: () => set((s) => ({ showRocheLimits: !s.showRocheLimits })),
  toggleShowPhaseSpace: () => set((s) => ({ showPhaseSpace: !s.showPhaseSpace })),
  toggleShowResonances: () => set((s) => ({ showResonances: !s.showResonances })),
  toggleShowChaosMap: () => set((s) => ({ showChaosMap: !s.showChaosMap })),
  toggleShowGwStrain: () => set((s) => ({ showGwStrain: !s.showGwStrain })),
  toggleShowLensing: () => set((s) => ({ showLensing: !s.showLensing })),
  toggleShowMlPredictions: () => set((s) => ({ showMlPredictions: !s.showMlPredictions })),
  toggleShowLabels: () => set((s) => ({ showLabels: !s.showLabels })),

  setComputeBackend: (computeBackend) => set({ computeBackend }),
  setActiveBackend: (activeBackend) => set({ activeBackend }),
  setGpuInfo: (info) =>
    set(
      info
        ? { gpuAdapterLabel: info.adapterLabel, gpuMaxBodies: info.maxBodies }
        : { gpuAdapterLabel: null, gpuMaxBodies: null }
    ),
  setScriptEditorOpen: (scriptEditorOpen) => set({ scriptEditorOpen }),
  setProceduralPanelOpen: (proceduralPanelOpen) => set({ proceduralPanelOpen }),
  setAnalyticsOpen: (analyticsOpen) => set({ analyticsOpen }),
  toggleEnableGR: () => set((s) => ({ enableGR: !s.enableGR })),
  setSpeedOfLight: (speedOfLight) => set({ speedOfLight }),

  setCameraMode: (cameraMode) => set({ cameraMode }),
  setVisualRadiusScale: (visualRadiusScale) => set({ visualRadiusScale }),
  setPlannedTransfer: (plannedTransfer) => set({ plannedTransfer }),
  setTransferPlannerOpen: (transferPlannerOpen) => set({ transferPlannerOpen }),

  appendTrailPoints: (points) => set((s) => ({ trails: extendTrails(s.trails, points) })),

  clearTrails: () => set({ trails: {} }),

  setFps: (fps) => set({ fps }),
}));
