"use client";

/** What is drawn, and from where. */

import { cancelChaosMap, requestChaosMap } from "@/hooks/useAnalysisWorker";
import { CAMERA_MODES } from "@/lib/camera/camera-modes";
import { LOCALES, LOCALE_NAMES, type Locale, type TranslationKey } from "@/lib/i18n/translations";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  QUALITY_PRESETS,
  QUALITY_PRESET_LABELS,
  useQualityPreset,
  useQualityStore,
} from "@/lib/render/quality-preset";
import { useA11yStore } from "@/lib/stores/a11y-store";
import { useAnalysisStore } from "@/lib/stores/analysis-store";
import { useSimulationStore } from "@/lib/stores/simulation-store";
import { Section, Segmented, Slider, SwitchRow } from "../controls";

const QUALITY_HINTS = {
  low: "Plain spheres and points. For slow machines.",
  medium: "Textured planets, clouds and ray-traced black holes.",
  cinematic: "Adds atmospheres, shadows and finer ray tracing.",
} as const;

type OverlayFlag = {
  [K in keyof ReturnType<typeof useSimulationStore.getState>]: K extends `show${string}` ? K : never;
}[keyof ReturnType<typeof useSimulationStore.getState>];

interface Overlay {
  flag: OverlayFlag;
  label: TranslationKey;
  hint?: string;
}

const SCENE: Overlay[] = [
  { flag: "showLabels", label: "ui.labels" },
  { flag: "showTrails", label: "viz.trails" },
  { flag: "showOrbitEllipses", label: "viz.predictedOrbits", hint: "The path each body would take if only its primary pulled on it." },
  { flag: "showVelocityArrows", label: "viz.velocityArrows" },
  { flag: "showLensing", label: "viz.lensing", hint: "Off shows black hole disks without gravity bending their light." },
];

const FIELDS: Overlay[] = [
  { flag: "showSpacetimeGrid", label: "viz.spacetimeGrid", hint: "The gravitational potential as a stretched sheet." },
  { flag: "showLagrangePoints", label: "viz.lagrangePoints", hint: "Where the pull of two bodies and the orbit balance." },
  { flag: "showHillSpheres", label: "viz.hillSpheres", hint: "How far each body can hold on to a moon." },
  { flag: "showRocheLimits", label: "viz.rocheLimits", hint: "Closer than this, tides pull a loose body apart." },
];

const PLOTS: Overlay[] = [
  { flag: "showGwStrain", label: "viz.gwStrain", hint: "The strain two close, heavy bodies would send out." },
  { flag: "showPhaseSpace", label: "viz.phaseSpace", hint: "Regular orbits draw closed curves; chaotic ones fill areas." },
  { flag: "showResonances", label: "viz.resonances", hint: "Orbits whose periods are locked in simple ratios." },
  { flag: "showFormulaOverlay", label: "viz.formulaOverlay" },
];

function OverlaySwitch({ flag, label, hint }: Overlay) {
  const { t } = useLocale();
  const checked = useSimulationStore((s) => s[flag]);
  return (
    <SwitchRow
      label={t(label)}
      hint={hint}
      checked={checked}
      onChange={() => useSimulationStore.setState((s) => ({ [flag]: !s[flag] }))}
    />
  );
}

function ChaosMapControls() {
  const chaosMap = useAnalysisStore((s) => s.chaosMap);
  const { t } = useLocale();
  return (
    <div className="flex items-center gap-2 pb-2">
      <button
        type="button"
        onClick={() => (chaosMap?.running ? cancelChaosMap() : requestChaosMap())}
        className="min-h-10 rounded-lg bg-zinc-800 px-3 text-[13px] text-zinc-100 hover:bg-zinc-700 lg:min-h-8"
      >
        {chaosMap?.running ? t("chaos.stop") : chaosMap ? t("chaos.recompute") : t("chaos.compute")}
      </button>
      {chaosMap && (
        <span role="status" className="text-xs text-zinc-400">
          {Math.round((chaosMap.rowsDone / chaosMap.gridSize) * 100)}%
        </span>
      )}
    </div>
  );
}

export function ViewTab() {
  const { locale, setLocale, t } = useLocale();
  const cameraMode = useSimulationStore((s) => s.cameraMode);
  const setCameraMode = useSimulationStore((s) => s.setCameraMode);
  const hasSelection = useSimulationStore((s) => s.selectedBodyId !== null);
  const visualRadiusScale = useSimulationStore((s) => s.visualRadiusScale);
  const setVisualRadiusScale = useSimulationStore((s) => s.setVisualRadiusScale);
  const showChaosMap = useSimulationStore((s) => s.showChaosMap);
  const showMlPredictions = useSimulationStore((s) => s.showMlPredictions);

  const requested = useQualityStore((s) => s.requested);
  const setPreset = useQualityStore((s) => s.setPreset);
  const features = useQualityPreset();

  const colorBlindMode = useA11yStore((s) => s.colorBlindMode);
  const toggleColorBlindMode = useA11yStore((s) => s.toggleColorBlindMode);

  return (
    <>
      <Section title={t("section.camera")}>
        <div role="radiogroup" aria-label={t("section.camera")} className="grid grid-cols-3 gap-1">
          {CAMERA_MODES.map((mode) => {
            const Icon = mode.icon;
            const active = mode.id === cameraMode;
            const disabled = mode.needsSelection && !hasSelection;
            return (
              <button
                key={mode.id}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={disabled}
                onClick={() => setCameraMode(mode.id)}
                title={disabled ? `${mode.description} Select a body first.` : mode.description}
                className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg text-xs transition-colors ${
                  active
                    ? "bg-sky-500/15 text-sky-300"
                    : "text-zinc-300 hover:bg-hover hover:text-white disabled:cursor-not-allowed disabled:text-zinc-600 disabled:hover:bg-transparent"
                }`}
              >
                <Icon size={17} strokeWidth={1.8} />
                {t(mode.label)}
              </button>
            );
          })}
        </div>
      </Section>

      <Section title={t("ui.quality")}>
        <Segmented
          label={t("ui.quality")}
          value={requested}
          onChange={setPreset}
          options={QUALITY_PRESETS.map((id) => ({ id, label: QUALITY_PRESET_LABELS[id] }))}
        />
        <p className="mt-1.5 text-xs leading-snug text-zinc-500">
          {features.throttled
            ? `Drawing at ${QUALITY_PRESET_LABELS[features.preset]} for now, to keep the motion smooth.`
            : QUALITY_HINTS[requested]}
        </p>
      </Section>

      <Section title={t("ui.group.scene")}>
        {SCENE.map((overlay) => (
          <OverlaySwitch key={overlay.flag} {...overlay} />
        ))}
        <Slider
          label={t("viz.radiusScale")}
          value={visualRadiusScale}
          min={1}
          max={3000}
          log
          display={visualRadiusScale < 1.05 ? "true scale" : `${formatScale(visualRadiusScale)}×`}
          hint="Enlarges bodies on screen only. Gravity and collisions use the real radius."
          onChange={setVisualRadiusScale}
        />
      </Section>

      <Section title={t("ui.group.fields")}>
        {FIELDS.map((overlay) => (
          <OverlaySwitch key={overlay.flag} {...overlay} />
        ))}
        <OverlaySwitch
          flag="showChaosMap"
          label="chaos.showMap"
          hint="Which launch distances and speeds lead to unpredictable orbits."
        />
        {showChaosMap && <ChaosMapControls />}
      </Section>

      <Section title={t("ui.group.plots")}>
        {PLOTS.map((overlay) => (
          <OverlaySwitch key={overlay.flag} {...overlay} />
        ))}
        <SwitchRow
          label="Neural prediction"
          hint="Trains a small network on this scene and draws its guess. Downloads about 1 MB."
          checked={showMlPredictions}
          onChange={() => {
            if (!showMlPredictions) {
              void import("@/lib/ml/orbit-predictor").then((m) => m.orbitPredictor.init());
            }
            useSimulationStore.getState().toggleShowMlPredictions();
          }}
        />
      </Section>

      <Section title={t("section.accessibility")}>
        <label className="flex min-h-10 items-center justify-between gap-3 text-[13px] text-zinc-200 lg:min-h-8">
          {t("a11y.language")}
          <select
            value={locale}
            onChange={(event) => setLocale(event.target.value as Locale)}
            className="h-10 rounded-md bg-zinc-900 px-2 text-[13px] text-zinc-100 lg:h-7"
          >
            {LOCALES.map((code) => (
              <option key={code} value={code}>
                {LOCALE_NAMES[code]}
              </option>
            ))}
          </select>
        </label>
        <SwitchRow label={t("a11y.colorBlindMode")} checked={colorBlindMode} onChange={toggleColorBlindMode} />
      </Section>
    </>
  );
}

function formatScale(scale: number): string {
  return scale < 10 ? scale.toFixed(1) : Math.round(scale).toLocaleString("en");
}
