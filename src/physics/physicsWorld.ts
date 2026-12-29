import RAPIER from '@dimforge/rapier3d-compat';
import {
  GROUPS_AI,
  GROUPS_BARRIER,
  GROUPS_GROUND,
  GROUPS_PLAYER,
  LAYER_GROUND,
  makeCollisionGroups
} from './collisionGroups.ts';
import type { Quat, SurfaceType, Vec3 } from '../core/types.ts';
import type { CarSpec } from '../vehicle/carSpec.ts';

let rapierInitPromise: Promise<void> | null = null;

export async function ensureRapierInitialized(): Promise<void> {
  if (!rapierInitPromise) {
    rapierInitPromise = RAPIER.init();
  }
  await rapierInitPromise;
}

export interface GroundHit {
  height: number;
  distance: number;
  normal: Vec3;
  surface: SurfaceType;
}

export interface GroundSampler {
  sample(x: number, z: number, refY: number): { height: number; normal: Vec3; surface: SurfaceType } | null;
}

export interface ImpactEvent {
  bodyHandleA: number;
  bodyHandleB: number;
  speedMs: number;
  isBarrier: boolean;
  isCarToCar: boolean;
}

export interface BarrierSpec {
  center: Vec3;
  halfExtents: Vec3;
  rotation?: Quat;
  friction?: number;
  restitution?: number;
}

export class PhysicsWorld {
  readonly world: RAPIER.World;
  readonly eventQueue: RAPIER.EventQueue;
  readonly barrierHandles = new Set<number>();
  readonly vehicleHandles = new Set<number>();
  readonly groundHandles = new Set<number>();
  readonly recentImpacts: ImpactEvent[] = [];

  private readonly lastVelocities = new Map<number, Vec3>();
  private groundSampler: GroundSampler | null = null;
  private disposed = false;

  constructor(gravityY = -9.81, fixedStepSec = 1 / 120) {
    this.world = new RAPIER.World({ x: 0, y: gravityY, z: 0 });
    this.world.integrationParameters.dt = fixedStepSec;
    this.world.integrationParameters.maxCcdSubsteps = 8;
    this.world.integrationParameters.numSolverIterations = 12;
    this.eventQueue = new RAPIER.EventQueue(true);
  }

  setGroundSampler(sampler: GroundSampler | null): void {
    this.groundSampler = sampler;
  }

  addFlatGround(
    halfWidth = 600,
    halfDepth = 600,
    y = 0,
    thickness = 1.0
  ): RAPIER.Collider {
    const desc = RAPIER.ColliderDesc.cuboid(halfWidth, thickness * 0.5, halfDepth)
      .setTranslation(0, y - thickness * 0.5, 0)
      .setFriction(0.65)
      .setRestitution(0.05)
      .setCollisionGroups(GROUPS_GROUND);
    const collider = this.world.createCollider(desc);
    this.groundHandles.add(collider.handle);
    return collider;
  }

  addTrimeshGround(
    vertices: Float32Array,
    indices: Uint32Array,
    friction = 0.55
  ): RAPIER.Collider {
    const desc = RAPIER.ColliderDesc.trimesh(vertices, indices)
      .setFriction(friction)
      .setRestitution(0.02)
      .setCollisionGroups(GROUPS_GROUND);
    const collider = this.world.createCollider(desc);
    this.groundHandles.add(collider.handle);
    return collider;
  }

  addBarrierBox(spec: BarrierSpec): RAPIER.Collider {
    const desc = RAPIER.ColliderDesc.cuboid(
      spec.halfExtents.x,
      spec.halfExtents.y,
      spec.halfExtents.z
    )
      .setTranslation(spec.center.x, spec.center.y, spec.center.z)
      .setFriction(spec.friction ?? 0.28)
      .setRestitution(spec.restitution ?? 0.14)
      .setCollisionGroups(GROUPS_BARRIER)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);

    if (spec.rotation) {
      desc.setRotation(spec.rotation);
    }

    const collider = this.world.createCollider(desc);
    this.barrierHandles.add(collider.handle);
    return collider;
  }

  addVehicleBody(
    spec: CarSpec,
    position: Vec3,
    rotation: Quat,
    isPlayer: boolean
  ): { body: RAPIER.RigidBody; collider: RAPIER.Collider } {
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(position.x, position.y, position.z)
      .setRotation(rotation)
      .setCcdEnabled(true)
      .setCanSleep(false)
      .setLinearDamping(0.015)
      .setAngularDamping(0.08);

    const body = this.world.createRigidBody(bodyDesc);

    // Collider spans y = [offsetY - halfY, offsetY + halfY] in local car space.
    // Using density=0 so explicit mass properties control inertia and low CG cleanly.
    const colliderDesc = RAPIER.ColliderDesc.cuboid(
      spec.colliderHalfExtents.x,
      spec.colliderHalfExtents.y,
      spec.colliderHalfExtents.z
    )
      .setTranslation(0, spec.colliderOffsetY, 0)
      .setDensity(0)
      .setMass(0)
      .setFriction(0.18)
      .setRestitution(0.10)
      .setCollisionGroups(isPlayer ? GROUPS_PLAYER : GROUPS_AI)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);

    const collider = this.world.createCollider(colliderDesc, body);

    // Explicit mass and principal inertias. Body X is pitch, Y yaw and Z roll.
    // Estimates follow the 5.2 m x 2.0 m chassis dimensions and low CG.
    body.setAdditionalMassProperties(
      spec.massKg,
      { x: 0, y: spec.cgHeightM, z: 0 },
      spec.chassisInertiaKgM2,
      { x: 0, y: 0, z: 0, w: 1 },
      true
    );

    this.vehicleHandles.add(collider.handle);
    this.lastVelocities.set(body.handle, { x: 0, y: 0, z: 0 });
    return { body, collider };
  }

  raycastGround(
    origin: Vec3,
    direction: Vec3,
    maxDistance: number,
    excludeBody?: RAPIER.RigidBody
  ): GroundHit | null {
    // Prefer analytical smooth track surface sampler when available (zero trimesh edge snag)
    if (this.groundSampler) {
      const sample = this.groundSampler.sample(origin.x, origin.z, origin.y);
      if (sample) {
        const dist = origin.y - sample.height;
        if (dist >= -0.45 && dist <= maxDistance + 0.08) {
          return {
            height: sample.height,
            distance: Math.max(0.02, dist),
            normal: sample.normal,
            surface: sample.surface
          };
        }
      }
    }

    const ray = new RAPIER.Ray(origin, direction);
    const filterGroups = makeCollisionGroups(0xffff, LAYER_GROUND);
    const hit = this.world.castRayAndGetNormal(
      ray,
      maxDistance,
      true,
      undefined,
      filterGroups,
      undefined,
      excludeBody
    );

    if (!hit) return null;
    const hitY = origin.y + direction.y * hit.timeOfImpact;
    return {
      height: hitY,
      distance: hit.timeOfImpact,
      normal: { x: hit.normal.x, y: hit.normal.y, z: hit.normal.z },
      surface: 'asphalt'
    };
  }

  step(dt: number): void {
    if (this.disposed) return;

    this.world.integrationParameters.dt = dt;
    this.recentImpacts.length = 0;

    // Record pre-step velocities for impact magnitude estimation
    this.world.forEachRigidBody((body) => {
      const v = body.linvel();
      this.lastVelocities.set(body.handle, { x: v.x, y: v.y, z: v.z });
    });

    this.world.step(this.eventQueue);

    this.eventQueue.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const isV1 = this.vehicleHandles.has(h1);
      const isV2 = this.vehicleHandles.has(h2);
      const isB1 = this.barrierHandles.has(h1);
      const isB2 = this.barrierHandles.has(h2);

      if ((!isV1 && !isV2) || (!isB1 && !isB2 && !(isV1 && isV2))) return;

      const c1 = this.world.getCollider(h1);
      const c2 = this.world.getCollider(h2);
      const b1 = c1?.parent() ?? null;
      const b2 = c2?.parent() ?? null;

      let speedMs = 0;
      if (b1 && b2 && isV1 && isV2) {
        const v1 = this.lastVelocities.get(b1.handle) ?? { x: 0, y: 0, z: 0 };
        const v2 = this.lastVelocities.get(b2.handle) ?? { x: 0, y: 0, z: 0 };
        speedMs = Math.hypot(v1.x - v2.x, v1.y - v2.y, v1.z - v2.z);
      } else {
        const vBody = isV1 ? b1 : b2;
        if (vBody) {
          const prev = this.lastVelocities.get(vBody.handle) ?? { x: 0, y: 0, z: 0 };
          const now = vBody.linvel();
          speedMs = Math.hypot(now.x - prev.x, now.y - prev.y, now.z - prev.z);
        }
      }

      if (speedMs > 0.6) {
        this.recentImpacts.push({
          bodyHandleA: b1?.handle ?? -1,
          bodyHandleB: b2?.handle ?? -1,
          speedMs,
          isBarrier: isB1 || isB2,
          isCarToCar: isV1 && isV2
        });
      }
    });
  }

  getBodyImpacts(bodyHandle: number): ImpactEvent[] {
    return this.recentImpacts.filter(
      (ev) => ev.bodyHandleA === bodyHandle || ev.bodyHandleB === bodyHandle
    );
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.eventQueue.free();
    this.world.free();
    this.barrierHandles.clear();
    this.vehicleHandles.clear();
    this.groundHandles.clear();
    this.lastVelocities.clear();
  }
}

export { RAPIER };
