/**
 * Lattice noise as a 3D texture.
 *
 * The usual GLSL value noise hashes eight lattice corners per call. Direct3D's
 * shader compiler inlines and unrolls all of it, and a surface shader with a
 * few octaves took over forty seconds to compile. A tiling volume of random
 * values makes each call one filtered fetch.
 */

import * as THREE from "three";

const SIZE = 64;

let volume: THREE.Data3DTexture | null = null;

function buildVolume(): THREE.Data3DTexture {
  const data = new Uint8Array(SIZE ** 3 * 4);
  let state = 0x9e3779b9;
  for (let i = 0; i < data.length; i++) {
    // xorshift32: fixed seed, so every visit paints the same worlds.
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    data[i] = state >>> 24;
  }
  const texture = new THREE.Data3DTexture(data, SIZE, SIZE, SIZE);
  texture.format = THREE.RGBAFormat;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

export function noiseTexture(): THREE.Data3DTexture {
  volume ??= buildVolume();
  return volume;
}

/** `noise(p)` in [0,1] and `lattice(cell)`, four random values per integer cell. */
export const NOISE_GLSL = /* glsl */ `
  uniform highp sampler3D uNoise;

  vec4 lattice(vec3 cell) {
    return textureLod(uNoise, (cell + 0.5) / ${SIZE}.0, 0.0);
  }
  float noise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = p - i;
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return textureLod(uNoise, (i + f + 0.5) / ${SIZE}.0, 0.0).x;
  }
`;
