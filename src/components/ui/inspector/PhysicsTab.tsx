"use client";

/** The constants, the integrator and where it runs. */

import { useLocale } from "@/lib/i18n/use-locale";
import { OCTREE_CROSSOVER } from "@/lib/physics/flat-system";
import { GPU_AUTO_THRESHOLD, useSimulationStore } from "@/lib/stores/simulation-store";
import { formatQuantity } from "@/lib/utils/format";
import { Section, Segmented, Slider, SwitchRow } from "../controls";

export function PhysicsTab() {
  const { t } = useLocale();
  const nominal = useSimulationStore((s) => s.nominal);
  const timeStep = useSimulationStore((s) => s.system.timeStep);
  const G = useSimulationStore((s) => s.system.G);
  const softening = useSimulationStore((s) => s.system.softening);
  const adaptive = useSimulationStore((s) => s.adaptiveTimestep);
  const useOctree = useSimulationStore((s) => s.useOctree);
  const theta = useSimulationStore((s) => s.theta);
  const enableGR = useSimulationStore((s) => s.enableGR);
  const speedOfLight = useSimulationStore((s) => s.speedOfLight);
  const tidal = useSimulationStore((s) => s.enableTidalDisruption);
  const computeBackend = useSimulationStore((s) => s.computeBackend);
  const activeBackend = useSimulationStore((s) => s.activeBackend);
  const adapter = useSimulationStore((s) => s.gpuAdapterLabel);
  const actions = useSimulationStore.getState();

  const changed = timeStep !== nominal.timeStep || G !== nominal.G || softening !== nominal.softening;
  const softeningScale = Math.max(nominal.softening, 1e-6);

  return (
    <>
      <Section title={t("section.simulation")}>
        <Slider
          label={t("param.gravity")}
          value={G}
          min={nominal.G / 10}
          max={nominal.G * 10}
          log
          display={formatQuantity(G, 3)}
          hint="Strength of gravity in this scene's units."
          onChange={actions.setG}
        />
        <Slider
          label={t("param.timestep")}
          value={timeStep}
          min={nominal.timeStep / 10}
          max={nominal.timeStep * 10}
          log
          display={formatQuantity(timeStep, 2)}
          hint="Time covered by one integration step. Longer steps run faster and drift more."
          onChange={actions.setTimeStep}
        />
        <Slider
          label={t("param.softening")}
          value={softening}
          min={softeningScale / 10}
          max={softeningScale * 10}
          log
          display={formatQuantity(softening, 2)}
          hint="Blurs gravity at very short range so that near misses don't fling bodies away."
          onChange={actions.setSoftening}
        />
        {changed && (
          <button
            type="button"
            onClick={() => {
              actions.setG(nominal.G);
              actions.setTimeStep(nominal.timeStep);
              actions.setSoftening(nominal.softening);
            }}
            className="my-1 min-h-10 text-[13px] text-sky-400 hover:text-sky-300 lg:min-h-7"
          >
            {t("ui.reset.values")}
          </button>
        )}
        <SwitchRow
          label={t("param.adaptiveTimestep")}
          hint="Shortens the step during close encounters and lengthens it again after."
          checked={adaptive}
          onChange={() => actions.setAdaptiveTimestep(!adaptive)}
        />
        <SwitchRow
          label={t("param.tidalDisruption")}
          hint="Bodies break into fragments where tides beat their own gravity."
          checked={tidal}
          onChange={() => actions.setEnableTidalDisruption(!tidal)}
        />
      </Section>

      <Section title={t("section.relativity")}>
        <SwitchRow
          label={t("relativity.enableGR")}
          hint="Adds orbit precession and energy lost to gravitational waves."
          checked={enableGR}
          onChange={actions.toggleEnableGR}
        />
        <Slider
          label={t("relativity.speedOfLight")}
          value={speedOfLight}
          min={10}
          max={100000}
          log
          display={formatQuantity(speedOfLight, 3)}
          hint="Lower values exaggerate relativity and enlarge black hole horizons."
          onChange={actions.setSpeedOfLight}
        />
      </Section>

      <Section title={t("section.computeBackend")}>
        <Segmented
          label={t("section.computeBackend")}
          value={computeBackend}
          onChange={actions.setComputeBackend}
          options={[
            { id: "cpu-worker", label: "CPU", title: "RK4 in a Web Worker" },
            {
              id: "gpu-webgpu",
              label: "WebGPU",
              title: adapter ?? t("error.noWebgpu"),
              disabled: adapter === null,
            },
          ]}
        />
        <p className="mt-1.5 text-xs leading-snug text-zinc-500">
          {adapter === null
            ? `${t("error.noWebgpu")}.`
            : activeBackend === "gpu-webgpu"
              ? `Running on ${adapter}.`
              : `Scenes above ${GPU_AUTO_THRESHOLD} bodies move to the GPU by themselves.`}
        </p>
        <SwitchRow
          label={t("param.octree")}
          hint={`Approximates distant groups. Used above ${OCTREE_CROSSOVER.toLocaleString("en")} bodies; below that, summing every pair is quicker and exact.`}
          checked={useOctree}
          onChange={() => actions.setUseOctree(!useOctree)}
        />
        {useOctree && (
          <Slider
            label={t("param.theta")}
            value={theta}
            min={0.1}
            max={1.5}
            step={0.05}
            display={theta.toFixed(2)}
            hint="How coarse the grouping may be. Higher is faster and less accurate."
            onChange={actions.setTheta}
          />
        )}
      </Section>
    </>
  );
}
