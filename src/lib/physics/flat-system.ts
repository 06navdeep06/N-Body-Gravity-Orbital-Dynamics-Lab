/**
 * Struct-of-arrays direct-summation integrator.
 *
 * Same physics as `stepRK4` + `calculateAccelerations`, term for term, but on
 * flat Float64Arrays that are allocated once per batch, so a step produces
 * no garbage. Measured in Node, per step: 0.24 ms at 120 bodies and 2.2 ms at
 * 360, against 2.1 ms and 11.7 ms for the Barnes-Hut octree.
 *
 * `stepRK4` stays as the readable reference implementation; the tests hold
 * the two to agreement at rounding level.
 */

import type { CelestialBody, EnergyMetrics, SystemState } from "./types";

/**
 * Body count above which the Barnes-Hut octree beats this integrator.
 * Below it the octree is slower *and* less accurate, so the worker uses direct
 * summation even when the octree is enabled.
 */
export const OCTREE_CROSSOVER = 4500;

/** Bound once: this is called for every pair, four times per step. */
const sqrt = Math.sqrt;

export class FlatSystem {
  readonly n: number;
  private readonly source: SystemState;
  private readonly mass: Float64Array;
  private readonly radius: Float64Array;
  private readonly fixed: Uint8Array;
  private readonly pos: Float64Array;
  private readonly vel: Float64Array;

  // RK4 scratch: trial state, stage acceleration, and the weighted sums.
  private readonly trialPos: Float64Array;
  private readonly trialVel: Float64Array;
  private readonly acc: Float64Array;
  private readonly sumPos: Float64Array;
  private readonly sumVel: Float64Array;

  constructor(state: SystemState) {
    const n = state.bodies.length;
    this.n = n;
    this.source = state;
    this.mass = new Float64Array(n);
    this.radius = new Float64Array(n);
    this.fixed = new Uint8Array(n);
    this.pos = new Float64Array(n * 3);
    this.vel = new Float64Array(n * 3);
    this.trialPos = new Float64Array(n * 3);
    this.trialVel = new Float64Array(n * 3);
    this.acc = new Float64Array(n * 3);
    this.sumPos = new Float64Array(n * 3);
    this.sumVel = new Float64Array(n * 3);

    for (let i = 0; i < n; i++) {
      const body = state.bodies[i]!;
      this.mass[i] = body.mass;
      this.radius[i] = body.radius;
      this.fixed[i] = body.isFixed ? 1 : 0;
      this.pos[i * 3] = body.position.x;
      this.pos[i * 3 + 1] = body.position.y;
      this.pos[i * 3 + 2] = body.position.z;
      this.vel[i * 3] = body.velocity.x;
      this.vel[i * 3 + 1] = body.velocity.y;
      this.vel[i * 3 + 2] = body.velocity.z;
    }
  }

  /** Softened Newtonian acceleration at `p`, written into `this.acc`. */
  private accelerate(p: Float64Array): void {
    const { n, mass, acc } = this;
    const { G, softening } = this.source;
    const eps2 = softening * softening;
    acc.fill(0);

    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      const xi = p[i3]!;
      const yi = p[i3 + 1]!;
      const zi = p[i3 + 2]!;
      const mi = mass[i]!;
      let ax = 0;
      let ay = 0;
      let az = 0;

      for (let j = i + 1; j < n; j++) {
        const j3 = j * 3;
        const dx = p[j3]! - xi;
        const dy = p[j3 + 1]! - yi;
        const dz = p[j3 + 2]! - zi;
        const distSq = dx * dx + dy * dy + dz * dz + eps2;
        const s = G / (distSq * sqrt(distSq));
        const mj = mass[j]! * s;
        const mis = mi * s;
        ax += dx * mj;
        ay += dy * mj;
        az += dz * mj;
        // Newton's third law: the pair is evaluated once.
        acc[j3] = acc[j3]! - dx * mis;
        acc[j3 + 1] = acc[j3 + 1]! - dy * mis;
        acc[j3 + 2] = acc[j3 + 2]! - dz * mis;
      }

      acc[i3] = acc[i3]! + ax;
      acc[i3 + 1] = acc[i3 + 1]! + ay;
      acc[i3 + 2] = acc[i3 + 2]! + az;
    }
  }

  /** Advances the system by one classical RK4 step. */
  step(dt: number): void {
    const { n, pos, vel, trialPos, trialVel, acc, sumPos, sumVel, fixed } = this;
    const size = n * 3;

    trialPos.set(pos);
    trialVel.set(vel);
    sumPos.fill(0);
    sumVel.fill(0);

    for (let stage = 0; stage < 4; stage++) {
      this.accelerate(trialPos);
      const weight = stage === 0 || stage === 3 ? 1 : 2;
      const offset = stage === 2 ? dt : dt / 2; // offset to the *next* stage

      for (let k = 0; k < size; k++) {
        const v = trialVel[k]!;
        const a = acc[k]!;
        sumPos[k] = sumPos[k]! + v * weight;
        sumVel[k] = sumVel[k]! + a * weight;
        if (stage < 3 && fixed[(k / 3) | 0] === 0) {
          trialPos[k] = pos[k]! + v * offset;
          trialVel[k] = vel[k]! + a * offset;
        }
      }
    }

    const h = dt / 6;
    for (let i = 0; i < n; i++) {
      if (fixed[i] === 1) continue;
      for (let k = i * 3; k < i * 3 + 3; k++) {
        pos[k] = pos[k]! + sumPos[k]! * h;
        vel[k] = vel[k]! + sumVel[k]! * h;
      }
    }
  }

  /**
   * True when any two bodies overlap. A cheap gate: only when it fires does
   * the caller pay to materialise body objects and run the merge logic.
   */
  hasOverlap(): boolean {
    const { n, pos, radius } = this;
    for (let i = 0; i < n; i++) {
      const xi = pos[i * 3]!;
      const yi = pos[i * 3 + 1]!;
      const zi = pos[i * 3 + 2]!;
      const ri = radius[i]!;
      for (let j = i + 1; j < n; j++) {
        const dx = pos[j * 3]! - xi;
        const dy = pos[j * 3 + 1]! - yi;
        const dz = pos[j * 3 + 2]! - zi;
        const reach = ri + radius[j]!;
        if (dx * dx + dy * dy + dz * dz < reach * reach) return true;
      }
    }
    return false;
  }

  /** Same quantities as `calculateEnergyMetrics`, without the allocations. */
  energy(): EnergyMetrics {
    const { n, pos, vel, mass } = this;
    const { G, softening } = this.source;
    const eps2 = softening * softening;
    let kinetic = 0;
    let potential = 0;
    let lx = 0;
    let ly = 0;
    let lz = 0;

    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      const m = mass[i]!;
      const x = pos[i3]!;
      const y = pos[i3 + 1]!;
      const z = pos[i3 + 2]!;
      const vx = vel[i3]!;
      const vy = vel[i3 + 1]!;
      const vz = vel[i3 + 2]!;
      kinetic += 0.5 * m * (vx * vx + vy * vy + vz * vz);
      lx += m * (y * vz - z * vy);
      ly += m * (z * vx - x * vz);
      lz += m * (x * vy - y * vx);

      for (let j = i + 1; j < n; j++) {
        const dx = pos[j * 3]! - x;
        const dy = pos[j * 3 + 1]! - y;
        const dz = pos[j * 3 + 2]! - z;
        potential -= (G * m * mass[j]!) / sqrt(dx * dx + dy * dy + dz * dz + eps2);
      }
    }

    return {
      kineticEnergy: kinetic,
      potentialEnergy: potential,
      totalEnergy: kinetic + potential,
      angularMomentum: { x: lx, y: ly, z: lz },
    };
  }

  /** Writes the integrated positions and velocities back to body objects. */
  toState(): SystemState {
    const { pos, vel, fixed } = this;
    const bodies: CelestialBody[] = this.source.bodies.map((body, i) =>
      fixed[i] === 1
        ? body
        : {
            ...body,
            position: { x: pos[i * 3]!, y: pos[i * 3 + 1]!, z: pos[i * 3 + 2]! },
            velocity: { x: vel[i * 3]!, y: vel[i * 3 + 1]!, z: vel[i * 3 + 2]! },
          }
    );
    return { ...this.source, bodies };
  }
}
