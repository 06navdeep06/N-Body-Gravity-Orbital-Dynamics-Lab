"use client";

import { useEffect } from "react";
import { BlackHole } from "@/components/scene/BlackHole";
import { Bodies } from "@/components/scene/Bodies";
import { BodyLabels } from "@/components/scene/BodyLabels";
import { ChaosHeatmap } from "@/components/scene/ChaosHeatmap";
import { CollisionBursts } from "@/components/scene/CollisionBursts";
import { FirstFrame } from "@/components/scene/FirstFrame";
import { GlowPoints } from "@/components/scene/GlowPoints";
import { GWRipple } from "@/components/scene/GWRipple";
import { HillSphere } from "@/components/scene/HillSphere";
import { InstancedDebris } from "@/components/scene/InstancedDebris";
import { LagrangeMarkers } from "@/components/scene/LagrangeMarkers";
import { LaunchPreview } from "@/components/scene/LaunchPreview";
import { MLTrajectory } from "@/components/scene/MLTrajectory";
import { OrbitEllipse } from "@/components/scene/OrbitEllipse";
import { PhotorealisticBodies } from "@/components/scene/PhotorealisticBodies";
import { RenderStatsProbe } from "@/components/scene/RenderStatsProbe";
import { ResonanceWeb } from "@/components/scene/ResonanceWeb";
import { RocheLimit } from "@/components/scene/RocheLimit";
import { Scene } from "@/components/scene/Scene";
import { SpacetimeGrid } from "@/components/scene/SpacetimeGrid";
import { TidalStream } from "@/components/scene/TidalStream";
import { Trails } from "@/components/scene/Trails";
import { TransferArc } from "@/components/scene/TransferArc";
import { VelocityArrows } from "@/components/scene/VelocityArrows";
import { AnalyticsDashboard } from "@/components/ui/AnalyticsDashboard";
import { BodyLauncher } from "@/components/ui/BodyLauncher";
import { DisruptionToasts } from "@/components/ui/DisruptionToasts";
import { FirstRunHint } from "@/components/ui/FirstRunHint";
import { Inspector } from "@/components/ui/inspector/Inspector";
import { LoadingOverlay } from "@/components/ui/LoadingOverlay";
import { PerformanceOverlay } from "@/components/ui/PerformanceOverlay";
import { PlotDock } from "@/components/ui/PlotDock";
import { ProceduralPanel } from "@/components/ui/ProceduralPanel";
import { ScenarioPanel } from "@/components/ui/ScenarioPanel";
import { ScriptEditor } from "@/components/ui/ScriptEditor";
import { ShortcutsCheatsheet } from "@/components/ui/ShortcutsCheatsheet";
import { TopBar } from "@/components/ui/TopBar";
import { TransferPlanner } from "@/components/ui/TransferPlanner";
import { Transport } from "@/components/ui/Transport";
import { useAnalysisWorker } from "@/hooks/useAnalysisWorker";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { usePhysicsWorker } from "@/hooks/usePhysicsWorker";
import { useViewportInsets } from "@/hooks/useViewportInsets";
import { openFromURL } from "@/lib/presets/open-scenario";
import { setLabelLayer } from "@/lib/render/label-layer";
import { useQualityStore } from "@/lib/render/quality-preset";
import { useSimulationStore } from "@/lib/stores/simulation-store";
import { useUiStore } from "@/lib/stores/ui-store";

export default function Home() {
  usePhysicsWorker();
  useAnalysisWorker();
  useKeyboardShortcuts();
  useViewportInsets();

  const chromeHidden = useUiStore((s) => s.chromeHidden);
  const inspectorOpen = useUiStore((s) => s.inspectorOpen);
  const scenariosOpen = useUiStore((s) => s.scenariosOpen);

  useEffect(() => {
    // After mount, so that server and first client render agree.
    useQualityStore.getState().hydrate();
    if (useSimulationStore.getState().system.bodies.length === 0) openFromURL();
  }, []);

  // Selecting a body anywhere shows what is known about it.
  useEffect(
    () =>
      useSimulationStore.subscribe((state, previous) => {
        if (state.selectedBodyId && state.selectedBodyId !== previous.selectedBodyId) {
          useUiStore.getState().showTab("body");
        }
      }),
    []
  );

  return (
    // dvh, not vh: on phones 100vh reaches under the browser's own toolbar.
    <main className="fixed inset-0 h-[100dvh] overflow-hidden">
      <Scene>
        <Bodies />
        <PhotorealisticBodies />
        <InstancedDebris />
        <GlowPoints />
        <Trails />
        <VelocityArrows />
        <OrbitEllipse />
        <LagrangeMarkers />
        <LaunchPreview />
        <SpacetimeGrid />
        <HillSphere />
        <RocheLimit />
        <TransferArc />
        <CollisionBursts />
        <ResonanceWeb />
        <ChaosHeatmap />
        <BlackHole />
        <GWRipple />
        <TidalStream />
        <MLTrajectory />
        <BodyLabels />
        <RenderStatsProbe />
        <FirstFrame />
      </Scene>
      <div
        ref={setLabelLayer}
        className={`pointer-events-none absolute inset-0 overflow-hidden ${chromeHidden ? "invisible" : ""}`}
      />

      {!chromeHidden && (
        <>
          <TopBar />
          <PlotDock />
          <div
            className={`pointer-events-none absolute inset-x-0 bottom-0 z-20 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] transition-[padding] duration-200 ${
              inspectorOpen ? "max-lg:invisible lg:pr-[336px]" : ""
            } ${scenariosOpen ? "lg:pl-[384px]" : ""}`}
          >
            <FirstRunHint />
            <Transport />
          </div>
          <ScenarioPanel />
          <Inspector />
          <TransferPlanner />
        </>
      )}
      <BodyLauncher />
      <DisruptionToasts />
      <ScriptEditor />
      <ProceduralPanel />
      <AnalyticsDashboard />
      <PerformanceOverlay />
      <ShortcutsCheatsheet />
      <LoadingOverlay />
    </main>
  );
}
