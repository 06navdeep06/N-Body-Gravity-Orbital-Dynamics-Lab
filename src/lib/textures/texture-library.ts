"use client";

/**
 * Resilient PBR texture loading for celestial bodies.
 *
 * ## Asset path convention
 *
 * Real imagery is optional. When present it lives under `public/textures/`
 * and is addressed by body slug:
 *
 *   public/textures/bodies/<slug>/albedo.jpg      base colour  (sRGB)
 *   public/textures/bodies/<slug>/normal.jpg      tangent-space normals
 *   public/textures/bodies/<slug>/roughness.jpg   roughness / ocean mask
 *   public/textures/bodies/<slug>/clouds.png      cloud cover in the alpha channel
 *   public/textures/bodies/<slug>/ring.png        radial ring profile
 *   public/textures/env/starfield.hdr             8K equirectangular skybox
 *
 * `<slug>` is the lowercased body name (`earth`, `jupiter`, `saturn`, ...).
 * All maps must be equirectangular and are expected at 2:1 aspect. Remote
 * CDN URLs work too — set `NEXT_PUBLIC_TEXTURE_BASE` to an absolute origin
 * and make sure it serves `Access-Control-Allow-Origin`, since WebGL uploads
 * from a cross-origin image without CORS headers taint the canvas and break
 * the PNG/WebM export path.
 *
 * A `manifest.json` at the base declares what actually exists:
 *
 *   { "bodies": { "earth": ["albedo", "normal", "clouds"] }, "env": ["starfield"] }
 *
 * Nothing is requested unless the manifest lists it. Without that, a
 * deployment with no imagery — the default one — fires a 404 for every map of
 * every visible body on startup, which buries real errors in the console and
 * reads as a broken app even though the fallbacks are working exactly as
 * intended. One request for the manifest replaces all of them.
 *
 * ## Why not `useTexture`
 *
 * drei's `useTexture` suspends and, on a 404, throws into the nearest error
 * boundary — with no bundled assets that would mean the app renders an error
 * state on first paint for the common case. Loading here is therefore
 * promise-based and non-suspending: the body renders immediately with its
 * procedural fallback and swaps in real imagery only once it has decoded.
 * Nothing ever blocks startup and no load failure is unhandled. The
 * procedural surfaces themselves are painted on the GPU (`surface-baker.ts`).
 */

import { useThree } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import type { CelestialBody } from "@/lib/physics/types";
import { proceduralRingMap, seedFromId } from "./procedural";
import { bakeSurface, type BakedSurface, type SurfaceRecipe } from "./surface-baker";

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const TEXTURE_BASE = process.env.NEXT_PUBLIC_TEXTURE_BASE ?? `${BASE_PATH}/textures`;

export interface AtmosphereProfile {
  /** Rayleigh (single-scattered) rim colour — blue for Earth, rust for Mars. */
  rayleigh: THREE.ColorRepresentation;
  /** Mie (aerosol, forward-scattered) colour, seen near the sub-solar limb. */
  mie: THREE.ColorRepresentation;
  /** Optical thickness; scales the overall opacity of the shell. */
  thickness: number;
  /** Fresnel exponent — higher values pull the halo tighter to the limb. */
  power: number;
}

export interface RingProfile {
  /** Inner edge as a multiple of the body's display radius. */
  innerScale: number;
  /** Outer edge as a multiple of the body's display radius. */
  outerScale: number;
  /** Tilt of the ring plane from the body's equator, in radians. */
  tilt: number;
  color: THREE.ColorRepresentation;
}

export interface BodyRenderProfile {
  slug: string;
  kind: "star" | "planet";
  /** How to paint the surface when no imagery is deployed. */
  surface: SurfaceRecipe;
  /** Cloud rotation rate relative to the surface, radians/second. */
  cloudDrift: number;
  atmosphere: AtmosphereProfile | null;
  ring: RingProfile | null;
  metalness: number;
}

const EARTH_ATMOSPHERE: AtmosphereProfile = {
  rayleigh: "#3d7bff",
  mie: "#bcd8ff",
  thickness: 1.1,
  power: 2.6,
};

const MARS_ATMOSPHERE: AtmosphereProfile = {
  rayleigh: "#c2643a",
  mie: "#ffd9b0",
  thickness: 0.55,
  power: 3.2,
};

const VENUS_ATMOSPHERE: AtmosphereProfile = {
  rayleigh: "#e8c98a",
  mie: "#fff4d6",
  thickness: 1.6,
  power: 2.1,
};

const GAS_ATMOSPHERE: AtmosphereProfile = {
  rayleigh: "#9fb6d8",
  mie: "#ffe8c8",
  thickness: 0.8,
  power: 3.0,
};

const ICE_ATMOSPHERE: AtmosphereProfile = {
  rayleigh: "#5fd0e0",
  mie: "#d8f6ff",
  thickness: 0.9,
  power: 2.8,
};

type RecipeInput = Partial<SurfaceRecipe> & Pick<SurfaceRecipe, "style" | "palette">;

function recipe(input: RecipeInput): SurfaceRecipe {
  return { seed: 1, contrast: 1, detail: 1, clouds: 0, ...input };
}

function profile(
  slug: string,
  surface: RecipeInput,
  overrides: Partial<Omit<BodyRenderProfile, "slug" | "surface">> = {}
): BodyRenderProfile {
  return {
    slug,
    kind: "planet",
    surface: recipe({ seed: seedFromId(slug), ...surface }),
    cloudDrift: 0.004,
    atmosphere: null,
    ring: null,
    metalness: 0,
    ...overrides,
  };
}

const GREY_ROCK = ["#35332f", "#6d6862", "#a19a90", "#d3cdc2"] as const;

/** Named profiles for real Solar System bodies. */
export const BODY_PROFILES: Record<string, BodyRenderProfile> = {
  sun: profile("sun", { style: "rock", palette: GREY_ROCK }, { kind: "star" }),
  mercury: profile("mercury", {
    style: "rock",
    palette: ["#3b342e", "#75695d", "#a5968a", "#d8cabb"],
    detail: 1.25,
  }),
  venus: profile(
    "venus",
    { style: "swirl", palette: ["#a9773c", "#d0a566", "#ecd19c", "#faeccb"], contrast: 0.75 },
    { atmosphere: VENUS_ATMOSPHERE }
  ),
  earth: profile(
    "earth",
    { style: "ocean", palette: ["#041a3d", "#15527f", "#3a5228", "#a08b62"], clouds: 0.52 },
    { cloudDrift: 0.008, atmosphere: EARTH_ATMOSPHERE }
  ),
  moon: profile("moon", { style: "rock", palette: GREY_ROCK, detail: 1.1 }),
  mars: profile(
    "mars",
    { style: "dust", palette: ["#3d2016", "#8d4322", "#c8713d", "#e6ab78"], detail: 0.8 },
    { atmosphere: MARS_ATMOSPHERE }
  ),
  jupiter: profile(
    "jupiter",
    {
      style: "bands",
      palette: ["#7d4a2d", "#b9835a", "#e3cfae", "#f7efdf"],
      detail: 8.5,
      storm: { latitude: -0.38, strength: 1, color: "#b4502f" },
    },
    { cloudDrift: 0.012, atmosphere: GAS_ATMOSPHERE }
  ),
  saturn: profile(
    "saturn",
    { style: "bands", palette: ["#a98654", "#cfb27c", "#e8d6a8", "#f6ebcd"], detail: 11, contrast: 0.6 },
    {
      cloudDrift: 0.011,
      atmosphere: GAS_ATMOSPHERE,
      ring: { innerScale: 1.24, outerScale: 2.29, tilt: 0.47, color: "#e2d3b0" },
    }
  ),
  uranus: profile(
    "uranus",
    { style: "bands", palette: ["#7cc3cf", "#98d8df", "#b0e4e8", "#cdf1f2"], detail: 5, contrast: 0.22 },
    {
      atmosphere: ICE_ATMOSPHERE,
      ring: { innerScale: 1.6, outerScale: 2.0, tilt: 1.71, color: "#8fb8c8" },
    }
  ),
  neptune: profile(
    "neptune",
    {
      style: "bands",
      palette: ["#1b3f9e", "#2f62cf", "#5288e6", "#a8cbff"],
      detail: 6,
      contrast: 0.55,
      storm: { latitude: -0.35, strength: 0.8, color: "#17337f" },
    },
    { cloudDrift: 0.016, atmosphere: ICE_ATMOSPHERE }
  ),
  pluto: profile("pluto", {
    style: "rock",
    palette: ["#4a3226", "#96745a", "#d3bba0", "#f3eadd"],
    detail: 0.5,
  }),
  ceres: profile("ceres", {
    style: "rock",
    palette: ["#2c2b2a", "#54514e", "#7c7873", "#aba69f"],
    detail: 1.2,
  }),
  halley: profile("halley", {
    style: "rock",
    palette: ["#1d1b19", "#3b3733", "#5d5852", "#8b857c"],
    detail: 0.7,
  }),
  io: profile("io", {
    style: "dust",
    palette: ["#6b4a1d", "#b88f35", "#e0c65c", "#f5ecb0"],
    detail: 0.2,
  }),
  europa: profile("europa", {
    style: "rock",
    palette: ["#7d5b41", "#b79f86", "#ddd2c2", "#f7f3ea"],
    detail: 0.15,
  }),
  ganymede: profile("ganymede", { style: "rock", palette: ["#3a332c", "#6f6558", "#a1968a", "#d6cec2"] }),
  callisto: profile("callisto", {
    style: "rock",
    palette: ["#231e19", "#463d34", "#6f6457", "#b0a596"],
    detail: 1.5,
  }),
  mimas: profile("mimas", { style: "rock", palette: ["#5d5a56", "#8f8b85", "#bdb8b0", "#e8e4dd"], detail: 1.4 }),
  enceladus: profile("enceladus", {
    style: "rock",
    palette: ["#9fb4bf", "#cbd8de", "#e8eff2", "#ffffff"],
    detail: 0.35,
  }),
};
BODY_PROFILES.luna = BODY_PROFILES.moon!;

/** Four shades around a body's own colour, so "the red one" stays red. */
function paletteFrom(color: string): SurfaceRecipe["palette"] {
  const mix = (target: string, amount: number) =>
    `#${new THREE.Color(color).lerp(new THREE.Color(target), amount).getHexString()}`;
  return [mix("#0a0705", 0.72), mix("#1c1512", 0.32), mix("#fff2e0", 0.18), mix("#ffffff", 0.62)];
}

const customProfiles = new Map<string, BodyRenderProfile>();
const MAX_CUSTOM_PROFILES = 256;

/** Profiles are compared by reference downstream, so equal bodies share one. */
function customProfile(kind: string, color: string, build: () => BodyRenderProfile): BodyRenderProfile {
  const key = `${kind}:${color}`;
  let found = customProfiles.get(key);
  if (!found) {
    if (customProfiles.size >= MAX_CUSTOM_PROFILES) customProfiles.clear();
    found = build();
    customProfiles.set(key, found);
  }
  return found;
}

const GENERIC_STAR = profile("generic-star", { style: "rock", palette: GREY_ROCK }, { kind: "star" });

/**
 * Picks a render profile for a body. Named Solar System bodies get their real
 * profile; anything else (procedurally generated systems, user-launched
 * bodies, preset toys) is classified from mass and colour so it still gets a
 * plausible surface rather than a generic grey ball.
 */
export function profileForBody(body: CelestialBody, systemMaxMass: number): BodyRenderProfile {
  const named = BODY_PROFILES[body.name.trim().toLowerCase()];
  if (named) return named;

  const massFraction = systemMaxMass > 0 ? body.mass / systemMaxMass : 0;
  const actsAsStar = body.isFixed || massFraction > 0.5 || /\b(star|sun)\b/i.test(body.name);
  if (body.isLuminous !== false && actsAsStar) return GENERIC_STAR;
  const slug = `custom-${body.color.replace("#", "")}`;
  if (massFraction > 0.004) {
    return customProfile("gas", body.color, () =>
      profile(
        `${slug}-gas`,
        { style: "bands", palette: paletteFrom(body.color), detail: 8, contrast: 0.85 },
        { cloudDrift: 0.012, atmosphere: GAS_ATMOSPHERE }
      )
    );
  }

  // Blue-dominant small bodies read as ocean worlds, everything else as rock.
  const { r, b } = new THREE.Color(body.color);
  if (b > r * 1.15) {
    return customProfile("ocean", body.color, () =>
      profile(
        `${slug}-ocean`,
        { style: "ocean", palette: ["#04122e", "#12507f", "#35512a", "#a98a5e"], clouds: 0.45 },
        { cloudDrift: 0.008, atmosphere: EARTH_ATMOSPHERE }
      )
    );
  }
  return customProfile("rock", body.color, () =>
    profile(`${slug}-rock`, { style: r > b * 1.6 ? "dust" : "rock", palette: paletteFrom(body.color) })
  );
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

export type TextureSlot = "albedo" | "normal" | "roughness" | "clouds" | "ring";

export interface BodyTextureSet {
  map: THREE.Texture | null;
  normalMap: THREE.Texture | null;
  roughnessMap: THREE.Texture | null;
  cloudMap: THREE.Texture | null;
  ringMap: THREE.Texture | null;
}

const EMPTY_SET: BodyTextureSet = {
  map: null,
  normalMap: null,
  roughnessMap: null,
  cloudMap: null,
  ringMap: null,
};

const EXTENSIONS: Record<TextureSlot, string> = {
  albedo: "jpg",
  normal: "jpg",
  roughness: "jpg",
  clouds: "png",
  ring: "png",
};

function assetUrl(slug: string, slot: TextureSlot): string {
  return `${TEXTURE_BASE}/bodies/${slug}/${slot}.${EXTENSIONS[slot]}`;
}

const loader = /* lazily constructed, and only in the browser */ (() => {
  let instance: THREE.TextureLoader | null = null;
  return (): THREE.TextureLoader => {
    if (!instance) {
      instance = new THREE.TextureLoader();
      // Required for the PNG/WebM export path when TEXTURE_BASE is a CDN.
      instance.setCrossOrigin("anonymous");
    }
    return instance;
  };
})();

/** Shape of `manifest.json`; anything malformed is treated as absent. */
interface TextureManifest {
  bodies?: Record<string, string[]>;
  env?: string[];
}

let manifestPromise: Promise<TextureManifest | null> | null = null;

/**
 * Fetches the asset manifest once per session.
 *
 * A missing manifest is a normal state, not an error: it means "no imagery is
 * deployed, use the procedural surfaces", which is how the app ships.
 */
export function loadTextureManifest(): Promise<TextureManifest | null> {
  manifestPromise ??= fetch(`${TEXTURE_BASE}/manifest.json`)
    .then((response) => (response.ok ? (response.json() as Promise<TextureManifest>) : null))
    .then((manifest) => (manifest && typeof manifest === "object" ? manifest : null))
    .catch(() => null);
  return manifestPromise;
}

/** Deployed imagery, or null when the manifest doesn't list it or it fails. */
async function loadAsset(slug: string, slot: TextureSlot): Promise<THREE.Texture | null> {
  const manifest = await loadTextureManifest();
  const listed: unknown = manifest?.bodies?.[slug];
  if (!Array.isArray(listed) || !listed.includes(slot)) return null;
  try {
    const texture = await loader().loadAsync(assetUrl(slug, slot));
    const isData = slot === "normal" || slot === "roughness";
    texture.colorSpace = isData ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.anisotropy = 8;
    return texture;
  } catch {
    return null;
  }
}

/**
 * Baked surfaces, most recently used last. Each is a few megabytes of video
 * memory, so generated systems can't be allowed to accumulate them forever;
 * the limit leaves plenty of room beyond the featured-body budget.
 */
const MAX_BAKED = 36;
const baked = new WeakMap<THREE.WebGLRenderer, Map<string, Promise<BakedSurface>>>();

function bakedSurface(renderer: THREE.WebGLRenderer, { slug, surface }: BodyRenderProfile): Promise<BakedSurface> {
  let cache = baked.get(renderer);
  if (!cache) baked.set(renderer, (cache = new Map()));
  const found = cache.get(slug) ?? bakeSurface(renderer, surface);
  cache.delete(slug);
  cache.set(slug, found);
  if (cache.size > MAX_BAKED) {
    const [oldest, stale] = cache.entries().next().value!;
    cache.delete(oldest);
    void stale.then((surface) => surface.dispose());
  }
  return found;
}

const ringMaps = new Map<string, THREE.Texture | null>();

function ringMapFor({ slug, ring }: BodyRenderProfile): THREE.Texture | null {
  if (!ring) return null;
  if (!ringMaps.has(slug)) {
    ringMaps.set(slug, proceduralRingMap(ring.color, seedFromId(slug), slug === "saturn"));
  }
  return ringMaps.get(slug)!;
}

const SLOTS = ["albedo", "normal", "roughness", "clouds", "ring"] as const;

/**
 * The map set for a profile: baked surfaces first, replaced by deployed
 * imagery once that has decoded. `enabled` gates the whole thing so the Low
 * preset never generates or fetches anything.
 */
export function useBodyTextures(renderProfile: BodyRenderProfile, enabled: boolean): BodyTextureSet {
  const renderer = useThree((s) => s.gl);
  const [assets, setAssets] = useState<{ slug: string; textures: (THREE.Texture | null)[] } | null>(null);
  const [painted, setPainted] = useState<{ slug: string; set: BodyTextureSet } | null>(null);
  const { slug } = renderProfile;

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void bakedSurface(renderer, renderProfile).then((surface) => {
      if (cancelled) return;
      setPainted({ slug, set: { ...surface, ringMap: ringMapFor(renderProfile) } });
    });
    void Promise.all(SLOTS.map((slot) => loadAsset(slug, slot))).then((textures) => {
      if (!cancelled && textures.some(Boolean)) setAssets({ slug, textures });
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, renderer, renderProfile, slug]);

  return useMemo(() => {
    if (!enabled) return EMPTY_SET;
    const base = painted?.slug === slug ? painted.set : EMPTY_SET;
    if (assets?.slug !== slug) return base;
    const [map, normalMap, roughnessMap, cloudMap, ringMap] = assets.textures;
    return {
      map: map ?? base.map,
      normalMap: normalMap ?? base.normalMap,
      roughnessMap: roughnessMap ?? base.roughnessMap,
      cloudMap: cloudMap ?? base.cloudMap,
      ringMap: ringMap ?? base.ringMap,
    };
  }, [enabled, painted, assets, slug]);
}
