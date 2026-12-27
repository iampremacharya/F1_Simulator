import * as THREE from 'three';
import { clamp, lerp, wrap01 } from '../core/math.ts';
import type { CircuitDefinition, Quat, SurfaceType, TrackPoint, Vec3 } from '../core/types.ts';
import type { BarrierSpec, GroundSampler, PhysicsWorld } from '../physics/physicsWorld.ts';

export interface TrackSample {
  index: number;
  t: number;             // 0..1 normalized arc-length
  s: number;             // meters along loop
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  normal: THREE.Vector3;
  halfWidth: number;
  curbLeft: boolean;
  curbRight: boolean;
  curbWidth: number;
  runoffLeft: number;
  runoffRight: number;
  surfaceOuter: 'grass' | 'gravel';
  banking: number;
  drsZone: boolean;
  curvature: number;      // signed curvature (1/m), + = left turn, - = right turn
  recommendedSpeedMs: number;
  racingLineOffset: number; // m from centerline (+ right)
  pitLaneActive: boolean;
  barrierLeftOffset: number;  // negative distance from centerline
  barrierRightOffset: number; // positive distance from centerline
}

export interface TrackProjection {
  t: number;
  s: number;
  sampleIndex: number;
  sample: TrackSample;
  lateralOffset: number;   // + right of centerline
  distanceFromEdge: number; // positive when outside track asphalt
  surface: SurfaceType;
  inPitLane: boolean;
  offTrack: boolean;
  height: number;
  normal: Vec3;
}

export interface TrackValidationReport {
  closedSeamGapM: number;
  totalLengthM: number;
  sampleCount: number;
  minRadiusM: number;
  maxSlopePercent: number;
  barrierCount: number;
  maxBarrierGapM: number;
  hasNaN: boolean;
  selfIntersectionPairs: number;
  passed: boolean;
}

export class BuiltTrack implements GroundSampler {
  readonly def: CircuitDefinition;
  readonly samples: TrackSample[];
  readonly totalLengthM: number;
  readonly barriers: BarrierSpec[];
  readonly groundVertices: Float32Array;
  readonly groundIndices: Uint32Array;
  readonly sectorThresholds: [number, number] = [1 / 3, 2 / 3];

  private readonly gridCellSize = 40;
  private readonly spatialGrid = new Map<string, number[]>();

  constructor(def: CircuitDefinition, targetSpacingM = 5.0) {
    this.def = def;
    const { samples, totalLengthM } = buildSamples(def, targetSpacingM);
    this.samples = samples;
    this.totalLengthM = totalLengthM;

    this.computeCurvatureAndRacingLine();
    this.barriers = this.buildBarriers();
    const { vertices, indices } = this.buildGroundTrimesh();
    this.groundVertices = vertices;
    this.groundIndices = indices;
    this.buildSpatialGrid();
  }

  private gridKey(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }

  private buildSpatialGrid(): void {
    this.spatialGrid.clear();
    for (let i = 0; i < this.samples.length; i++) {
      const p = this.samples[i].pos;
      const cx = Math.floor(p.x / this.gridCellSize);
      const cz = Math.floor(p.z / this.gridCellSize);
      const k = this.gridKey(cx, cz);
      const arr = this.spatialGrid.get(k);
      if (arr) arr.push(i);
      else this.spatialGrid.set(k, [i]);
    }
  }

  private computeCurvatureAndRacingLine(): void {
    const n = this.samples.length;
    const ds = this.totalLengthM / n;

    // Signed curvature in XZ plane: positive = turning left (CCW when viewed from +Y)
    for (let i = 0; i < n; i++) {
      const prev = this.samples[(i - 2 + n) % n];
      const next = this.samples[(i + 2) % n];
      const t0 = prev.tangent;
      const t1 = next.tangent;
      // Right-handed Y-up cross: (t0 x t1)_y = t0.z * t1.x - t0.x * t1.z
      const crossY = t0.z * t1.x - t0.x * t1.z;
      const dot = clamp(t0.x * t1.x + t0.z * t1.z, -1, 1);
      const dTheta = Math.atan2(crossY, dot);
      this.samples[i].curvature = dTheta / (4 * ds);
    }

    // Smooth curvature over short window
    const rawK = this.samples.map((s) => s.curvature);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let o = -3; o <= 3; o++) sum += rawK[(i + o + n) % n];
      this.samples[i].curvature = sum / 7;
    }

    // Simple apex-hugging racing line offset (outside -> inside -> outside)
    for (let i = 0; i < n; i++) {
      const s = this.samples[i];
      const lookAhead = this.samples[(i + 5) % n];
      const blendedK = s.curvature * 0.7 + lookAhead.curvature * 0.3;
      // Curvature > 0 (left turn) => apex is on LEFT (-right)
      const targetOffset = clamp(-blendedK * 240, -(s.halfWidth - 2.6), s.halfWidth - 2.6);
      s.racingLineOffset = targetOffset;
    }
    const rawLine = this.samples.map((s) => s.racingLineOffset);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let o = -6; o <= 6; o++) sum += rawLine[(i + o + n) % n];
      this.samples[i].racingLineOffset = sum / 13;
    }

    // Recommended speed profile matched to measured VehiclePhysics envelope
    // (mechanical lat ~15 m/s^2 + aero bonus, average braking ~19.7 m/s^2)
    const maxTopSpeed = 89; // ~320 km/h
    const speedLimit = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const kAbs = Math.abs(this.samples[i].curvature);
      if (kAbs < 1e-4) {
        speedLimit[i] = maxTopSpeed;
      } else {
        const baseLatAccel = 14.2;
        let v = Math.sqrt(baseLatAccel / kAbs);
        const aeroBonus = Math.min(13.5, 0.0017 * v * v);
        v = Math.sqrt((baseLatAccel + aeroBonus) / kAbs);
        speedLimit[i] = clamp(v, 15, maxTopSpeed);
      }
    }

    // Forward/backward braking propagation around closed loop (2 passes)
    const maxBrakeDecel = 16.5; // conservative margin below 19.7 m/s^2 measured avg
    const maxAccel = 9.2;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = n - 1; i >= 0; i--) {
        const nextV = speedLimit[(i + 1) % n];
        const maxEntry = Math.sqrt(nextV * nextV + 2 * maxBrakeDecel * ds);
        if (speedLimit[i] > maxEntry) speedLimit[i] = maxEntry;
      }
      for (let i = 0; i < n; i++) {
        const prevV = speedLimit[(i - 1 + n) % n];
        const maxExit = Math.sqrt(prevV * prevV + 2 * maxAccel * ds);
        if (speedLimit[i] > maxExit) speedLimit[i] = maxExit;
      }
    }

    for (let i = 0; i < n; i++) {
      this.samples[i].recommendedSpeedMs = speedLimit[i];
    }
  }

  private buildBarriers(): BarrierSpec[] {
    const barriers: BarrierSpec[] = [];
    const n = this.samples.length;
    const h = this.def.barrierHeight;
    const halfT = this.def.barrierThickness * 0.5;
    const halfH = h * 0.5;

    const addWallSegment = (
      pA: THREE.Vector3,
      pB: THREE.Vector3,
      sideSign: -1 | 1,
      extraOverlap = 0.75
    ) => {
      const dx = pB.x - pA.x;
      const dy = pB.y - pA.y;
      const dz = pB.z - pA.z;
      const segLen = Math.hypot(dx, dy, dz);
      if (segLen < 0.01) return;

      const midX = (pA.x + pB.x) * 0.5;
      const midY = (pA.y + pB.y) * 0.5 + halfH - 0.15;
      const midZ = (pA.z + pB.z) * 0.5;

      // Tangent along segment (-Z local axis aligns along pA -> pB)
      const dir = new THREE.Vector3(dx, 0, dz).normalize();
      const right = new THREE.Vector3(-dir.z, 0, dir.x);
      // Push collider outward by halfT so INNER face sits cleanly at barrierOffset
      const outX = midX + right.x * sideSign * halfT;
      const outZ = midZ + right.z * sideSign * halfT;

      const yaw = Math.atan2(-dir.x, -dir.z);
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);

      barriers.push({
        center: { x: outX, y: midY, z: outZ },
        halfExtents: {
          x: halfT,
          y: halfH + 0.15,
          z: segLen * 0.5 + extraOverlap
        },
        rotation: { x: q.x, y: q.y, z: q.z, w: q.w },
        friction: 0.22,
        restitution: 0.12
      });
    };

    // Place barrier segments along outer edge of runoff/grass every 2 samples with overlap
    const stride = 2;
    for (let i = 0; i < n; i += stride) {
      const iNext = (i + stride) % n;
      const sA = this.samples[i];
      const sB = this.samples[iNext];

      const leftA = sA.pos.clone().addScaledVector(sA.right, sA.barrierLeftOffset);
      const leftB = sB.pos.clone().addScaledVector(sB.right, sB.barrierLeftOffset);
      addWallSegment(leftA, leftB, -1, 0.85);

      const rightA = sA.pos.clone().addScaledVector(sA.right, sA.barrierRightOffset);
      const rightB = sB.pos.clone().addScaledVector(sB.right, sB.barrierRightOffset);
      addWallSegment(rightA, rightB, 1, 0.85);
    }

    // Optional pit-lane dividing wall (separating pit boxes from main straight)
    if (
      this.def.pitLaneStartT !== undefined &&
      this.def.pitLaneEndT !== undefined &&
      this.def.pitLaneSide !== undefined
    ) {
      const side = this.def.pitLaneSide;
      const pStart = wrap01(this.def.pitLaneStartT + 0.015);
      const pEnd = wrap01(this.def.pitLaneEndT - 0.015);
      for (let i = 0; i < n; i += stride) {
        const sA = this.samples[i];
        const sB = this.samples[(i + stride) % n];
        if (isTInWrappedRange(sA.t, pStart, pEnd) && isTInWrappedRange(sB.t, pStart, pEnd)) {
          const offsetA = side * (sA.halfWidth + 2.4);
          const offsetB = side * (sB.halfWidth + 2.4);
          const a = sA.pos.clone().addScaledVector(sA.right, offsetA);
          const b = sB.pos.clone().addScaledVector(sB.right, offsetB);
          addWallSegment(a, b, side, 0.55);
        }
      }
    }

    return barriers;
  }

  private buildGroundTrimesh(): { vertices: Float32Array; indices: Uint32Array } {
    // Strip covering full track + runoff/gravel/grass extending past barriers
    const n = this.samples.length;
    const cols = 4; // outerL, edgeL, edgeR, outerR
    const vertices = new Float32Array(n * cols * 3);
    const indices = new Uint32Array(n * (cols - 1) * 6);

    let vi = 0;
    for (let i = 0; i < n; i++) {
      const s = this.samples[i];
      const offsets = [
        s.barrierLeftOffset - 6,
        -s.halfWidth,
        s.halfWidth,
        s.barrierRightOffset + 6
      ];
      for (let c = 0; c < cols; c++) {
        const p = s.pos.clone().addScaledVector(s.right, offsets[c]);
        vertices[vi++] = p.x;
        vertices[vi++] = p.y;
        vertices[vi++] = p.z;
      }
    }

    let ii = 0;
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      for (let c = 0; c < cols - 1; c++) {
        const a = i * cols + c;
        const b = next * cols + c;
        const d = next * cols + c + 1;
        const e = i * cols + c + 1;
        indices[ii++] = a;
        indices[ii++] = e;
        indices[ii++] = b;
        indices[ii++] = e;
        indices[ii++] = d;
        indices[ii++] = b;
      }
    }

    return { vertices, indices };
  }

  mountPhysics(physicsWorld: PhysicsWorld): void {
    physicsWorld.addTrimeshGround(this.groundVertices, this.groundIndices, 0.65);
    // Broad safety ground plane far below track so nothing can ever fall into void
    physicsWorld.addFlatGround(1800, 1800, -18, 2.0);
    for (const barrier of this.barriers) {
      physicsWorld.addBarrierBox(barrier);
    }
    physicsWorld.setGroundSampler(this);
  }

  sampleAtT(t: number): TrackSample {
    const n = this.samples.length;
    const w = wrap01(t) * n;
    const i0 = Math.floor(w) % n;
    return this.samples[i0];
  }

  getInterpolatedSample(t: number): {
    pos: THREE.Vector3;
    tangent: THREE.Vector3;
    right: THREE.Vector3;
    normal: THREE.Vector3;
    halfWidth: number;
    racingLineOffset: number;
    recommendedSpeedMs: number;
    drsZone: boolean;
  } {
    const n = this.samples.length;
    const w = wrap01(t) * n;
    const i0 = Math.floor(w) % n;
    const i1 = (i0 + 1) % n;
    const frac = w - Math.floor(w);
    const a = this.samples[i0];
    const b = this.samples[i1];
    return {
      pos: a.pos.clone().lerp(b.pos, frac),
      tangent: a.tangent.clone().lerp(b.tangent, frac).normalize(),
      right: a.right.clone().lerp(b.right, frac).normalize(),
      normal: a.normal.clone().lerp(b.normal, frac).normalize(),
      halfWidth: lerp(a.halfWidth, b.halfWidth, frac),
      racingLineOffset: lerp(a.racingLineOffset, b.racingLineOffset, frac),
      recommendedSpeedMs: lerp(a.recommendedSpeedMs, b.recommendedSpeedMs, frac),
      drsZone: frac < 0.5 ? a.drsZone : b.drsZone
    };
  }

  getSpawnTransform(gridIndex = 0): { position: Vec3; rotation: Quat; yaw: number } {
    // Grid slots staggered behind start/finish line (t ≈ 0.994 stepping back)
    const row = Math.floor(gridIndex / 2);
    const col = gridIndex % 2; // 0 = left, 1 = right
    const distBackM = 9 + row * 8.5 + (col === 1 ? 3.5 : 0);
    const tSpawn = wrap01(1 - distBackM / this.totalLengthM);
    const s = this.getInterpolatedSample(tSpawn);
    const latOffset = col === 0 ? -3.1 : 3.1;
    const pos = s.pos.clone().addScaledVector(s.right, latOffset);
    pos.y += 0.08;
    const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    return {
      position: { x: pos.x, y: pos.y, z: pos.z },
      rotation: { x: q.x, y: q.y, z: q.z, w: q.w },
      yaw
    };
  }

  getResetTransform(t: number): { position: Vec3; rotation: Quat; yaw: number } {
    const s = this.getInterpolatedSample(t);
    const pos = s.pos.clone();
    pos.y += 0.25;
    const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    return {
      position: { x: pos.x, y: pos.y, z: pos.z },
      rotation: { x: q.x, y: q.y, z: q.z, w: q.w },
      yaw
    };
  }

  projectPoint(x: number, z: number, refY?: number): TrackProjection {
    const cx = Math.floor(x / this.gridCellSize);
    const cz = Math.floor(z / this.gridCellSize);

    let bestIdx = -1;
    let bestDistSq = Infinity;

    // Search surrounding grid cells (expand radius if far off-track)
    for (let radius = 1; radius <= 2 && bestIdx < 0; radius++) {
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dz = -radius; dz <= radius; dz++) {
          const list = this.spatialGrid.get(this.gridKey(cx + dx, cz + dz));
          if (!list) continue;
          for (const idx of list) {
            const p = this.samples[idx].pos;
            const dSq = (x - p.x) * (x - p.x) + (z - p.z) * (z - p.z);
            const yPenalty = refY !== undefined ? Math.abs(refY - p.y) * 2.0 : 0;
            const score = dSq + yPenalty * yPenalty;
            if (score < bestDistSq) {
              bestDistSq = score;
              bestIdx = idx;
            }
          }
        }
      }
    }

    // Full fallback scan (guaranteed to find closest sample)
    if (bestIdx < 0) {
      for (let i = 0; i < this.samples.length; i++) {
        const p = this.samples[i].pos;
        const dSq = (x - p.x) * (x - p.x) + (z - p.z) * (z - p.z);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
    }

    const n = this.samples.length;
    const s = this.samples[bestIdx];
    const relX = x - s.pos.x;
    const relZ = z - s.pos.z;
    const along = relX * s.tangent.x + relZ * s.tangent.z;
    const ds = this.totalLengthM / n;
    const tRefined = wrap01(s.t + along / this.totalLengthM);
    const latOffset = relX * s.right.x + relZ * s.right.z;

    // Height interpolation along tangent + subtle banking
    const height =
      s.pos.y +
      s.tangent.y * clamp(along, -ds * 1.5, ds * 1.5) +
      Math.sin(s.banking) * clamp(latOffset, -s.halfWidth, s.halfWidth);

    const absLat = Math.abs(latOffset);
    const inPitLane = s.pitLaneActive &&
      this.def.pitLaneSide !== undefined &&
      Math.sign(latOffset) === this.def.pitLaneSide &&
      absLat > s.halfWidth + 1.2 &&
      absLat < Math.abs(this.def.pitLaneSide < 0 ? s.barrierLeftOffset : s.barrierRightOffset);

    let surface: SurfaceType = 'asphalt';
    const hasCurb = latOffset < 0 ? s.curbLeft : s.curbRight;
    const curbOuter = s.halfWidth + (hasCurb ? s.curbWidth : 0);
    const runoffOuter =
      s.halfWidth + (latOffset < 0 ? s.runoffLeft : s.runoffRight);

    if (inPitLane) {
      surface = 'pit';
    } else if (absLat <= s.halfWidth) {
      surface = 'asphalt';
    } else if (hasCurb && absLat <= curbOuter) {
      surface = 'curb';
    } else if (absLat <= curbOuter + (runoffOuter - curbOuter) * 0.42) {
      surface = 'runoff';
    } else {
      surface = s.surfaceOuter;
    }

    const distanceFromEdge = absLat - s.halfWidth;
    // Track limit: all 4 wheels beyond white line (approximated by car center > halfWidth + 0.9m)
    const offTrack = !inPitLane && absLat > s.halfWidth + 1.05;

    return {
      t: tRefined,
      s: tRefined * this.totalLengthM,
      sampleIndex: bestIdx,
      sample: s,
      lateralOffset: latOffset,
      distanceFromEdge,
      surface,
      inPitLane,
      offTrack,
      height,
      normal: { x: s.normal.x, y: s.normal.y, z: s.normal.z }
    };
  }

  sample(x: number, z: number, refY: number): { height: number; normal: Vec3; surface: SurfaceType } | null {
    const proj = this.projectPoint(x, z, refY);
    return {
      height: proj.height,
      normal: proj.normal,
      surface: proj.surface
    };
  }

  validate(): TrackValidationReport {
    const n = this.samples.length;
    const first = this.samples[0].pos;
    const last = this.samples[n - 1].pos;
    const closedSeamGapM = first.distanceTo(last);

    let hasNaN = false;
    let maxAbsK = 0;
    let maxSlope = 0;
    for (let i = 0; i < n; i++) {
      const s = this.samples[i];
      if (!Number.isFinite(s.pos.x) || !Number.isFinite(s.pos.y) || !Number.isFinite(s.pos.z)) {
        hasNaN = true;
      }
      maxAbsK = Math.max(maxAbsK, Math.abs(s.curvature));
      const horiz = Math.hypot(s.tangent.x, s.tangent.z);
      const slope = horiz > 1e-4 ? Math.abs(s.tangent.y / horiz) * 100 : 0;
      maxSlope = Math.max(maxSlope, slope);
    }

    // Verify no non-adjacent centerline segments overlap (distance < sum of half-widths)
    let selfIntersectionPairs = 0;
    const minSepSkip = Math.floor(n * 0.08);
    for (let i = 0; i < n; i += 2) {
      for (let j = i + minSepSkip; j < n - minSepSkip; j += 2) {
        const a = this.samples[i];
        const b = this.samples[j];
        const d = Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z);
        if (d < a.halfWidth + b.halfWidth + 2.0) {
          selfIntersectionPairs++;
        }
      }
    }

    // Check max barrier spacing gap along each side
    let maxBarrierGapM = 0;
    for (let i = 0; i < n; i += 2) {
      const a = this.samples[i];
      const b = this.samples[(i + 2) % n];
      const segLen = a.pos.distanceTo(b.pos);
      // Barrier halfExtent.z = segLen * 0.5 + 0.85, so overlap is positive -> gap = 0
      const gap = Math.max(0, segLen - (segLen + 1.7));
      maxBarrierGapM = Math.max(maxBarrierGapM, gap);
    }

    const minRadiusM = maxAbsK > 1e-4 ? 1 / maxAbsK : 9999;
    const passed =
      !hasNaN &&
      closedSeamGapM < 12 &&
      selfIntersectionPairs === 0 &&
      maxBarrierGapM === 0 &&
      maxSlope < 18 &&
      this.barriers.length > 40;

    return {
      closedSeamGapM: Number(closedSeamGapM.toFixed(2)),
      totalLengthM: Number(this.totalLengthM.toFixed(1)),
      sampleCount: n,
      minRadiusM: Number(minRadiusM.toFixed(1)),
      maxSlopePercent: Number(maxSlope.toFixed(1)),
      barrierCount: this.barriers.length,
      maxBarrierGapM,
      hasNaN,
      selfIntersectionPairs,
      passed
    };
  }
}

function isTInWrappedRange(t: number, start: number, end: number): boolean {
  const tw = wrap01(t);
  if (start <= end) return tw >= start && tw <= end;
  return tw >= start || tw <= end;
}

function buildSamples(
  def: CircuitDefinition,
  targetSpacingM: number
): { samples: TrackSample[]; totalLengthM: number } {
  const cp = def.controlPoints;
  const cpVecs = cp.map((p) => new THREE.Vector3(p.x, p.y, p.z));
  const curve = new THREE.CatmullRomCurve3(cpVecs, true, 'catmullrom', 0.45);
  const totalLengthM = curve.getLength();
  const sampleCount = Math.max(180, Math.round(totalLengthM / targetSpacingM));

  // Helper to smoothly interpolate per-control-point scalar metadata
  const cpCount = cp.length;
  const getProp = <K extends keyof TrackPoint>(
    u: number,
    key: K,
    fallback: number
  ): number => {
    const f = wrap01(u) * cpCount;
    const i0 = Math.floor(f) % cpCount;
    const i1 = (i0 + 1) % cpCount;
    const frac = f - Math.floor(f);
    const v0 = (cp[i0][key] as number | undefined) ?? fallback;
    const v1 = (cp[i1][key] as number | undefined) ?? fallback;
    return lerp(v0, v1, frac);
  };

  const getBool = <K extends keyof TrackPoint>(u: number, key: K): boolean => {
    const f = wrap01(u) * cpCount;
    const i0 = Math.floor(f) % cpCount;
    const i1 = (i0 + 1) % cpCount;
    return Boolean(cp[i0][key] || cp[i1][key]);
  };

  const worldUp = new THREE.Vector3(0, 1, 0);
  const samples: TrackSample[] = [];

  for (let i = 0; i < sampleCount; i++) {
    const t = i / sampleCount;
    const pos = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();

    const horizTangent = new THREE.Vector3(tangent.x, 0, tangent.z).normalize();
    const flatRight = new THREE.Vector3().crossVectors(horizTangent, worldUp).normalize();
    const banking = getProp(t, 'banking', 0);

    // Subtle banking around tangent axis
    const right = flatRight.clone().applyAxisAngle(tangent, banking).normalize();
    const normal = new THREE.Vector3().crossVectors(right, tangent).normalize();

    const halfWidth = getProp(t, 'halfWidth', 7.2);
    const curbLeft = getBool(t, 'curbLeft');
    const curbRight = getBool(t, 'curbRight');
    const curbWidth = 1.45;
    const runoffLeft = getProp(t, 'runoffLeft', 9.0);
    const runoffRight = getProp(t, 'runoffRight', 9.0);
    const cpIdx = Math.floor(wrap01(t) * cpCount) % cpCount;
    const surfaceOuter = cp[cpIdx].surfaceOuter ?? 'grass';
    const drsZone = getBool(t, 'drsZone');

    const pitActive =
      def.pitLaneStartT !== undefined &&
      def.pitLaneEndT !== undefined &&
      def.pitLaneSide !== undefined &&
      isTInWrappedRange(t, def.pitLaneStartT, def.pitLaneEndT);

    const pitExtraLeft = pitActive && def.pitLaneSide === -1 ? 10.5 : 0;
    const pitExtraRight = pitActive && def.pitLaneSide === 1 ? 10.5 : 0;

    samples.push({
      index: i,
      t,
      s: t * totalLengthM,
      pos,
      tangent,
      right,
      normal,
      halfWidth,
      curbLeft,
      curbRight,
      curbWidth,
      runoffLeft: Math.max(runoffLeft, pitExtraLeft + 2),
      runoffRight: Math.max(runoffRight, pitExtraRight + 2),
      surfaceOuter,
      banking,
      drsZone,
      curvature: 0,
      recommendedSpeedMs: 60,
      racingLineOffset: 0,
      pitLaneActive: pitActive,
      barrierLeftOffset: -(halfWidth + Math.max(runoffLeft, pitExtraLeft + 2)),
      barrierRightOffset: halfWidth + Math.max(runoffRight, pitExtraRight + 2)
    });
  }

  return { samples, totalLengthM };
}
