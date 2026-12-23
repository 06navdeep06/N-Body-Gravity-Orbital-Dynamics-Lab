# Architecture — 3D N-Body Orbital Dynamics Lab

> Internal technical reference. For user-facing docs see [README.md](./README.md).

---

## High-Level Data Flow

```mermaid
graph LR
  Presets["Presets / Procedural Gen"] --> Store["Zustand Store"]
  Store -->|SystemState| WorkerHook["usePhysicsWorker"]
  WorkerHook -->|postMessage| Worker["physics.worker.ts<br/>(Web Worker)"]
  WorkerHook -->|step()| GPU["gpu-engine.ts<br/>(WebGPU Compute)"]
  Worker -->|RK4 + Octree + Collisions| Worker
  GPU -->|WGSL Leapfrog| GPU
  Worker -->|PhysicsStepResponse| WorkerHook
  GPU -->|SystemState| WorkerHook
  WorkerHook -->|setSystemState| Store
  Store -->|reactive| Scene["R3F Scene Graph"]
  Store -->|reactive| UI["UI Overlay Panels"]
  Scene --> Canvas["WebGL Canvas"]
  UI --> DOM["DOM Overlay"]
```

## Module Index

### `src/lib/physics/` — Physics Engine (worker-safe, zero DOM deps)

| File | Purpose |
|------|---------|
| `types.ts` | `Vector3D`, `CelestialBody`, `SystemState`, `EnergyMetrics` |
| `vector.ts` | Pure vector math (`add`, `sub`, `scale`, `dot`, `cross`, `length`, `clone`) |
| `rk4.ts` | 4th-order Runge-Kutta integrator, direct O(N²) acceleration, energy metrics |
| `octree.ts` | Barnes-Hut octree build + approximate force calculation (O(N log N)) |
| `collisions.ts` | Pairwise collision detection, inelastic merging (mass + momentum conservation) |
| `tidal-disruption.ts` | Roche-limit fragmentation — replaces a body with N shrapnel particles |
| `tidal.ts` | Hill sphere, Roche limit, and tidal acceleration calculations |
| `orbital-elements.ts` | State vector → six classical Keplerian elements + orbit classification |
| `gr-correction.ts` | Post-Newtonian corrections: 1PN Schwarzschild precession + 2.5PN gravitational-wave radiation reaction (binaries inspiral and merge). Both bounded by `MAX_PN_FRACTION` so the truncated series can never overwhelm or reverse Newtonian gravity |
| `lagrange.ts` | L1–L5 solver — bisection-safeguarded Newton-Raphson for the collinear points (unguarded Newton diverges across the singularities at each primary), closed-form equilateral solution for L4/L5 |
| `transfer-orbits.ts` | Hohmann, bi-elliptic, and Lambert solver for transfer orbit planning |
| `poincare.ts` | Poincaré section crossing detection in polar coordinates |
| `resonance.ts` | Mean-motion resonance detection + Kirkwood gap histogram |
| `lyapunov.ts` | Maximum Lyapunov exponent via shadow-trajectory divergence + renormalization |
| `gravitational-waves.ts` | Quadrupole-moment GW strain, polarizations, frequency, luminosity |
| `physics.worker.ts` | Web Worker entry — receives `PhysicsStepRequest`, runs RK4/octree/collisions/tidal, responds |
| `worker-protocol.ts` | TypeScript message types shared between main thread and worker |
| `analysis.worker.ts` | Background worker for Lyapunov, chaos heatmap, and other slow computations |
| `analysis-protocol.ts` | Message types for the analysis worker |

### `src/lib/physics/gpu/` — WebGPU Compute Backend

| File | Purpose |
|------|---------|
| `nbody-compute.wgsl` | WGSL compute shader — tiled N-body force summation + Leapfrog KDK integration |
| `gpu-engine.ts` | TypeScript wrapper: device init, buffer pool, pipelines, readback, `step()`. No double-buffering — splitting the Leapfrog into kick-drift and accel-kick passes removes the read-write hazard structurally, so a second buffer set would be wasted VRAM at large N |
| `wgsl.d.ts` | Module declaration for `.wgsl` imports |

### `src/lib/stores/` — State Management (Zustand)

| File | Purpose |
|------|---------|
| `simulation-store.ts` | Central store: `SystemState`, run/pause, toggles, trails, camera mode, presets, planned transfers, collision log |
| `timeline-store.ts` | History ring buffer (1000 states), snapshot save/restore, scrub index |
| `analysis-store.ts` | Lyapunov results, chaos heatmap data, resonance pairs |

### `src/lib/presets/` — Scenario Definitions

| File | Purpose |
|------|---------|
| `index.ts` | Solar System, Binary Star, Figure-8, Lagrange Points, Galaxy Collision, Asteroid Belt, Mercury Precession, Real Solar System, Tidal Disruption Event |
| `black-holes.ts` | Black Hole Accretion, Binary Black Hole Inspiral |

### `src/lib/procedural/` — Procedural Generation

| File | Purpose |
|------|---------|
| `galaxy-generator.ts` | Density-wave spiral arms, Hernquist bulge, flat rotation curve, Kroupa IMF |
| `solar-system-generator.ts` | Titius-Bode spacing, log-uniform mass, Rayleigh eccentricity/inclination, moons |
| `random.ts` | Seeded PRNG (xoshiro128++) for reproducible generation |

### `src/lib/data/`

| File | Purpose |
|------|---------|
| `solar-system.ts` | High-fidelity Solar System ephemeris (Sun + 8 planets + Moon + Galilean moons + Pluto + Halley's Comet) |
| `astronomical-presets.ts` | Catalogue of ~110 real objects (planets, dwarf planets, moons, stars, black holes, exoplanets/small bodies, spacecraft) in canonical M☉/AU units, with search |
| `preset-spawn.ts` | Scene unit rescaling + two-body state-vector solver behind the "Add Body" builder |

### `src/lib/camera/`

| File | Purpose |
|------|---------|
| `camera-modes.ts` | Camera mode definitions (free, follow, top-down, flyby, co-rotating, cinematic dolly) |

### `src/lib/utils/`

| File | Purpose |
|------|---------|
| `orbital-velocity.ts` | Circular orbit, escape velocity, Hohmann Δv helpers |
| `export.ts` | CSV, JSON, PNG screenshot, WebM recording export |
| `share.ts` | Pako-compressed URL state encoding/decoding |
| `canvas-ref.ts` | Shared ref for the R3F canvas DOM element |

### `src/lib/scripting/` — User Scenario Scripting

| File | Purpose |
|------|---------|
| `sandbox.ts` | `Function()`-based sandbox with API injection, 5s timeout, 10K body cap |
| `run-script.ts` | Script execution coordinator |
| `script.worker.ts` | Worker entry for sandboxed script execution |
| `templates.ts` | Pre-loaded script templates (Ring, Random Cluster, Colliding Galaxies, etc.) |

### `src/lib/xr/`

| File | Purpose |
|------|---------|
| `xr-store.ts` | XR session state management |

### `src/hooks/` — React Hooks

| File | Purpose |
|------|---------|
| `usePhysicsWorker.ts` | Worker lifecycle, `requestAnimationFrame` loop, backpressure, GPU fallback, state sync |
| `useAnalysisWorker.ts` | Background analysis worker lifecycle (Lyapunov, chaos heatmap) |
| `useKeyboardShortcuts.ts` | Global keyboard shortcuts, listed for users in `ShortcutsCheatsheet.tsx` |
| `useViewportInsets.ts` | Reports how much of the scene the open panels cover, so the camera can centre it in the rest |

### `src/components/scene/` — 3D Scene (React Three Fiber)

| Component | Purpose |
|-----------|---------|
| `Scene.tsx` | Root `<Canvas>`: lights, sky, camera, post-processing |
| `CameraController.tsx` | Camera modes, opening shot, and centring the scene between open panels |
| `Bodies.tsx`, `InstancedDebris.tsx`, `GlowPoints.tsx` | Instanced spheres, instanced rocks, and one-draw-call points for bodies a few pixels across |
| `PhotorealisticBodies.tsx`, `PhotorealisticBody.tsx`, `StarBody.tsx` | Textured planets with clouds, atmosphere and rings; stars with granulation and corona |
| `BlackHole.tsx`, `RayTracedHoles.tsx` | Black holes. Light paths are integrated per pixel; a pair is traced together. Low detail falls back to flat geometry |
| `BodyLabels.tsx` | Names and the selection reticle, positioned directly in the DOM each frame |
| `LineLayer.tsx` | A batch of line segments redrawn each frame in one draw call. The next row's overlays are built on it |
| `OrbitEllipse.tsx`, `VelocityArrows.tsx`, `HillSphere.tsx`, `RocheLimit.tsx`, `LagrangeMarkers.tsx`, `ResonanceWeb.tsx` | Overlays toggled in the View tab |
| `SpacetimeGrid.tsx` | Sheet displaced by the summed potential, with lines drawn in the shader |
| `Trails.tsx`, `CollisionBursts.tsx`, `TidalStream.tsx`, `GWRipple.tsx` | Orbit trails, collision sparks, tidal debris, gravitational wave fronts |
| `LaunchPreview.tsx`, `TransferArc.tsx`, `ChaosHeatmap.tsx`, `MLTrajectory.tsx` | Tool previews |
| `FirstFrame.tsx` | Tells the loading overlay when there is something to see |

Overlays take their size from `useSceneFrame()` (`src/lib/render/use-scene-frame.ts`), never from fixed units: scenes range from a few AU to a few hundred units across.

### `src/components/ui/` — DOM UI Panels

| Component | Purpose |
|-----------|---------|
| `controls.tsx`, `Menu.tsx`, `Dialog.tsx` | The buttons, switches, sliders, menus and modals every panel is built from |
| `TopBar.tsx` | Scenario title, tools and export |
| `ScenarioPanel.tsx`, `OrbitThumbnail.tsx` | Scenario list. Thumbnails are integrated from each preset's own bodies by `presets/orbit-trace.ts` |
| `inspector/` | Right panel, or bottom sheet on phones. Tabs: Body, View, Physics |
| `Transport.tsx` | Play, restart, timeline, speed, snapshots and readouts |
| `PlotDock.tsx` | Column of live plots: `GWStrainPlot`, `PhaseSpaceDiagram`, `ResonancePanel`, `MLDashboard`, `FormulaOverlay` |
| `BodyLauncher.tsx` | Catalogue of real objects with computed orbits, plus a Custom tab for raw values |
| `ProceduralPanel.tsx`, `ScriptEditor.tsx`, `TransferPlanner.tsx`, `AnalyticsDashboard.tsx` | Tools |
| `ExportMenu.tsx`, `EnterVrButton.tsx` | Share link, image, video and data; VR entry where supported |
| `ChaosIndicator.tsx`, `PhysicsTooltips.tsx` | Lyapunov measurement and term explanations in the Body tab |
| `FirstRunHint.tsx`, `LoadingOverlay.tsx`, `ShortcutsCheatsheet.tsx`, `DisruptionToasts.tsx`, `PerformanceOverlay.tsx` | Hints, loading, help, notices, profiler |

Which panels are open lives in `src/lib/stores/ui-store.ts`. Readouts of the running simulation use `useSampled()` rather than subscribing to every physics step.

### Rendering support

| File | Purpose |
|------|---------|
| `src/lib/render/noise-texture.ts` | 3D noise volume shared by the shaders; computing noise inline made shaders take tens of seconds to compile on Windows |
| `src/lib/render/sky.ts` | Star field and galaxy, evaluated per direction so that black holes can bend it |
| `src/lib/textures/surface-baker.ts` | Paints planet surfaces on the GPU |
| `src/pipeline/CinematicPipeline.tsx` | Bloom, vignette and tone mapping |

---

## Performance Architecture

### Body Count Scaling

| Range | Backend | Algorithm | Expected FPS |
|-------|---------|-----------|-------------|
| 1–500 | CPU Worker | Direct O(N²) RK4 | 60+ |
| 500–50,000 | WebGPU Compute | Brute-force tiled Leapfrog | 60 (GPU-dependent) |

### Rendering Optimization

- **Instanced meshes, points and line batches**, so that body count barely affects draw calls
- **`useFrame` + `getState()`** pattern — scene components read store imperatively inside the render loop, avoiding React re-renders from Zustand subscriptions
- **Detail tiers** (Low, Medium, Cinematic) chosen in the View tab, stepping down by themselves at low FPS
- **Adaptive trail length** — halved when frame budget is exceeded

### Worker Backpressure

`usePhysicsWorker` tracks in-flight requests. A new request is only sent after the previous response arrives, preventing worker queue buildup that would otherwise cause input lag proportional to queue depth.

### Generation Counter

Each non-physics state mutation (preset load, timeline scrub, add/remove body) bumps a `generation` counter. Responses from stale generations are discarded, preventing a slow in-flight response from overwriting a freshly-loaded preset.

---

## State Management

```mermaid
graph TD
  subgraph "simulation-store"
    SS[SystemState]
    Running[isRunning]
    Trails[trails Map]
    Toggles["showGrid, showTrails, ..."]
    Camera[cameraMode]
    Transfer[plannedTransfer]
    Collisions[collisionLog]
  end

  subgraph "timeline-store"
    History[history: SystemState×1000]
    Snapshots[snapshots]
    Scrub[historyIndex]
  end

  subgraph "analysis-store"
    Lyap[lyapunovResults]
    Chaos[chaosHeatmap]
    Res[resonancePairs]
  end

  WorkerHook -->|setSystemState| SS
  WorkerHook -->|pushState| History
  UI -->|toggles| Toggles
  UI -->|scrubTo| Scrub
  Scrub -->|loadState| SS
```

---

## Build & Deploy

```
npm run dev          # Turbopack dev server
npm run build        # Production build (static export to out/)
npm run lint         # ESLint
npm run type-check   # tsc --noEmit (app + worker tsconfigs)
npm test             # Jest unit + integration tests
npm run test:coverage # Jest with coverage report
```

CI/CD: `.github/workflows/ci.yml` — lint → type-check → test → build → deploy to GitHub Pages on push to `main`.

---

## TypeScript Configuration

Two tsconfigs are required because the Web Worker runtime (`DedicatedWorkerGlobalScope`) conflicts with the DOM runtime (`window`, `document`):

| Config | Scope | `lib` |
|--------|-------|-------|
| `tsconfig.json` | App + components + stores + hooks | `dom`, `dom.iterable`, `esnext` |
| `tsconfig.worker.json` | `*.worker.ts` files | `webworker`, `esnext` |
| `tsconfig.test.json` | Jest test files | CommonJS module, jest types |

The worker protocol types (`worker-protocol.ts`, `analysis-protocol.ts`) are deliberately free of `webworker`-lib types so both compilations can import them.
