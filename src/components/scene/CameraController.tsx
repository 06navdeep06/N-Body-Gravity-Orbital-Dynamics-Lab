"use client";

/**
 * Single owner of all camera behaviour.
 *
 * Opening a scene frames it: the camera is placed so the scenario's stated
 * radius fits the part of the canvas no panel covers, then eases in over the
 * last stretch. Everything distance-like (clip planes, zoom limits, follow
 * distance) derives from that radius, because scenes range from 1 unit across
 * to several hundred.
 *
 * - free:       OrbitControls.
 * - follow:     OrbitControls riding along with the selected body.
 * - topdown:    orthographic, straight down.
 * - flyby:      a fixed vantage point that keeps aiming at the body.
 * - corotating: turns with the selected body's orbit, so it appears frozen.
 * - dolly:      a slow automated circuit of the system.
 */

import { OrbitControls, OrthographicCamera, PerspectiveCamera } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import * as THREE from "three";
import { inferPrimaryBody } from "@/lib/physics/orbital-elements";
import type { CelestialBody } from "@/lib/physics/types";
import { fitDistance, frameBodies } from "@/lib/render/framing";
import { dominantStar } from "@/lib/render/lighting";
import { useA11yStore } from "@/lib/stores/a11y-store";
import { useSimulationStore } from "@/lib/stores/simulation-store";
import { useUiStore } from "@/lib/stores/ui-store";

const FOV = 45;
const DEFAULT_ELEVATION = 32;
const DEFAULT_AZIMUTH = 60;
/** Exponential easing rate for mode changes; higher is snappier. */
const EASE_RATE = 3.2;
/** Opening move: start this much further out and settle over INTRO_SECONDS. */
const INTRO_PULLBACK = 1.45;
const INTRO_SECONDS = 2.2;

const desired = new THREE.Vector3();
const desiredTarget = new THREE.Vector3();
const offset = new THREE.Vector3();
const bodyPosition = new THREE.Vector3();
const towardsLight = new THREE.Vector3();
const axis = new THREE.Vector3();
const DAY_SIDE_ANGLE = THREE.MathUtils.degToRad(50);

interface Intro {
  startedAt: number | null;
  direction: THREE.Vector3;
  distance: number;
  target: THREE.Vector3;
}

function displayRadius(body: CelestialBody): number {
  const { visualRadiusScale, maxDisplayRadius } = useSimulationStore.getState();
  const scaled = body.radius * visualRadiusScale;
  return maxDisplayRadius > 0 ? Math.min(scaled, maxDisplayRadius) : scaled;
}

export function CameraController() {
  const cameraMode = useSimulationStore((s) => s.cameraMode);
  const sceneEpoch = useSimulationStore((s) => s.sceneEpoch);
  const size = useThree((s) => s.size);

  // State rather than a ref: OrbitControls needs the instance as a prop.
  const [perspective, setPerspective] = useState<THREE.PerspectiveCamera | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const attachCamera = useCallback((camera: THREE.PerspectiveCamera | null) => {
    cameraRef.current = camera;
    setPerspective(camera);
  }, []);
  const orthographicRef = useRef<THREE.OrthographicCamera>(null);
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);

  /** Radius the current scene was framed to; the unit for everything below. */
  const sceneRadius = useRef(30);
  const sceneCenter = useRef(new THREE.Vector3());
  const framedEpoch = useRef(-1);
  const intro = useRef<Intro | null>(null);
  const shift = useRef({ x: 0, y: 0 });
  const lastMode = useRef(cameraMode);
  const flybyAnchor = useRef<THREE.Vector3 | null>(null);
  /** Followed body's position last frame, so its motion can be passed on. */
  const followed = useRef<{ id: string; position: THREE.Vector3 } | null>(null);
  /** Remaining glide towards a newly followed body, in seconds. */
  const approach = useRef<{ offset: THREE.Vector3; remaining: number } | null>(null);

  // Touching the scene takes over from the opening move at once.
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    const cancel = () => {
      intro.current = null;
    };
    controls.addEventListener("start", cancel);
    return () => controls.removeEventListener("start", cancel);
  }, [perspective]);

  useFrame(({ clock, gl }, delta) => {
    // In a headset, the headset is the camera.
    if (gl.xr.isPresenting) return;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;

    const state = useSimulationStore.getState();
    const { system, selectedBodyId, view } = state;
    const { insets } = useUiStore.getState();
    const reducedMotion = useA11yStore.getState().reducedMotion;
    const ease = 1 - Math.exp(-EASE_RATE * delta);

    // --- Keep the scene centred in the area the panels leave free ----------
    const wantX = (insets.right - insets.left) / 2;
    const wantY = (insets.bottom - insets.top) / 2;
    const slide = reducedMotion ? 1 : 1 - Math.exp(-9 * delta);
    shift.current.x += (wantX - shift.current.x) * slide;
    shift.current.y += (wantY - shift.current.y) * slide;
    for (const cam of [camera, orthographicRef.current]) {
      cam?.setViewOffset(
        size.width,
        size.height,
        shift.current.x,
        shift.current.y,
        size.width,
        size.height
      );
    }
    const freeWidth = Math.max(size.width - insets.left - insets.right, size.width * 0.3);
    const freeHeight = Math.max(size.height - insets.top - insets.bottom, size.height * 0.3);

    // --- Frame a newly opened scene ----------------------------------------
    if (framedEpoch.current !== sceneEpoch && system.bodies.length > 0) {
      framedEpoch.current = sceneEpoch;
      const auto = frameBodies(system.bodies);
      const radius = view?.radius ?? auto.radius;
      if (view) sceneCenter.current.set(0, 0, 0);
      else sceneCenter.current.set(auto.center.x, auto.center.y, auto.center.z);
      sceneRadius.current = radius;

      const elevation = THREE.MathUtils.degToRad(view?.elevation ?? DEFAULT_ELEVATION);
      const azimuth = THREE.MathUtils.degToRad(view?.azimuth ?? DEFAULT_AZIMUTH);
      const distance = fitDistance({
        radius,
        elevation,
        fov: THREE.MathUtils.degToRad(FOV),
        width: size.width,
        height: size.height,
        freeWidth,
        freeHeight,
      });
      const direction = new THREE.Vector3(
        Math.cos(elevation) * Math.cos(azimuth),
        Math.sin(elevation),
        Math.cos(elevation) * Math.sin(azimuth)
      );
      intro.current = { startedAt: null, direction, distance, target: sceneCenter.current.clone() };

      camera.near = radius * 2e-3;
      camera.far = radius * 400;
      camera.updateProjectionMatrix();
      controls.minDistance = radius * 0.01;
      controls.maxDistance = radius * 60;
    }

    if (intro.current && cameraMode === "free") {
      const move = intro.current;
      move.startedAt ??= clock.elapsedTime;
      const t = reducedMotion
        ? 1
        : Math.min(1, (clock.elapsedTime - move.startedAt) / INTRO_SECONDS);
      const settled = 1 - Math.pow(1 - t, 4);
      const distance = move.distance * (INTRO_PULLBACK + (1 - INTRO_PULLBACK) * settled);
      camera.position.copy(move.target).addScaledVector(move.direction, distance);
      controls.target.copy(move.target);
      controls.update();
      if (t >= 1) intro.current = null;
      return;
    }

    if (lastMode.current !== cameraMode) {
      lastMode.current = cameraMode;
      flybyAnchor.current = null;
      followed.current = null;
      intro.current = null;
    }

    const selected = selectedBodyId
      ? system.bodies.find((b) => b.id === selectedBodyId)
      : undefined;
    const radius = sceneRadius.current;
    const center = sceneCenter.current;

    switch (cameraMode) {
      case "free":
        return;

      case "follow": {
        if (!selected) {
          // The body merged or was removed; stay where we are, hand control back.
          state.setCameraMode("free");
          return;
        }
        bodyPosition.set(selected.position.x, selected.position.y, selected.position.z);
        if (followed.current?.id !== selected.id) {
          followed.current = { id: selected.id, position: bodyPosition.clone() };
          offset.copy(camera.position).sub(controls.target).normalize();
          const star = dominantStar(system.bodies);
          if (star && star.id !== selected.id) {
            // Arrive over the day side: from wherever the camera is, swing to
            // within 50 degrees of the direction the light comes from.
            towardsLight.copy(star.position as THREE.Vector3).sub(bodyPosition).normalize();
            const angle = offset.angleTo(towardsLight);
            if (angle > DAY_SIDE_ANGLE) {
              axis.crossVectors(towardsLight, offset);
              if (axis.lengthSq() < 1e-6) axis.set(0, 1, 0);
              offset.copy(towardsLight).applyAxisAngle(axis.normalize(), DAY_SIDE_ANGLE);
            }
          }
          const close = Math.max(displayRadius(selected) * 9, radius * 0.12);
          intro.current = null;
          approach.current = { offset: offset.multiplyScalar(close).clone(), remaining: 1.6 };
        }
        // Ride along: apply the body's own motion to camera and target, which
        // leaves the user's orbiting and zooming untouched.
        offset.copy(bodyPosition).sub(followed.current.position);
        followed.current.position.copy(bodyPosition);
        camera.position.add(offset);
        controls.target.add(offset);
        controls.target.lerp(bodyPosition, ease);
        if (approach.current && approach.current.remaining > 0) {
          approach.current.remaining -= delta;
          desired.copy(bodyPosition).add(approach.current.offset);
          camera.position.lerp(desired, ease);
        }
        controls.update();
        return;
      }

      case "topdown": {
        const ortho = orthographicRef.current;
        if (!ortho) return;
        ortho.position.set(center.x, center.y + radius * 20, center.z + radius * 1e-4);
        ortho.near = radius * 0.01;
        ortho.far = radius * 60;
        ortho.zoom = Math.min(freeWidth, freeHeight) / (2 * radius * 1.12);
        ortho.lookAt(center);
        ortho.updateProjectionMatrix();
        return;
      }

      case "flyby": {
        if (!selected) return;
        bodyPosition.set(selected.position.x, selected.position.y, selected.position.z);
        if (!flybyAnchor.current) {
          const away = radius * 0.28;
          flybyAnchor.current = bodyPosition.clone().add(offset.set(away, away * 0.4, away));
        }
        desired.copy(flybyAnchor.current);
        desiredTarget.copy(bodyPosition);
        break;
      }

      case "corotating": {
        if (!selected) return;
        const primary = inferPrimaryBody(system.bodies);
        if (!primary || primary.id === selected.id) return;
        const dx = selected.position.x - primary.position.x;
        const dz = selected.position.z - primary.position.z;
        const r = Math.hypot(dx, dz);
        const phi = Math.atan2(dz, dx);
        const reach = r * 2.3 + displayRadius(selected) * 4;
        desired.set(
          primary.position.x + reach * Math.cos(phi),
          primary.position.y + r * 1.1,
          primary.position.z + reach * Math.sin(phi)
        );
        desiredTarget.set(primary.position.x, primary.position.y, primary.position.z);
        break;
      }

      case "dolly": {
        const time = clock.elapsedTime;
        const angle = time * 0.09;
        const distance = radius * (2.5 + 0.55 * Math.sin(time * 0.17));
        const height = radius * (0.85 + 0.55 * Math.sin(time * 0.11));
        desired.set(
          center.x + distance * Math.cos(angle),
          center.y + height,
          center.z + distance * Math.sin(angle)
        );
        desiredTarget.copy(center);
        break;
      }
    }

    camera.position.lerp(desired, ease);
    controls.target.lerp(desiredTarget, ease);
    camera.lookAt(controls.target);
  });

  const isOrtho = cameraMode === "topdown";
  const steerable = cameraMode === "free" || cameraMode === "follow";

  return (
    <>
      <PerspectiveCamera ref={attachCamera} makeDefault={!isOrtho} fov={FOV} />
      <OrthographicCamera ref={orthographicRef} makeDefault={isOrtho} />
      <OrbitControls
        ref={controlsRef}
        // Always steers the perspective camera, even while the orthographic
        // one is showing, so leaving top-down returns to the same viewpoint.
        camera={perspective ?? undefined}
        enabled={steerable}
        enableDamping
        dampingFactor={0.08}
        makeDefault
      />
    </>
  );
}
