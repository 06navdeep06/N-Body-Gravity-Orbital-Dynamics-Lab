/** Camera framing: what to fit, and how far back that puts the camera. */

import type { CelestialBody, Vector3D } from "@/lib/physics/types";

export interface SceneFrame {
  center: Vector3D;
  radius: number;
}

/**
 * Centre and radius for a scene that doesn't declare its own view. Uses a high
 * percentile of body distances rather than the maximum, so one escaping body
 * doesn't shrink everything else to a dot.
 */
export function frameBodies(bodies: readonly CelestialBody[]): SceneFrame {
  if (bodies.length === 0) return { center: { x: 0, y: 0, z: 0 }, radius: 30 };

  let mass = 0;
  const center = { x: 0, y: 0, z: 0 };
  for (const body of bodies) {
    mass += body.mass;
    center.x += body.position.x * body.mass;
    center.y += body.position.y * body.mass;
    center.z += body.position.z * body.mass;
  }
  center.x /= mass;
  center.y /= mass;
  center.z /= mass;

  const reach = bodies
    .map(
      (b) =>
        Math.hypot(b.position.x - center.x, b.position.y - center.y, b.position.z - center.z) +
        b.radius
    )
    .sort((a, b) => a - b);
  const index = Math.min(reach.length - 1, Math.floor(reach.length * 0.96));
  return { center, radius: Math.max(reach[index]! * 1.1, 1e-3) };
}

export interface FitOptions {
  radius: number;
  /** Camera height above the plane, in radians. */
  elevation: number;
  /** Vertical field of view, in radians. */
  fov: number;
  /** Full canvas size and the part of it not covered by panels, in pixels. */
  width: number;
  height: number;
  freeWidth: number;
  freeHeight: number;
}

/**
 * Distance at which a disk of `radius` in the XZ plane, seen from `elevation`,
 * fits the free part of the canvas. The near edge of a tilted disk is closer
 * to the camera and so looks bigger, which the `cos` terms account for.
 */
export function fitDistance(options: FitOptions): number {
  const { radius, elevation, fov, height, freeWidth, freeHeight } = options;
  const perPixel = Math.tan(fov / 2) / (height / 2);
  const tanH = (perPixel * freeWidth) / 2;
  const tanV = (perPixel * freeHeight) / 2;
  const lean = radius * Math.cos(elevation);
  const horizontal = radius / tanH + lean * 0.35;
  const vertical = (radius * Math.sin(elevation)) / tanV + lean;
  return Math.max(horizontal, vertical) * 1.06;
}
