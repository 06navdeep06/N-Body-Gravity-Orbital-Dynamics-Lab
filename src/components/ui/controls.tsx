"use client";

/** The handful of controls every panel is built from. */

import { X, type LucideIcon } from "lucide-react";
import { useId, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from "react";

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: LucideIcon;
  /** Accessible name; doubles as the tooltip. */
  label: string;
  shortcut?: string;
  active?: boolean;
  /** Show the label beside the icon from this breakpoint up. */
  showLabel?: boolean;
}

/** 44px on touch layouts, 36px where a mouse is likely. */
export function IconButton({
  icon: Icon,
  label,
  shortcut,
  active,
  showLabel = false,
  className = "",
  ...rest
}: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={shortcut ? `${label} (${shortcut})` : label}
      className={`flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-lg px-2.5 text-[13px] font-medium transition-colors lg:h-9 lg:min-w-9 ${
        active
          ? "bg-sky-500/15 text-sky-300 hover:bg-sky-500/25"
          : "text-zinc-200 hover:bg-hover hover:text-white disabled:text-zinc-600 disabled:hover:bg-transparent"
      } ${className}`}
      {...rest}
    >
      <Icon size={17} strokeWidth={1.8} />
      {showLabel && <span className="max-md:hidden">{label}</span>}
    </button>
  );
}

/** A labelled on/off row; the whole row is the target. */
export function SwitchRow({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
}) {
  const hintId = useId();
  return (
    <div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={hint ? hintId : undefined}
        disabled={disabled}
        onClick={onChange}
        className="-mx-2 flex min-h-10 w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-md px-2 text-left text-[13px] text-zinc-200 transition-colors hover:bg-hover disabled:cursor-not-allowed disabled:text-zinc-600 lg:min-h-8"
      >
        <span>{label}</span>
        <span
          aria-hidden="true"
          className={`relative h-[18px] w-8 shrink-0 rounded-full transition-colors duration-150 ${
            checked ? "bg-sky-500" : "bg-zinc-700"
          }`}
        >
          <span
            className={`absolute left-0.5 top-0.5 size-3.5 rounded-full transition-transform duration-150 ${
              checked ? "translate-x-3.5 bg-white" : "bg-zinc-300"
            }`}
          />
        </span>
      </button>
      {hint && (
        <p id={hintId} className="pb-1.5 pr-10 text-xs leading-snug text-zinc-500">
          {hint}
        </p>
      )}
    </div>
  );
}

/** A range with its value beside the label; `log` spaces it by ratio. */
export function Slider({
  label,
  value,
  min,
  max,
  step,
  log = false,
  display,
  hint,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  /** In value units; ignored for `log`, which has 200 even stops. */
  step?: number;
  log?: boolean;
  display: string;
  hint?: string;
  onChange: (value: number) => void;
}) {
  const clamped = Math.min(max, Math.max(min, value));
  const position = log
    ? Math.log(clamped / min) / Math.log(max / min)
    : (clamped - min) / (max - min || 1);
  return (
    <label className="block py-1.5" title={hint}>
      <span className="flex items-baseline justify-between gap-3 text-[13px]">
        <span className="text-zinc-200">{label}</span>
        <span className="text-zinc-400">{display}</span>
      </span>
      <input
        type="range"
        aria-valuetext={display}
        min={log ? 0 : min}
        max={log ? 1 : max}
        step={log ? 0.005 : (step ?? "any")}
        value={log ? position : clamped}
        onChange={(event) => {
          const raw = Number(event.target.value);
          onChange(log ? min * (max / min) ** raw : raw);
        }}
        style={{ "--fill": `${position * 100}%` } as CSSProperties}
        className="w-full"
      />
    </label>
  );
}

export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { id: T; label: string; title?: string; disabled?: boolean }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-lg bg-zinc-900 p-0.5">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={option.id === value}
          title={option.title}
          disabled={option.disabled}
          onClick={() => onChange(option.id)}
          className={`min-h-10 flex-1 rounded-md px-2 text-[13px] transition-colors lg:min-h-7 ${
            option.id === value
              ? "bg-zinc-700 text-white"
              : "text-zinc-400 hover:text-zinc-100 disabled:cursor-not-allowed disabled:text-zinc-500"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-line px-4 py-3 first:border-t-0">
      <h3 className="mb-1.5 text-[13px] font-semibold text-zinc-100">{title}</h3>
      {children}
    </section>
  );
}

/** Card for a live plot; the dock stacks these. */
export function PlotCard({
  title,
  onClose,
  actions,
  children,
}: {
  title: string;
  onClose: () => void;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="panel pointer-events-auto w-full shrink-0 overflow-hidden motion-safe:animate-[slide-from-left_200ms_ease-out]"
    >
      <header className="flex items-center gap-1 py-1 pl-3 pr-1">
        <h2 className="mr-auto text-[13px] font-semibold text-zinc-100">{title}</h2>
        {actions}
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${title}`}
          className="flex size-9 items-center justify-center rounded-md text-zinc-400 hover:bg-hover hover:text-white lg:size-7"
        >
          <X size={15} />
        </button>
      </header>
      {children}
    </section>
  );
}
