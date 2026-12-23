"use client";

/** The body list, or everything about the selected body. */

import { ChevronLeft, LocateFixed, Trash2 } from "lucide-react";
import { useState } from "react";
import { computeOrbitalElements, dominantBody, inferPrimaryBody, zUp } from "@/lib/physics/orbital-elements";
import type { CelestialBody, Vector3D } from "@/lib/physics/types";
import { useLocale } from "@/lib/i18n/use-locale";
import { useSimulationStore } from "@/lib/stores/simulation-store";
import { formatQuantity, formatSimTime } from "@/lib/utils/format";
import { useSampled } from "@/lib/utils/use-sampled";
import { ChaosIndicator } from "../ChaosIndicator";
import { Section, SwitchRow } from "../controls";
import { PhysicsTooltip, type PhysicsTerm } from "../PhysicsTooltips";

const MAX_LISTED = 120;
const DEGREES = 180 / Math.PI;

/**
 * Number entry that applies on Enter or blur. Applying on every keystroke
 * would run the simulation with a mass of "0" on the way to typing "0.5".
 */
function NumberField({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: number;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const next = Number(draft);
    if (draft.trim() !== "" && Number.isFinite(next) && next !== value) onCommit(next);
    setDraft(null);
  };
  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={label}
      value={draft ?? String(Number(value.toPrecision(6)))}
      onFocus={(event) => {
        setDraft(String(Number(value.toPrecision(6))));
        event.target.select();
      }}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          event.stopPropagation();
          setDraft(null);
        }
      }}
      className="h-10 w-full min-w-0 rounded-md bg-zinc-900 px-2 text-right text-[13px] text-zinc-100 lg:h-7"
    />
  );
}

function VectorField({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: Vector3D;
  onCommit: (value: Vector3D) => void;
}) {
  return (
    <fieldset className="py-1">
      <legend className="mb-1 text-xs text-zinc-400">{label} (x, y, z)</legend>
      <div className="grid grid-cols-3 gap-1">
        {(["x", "y", "z"] as const).map((axis) => (
          <NumberField
            key={axis}
            label={`${label} ${axis}`}
            value={value[axis]}
            onCommit={(next) => onCommit({ ...value, [axis]: next })}
          />
        ))}
      </div>
    </fieldset>
  );
}

function Row({ label, term, children }: { label: string; term?: PhysicsTerm; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-[3px] text-[13px]">
      <dt className="text-zinc-400">{term ? <PhysicsTooltip term={term}>{label}</PhysicsTooltip> : label}</dt>
      <dd className="text-zinc-100">{children}</dd>
    </div>
  );
}

function BodyList() {
  const { t } = useLocale();
  const [query, setQuery] = useState("");
  const selectBody = useSimulationStore((s) => s.selectBody);
  const { listed, total } = useSampled((s) => {
    const wanted = query.trim().toLowerCase();
    const matching = s.system.bodies
      .filter((b) => !wanted || b.name.toLowerCase().includes(wanted))
      .sort((a, b) => b.mass - a.mass);
    return {
      total: matching.length,
      listed: matching.slice(0, MAX_LISTED).map(({ id, name, color, isBlackHole }) => ({
        id,
        name,
        color: isBlackHole ? "#000" : color,
      })),
    };
  }, 2);

  return (
    <div className="px-2 py-2">
      {(total > 12 || query) && (
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("ui.find")}
          aria-label={t("ui.find")}
          className="mx-2 mb-2 h-10 w-[calc(100%-1rem)] rounded-md bg-zinc-900 px-2.5 text-[13px] text-zinc-100 placeholder:text-zinc-500 lg:h-8"
        />
      )}
      <ul>
        {listed.map((body) => (
          <li key={body.id}>
            <button
              type="button"
              onClick={() => selectBody(body.id)}
              className="flex min-h-11 w-full items-center gap-2.5 rounded-md px-2 text-left text-[13px] text-zinc-200 hover:bg-hover hover:text-white lg:min-h-8"
            >
              <span
                aria-hidden="true"
                className="size-2.5 shrink-0 rounded-full ring-1 ring-white/25"
                style={{ background: body.color }}
              />
              <span className="truncate">{body.name}</span>
            </button>
          </li>
        ))}
      </ul>
      {total > MAX_LISTED && (
        <p className="px-2 pt-2 text-xs text-zinc-500">
          {MAX_LISTED} / {total}
        </p>
      )}
    </div>
  );
}

function BodyDetails({ body }: { body: CelestialBody }) {
  const { t } = useLocale();
  const { selectBody, updateBody, removeBody, setCameraMode } = useSimulationStore.getState();
  const following = useSimulationStore((s) => s.cameraMode === "follow");
  const { bodies, G } = useSampled((s) => s.system, 6);
  const timeUnit = useSimulationStore((s) => s.timeUnit);

  // Inferred from the full list: were the selected body left out, picking the
  // system's own primary would show it "orbiting" the next-heaviest thing.
  const systemPrimary = inferPrimaryBody(bodies);
  const primary = systemPrimary && dominantBody(body, bodies, systemPrimary);
  const orbits = primary !== null && primary.id !== body.id;
  const elements = orbits ? computeOrbitalElements(zUp(body), zUp(primary), G) : null;
  const relative = orbits
    ? {
        speed: Math.hypot(
          body.velocity.x - primary.velocity.x,
          body.velocity.y - primary.velocity.y,
          body.velocity.z - primary.velocity.z
        ),
        distance: Math.hypot(
          body.position.x - primary.position.x,
          body.position.y - primary.position.y,
          body.position.z - primary.position.z
        ),
      }
    : null;
  const patch = (change: Partial<CelestialBody>) => updateBody(body.id, change);

  return (
    <>
      <div className="px-4 pb-3 pt-1">
        <button
          type="button"
          onClick={() => selectBody(null)}
          className="-ml-1.5 flex min-h-10 items-center gap-1 rounded-md px-1 text-[13px] text-zinc-400 hover:text-white lg:min-h-7"
        >
          <ChevronLeft size={15} />
          {t("ui.back")}
        </button>
        <div className="mt-1 flex items-center gap-2.5">
          <input
            type="color"
            aria-label={`${body.name}: color`}
            value={/^#[\da-f]{6}$/i.test(body.color) ? body.color : "#ffffff"}
            disabled={body.isBlackHole}
            onChange={(event) => patch({ color: event.target.value })}
            className="size-6 shrink-0 cursor-pointer appearance-none overflow-hidden rounded-full border border-white/25 bg-transparent p-0 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:border-0"
          />
          <h3 className="min-w-0 flex-1 truncate text-base font-semibold text-white">{body.name}</h3>
          <button
            type="button"
            aria-pressed={following}
            onClick={() => setCameraMode(following ? "free" : "follow")}
            title={`${following ? t("ui.unfollow") : t("ui.follow")} (F)`}
            className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium lg:min-h-8 ${
              following ? "bg-sky-500/15 text-sky-300" : "bg-zinc-800 text-zinc-100 hover:bg-zinc-700"
            }`}
          >
            <LocateFixed size={15} />
            {t("ui.follow")}
          </button>
        </div>
      </div>

      {orbits && (
        <Section title={`${t("inspector.orbitalElements")}: ${primary.name}`}>
          <dl>
            {relative && (
              <>
                <Row label={t("ui.distance")}>{formatQuantity(relative.distance)}</Row>
                <Row label={t("ui.speedValue")} term="velocity">
                  {formatQuantity(relative.speed)}
                </Row>
              </>
            )}
            {elements && (
              <>
                <Row label="Shape">{elements.orbitType}</Row>
                <Row label="Eccentricity" term="eccentricity">
                  {elements.eccentricity.toFixed(4)}
                </Row>
                <Row label="Semi-major axis" term="semiMajorAxis">
                  {formatQuantity(elements.semiMajorAxis)}
                </Row>
                <Row label="Period">
                  {!Number.isFinite(elements.period)
                    ? "unbound"
                    : timeUnit
                      ? formatSimTime(elements.period, timeUnit)
                      : formatQuantity(elements.period)}
                </Row>
                <Row label="Closest">{formatQuantity(elements.periapsisDistance)}</Row>
                <Row label="Farthest">{formatQuantity(elements.apoapsisDistance)}</Row>
                <Row label="Inclination">{(elements.inclination * DEGREES).toFixed(2)}°</Row>
                <Row label="Ascending node">{(elements.raan * DEGREES).toFixed(1)}°</Row>
                <Row label="Arg. of periapsis">{(elements.argPeriapsis * DEGREES).toFixed(1)}°</Row>
                <Row label="True anomaly">{(elements.trueAnomaly * DEGREES).toFixed(1)}°</Row>
              </>
            )}
          </dl>
        </Section>
      )}

      <Section title={t("inspector.properties")}>
        <div className="grid grid-cols-2 gap-2 py-1">
          <div>
            <span className="mb-1 block text-xs text-zinc-400">{t("inspector.mass")}</span>
            <NumberField
              label={t("inspector.mass")}
              value={body.mass}
              onCommit={(mass) => mass > 0 && patch({ mass })}
            />
          </div>
          <div>
            <span className="mb-1 block text-xs text-zinc-400">{t("inspector.radius")}</span>
            <NumberField
              label={t("inspector.radius")}
              value={body.radius}
              onCommit={(radius) => radius > 0 && patch({ radius })}
            />
          </div>
        </div>
        <VectorField label="Position" value={body.position} onCommit={(position) => patch({ position })} />
        <VectorField label="Velocity" value={body.velocity} onCommit={(velocity) => patch({ velocity })} />
        <SwitchRow
          label={t("ui.pinned")}
          checked={body.isFixed === true}
          onChange={() => patch({ isFixed: !body.isFixed })}
        />
        <SwitchRow
          label={t("ui.blackHole")}
          checked={body.isBlackHole === true}
          onChange={() => patch({ isBlackHole: !body.isBlackHole })}
        />
      </Section>

      <ChaosIndicator bodyId={body.id} />

      <div className="border-t border-line p-4">
        <button
          type="button"
          onClick={() => removeBody(body.id)}
          title="Delete"
          className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg text-[13px] font-medium text-red-300 hover:bg-red-950/60 hover:text-red-200"
        >
          <Trash2 size={15} />
          {t("inspector.removeBody")}
        </button>
      </div>
    </>
  );
}

export function BodyTab() {
  const body = useSampled((s) => s.system.bodies.find((b) => b.id === s.selectedBodyId) ?? null, 6);
  // Keyed so a half-typed value can't be applied to the next body selected.
  return body ? <BodyDetails key={body.id} body={body} /> : <BodyList />;
}
