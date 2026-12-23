/** Number formatting shared by the readouts. */

export interface TimeUnit {
  label: string;
  earthDaysPerUnit: number;
}

/** Four significant figures, switching to powers of ten when digits stop helping. */
export function formatQuantity(value: number, digits = 4): string {
  if (!Number.isFinite(value)) return "∞";
  if (value === 0) return "0";
  const size = Math.abs(value);
  if (size >= 1e6 || size < 1e-3) {
    const [mantissa, exponent] = value.toExponential(Math.max(1, digits - 2)).split("e");
    return `${mantissa}×10${superscript(Number(exponent))}`;
  }
  // Through Number: toPrecision alone would write 12345 as "1.235e+4".
  return String(Number(value.toPrecision(digits)));
}

function superscript(n: number): string {
  return String(n).replace(/[-\d]/g, (c) => (c === "-" ? "⁻" : "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(c)]!));
}

/** Elapsed simulation time in the unit a person would use for it. */
export function formatSimTime(simTime: number, unit: TimeUnit | null): string {
  if (!unit) return `t = ${simTime.toFixed(2)}`;
  const days = simTime * unit.earthDaysPerUnit;
  const size = Math.abs(days);
  if (size >= 730) return `${(days / 365.25).toFixed(1)} yr`;
  if (size >= 3) return `${days.toFixed(1)} d`;
  return `${(days * 24).toFixed(1)} h`;
}
