/**
 * The sky, as a function of direction.
 *
 * Both the background and the black-hole ray tracer call the same GLSL
 * `skyColor(dir)`. That is the reason it is analytic rather than a texture on
 * a sphere: a photon bent around a hole arrives from some other direction, and
 * the lensed image is simply the sky evaluated there. It also keeps stars at
 * one or two pixels at any zoom, where a stretched star texture turns them
 * into discs.
 *
 * The slow part, the Milky Way's noise, is baked once into a small cube map.
 */

import * as THREE from "three";
import { NOISE_GLSL, noiseTexture } from "./noise-texture";

/** Uniforms shared by every material that draws the sky. */
export const skyUniforms = {
  uNebula: { value: null as THREE.CubeTexture | null },
  /** Angle subtended by one pixel, in radians. */
  uPixelAngle: { value: 0.001 },
};

const NOISE = /* glsl */ `
  ${NOISE_GLSL}
  float skyFbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 6; i++) {
      v += a * noise(p);
      p = p * 2.03 + 7.1;
      a *= 0.5;
    }
    return v;
  }
`;

/** Galactic pole and centre: tilted so the band crosses frame on a diagonal. */
const GALAXY_FRAME = /* glsl */ `
  const vec3 GALACTIC_POLE = vec3(0.3511, 0.8193, -0.4532);
  const vec3 GALACTIC_CENTRE = vec3(-0.6234, 0.5587, 0.5471);
`;

/** Declarations plus `vec3 skyColor(vec3 dir)`; include once per shader. */
export const SKY_GLSL = /* glsl */ `
  uniform samplerCube uNebula;
  uniform float uPixelAngle;
  ${GALAXY_FRAME}

  vec3 starHash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
  }

  /** One star at most per cell of a grid wrapped onto a cube. */
  vec3 starLayer(vec3 d, float cells, float density, float brightness, float seed) {
    vec3 a = abs(d);
    vec2 uv;
    float face;
    if (a.x >= a.y && a.x >= a.z) { uv = d.yz / a.x; face = d.x > 0.0 ? 0.0 : 1.0; }
    else if (a.y >= a.z)          { uv = d.xz / a.y; face = d.y > 0.0 ? 2.0 : 3.0; }
    else                          { uv = d.xy / a.z; face = d.z > 0.0 ? 4.0 : 5.0; }
    // atan() evens out the cells, which a plain cube projection crowds at the corners.
    vec2 grid = (atan(uv) * 1.27323954 * 0.5 + 0.5) * cells;
    vec2 id = floor(grid);
    vec3 h = starHash(vec3(id, face * 17.0 + seed));
    if (h.z > density) return vec3(0.0);
    vec3 h2 = starHash(vec3(id.yx + 91.7, face * 31.0 + seed));

    // The star's own direction, so that its disc is round everywhere: measured
    // in grid units, stars near a cube corner come out as grains of rice.
    vec2 at = tan(((id + 0.25 + 0.5 * h.xy) / cells - 0.5) * 1.57079633);
    vec3 s = face < 2.0 ? vec3(face < 1.0 ? 1.0 : -1.0, at)
           : face < 4.0 ? vec3(at.x, face < 3.0 ? 1.0 : -1.0, at.y)
           : vec3(at, face < 5.0 ? 1.0 : -1.0);
    float separation = distance(d, normalize(s));
    // Real magnitudes follow a steep power law: many faint, few bright.
    float magnitude = pow(h2.x, 9.0);
    float sigma = uPixelAngle * (0.45 + 0.4 * magnitude);
    float core = exp(-separation * separation / (2.0 * sigma * sigma));
    vec3 cool = vec3(1.0, 0.72, 0.48);
    vec3 warm = vec3(1.0, 0.95, 0.88);
    vec3 hot = vec3(0.68, 0.81, 1.0);
    vec3 tint = h2.y < 0.35 ? mix(cool, warm, h2.y / 0.35) : mix(warm, hot, (h2.y - 0.35) / 0.65);
    return tint * core * brightness * (0.16 + 2.4 * magnitude);
  }

  vec3 skyColor(vec3 dir) {
    vec3 nebula = textureCube(uNebula, dir).rgb;
    float latitude = dot(dir, GALACTIC_POLE);
    float crowding = exp(-latitude * latitude * 14.0);
    vec3 color = nebula;
    color += starLayer(dir, 30.0, 0.16, 1.1, 3.0);
    color += starLayer(dir, 92.0, 0.07 + 0.30 * crowding, 0.42, 11.0);
    color += starLayer(dir, 170.0, 0.05 + 0.60 * crowding, 0.3, 23.0);
    return color;
  }
`;

const BAKE_FRAGMENT = /* glsl */ `
  varying vec3 vDir;
  ${GALAXY_FRAME}
  ${NOISE}
  void main() {
    vec3 d = normalize(vDir);
    float latitude = dot(d, GALACTIC_POLE);
    // Clamped: pow() of a value a hair below zero is NaN, and mipmapping plus
    // bloom would spread that one texel over the whole frame.
    float toCentre = clamp(dot(d, GALACTIC_CENTRE) * 0.5 + 0.5, 0.0, 1.0);

    // Domain-warped so the band frays instead of reading as a smooth stripe.
    vec3 warp = vec3(skyFbm(d * 2.1), skyFbm(d * 2.1 + 5.2), skyFbm(d * 2.1 + 9.7)) - 0.5;
    float cloud = skyFbm(d * 3.2 + warp * 1.9);
    float fine = skyFbm(d * 9.0 + warp * 3.0);
    float bent = latitude + (cloud - 0.5) * 0.16;

    float width = mix(0.075, 0.17, pow(toCentre, 3.0));
    float band = exp(-bent * bent / (2.0 * width * width));
    float bulge = exp(-acos(clamp(dot(d, GALACTIC_CENTRE), -1.0, 1.0)) * 2.4);

    // Dust: dark lanes hugging the mid-plane, densest towards the centre.
    float lane = exp(-bent * bent / 0.0026);
    float dust = smoothstep(0.42, 0.68, fine + lane * 0.26) * band;

    vec3 outer = vec3(0.30, 0.40, 0.66);
    vec3 inner = vec3(1.0, 0.74, 0.50);
    vec3 glow = mix(outer, inner, pow(toCentre, 2.2));
    vec3 color = glow * band * (0.25 + cloud) * mix(0.050, 0.135, pow(toCentre, 2.0));
    color += inner * bulge * band * 0.12;
    color *= 1.0 - 0.86 * dust;

    // Hydrogen regions: small, sparse and only in the disk.
    float hii = smoothstep(0.66, 0.84, skyFbm(d * 6.5 + 21.0)) * band;
    color += vec3(0.75, 0.16, 0.24) * hii * 0.05;

    // Never quite black away from the band.
    color += vec3(0.0032, 0.0040, 0.0070) * (0.6 + cloud);
    gl_FragColor = vec4(color, 1.0);
  }
`;

const NEBULA_FACE = 512;

/** Renders the Milky Way into a cube map. Runs once, on the first frame. */
export function bakeNebula(renderer: THREE.WebGLRenderer): THREE.WebGLCubeRenderTarget {
  const target = new THREE.WebGLCubeRenderTarget(NEBULA_FACE, {
    // Half float: at these light levels eight bits would show as banding.
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
  });
  const material = new THREE.ShaderMaterial({
    uniforms: { uNoise: { value: noiseTexture() } },
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: BAKE_FRAGMENT,
  });
  const geometry = new THREE.BoxGeometry(2, 2, 2);
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(geometry, material));
  new THREE.CubeCamera(0.1, 10, target).update(renderer, scene);
  geometry.dispose();
  material.dispose();
  skyUniforms.uNebula.value = target.texture as THREE.CubeTexture;
  return target;
}

/**
 * Full-screen background. The view ray is recovered from the projection
 * matrix, so off-centre (panel-shifted, stereo) projections work unchanged;
 * an orthographic camera has parallel rays, so it borrows a 50° field.
 */
export function createSkyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    toneMapped: true,
    uniforms: skyUniforms,
    vertexShader: /* glsl */ `
      varying vec3 vRay;
      void main() {
        vec3 view;
        if (projectionMatrix[2][3] < -0.5) {
          view = vec3(
            (position.x + projectionMatrix[2][0]) / projectionMatrix[0][0],
            (position.y + projectionMatrix[2][1]) / projectionMatrix[1][1],
            -1.0);
        } else {
          float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
          view = vec3(position.x * aspect * 0.4663, position.y * 0.4663, -1.0);
        }
        vRay = transpose(mat3(viewMatrix)) * view;
        gl_Position = vec4(position.xy, 1.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vRay;
      ${SKY_GLSL}
      void main() {
        gl_FragColor = vec4(skyColor(normalize(vRay)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}
