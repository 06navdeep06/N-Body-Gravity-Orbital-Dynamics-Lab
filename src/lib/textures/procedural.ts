/**
 * Small maps generated on the CPU: ring profiles and the asteroid rock normal.
 *
 * The app ships with no bundled imagery and is deployed as a static export, so
 * every map needs a generated twin. Planet surfaces are painted on the GPU
 * instead (`surface-baker.ts`); these two are cheap enough not to need it.
 */

import * as THREE from "three";

// ---------------------------------------------------------------------------
// Noise
// ---------------------------------------------------------------------------

/** Deterministic 3D integer hash in [0, 1). */
function hash3(x: number, y: number, z: number, seed: number): number {
  let h = seed + x * 374761393 + y * 668265263 + z * 2147483647;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

const fade = (t: number): number => t * t * (3 - 2 * t);

/** Trilinearly interpolated value noise. */
function valueNoise3(x: number, y: number, z: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const xf = fade(x - xi);
  const yf = fade(y - yi);
  const zf = fade(z - zi);

  const c000 = hash3(xi, yi, zi, seed);
  const c100 = hash3(xi + 1, yi, zi, seed);
  const c010 = hash3(xi, yi + 1, zi, seed);
  const c110 = hash3(xi + 1, yi + 1, zi, seed);
  const c001 = hash3(xi, yi, zi + 1, seed);
  const c101 = hash3(xi + 1, yi, zi + 1, seed);
  const c011 = hash3(xi, yi + 1, zi + 1, seed);
  const c111 = hash3(xi + 1, yi + 1, zi + 1, seed);

  const x00 = c000 + (c100 - c000) * xf;
  const x10 = c010 + (c110 - c010) * xf;
  const x01 = c001 + (c101 - c001) * xf;
  const x11 = c011 + (c111 - c011) * xf;
  const y0 = x00 + (x10 - x00) * yf;
  const y1 = x01 + (x11 - x01) * yf;
  return y0 + (y1 - y0) * zf;
}

/** Fractal Brownian motion over `octaves` of value noise, normalised to [0,1]. */
function fbm3(x: number, y: number, z: number, seed: number, octaves: number): number {
  let value = 0;
  let amplitude = 0.5;
  let total = 0;
  let fx = x;
  let fy = y;
  let fz = z;
  for (let i = 0; i < octaves; i++) {
    value += amplitude * valueNoise3(fx, fy, fz, seed + i * 1013);
    total += amplitude;
    fx *= 2.02;
    fy *= 2.02;
    fz *= 2.02;
    amplitude *= 0.5;
  }
  return total > 0 ? value / total : 0;
}

/** Ridged variant — produces mountain chains and cloud filaments. */
function ridged3(x: number, y: number, z: number, seed: number, octaves: number): number {
  let value = 0;
  let amplitude = 0.5;
  let total = 0;
  let fx = x;
  let fy = y;
  let fz = z;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(valueNoise3(fx, fy, fz, seed + i * 7919) * 2 - 1);
    value += amplitude * n * n;
    total += amplitude;
    fx *= 2.07;
    fy *= 2.07;
    fz *= 2.07;
    amplitude *= 0.5;
  }
  return total > 0 ? value / total : 0;
}

// ---------------------------------------------------------------------------
// Canvas helpers
// ---------------------------------------------------------------------------

const canDraw = (): boolean => typeof document !== "undefined";

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function finishTexture(canvas: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** Stable numeric seed from a body id, so a body's surface never changes. */
export function seedFromId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 100000;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function toRgb(color: THREE.Color): Rgb {
  return { r: color.r, g: color.g, b: color.b };
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return { r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t };
}

// ---------------------------------------------------------------------------
// Ring map
// ---------------------------------------------------------------------------

/**
 * Optical depth of Saturn's main rings by distance, in planet radii (Cassini
 * occultation profile, simplified): faint C ring, opaque B ring, the Cassini
 * Division, then the A ring with the Encke Gap near its outer edge.
 */
const SATURN_DENSITY: readonly (readonly [number, number])[] = [
  [1.24, 0.06], [1.4, 0.14], [1.52, 0.2], [1.53, 0.72], [1.65, 0.86], [1.8, 1],
  [1.948, 0.96], [1.955, 0.1], [2.02, 0.16], [2.03, 0.72], [2.12, 0.6],
  [2.208, 0.58], [2.212, 0.02], [2.217, 0.02], [2.221, 0.56], [2.268, 0.5], [2.272, 0], [2.29, 0],
];

function saturnDensity(t: number): number {
  const first = SATURN_DENSITY[0]![0];
  const last = SATURN_DENSITY[SATURN_DENSITY.length - 1]![0];
  const r = first + t * (last - first);
  const after = SATURN_DENSITY.findIndex(([edge]) => edge >= r);
  if (after <= 0) return SATURN_DENSITY[0]![1];
  const [r0, d0] = SATURN_DENSITY[after - 1]!;
  const [r1, d1] = SATURN_DENSITY[after]!;
  return d0 + ((d1 - d0) * (r - r0)) / (r1 - r0);
}

/**
 * Ring texture as a 1-D radial profile stretched to a thin strip: `u` runs
 * from the inner to the outer edge. Consumers must supply radial UVs (see
 * `makeRadialRingGeometry` in PhotorealisticBody) — three's own RingGeometry
 * UVs are box-projected and would smear this across the annulus.
 */
export function proceduralRingMap(
  baseColor: THREE.ColorRepresentation,
  seed: number,
  isSaturn = false
): THREE.CanvasTexture | null {
  if (!canDraw()) return null;
  const width = 1024;
  const canvas = createCanvas(width, 4);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const base = toRgb(new THREE.Color(baseColor));
  const bright = mixRgb(base, { r: 1, g: 0.97, b: 0.9 }, 0.6);
  const dim = mixRgb(base, { r: 0.15, g: 0.13, b: 0.11 }, 0.7);
  const image = ctx.createImageData(width, 4);
  const data = image.data;

  for (let px = 0; px < width; px++) {
    const t = (px + 0.5) / width;

    const ringlets = 0.62 + 0.76 * (fbm3(t * 90, 0.5, 0.5, seed, 4) - 0.25);
    let density: number;
    if (isSaturn) {
      density = saturnDensity(t) * ringlets;
    } else {
      density = 0.75 * ringlets * (1 - clamp01(1 - Math.abs(t - 0.42) / 0.035));
      // Soft inner and outer falloff so the annulus has no hard cut.
      density *= clamp01(t / 0.06) * clamp01((1 - t) / 0.08);
    }

    const color = mixRgb(dim, bright, clamp01(density));
    for (let py = 0; py < 4; py++) {
      const offset = (py * width + px) * 4;
      data[offset] = Math.round(clamp01(color.r) * 255);
      data[offset + 1] = Math.round(clamp01(color.g) * 255);
      data[offset + 2] = Math.round(clamp01(color.b) * 255);
      data[offset + 3] = Math.round(clamp01(density) * 255);
    }
  }

  ctx.putImageData(image, 0, 0);
  const texture = finishTexture(canvas, true);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

// ---------------------------------------------------------------------------
// Debris normal map
// ---------------------------------------------------------------------------

/**
 * Tileable pitted-rock normal map for instanced asteroid debris.
 *
 * Cached and never disposed: every rock in every belt shares one map, and
 * regenerating it costs a million noise evaluations on the main thread —
 * which is a visible hitch if it happens on a preset switch.
 */
const rockNormalCache = new Map<number, THREE.CanvasTexture | null>();

export function proceduralRockNormal(seed = 4242): THREE.CanvasTexture | null {
  const cached = rockNormalCache.get(seed);
  if (cached !== undefined) return cached;
  const texture = buildRockNormal(seed);
  rockNormalCache.set(seed, texture);
  return texture;
}

function buildRockNormal(seed: number): THREE.CanvasTexture | null {
  if (!canDraw()) return null;
  const size = 128;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const image = ctx.createImageData(size, size);
  const data = image.data;

  // 2D slice of the 3D noise field, wrapped by sampling on a torus so the
  // map tiles seamlessly across every instance's UVs.
  const heightAt = (u: number, v: number): number => {
    const a = u * Math.PI * 2;
    const b = v * Math.PI * 2;
    const x = Math.cos(a) * 1.6;
    const y = Math.sin(a) * 1.6;
    const z = Math.cos(b) * 1.6 + Math.sin(b) * 1.6;
    return ridged3(x * 3, y * 3, z * 3, seed, 4);
  };

  const step = 1 / size;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const u = px * step;
      const v = py * step;
      const nx = (heightAt(u - step, v) - heightAt(u + step, v)) * 5;
      const ny = (heightAt(u, v - step) - heightAt(u, v + step)) * 5;
      const len = Math.hypot(nx, ny, 1);
      const offset = (py * size + px) * 4;
      data[offset] = Math.round((nx / len * 0.5 + 0.5) * 255);
      data[offset + 1] = Math.round((ny / len * 0.5 + 0.5) * 255);
      data[offset + 2] = Math.round((1 / len * 0.5 + 0.5) * 255);
      data[offset + 3] = 255;
    }
  }

  ctx.putImageData(image, 0, 0);
  const texture = finishTexture(canvas, false);
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}
