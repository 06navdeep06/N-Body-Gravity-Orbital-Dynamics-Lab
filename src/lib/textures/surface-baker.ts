/**
 * Planet surfaces, painted by the GPU.
 *
 * A fragment shader draws albedo, normals, roughness and clouds into
 * equirectangular render targets. All passes read the same height field, so a
 * crater's shading, colour and gloss agree. Each style and pass compiles as its
 * own small program, off the main thread where the browser supports that.
 *
 * Noise is evaluated on the unit sphere, not in UV space, which leaves no seam
 * at the date line and no pinch at the poles.
 */

import * as THREE from "three";
import { NOISE_GLSL, noiseTexture } from "@/lib/render/noise-texture";

const WIDTH = 1024;
const HEIGHT = 512;

/** Families of terrain; the numbers are the shader's `STYLE`. */
const STYLE = { rock: 0, ocean: 1, bands: 2, dust: 3, swirl: 4 } as const;
export type SurfaceStyle = keyof typeof STYLE;

export interface SurfaceRecipe {
  style: SurfaceStyle;
  /** Dark to light; meaning depends on the style. */
  palette: readonly [string, string, string, string];
  seed: number;
  /** How strongly the palette separates, 0–1. */
  contrast: number;
  /** Bands per hemisphere, or crater density for rock. */
  detail: number;
  /** Oval storm: latitude (−1…1) and strength; strength 0 for none. */
  storm?: { latitude: number; strength: number; color: string };
  /** Share of the sky under cloud, 0 for no cloud map. */
  clouds: number;
}

export interface BakedSurface {
  map: THREE.Texture;
  /** Null for gas and cloud decks, which have no relief. */
  normalMap: THREE.Texture | null;
  /** Null when the whole surface is equally rough. */
  roughnessMap: THREE.Texture | null;
  cloudMap: THREE.Texture | null;
  dispose: () => void;
}

const PASS = { albedo: 0, normal: 1, roughness: 2, clouds: 3 } as const;

const fragmentShader = /* glsl */ `
  varying vec2 vUv;
  uniform vec3 uPalette[4];
  uniform vec3 uStormColor;
  uniform vec2 uStorm;     // latitude, strength
  uniform float uSeed;
  uniform float uContrast;
  uniform float uDetail;
  uniform float uClouds;

  ${NOISE_GLSL}

  #define GASEOUS (STYLE == 2 || STYLE == 4)

  float fbm(vec3 p, int octaves) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < octaves; i++) {
      v += a * noise(p);
      p = p * 2.03 + 17.3;
      a *= 0.5;
    }
    return v;
  }
  float ridged(vec3 p, int octaves) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < octaves; i++) {
      float n = 1.0 - abs(noise(p) * 2.0 - 1.0);
      v += a * n * n;
      p = p * 2.11 + 9.7;
      a *= 0.5;
    }
    return v;
  }

  /** Impact craters: a bowl, a raised rim, at most one per lattice cell. */
  float craters(vec3 d, float scale, float density) {
    vec3 p = d * scale + uSeed;
    vec3 cell = floor(p);
    float h = 0.0;
    for (int x = -1; x <= 1; x++)
    for (int y = -1; y <= 1; y++)
    for (int z = -1; z <= 1; z++) {
      vec3 c = cell + vec3(x, y, z);
      vec4 r = lattice(c);
      float size = mix(0.16, 0.48, fract(r.w * 7.13) * fract(r.w * 7.13));
      float t = distance(p, c + 0.2 + 0.6 * r.xyz) / size;
      float bowl = min(t * t - 1.0, 0.0) * 0.55;
      h += step(r.w, density) * (bowl + exp(-(t - 1.0) * (t - 1.0) * 22.0) * 0.3) * size;
    }
    return h;
  }

  /** Terrain height for solid worlds; ocean worlds have sea level at 0.5. */
  float height(vec3 d) {
    vec3 s = d + uSeed;
  #if STYLE == 1
      vec3 warp = vec3(fbm(s * 1.7, 4), fbm(s * 1.7 + 5.1, 4), fbm(s * 1.7 + 9.2, 4)) - 0.5;
      float land = fbm(s * 1.35 + warp * 1.5, 7);
      return land + (ridged(s * 5.0 + warp, 5) - 0.35) * 0.11 * smoothstep(0.46, 0.62, land);
  #elif STYLE == 3
      float broad = fbm(s * 1.8, 6);
      return broad + ridged(s * 4.0, 5) * 0.16 + craters(d, 6.0, 0.35 * uDetail) * 0.35
        + craters(d, 15.0, 0.4 * uDetail) * 0.14;
  #else
    return fbm(s * 2.6, 6) * 0.5 + craters(d, 4.0, 0.42 * uDetail) * 0.62
      + craters(d, 9.0, 0.5 * uDetail) * 0.32 + craters(d, 21.0, 0.55 * uDetail) * 0.15;
  #endif
  }

  vec3 ramp(float t) {
    t = clamp(t, 0.0, 1.0) * 3.0;
    if (t < 1.0) return mix(uPalette[0], uPalette[1], t);
    if (t < 2.0) return mix(uPalette[1], uPalette[2], t - 1.0);
    return mix(uPalette[2], uPalette[3], t - 2.0);
  }

  /** Rotates longitude, so that bands can shear past each other. */
  vec3 spin(vec3 d, float a) {
    float c = cos(a), s = sin(a);
    return vec3(c * d.x - s * d.z, d.y, s * d.x + c * d.z);
  }

  #if STYLE == 2
  vec3 gasGiant(vec3 d) {
    float lat = asin(clamp(d.y, -1.0, 1.0));
    float jet = noise(vec3(lat * uDetail * 0.55, uSeed, 1.7)) - 0.5;
    vec3 flow = spin(d, jet * 7.0) * vec3(1.0, 2.4, 1.0) + uSeed;

    // Festoons and eddies: noise warped by noise, drawn out along latitude.
    vec3 q = vec3(fbm(flow * 3.0, 5), fbm(flow * 3.0 + 4.2, 5), fbm(flow * 3.0 + 8.4, 5)) - 0.5;
    float eddy = fbm(flow * vec3(4.0, 8.0, 4.0) + q * 3.2, 6) - 0.5;

    // An oval pushes the bands apart and drags the eddies round with it.
    float storm = 0.0;
    if (uStorm.y > 0.0) {
      vec2 at = vec2(atan(d.z, d.x) * cos(lat) / 0.23, (lat - uStorm.x) / 0.105);
      float r = length(at);
      storm = exp(-r * r * 1.1) * uStorm.y;
      lat += (lat - uStorm.x) * 0.55 * exp(-r * r * 0.28);
      eddy += 0.35 * sin(r * 7.0 - atan(at.y, at.x) * 2.0) * exp(-r * r * 0.5);
    }

    float edge = lat + eddy * 0.09 * (0.5 + abs(jet));
    float belts = noise(vec3(edge * uDetail, uSeed * 1.3, 4.0));
    float fine = noise(vec3(edge * uDetail * 4.3, uSeed * 2.1, 8.0));
    float tone = belts * 0.72 + fine * 0.28;
    tone = smoothstep(0.18, 0.82, tone) + eddy * 0.55;
    tone = mix(0.6, tone, uContrast);
    vec3 color = ramp(tone);
    // Poles are darker and lose their bands.
    float pole = smoothstep(0.85, 1.45, abs(lat));
    color = mix(color, uPalette[1] * 0.72, pole * 0.55 * uContrast);
    return mix(color, uStormColor * (0.82 + eddy), clamp(storm * 1.5, 0.0, 0.92));
  }

  #elif STYLE == 4
  vec3 veil(vec3 d) {
    // Venus: a single deck of cloud, streaked into a sideways Y.
    vec3 s = spin(d, 1.4 * abs(d.y)) * vec3(1.0, 2.6, 1.0) + uSeed;
    vec3 q = vec3(fbm(s * 1.6, 5), fbm(s * 1.6 + 3.3, 5), fbm(s * 1.6 + 6.6, 5)) - 0.5;
    float t = fbm(s * 2.2 + q * 2.6, 6);
    return ramp(mix(0.6, smoothstep(0.25, 0.75, t), uContrast));
  }

  #elif STYLE == 1
  vec3 oceanWorld(vec3 d, float h, out float water) {
    float lat = abs(d.y);
    water = 1.0 - smoothstep(0.494, 0.506, h);
    float depth = clamp((0.5 - h) * 5.0, 0.0, 1.0);
    vec3 sea = mix(uPalette[1], uPalette[0], sqrt(depth));

    vec3 s = d + uSeed;
    float up = clamp((h - 0.5) * 4.0, 0.0, 1.0);
    // Dry belts near the horse latitudes, wet ones at the equator and beyond.
    float belt = exp(-pow((lat - 0.42) / 0.17, 2.0));
    float dry = clamp(belt * 0.95 + (fbm(s * 3.1, 5) - 0.5) * 1.5 + up * 0.25, 0.0, 1.0);
    vec3 ground = mix(uPalette[2], uPalette[3], smoothstep(0.35, 1.0, dry));
    ground = mix(ground, ground * 0.62 + vec3(0.05), smoothstep(0.35, 0.8, up));
    ground *= 0.78 + 0.44 * fbm(s * 11.0, 4);

    float cold = lat + (fbm(s * 4.0, 5) - 0.5) * 0.24 + up * 0.13;
    float snow = smoothstep(0.86, 0.93, cold);
    vec3 color = mix(ground, sea, water);
    color = mix(color, vec3(0.86, 0.90, 0.94), max(snow, 0.0));
    water *= 1.0 - snow;
    return color;
  }
  #endif

  void main() {
    float phi = vUv.x * 6.28318530718;
    float theta = (1.0 - vUv.y) * 3.14159265359;
    vec3 d = vec3(-cos(phi) * sin(theta), cos(theta), sin(phi) * sin(theta));

  #if PASS == ${PASS.clouds}
    vec3 s = d + uSeed + 31.0;
    vec3 q = vec3(fbm(s * 2.0, 5), fbm(s * 2.0 + 4.4, 5), fbm(s * 2.0 + 8.8, 5)) - 0.5;
    float systems = fbm(s * vec3(1.9, 3.2, 1.9) + q * 2.4, 7);
    float wisps = fbm(s * vec3(5.0, 9.0, 5.0) + q * 4.5, 6);
    float cover = systems * 0.72 + wisps * 0.28;
    // Subsiding air clears the subtropics; storm tracks fill mid-latitudes.
    cover += 0.07 * cos(asin(clamp(d.y, -1.0, 1.0)) * 6.0);
    float threshold = mix(0.66, 0.36, uClouds);
    gl_FragColor = vec4(vec3(1.0), smoothstep(threshold, threshold + 0.2, cover) * 0.96);

  #elif PASS == ${PASS.normal}
    // One texel at the equator: finer relief than this could not be stored.
    const float E = 0.006;
    vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), d) + vec3(1e-6, 0.0, 0.0));
    vec3 north = cross(d, east);
    float h = height(d);
    float he = height(normalize(d + east * E));
    float hn = height(normalize(d + north * E));
    #if STYLE == 1
      h = max(h, 0.5); he = max(he, 0.5); hn = max(hn, 0.5);
    #endif
    const float STRENGTH = STYLE == 1 ? 0.055 : (STYLE == 3 ? 0.06 : 0.085);
    vec3 n = normalize(vec3((h - he) / E * STRENGTH, (h - hn) / E * STRENGTH, 1.0));
    gl_FragColor = vec4(n * 0.5 + 0.5, 1.0);

  #else
    vec3 color;
    float roughness = 0.92;
    #if STYLE == 2
      color = gasGiant(d);
    #elif STYLE == 4
      color = veil(d);
    #elif STYLE == 1
      float water;
      color = oceanWorld(d, height(d), water);
      roughness = mix(0.86, 0.34, water);
    #else
      vec3 s = d + uSeed;
      float h = height(d);
      float plains = smoothstep(0.42, 0.6, fbm(s * 1.5 + 3.0, 5));
      float tone = 0.30 + (h - 0.25) * (STYLE == 3 ? 0.55 : 1.0) + (fbm(s * 7.0, 5) - 0.5) * 0.35;
      tone = mix(tone, tone * 0.45, plains * 0.75);
      color = ramp(mix(0.5, tone, uContrast));
      #if STYLE == 3
        float cold = abs(d.y) + (fbm(s * 5.0, 4) - 0.5) * 0.1;
        color = mix(color, vec3(0.88, 0.85, 0.82), smoothstep(0.945, 0.965, cold));
      #endif
    #endif
    #if PASS == ${PASS.roughness}
      gl_FragColor = vec4(1.0, roughness, 0.0, 1.0);
    #else
      gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
    #endif
  #endif
  }
`;

const uniforms = {
  uNoise: { value: null as THREE.Data3DTexture | null },
  uPalette: { value: [0, 1, 2, 3].map(() => new THREE.Color()) },
  uStormColor: { value: new THREE.Color() },
  uStorm: { value: new THREE.Vector2() },
  uSeed: { value: 0 },
  uContrast: { value: 1 },
  uDetail: { value: 1 },
  uClouds: { value: 0 },
};

type Pass = keyof typeof PASS;

const camera = new THREE.OrthographicCamera();
const programs = new Map<string, THREE.Scene>();

/** A full-screen quad whose material draws one pass of one style. */
function programFor(style: SurfaceStyle, pass: Pass): THREE.Scene {
  // Clouds look the same over every kind of ground.
  const key = pass === "clouds" ? pass : `${style}:${pass}`;
  let scene = programs.get(key);
  if (!scene) {
    const material = new THREE.ShaderMaterial({
      defines: { STYLE: STYLE[style], PASS: PASS[pass] },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.NoBlending,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader,
      uniforms,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    quad.frustumCulled = false;
    scene = new THREE.Scene();
    scene.add(quad);
    programs.set(key, scene);
  }
  return scene;
}

function passesFor({ style, clouds }: SurfaceRecipe): Pass[] {
  const passes: Pass[] = ["albedo"];
  if (style !== "bands" && style !== "swirl") passes.push("normal");
  if (style === "ocean") passes.push("roughness");
  if (clouds > 0) passes.push("clouds");
  return passes;
}

function drawPass(renderer: THREE.WebGLRenderer, scene: THREE.Scene, pass: Pass): THREE.WebGLRenderTarget {
  // Colours are stored gamma-encoded (the GPU converts on write); normals and
  // roughness are data and must not be.
  const isColor = pass === "albedo" || pass === "clouds";
  const target = new THREE.WebGLRenderTarget(WIDTH, HEIGHT, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    colorSpace: isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace,
  });
  target.texture.wrapS = THREE.RepeatWrapping;
  target.texture.anisotropy = 8;
  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
  return target;
}

export async function bakeSurface(
  renderer: THREE.WebGLRenderer,
  recipe: SurfaceRecipe
): Promise<BakedSurface> {
  uniforms.uNoise.value = noiseTexture();
  const jobs = passesFor(recipe).map((pass) => ({ pass, scene: programFor(recipe.style, pass) }));
  await Promise.all(jobs.map(({ scene }) => renderer.compileAsync(scene, camera)));

  // Everything from here on is synchronous: the uniforms are shared.
  recipe.palette.forEach((color, i) => uniforms.uPalette.value[i]!.set(color));
  uniforms.uStormColor.value.set(recipe.storm?.color ?? "#000000");
  uniforms.uStorm.value.set(recipe.storm?.latitude ?? 0, recipe.storm?.strength ?? 0);
  uniforms.uSeed.value = (recipe.seed % 59) + 3.37;
  uniforms.uContrast.value = recipe.contrast;
  uniforms.uDetail.value = recipe.detail;
  uniforms.uClouds.value = recipe.clouds;

  const previousTarget = renderer.getRenderTarget();
  const previousXr = renderer.xr.enabled;
  renderer.xr.enabled = false;
  const targets: Partial<Record<Pass, THREE.WebGLRenderTarget>> = {};
  for (const { pass, scene } of jobs) targets[pass] = drawPass(renderer, scene, pass);
  renderer.xr.enabled = previousXr;
  renderer.setRenderTarget(previousTarget);

  return {
    map: targets.albedo!.texture,
    normalMap: targets.normal?.texture ?? null,
    roughnessMap: targets.roughness?.texture ?? null,
    cloudMap: targets.clouds?.texture ?? null,
    dispose: () => {
      for (const target of Object.values(targets)) target.dispose();
    },
  };
}
