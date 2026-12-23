/** Shaders for a star: its convecting surface and the corona around it. */

import * as THREE from "three";
import { NOISE_GLSL, noiseTexture } from "./noise-texture";

/**
 * Granulated photosphere with limb darkening, brighter than 1 at the centre so
 * the bloom pass picks it up while the limb keeps its colour.
 */
export function createStarMaterial(color: THREE.ColorRepresentation): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    // Opaque, but sorted with the transparent things so that it can be drawn
    // after a black hole's lens.
    transparent: true,
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uNoise: { value: noiseTexture() } },
    vertexShader: /* glsl */ `
      varying vec3 vLocal;
      varying vec3 vNormalView;
      varying vec3 vToCamera;
      void main() {
        vLocal = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalMatrix * normal;
        vToCamera = isOrthographic ? vec3(0.0, 0.0, 1.0) : -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime;
      varying vec3 vLocal;
      varying vec3 vNormalView;
      varying vec3 vToCamera;
      ${NOISE_GLSL}
      void main() {
        vec3 p = normalize(vLocal);
        float mu = clamp(dot(normalize(vNormalView), normalize(vToCamera)), 0.0, 1.0);

        // Convection cells: folded noise gives bright centres and dark lanes.
        vec3 drift = vec3(0.0, uTime * 0.03, uTime * 0.02);
        float cells = abs(noise(p * 11.0 + drift) * 2.0 - 1.0) * 0.6
                    + abs(noise(p * 25.0 - drift * 1.7) * 2.0 - 1.0) * 0.4;
        float broad = noise(p * 2.6 + drift * 0.5);
        float spots = smoothstep(0.66, 0.92, noise(p * 3.4 + 7.0 + drift * 0.3));

        float heat = 0.80 + 0.36 * (1.0 - cells) + 0.24 * (broad - 0.5) - 0.26 * spots;
        // Solar limb darkening; the limb is also cooler, so it reddens.
        float limb = 1.0 - 0.62 * (1.0 - mu);
        vec3 hot = mix(uColor, vec3(1.0), 0.38);
        vec3 cool = uColor * vec3(1.0, 0.62, 0.38);
        vec3 color = mix(cool, hot, clamp(heat * limb, 0.0, 1.0));
        gl_FragColor = vec4(color * heat * limb * 1.6, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/** Radius of the corona billboard, in stellar radii. */
export const CORONA_SCALE = 5;

/** Camera-facing additive glow with faint streamers. */
export function createCoronaMaterial(color: THREE.ColorRepresentation): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uTime: { value: 0 }, uNoise: { value: noiseTexture() },
      uRadius: { value: 1 },
    },
    vertexShader: /* glsl */ `
      uniform float uRadius;
      varying vec2 vPlane;
      void main() {
        vPlane = position.xy * ${CORONA_SCALE.toFixed(1)};
        vec4 centre = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        gl_Position = projectionMatrix * (centre + vec4(vPlane * uRadius, 0.0, 0.0));
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime;
      varying vec2 vPlane;
      ${NOISE_GLSL}
      void main() {
        float r = length(vPlane);
        float edge = 1.0 - smoothstep(${(CORONA_SCALE * 0.45).toFixed(2)}, ${CORONA_SCALE.toFixed(1)}, r);
        vec2 dir = vPlane / max(r, 1e-4);
        float streamers = noise(vec3(dir * 3.2, uTime * 0.05)) * 0.6
                        + noise(vec3(dir * 8.0, uTime * 0.08 + 4.0)) * 0.4;
        float above = max(r - 0.94, 0.0);
        float glow = exp(-above * 5.0) * 0.75
                   + exp(-above * 1.5) * 0.24 * (0.45 + 1.1 * streamers);
        gl_FragColor = vec4(uColor * glow * edge, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}
