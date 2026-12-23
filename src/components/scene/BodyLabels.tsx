"use client";

/**
 * Names beside bodies, and the reticle around the selected one.
 *
 * Real DOM rather than sprites: text stays crisp, and each label is a button,
 * so a planet two pixels wide still has a target you can hit. Positions are
 * written straight to `style.transform` from the frame loop; React only runs
 * when the set of bodies changes.
 */

import { useFrame } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { CelestialBody } from "@/lib/physics/types";
import { topologySignature } from "@/lib/render/body-roles";
import { getLabelLayer } from "@/lib/render/label-layer";
import { useSimulationStore } from "@/lib/stores/simulation-store";

const MAX_LABELS = 18;
/** Clear space demanded around a label, in pixels. */
const GAP = 4;
const LABEL_HEIGHT = 18;

interface Label {
  id: string;
  element: HTMLButtonElement;
  width: number;
}

const projected = new THREE.Vector3();

function moveLabel({ style }: HTMLElement, visible: boolean, x: number, y: number): void {
  if (visible) style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
  style.opacity = visible ? "1" : "0";
  style.pointerEvents = visible ? "auto" : "none";
}

/** Heaviest named bodies; swarms and debris are never labelled individually. */
function labelledBodies(bodies: readonly CelestialBody[]): CelestialBody[] {
  const candidates = bodies.filter((b) => !b.isLuminous && !b.isFragment);
  candidates.sort((a, b) => b.mass - a.mass);
  // In a crowd, only bodies that stand out from it are worth naming.
  const limit = candidates.length > 30 ? 4 : MAX_LABELS;
  return candidates.slice(0, limit);
}

export function BodyLabels() {
  const topology = useSimulationStore((s) => topologySignature(s.system.bodies));
  const showLabels = useSimulationStore((s) => s.showLabels);
  const selectedBodyId = useSimulationStore((s) => s.selectedBodyId);
  const labels = useRef<Label[]>([]);
  const reticle = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const layer = getLabelLayer();
    if (!layer) return;
    const element = document.createElement("div");
    element.className = "body-reticle";
    element.setAttribute("aria-hidden", "true");
    layer.append(element);
    reticle.current = element;
    return () => {
      element.remove();
      reticle.current = null;
    };
  }, []);

  useEffect(() => {
    const layer = getLabelLayer();
    if (!layer || !showLabels) return;
    const { bodies } = useSimulationStore.getState().system;
    const chosen = labelledBodies(bodies);
    const selected = bodies.find((b) => b.id === selectedBodyId);
    if (selected && !chosen.includes(selected)) chosen.unshift(selected);

    const created = chosen.map((body) => {
      const element = document.createElement("button");
      element.type = "button";
      element.className = "body-label";
      element.textContent = body.name;
      element.tabIndex = -1; // the Bodies list is the keyboard route
      element.dataset.selected = String(body.id === selectedBodyId);
      element.addEventListener("click", () =>
        useSimulationStore.getState().selectBody(body.id)
      );
      layer.append(element);
      return { id: body.id, element, width: element.offsetWidth };
    });
    labels.current = created;
    return () => {
      for (const label of created) label.element.remove();
      labels.current = [];
    };
  }, [topology, showLabels, selectedBodyId]);

  useFrame(({ camera, size }) => {
    const { system, visualRadiusScale, maxDisplayRadius } = useSimulationStore.getState();
    const byId = new Map(system.bodies.map((b) => [b.id, b] as const));

    /** Screen position and apparent radius, or null when out of view. */
    const place = (body: CelestialBody) => {
      projected.set(body.position.x, body.position.y, body.position.z).project(camera);
      if (projected.z > 1 || projected.z < -1) return null;
      const x = (projected.x * 0.5 + 0.5) * size.width;
      const y = (-projected.y * 0.5 + 0.5) * size.height;
      let r = body.radius * visualRadiusScale;
      if (maxDisplayRadius > 0) r = Math.min(r, maxDisplayRadius);
      const depth =
        camera instanceof THREE.PerspectiveCamera
          ? camera.position.distanceTo(projected.set(body.position.x, body.position.y, body.position.z))
          : 1;
      const radius = (r * camera.projectionMatrix.elements[5]! * size.height) / 2 / Math.max(depth, 1e-9);
      return { x, y, radius };
    };

    const taken: { x: number; y: number; w: number }[] = [];
    for (const { id, element, width } of labels.current) {
      const body = byId.get(id);
      const at = body ? place(body) : null;
      let x = 0;
      let y = 0;
      let visible = at !== null && at.x > -40 && at.x < size.width && at.y > 0 && at.y < size.height;
      if (at && visible) {
        // A hole's shadow is wider than its horizon; keep the name clear of it.
        const clear = Math.min(at.radius * (body!.isBlackHole ? 3 : 1), 260) * 0.72;
        x = at.x + clear + 8;
        y = at.y - clear - LABEL_HEIGHT;
        // Heaviest first, so a moon gives way to its planet, not the reverse.
        visible = !taken.some(
          (t) =>
            x < t.x + t.w + GAP && x + width + GAP > t.x && Math.abs(y - t.y) < LABEL_HEIGHT + GAP
        );
        if (visible) taken.push({ x, y, w: width });
      }
      moveLabel(element, visible, x, y);
    }

    const ring = reticle.current;
    if (ring) {
      const { selectedBodyId: id } = useSimulationStore.getState();
      const body = id ? byId.get(id) : undefined;
      const at = body ? place(body) : null;
      if (at) {
        const diameter = Math.max(26, at.radius * 2 + 18);
        ring.style.transform = `translate3d(${(at.x - diameter / 2).toFixed(1)}px, ${(at.y - diameter / 2).toFixed(1)}px, 0)`;
        ring.style.width = ring.style.height = `${diameter.toFixed(1)}px`;
      }
      ring.style.opacity = at ? "1" : "0";
    }
  });

  return null;
}
