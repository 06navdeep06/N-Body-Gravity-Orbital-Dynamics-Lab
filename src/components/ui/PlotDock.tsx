"use client";

/** Live plots, stacked in one column so that no two fight over a corner. */

import { FormulaOverlay } from "./FormulaOverlay";
import { GWStrainPlot } from "./GWStrainPlot";
import { MLDashboard } from "./MLDashboard";
import { PhaseSpaceDiagram } from "./PhaseSpaceDiagram";
import { ResonancePanel } from "./ResonancePanel";

export function PlotDock() {
  return (
    <div className="pointer-events-none absolute bottom-[5.5rem] left-3 z-10 flex max-h-[calc(100dvh-17rem)] w-[320px] max-w-[calc(100vw-1.5rem)] flex-col gap-2 overflow-y-auto max-sm:bottom-32">
      <GWStrainPlot />
      <PhaseSpaceDiagram />
      <ResonancePanel />
      <MLDashboard />
      <FormulaOverlay />
    </div>
  );
}
