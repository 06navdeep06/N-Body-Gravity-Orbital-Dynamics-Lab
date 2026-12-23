/** Which bodies are black holes, and how big their horizons are. */

import type { CelestialBody } from "@/lib/physics/types";

/** r_s = 2GM/c², in simulation units. */
export function schwarzschildRadius(mass: number, G: number, c: number): number {
  if (c <= 0) return 0;
  return (2 * G * mass) / (c * c);
}

/**
 * Bodies tagged as black holes, with the horizon radius to draw.
 *
 * The tag decides, not compactness (r_s ≥ radius). In these scenes `c` is a
 * slider whose default is far below any real value, and by that measure the
 * Sun, Saturn and every galaxy core would qualify. The body's own radius is a
 * floor, so a tagged body in a scene with a large `c` is still visible.
 */
export function findBlackHoles(
  bodies: readonly CelestialBody[],
  G: number,
  c: number
): { body: CelestialBody; rs: number }[] {
  const out: { body: CelestialBody; rs: number }[] = [];
  for (const body of bodies) {
    if (!body.isBlackHole) continue;
    out.push({ body, rs: Math.max(schwarzschildRadius(body.mass, G, c), body.radius) });
  }
  return out;
}
