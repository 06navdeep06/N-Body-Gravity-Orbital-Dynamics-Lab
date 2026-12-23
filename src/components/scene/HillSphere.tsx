"use client";

/**
 * The outline of each body's Hill sphere, inside which it can hold on to
 * moons of its own. Drawn as the silhouette the sphere would have.
 */

import * as THREE from "three";
import { dominantBody, inferPrimaryBody } from "@/lib/physics/orbital-elements";
import { hillSphereRadius } from "@/lib/physics/tidal";
import { useSimulationStore } from "@/lib/stores/simulation-store";
import { LineLayer, type Pen } from "./LineLayer";

const MAX_SPHERES = 40;
const SEGMENTS = 96;

const right = new THREE.Vector3();
const up = new THREE.Vector3();
const forward = new THREE.Vector3();

function drawSpheres(pen: Pen, camera: THREE.Camera): void {
  const { bodies } = useSimulationStore.getState().system;
  const primary = inferPrimaryBody(bodies);
  if (!primary) return;
  camera.matrixWorld.extractBasis(right, up, forward);
  bodies
    .filter((b) => b.id !== primary.id)
    .slice(0, MAX_SPHERES)
    .forEach((body) => {
      const radius = hillSphereRadius(body, dominantBody(body, bodies, primary));
      if (radius <= 0) return;
      pen.color(body.color, 0.75);
      pen.circle(body.position, radius, right, up, SEGMENTS, true);
    });
}

export function HillSphere() {
  const show = useSimulationStore((s) => s.showHillSpheres);
  return show ? <LineLayer capacity={(MAX_SPHERES * SEGMENTS) / 2} draw={drawSpheres} /> : null;
}
