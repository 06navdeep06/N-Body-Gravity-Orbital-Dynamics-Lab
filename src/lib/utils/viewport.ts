/** Layout breakpoints that behaviour, not just styling, depends on. */

/** Below this the panels are sheets over the scene instead of beside it. */
export const COMPACT_QUERY = "(max-width: 1023px)";

export function isCompact(): boolean {
  return typeof window !== "undefined" && window.matchMedia(COMPACT_QUERY).matches;
}
