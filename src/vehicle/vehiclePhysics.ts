import * as THREE from 'three';
import { clamp, lerp } from '../core/math.ts';
import type {
  InputState,
  Quat,
  SurfaceType,
  Vec3,
  VehicleTelemetry,
  WheelTelemetry
} from '../core/types.ts';
import type { RAPIER, PhysicsWorld } from '../physics/physicsWorld.ts';
import { SURFACE_PROPERTIES } from '../track/surfaceTypes.ts';
import { DEFAULT_CAR_SPEC, type CarSpec } from './carSpec.ts';
import { computeTireForces } from './tireModel.ts';
import {
  createHybridState, createTireThermalState, differentialTransfer, groundEffectMap,
  stepHybrid, stepTireThermal, tireThermalGrip
} from './thermalSystems.ts';
import {
  createPowertrainState,
  requestShiftDown,
  requestShiftUp,
  stepPowertrain,
  type PowertrainState
} from './powertrain.ts';
import type { TransmissionMode } from '../core/types.ts';

interface InternalWheel {
  id: 'FL' | 'FR' | 'RL' | 'RR';
  isFront: boolean;
  localMount: THREE.Vector3;
  radius: number;
  omega: number;
  spinAngle: number;
  steerAngle: number;
  prevCompression: number;
  compression: number;
  normalLoad: number;
  grounded: boolean;
  surface: SurfaceType;
  slipRatio: number;
  slipAngle: number;
  skidIntensity: number;
  locked: boolean;
  brakeTemp: number;
  thermal: ReturnType<typeof createTireThermalState>;
  worldContact: THREE.Vector3;
  worldHub: THREE.Vector3;
}

export interface VehicleStepOptions {
  transmission: TransmissionMode;
  abs: boolean;
  tractionControl: boolean;
  inPitLane?: boolean;
  drsAvailable?: boolean;
  simTimeSec: number;
  trackProgress?: number;
  lateralOffset?: number;
  offTrack?: boolean;
  holdOnGrid?: boolean;
  overtakeEligible?: boolean;
}

export interface VehicleShiftEvent {
  shifted: boolean;
  direction: -1 | 0 | 1;
}

const _q = new THREE.Quaternion();
const _qInv = new THREE.Quaternion();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _up = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _worldPoint = new THREE.Vector3();
const _wheelLocalForce = new THREE.Vector3();
const _wheelWorldForce = new THREE.Vector3();
const _carForward = new THREE.Vector3();
const _carRight = new THREE.Vector3();
const _prevPos = new THREE.Vector3();
const _prevQuat = new THREE.Quaternion();

export class VehiclePhysics {
  readonly spec: CarSpec;
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  readonly powertrain: PowertrainState;
  private hybrid = createHybridState();
  readonly wheels: [InternalWheel, InternalWheel, InternalWheel, InternalWheel];

  private prevPosition = new THREE.Vector3();
  private prevRotation = new THREE.Quaternion();
  private lastLinVel = new THREE.Vector3();
  private currentSteerAngle = 0;
  private lastImpactSpeed = 0;
  private lastImpactTime = -10;
  private lateralG = 0;
  private longitudinalG = 0;
  private downforceN = 0;
  private dragN = 0;
  private drsActive = false;
  private overtakeActive = false;
  private overtakeAvailable = false;
  private absActive = false;
  private tcActive = false;
  private lastShiftEvent: VehicleShiftEvent = { shifted: false, direction: 0 };
  private mountY = 0.68;

  private lastInput: InputState = {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: 0,
    shiftUp: false,
    shiftDown: false,
    lookBack: false
  };
  private lastMeta = {
    inPitLane: false,
    pitLimiterActive: false,
    offTrack: false,
    trackProgress: 0,
    lateralOffset: 0,
    drsAvailable: false
  };

  constructor(
    physicsWorld: PhysicsWorld,
    position: Vec3,
    rotation: Quat,
    isPlayer: boolean,
    spec: CarSpec = DEFAULT_CAR_SPEC
  ) {
    this.spec = spec;
    const { body, collider } = physicsWorld.addVehicleBody(spec, position, rotation, isPlayer);
    this.body = body;
    this.collider = collider;
    this.powertrain = createPowertrainState(spec);

    this.prevPosition.set(position.x, position.y, position.z);
    this.prevRotation.set(rotation.x, rotation.y, rotation.z, rotation.w);

    const halfFront = spec.frontTrackM * 0.5;
    const halfRear = spec.rearTrackM * 0.5;
    this.wheels = [
      this.makeWheel('FL', true, -halfFront, spec.frontAxleZ, spec.frontWheelRadiusM),
      this.makeWheel('FR', true, halfFront, spec.frontAxleZ, spec.frontWheelRadiusM),
      this.makeWheel('RL', false, -halfRear, spec.rearAxleZ, spec.rearWheelRadiusM),
      this.makeWheel('RR', false, halfRear, spec.rearAxleZ, spec.rearWheelRadiusM)
    ];
  }

  private makeWheel(
    id: 'FL' | 'FR' | 'RL' | 'RR',
    isFront: boolean,
    x: number,
    z: number,
    radius: number
  ): InternalWheel {
    return {
      id,
      isFront,
      localMount: new THREE.Vector3(x, this.mountY, z),
      radius,
      omega: 0,
      spinAngle: 0,
      steerAngle: 0,
      prevCompression: 0.03,
      compression: 0.03,
      normalLoad: 0,
      grounded: true,
      surface: 'asphalt',
      slipRatio: 0,
      slipAngle: 0,
      skidIntensity: 0,
      locked: false,
      brakeTemp: 0,
      thermal: createTireThermalState(),
      worldContact: new THREE.Vector3(),
      worldHub: new THREE.Vector3()
    };
  }

  reset(position: Vec3, rotation: Quat): void {
    this.body.setTranslation(position, true);
    this.body.setRotation(rotation, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.body.resetForces(true);
    this.body.resetTorques(true);

    this.prevPosition.set(position.x, position.y, position.z);
    this.prevRotation.set(rotation.x, rotation.y, rotation.z, rotation.w);
    this.lastLinVel.set(0, 0, 0);
    this.currentSteerAngle = 0;
    this.lateralG = 0;
    this.longitudinalG = 0;
    this.downforceN = 0;
    this.dragN = 0;
    this.drsActive = false;
    this.overtakeActive = false;
    this.overtakeAvailable = false;
    this.absActive = false;
    this.tcActive = false;
    this.lastImpactSpeed = 0;
    this.lastImpactTime = -10;

    this.hybrid = createHybridState();
    this.powertrain.gear = 1;
    this.powertrain.rpm = this.spec.idleRpm;
    this.powertrain.shiftCooldownSec = 0;
    this.powertrain.shiftTargetGear = null;
    this.powertrain.revLimiterHit = false;

    for (const w of this.wheels) {
      w.omega = 0;
      w.steerAngle = 0;
      w.prevCompression = 0.03;
      w.compression = 0.03;
      w.normalLoad = 0;
      w.slipRatio = 0;
      w.slipAngle = 0;
      w.skidIntensity = 0;
      w.locked = false;
      w.brakeTemp = 0;
      w.thermal = createTireThermalState();
    }
  }

  setInitialVelocity(vel: Vec3): void {
    this.body.setLinvel(vel, true);
    this.lastLinVel.set(vel.x, vel.y, vel.z);
    const rot = this.body.rotation();
    _q.set(rot.x, rot.y, rot.z, rot.w);
    _carForward.set(0, 0, -1).applyQuaternion(_q);
    const fwdSpeed = _carForward.dot(this.lastLinVel);
    for (const w of this.wheels) {
      w.omega = fwdSpeed / w.radius;
    }
  }

  consumeShiftEvent(): VehicleShiftEvent {
    const ev = this.lastShiftEvent;
    this.lastShiftEvent = { shifted: false, direction: 0 };
    return ev;
  }

  step(
    physicsWorld: PhysicsWorld,
    input: InputState,
    dt: number,
    options: VehicleStepOptions
  ): void {
    const pos = this.body.translation();
    const rot = this.body.rotation();
    this.prevPosition.set(pos.x, pos.y, pos.z);
    this.prevRotation.set(rot.x, rot.y, rot.z, rot.w);

    this.body.resetForces(true);
    this.body.resetTorques(true);

    _q.set(rot.x, rot.y, rot.z, rot.w);
    _qInv.copy(_q).invert();

    const lv = this.body.linvel();
    const av = this.body.angvel();
    _v1.set(lv.x, lv.y, lv.z);
    _v2.set(av.x, av.y, av.z);

    // Local car velocities (forward = -Z, right = +X, up = +Y)
    _v3.copy(_v1).applyQuaternion(_qInv);
    const forwardSpeedMs = -_v3.z;
    const lateralSpeedMs = _v3.x;
    const speedMs = _v1.length();

    // Estimate chassis accelerations in G for telemetry/camera feedback
    const axWorld = (lv.x - this.lastLinVel.x) / Math.max(dt, 1e-4);
    const azWorld = (lv.z - this.lastLinVel.z) / Math.max(dt, 1e-4);
    this.lastLinVel.set(lv.x, lv.y, lv.z);
    _v4.set(axWorld, 0, azWorld).applyQuaternion(_qInv);
    this.lateralG = lerp(this.lateralG, _v4.x / 9.81, 0.25);
    this.longitudinalG = lerp(this.longitudinalG, -_v4.z / 9.81, 0.25);

    // Handle impact tracking from physics world
    const impacts = physicsWorld.getBodyImpacts(this.body.handle);
    for (const imp of impacts) {
      if (imp.speedMs > this.lastImpactSpeed || options.simTimeSec - this.lastImpactTime > 0.2) {
        this.lastImpactSpeed = imp.speedMs;
        this.lastImpactTime = options.simTimeSec;
      }
    }

    // Track metadata
    this.lastMeta.inPitLane = Boolean(options.inPitLane);
    this.lastMeta.offTrack = Boolean(options.offTrack);
    this.lastMeta.trackProgress = options.trackProgress ?? 0;
    this.lastMeta.lateralOffset = options.lateralOffset ?? 0;
    this.lastMeta.drsAvailable = Boolean(options.drsAvailable && !options.offTrack && forwardSpeedMs > 30);

    // Manual gear requests
    if (input.shiftUp) {
      requestShiftUp(this.powertrain);
    }
    if (input.shiftDown) {
      requestShiftDown(this.powertrain, forwardSpeedMs);
    }

    // Apply pit speed limiter softly if inside pit lane
    let throttleCmd = clamp(input.throttle, 0, 1);
    const brakeCmd = options.holdOnGrid ? 1 : clamp(input.brake, 0, 1);
    const handbrakeCmd = clamp(input.handbrake, 0, 1);
    let pitLimiterActive = false;

    if (options.inPitLane && forwardSpeedMs > this.spec.pitSpeedLimitMs) {
      throttleCmd = 0;
      pitLimiterActive = true;
    } else if (options.inPitLane && forwardSpeedMs > this.spec.pitSpeedLimitMs - 1.2) {
      throttleCmd *= clamp((this.spec.pitSpeedLimitMs - forwardSpeedMs) / 1.2, 0, 1);
      pitLimiterActive = true;
    }
    this.lastMeta.pitLimiterActive = pitLimiterActive;

    if (options.holdOnGrid) {
      throttleCmd = 0;
      this.powertrain.rpm = this.spec.idleRpm + input.throttle * 4200;
    }

    this.lastInput = {
      ...input,
      throttle: throttleCmd,
      brake: brakeCmd,
      handbrake: handbrakeCmd
    };

    // Speed-sensitive steering limit so keyboard feels crisp in hairpins & calm at 320 km/h
    const speedFactor = 1 / (1 + Math.pow(Math.max(0, forwardSpeedMs) / 48, 1.35) * (1 / this.spec.highSpeedSteerFactor - 1));
    const maxSteerNow = this.spec.maxSteerAngleRad * clamp(speedFactor, 0.16, 1.0);
    const targetSteerAngle = clamp(input.steer, -1, 1) * maxSteerNow;
    this.currentSteerAngle = lerp(this.currentSteerAngle, targetSteerAngle, 1 - Math.exp(-14 * dt));

    // Steering Ackermann-lite (inner wheel turns slightly sharper)
    const steerL = this.currentSteerAngle * (this.currentSteerAngle > 0 ? 1.05 : 0.95);
    const steerR = this.currentSteerAngle * (this.currentSteerAngle < 0 ? 1.05 : 0.95);
    this.wheels[0].steerAngle = steerL;
    this.wheels[1].steerAngle = steerR;
    this.wheels[2].steerAngle = 0;
    this.wheels[3].steerAngle = 0;

    // Aerodynamics: Drag and front/rear downforce scale with v^2
    _carForward.set(0, 0, -1).applyQuaternion(_q);
    _carRight.set(1, 0, 0).applyQuaternion(_q);
    _up.set(0, 1, 0).applyQuaternion(_q);

    const dynamicPressure = 0.5 * this.spec.airDensityKgM3 * speedMs * speedMs;
    // 2026 straight-line mode reduces incidence on both movable wings.
    this.overtakeAvailable = Boolean(options.overtakeEligible && !options.holdOnGrid);
    this.overtakeActive = Boolean(input.overtake && this.overtakeAvailable);
    this.drsActive = Boolean(input.straightMode) && this.lastMeta.drsAvailable && throttleCmd > 0.2
      && brakeCmd < 0.08 && Math.abs(this.currentSteerAngle) < 0.05;
    const drsActive = this.drsActive;
    // Infer underfloor clearance from the previous suspension compression.
    // The chassis origin is at the nominal floor datum, with a 0.09 m floor offset.
    const clearance = (i: number) => this.wheels[i].grounded
      ? clamp(this.spec.suspensionRestLengthM + this.wheels[i].radius - this.mountY
        - this.wheels[i].compression + 0.09, 0, 0.5)
      : 0.5;
    const aero = groundEffectMap(
      (clearance(0) + clearance(1)) * 0.5,
      (clearance(2) + clearance(3)) * 0.5
    );
    const effCdA = this.spec.dragAreaCdA * aero.dragScale * (drsActive ? 1 - this.spec.drsDragReduction : 1);
    const dragMag = dynamicPressure * effCdA;
    const frontDownforce = dynamicPressure * this.spec.frontDownforceClA * aero.frontScale * (drsActive ? 0.78 : 1.0);
    const rearDownforce = dynamicPressure * this.spec.rearDownforceClA * aero.rearScale * (drsActive ? 0.78 : 1.0);
    this.dragN = dragMag;
    this.downforceN = frontDownforce + rearDownforce;

    if (speedMs > 0.2) {
      // Drag opposes world velocity
      const invS = -dragMag / speedMs;
      this.body.addForce({ x: lv.x * invS, y: lv.y * invS, z: lv.z * invS }, true);
    }

    // Apply front/rear aero downforce at axle positions along chassis down (-up)
    const frontWorld = _v3.set(0, this.spec.cgHeightM, this.spec.frontAxleZ).applyQuaternion(_q).add(this.prevPosition);
    this.body.addForceAtPoint(
      { x: -_up.x * frontDownforce, y: -_up.y * frontDownforce, z: -_up.z * frontDownforce },
      { x: frontWorld.x, y: frontWorld.y, z: frontWorld.z },
      true
    );
    const rearWorld = _v4.set(0, this.spec.cgHeightM, this.spec.rearAxleZ).applyQuaternion(_q).add(this.prevPosition);
    this.body.addForceAtPoint(
      { x: -_up.x * rearDownforce, y: -_up.y * rearDownforce, z: -_up.z * rearDownforce },
      { x: rearWorld.x, y: rearWorld.y, z: rearWorld.z },
      true
    );

    // 1. Suspension raycast & spring-damper forces
    _rayDir.copy(_up).negate();
    const maxRayDist = this.spec.suspensionRestLengthM + this.spec.frontWheelRadiusM;

    const wheelSuspForces = [0, 0, 0, 0];
    const wheelHitNormals = [
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, 1, 0)
    ];

    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      w.prevCompression = w.compression;

      const worldMount = _v3.copy(w.localMount).applyQuaternion(_q).add(this.prevPosition);
      const hit = physicsWorld.raycastGround(
        { x: worldMount.x, y: worldMount.y, z: worldMount.z },
        { x: _rayDir.x, y: _rayDir.y, z: _rayDir.z },
        maxRayDist,
        this.body
      );

      if (hit && hit.distance <= maxRayDist) {
        w.grounded = true;
        w.surface = hit.surface;
        const comp = clamp(maxRayDist - hit.distance, 0, this.spec.suspensionMaxTravelM);
        w.compression = comp;
        const compVel = (comp - w.prevCompression) / Math.max(dt, 1e-4);

        const k = w.isFront ? this.spec.frontSpringRateNm : this.spec.rearSpringRateNm;
        const c = compVel >= 0
          ? (w.isFront ? this.spec.frontDamperBumpNsM : this.spec.rearDamperBumpNsM)
          : (w.isFront ? this.spec.frontDamperReboundNsM : this.spec.rearDamperReboundNsM);

        // Bump-stop progressive stiffening near full compression
        const bumpStop = comp > this.spec.suspensionMaxTravelM * 0.85
          ? (comp - this.spec.suspensionMaxTravelM * 0.85) * k * 2.5
          : 0;

        let springForce = k * comp + c * compVel + bumpStop;
        // Clamp negative pull (wheels push up, never glue car down)
        springForce = clamp(springForce, 0, this.spec.massKg * 48);
        wheelSuspForces[i] = springForce;
        wheelHitNormals[i].set(hit.normal.x, hit.normal.y, hit.normal.z).normalize();

        w.worldContact.copy(worldMount).addScaledVector(_rayDir, hit.distance);
        w.worldHub.copy(w.worldContact).addScaledVector(_up, w.radius);
      } else {
        w.grounded = false;
        w.surface = 'asphalt';
        w.compression = 0;
        w.normalLoad = 0;
        w.worldContact.copy(worldMount).addScaledVector(_rayDir, maxRayDist);
        w.worldHub.copy(w.worldContact).addScaledVector(_up, w.radius);
      }
    }

    // Anti-roll bars (front FL-FR, rear RL-RR) resist body roll in corners
    const frontRollDiff = this.wheels[0].compression - this.wheels[1].compression;
    const frontArb = frontRollDiff * this.spec.frontAntiRollNm;
    if (this.wheels[0].grounded) wheelSuspForces[0] = Math.max(0, wheelSuspForces[0] + frontArb);
    if (this.wheels[1].grounded) wheelSuspForces[1] = Math.max(0, wheelSuspForces[1] - frontArb);

    const rearRollDiff = this.wheels[2].compression - this.wheels[3].compression;
    const rearArb = rearRollDiff * this.spec.rearAntiRollNm;
    if (this.wheels[2].grounded) wheelSuspForces[2] = Math.max(0, wheelSuspForces[2] + rearArb);
    if (this.wheels[3].grounded) wheelSuspForces[3] = Math.max(0, wheelSuspForces[3] - rearArb);

    // Apply vertical suspension forces at mount points
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      const fSusp = wheelSuspForces[i];
      w.normalLoad = fSusp;
      if (w.grounded && fSusp > 0) {
        const n = wheelHitNormals[i];
        const worldMount = _v3.copy(w.localMount).applyQuaternion(_q).add(this.prevPosition);
        this.body.addForceAtPoint(
          { x: n.x * fSusp, y: n.y * fSusp, z: n.z * fSusp },
          { x: worldMount.x, y: worldMount.y, z: worldMount.z },
          true
        );
      }
    }

    // 2. Powertrain (rear-wheel drive)
    const rearAvgOmega = (this.wheels[2].omega + this.wheels[3].omega) * 0.5;
    const ptOut = options.holdOnGrid
      ? { driveTorqueTotalNm: 0, shifted: false, shiftDirection: 0 as const }
      : stepPowertrain(
          this.powertrain,
          this.spec,
          dt,
          throttleCmd,
          brakeCmd,
          rearAvgOmega,
          forwardSpeedMs,
          options.transmission
        );

    if (ptOut.shifted) {
      this.lastShiftEvent = { shifted: true, direction: ptOut.shiftDirection };
    }

    // Effective brake input (in auto reverse, throttle acts as brake while moving backward)
    let activeBrake = brakeCmd;
    if (options.transmission === 'auto' && this.powertrain.gear === -1 && forwardSpeedMs < -0.5) {
      activeBrake = throttleCmd;
    }

    // 3. Per-wheel tire forces & implicit-substepped wheel angular dynamics
    this.absActive = false;
    this.tcActive = false;

    const wheelSubSteps = 4;
    const subDt = dt / wheelSubSteps;

    const hybridOut = stepHybrid(this.hybrid, dt,
      this.powertrain.shiftCooldownSec > 0 || options.holdOnGrid ? 0 : throttleCmd,
      options.holdOnGrid || !this.wheels[2].grounded || !this.wheels[3].grounded ? 0 : brakeCmd,
      rearAvgOmega, Math.max(0, forwardSpeedMs), options.trackProgress ?? 0,
      (this.spec.gearRatios[this.powertrain.gear] ?? 0) * this.spec.finalDriveRatio,
      this.overtakeActive);
    const axleTorque = ptOut.driveTorqueTotalNm + hybridOut.driveTorqueNm - hybridOut.regenTorqueNm;
    const lsdTorque = differentialTransfer(this.wheels[2].omega, this.wheels[3].omega, axleTorque);

    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      const surf = SURFACE_PROPERTIES[w.surface];

      // World velocity at wheel contact point: v + omega x r
      _worldPoint.copy(w.worldContact).sub(this.prevPosition);
      const rCrossX = _v2.y * _worldPoint.z - _v2.z * _worldPoint.y;
      const rCrossY = _v2.z * _worldPoint.x - _v2.x * _worldPoint.z;
      const rCrossZ = _v2.x * _worldPoint.y - _v2.y * _worldPoint.x;
      _v4.set(_v1.x + rCrossX, _v1.y + rCrossY, _v1.z + rCrossZ);

      // Transform contact velocity into car local frame
      _v4.applyQuaternion(_qInv);

      // Wheel heading/right in car local XZ plane
      const s = Math.sin(w.steerAngle);
      const c = Math.cos(w.steerAngle);
      // Forward unit vector: (-s, -c), Right unit vector: (c, -s)
      const vWheelFwd = _v4.x * -s + _v4.z * -c;
      const vWheelRight = _v4.x * c + _v4.z * -s;

      // Base brake torque per wheel
      let brakeTorque =
        activeBrake *
        this.spec.maxBrakeTorqueNm *
        (w.isFront ? this.spec.brakeBiasFront * 0.5 : (1 - this.spec.brakeBiasFront) * 0.5);

      // Regeneration replaces part of rear hydraulic braking.
      if (!w.isFront && w.grounded) brakeTorque = Math.max(0, brakeTorque - Math.abs(hybridOut.regenTorqueNm) * 0.5);
      if (!w.isFront && handbrakeCmd > 0.05) {
        brakeTorque += handbrakeCmd * this.spec.handbrakeTorqueNm;
      }

      // Base drive torque (rear wheels only)
      let driveTorque = 0;
      if (!w.isFront) {
        driveTorque = axleTorque * 0.5 + (i === 2 ? -lsdTorque : lsdTorque);
        if (options.tractionControl && throttleCmd > 0.15 && w.grounded) {
          // Proportional traction control targeting peak grip slip ratio (~0.11)
          const peakGripTorque = Math.max(0, w.normalLoad) * 1.85 * w.radius;
          if (driveTorque > peakGripTorque * 1.06 && w.omega >= 0) {
            driveTorque = peakGripTorque * 1.06;
            this.tcActive = true;
          } else if (w.slipRatio > 0.12 && forwardSpeedMs > 2.5) {
            const cut = clamp((w.slipRatio - 0.12) / 0.16, 0, 0.92);
            driveTorque *= 1 - cut;
            this.tcActive = true;
          }
        }
      }

      // ABS modulation if enabled
      let locked = false;
      if (options.abs && brakeTorque > 300 && w.grounded && Math.abs(forwardSpeedMs) > 4.5) {
        if (w.slipRatio < -0.17) {
          const release = clamp((-w.slipRatio - 0.17) / 0.22, 0, 0.85);
          brakeTorque *= 1 - release;
          this.absActive = true;
        }
      } else if (brakeTorque > 900 && Math.abs(w.omega) < 2.2 && Math.abs(vWheelFwd) > 5.0) {
        locked = true;
      }
      w.locked = locked;

      let avgFx = 0;
      let avgFy = 0;
      let lastTireOut = { slipRatio: 0, slipAngle: 0, skidIntensity: 0 };

      for (let sub = 0; sub < wheelSubSteps; sub++) {
        const tireOut = computeTireForces(
          {
            normalLoadN: w.grounded ? w.normalLoad : 0,
            vWheelFwd,
            vWheelRight,
            omega: w.omega,
            wheelRadiusM: w.radius,
            surfaceGrip: surf.gripMultiplier,
            isFront: w.isFront,
            locked: w.locked,
            thermalGrip: tireThermalGrip(w.thermal)
          },
          this.spec
        );

        lastTireOut = tireOut;
        avgFx += tireOut.fxFwd;
        avgFy += tireOut.fyRight;

        // Road reaction torque on wheel
        const roadTorque = -tireOut.fxFwd * w.radius;
        const rollingTorque =
          w.grounded && Math.abs(w.omega) > 0.1
            ? -Math.sign(w.omega) * surf.rollingResistance * w.normalLoad * w.radius
            : 0;

        // Brake torque strictly opposes current wheel rotation (cannot reverse wheel by itself)
        const netNoBrake = driveTorque + roadTorque + rollingTorque;
        let omegaNext = w.omega + (netNoBrake / this.spec.wheelInertiaKgM2) * subDt;

        if (brakeTorque > 0) {
          const maxBrakeDeltaOmega = (brakeTorque / this.spec.wheelInertiaKgM2) * subDt;
          if (Math.abs(omegaNext) <= maxBrakeDeltaOmega) {
            omegaNext = 0;
          } else {
            omegaNext -= Math.sign(omegaNext) * maxBrakeDeltaOmega;
          }
        }

        // Prevent unphysical runaway wheel spin in mid-air or low speed
        w.omega = clamp(omegaNext, -120, 320);
      }

      avgFx /= wheelSubSteps;
      avgFy /= wheelSubSteps;

      w.slipRatio = lastTireOut.slipRatio;
      w.slipAngle = lastTireOut.slipAngle;
      w.skidIntensity = lastTireOut.skidIntensity;
      w.spinAngle += w.omega * dt;
      const slipPower = Math.abs(avgFx * (w.omega * w.radius - vWheelFwd))
        + Math.abs(avgFy * vWheelRight);
      stepTireThermal(w.thermal, dt, slipPower, speedMs, w.grounded);

      // Brake disc glow temperature (0..1)
      const heatRate = activeBrake * clamp(speedMs / 65, 0, 1) * 1.8;
      w.brakeTemp = clamp(w.brakeTemp + (heatRate - 0.55) * dt, 0, 1);

      if (w.grounded && w.normalLoad > 1) {
        // Rotate tire force back into car local frame
        const fxLocal = avgFx * -s + avgFy * c;
        const fzLocal = avgFx * -c + avgFy * -s;

        // Add subtle loose-surface rolling resistance directly on chassis
        const extraDrag = -surf.rollingResistance * w.normalLoad * clamp(vWheelFwd / 3, -1, 1);
        _wheelLocalForce.set(fxLocal, 0, fzLocal - extraDrag);
        _wheelWorldForce.copy(_wheelLocalForce).applyQuaternion(_q);

        // Apply tire force slightly below CG (scaled contact moment arm) for authentic,
        // controlled pitch/roll weight transfer without unrealistic rollover launches.
        const forcePointY = Math.max(this.spec.cgHeightM - 0.24, 0.04);
        const worldForcePt = _v3
          .set(w.localMount.x, forcePointY, w.localMount.z)
          .applyQuaternion(_q)
          .add(this.prevPosition);

        this.body.addForceAtPoint(
          { x: _wheelWorldForce.x, y: _wheelWorldForce.y, z: _wheelWorldForce.z },
          { x: worldForcePt.x, y: worldForcePt.y, z: worldForcePt.z },
          true
        );
      }
    }

    // Subtle parked hold so car rests calmly at zero throttle/speed without creeping on tiny slope
    if (speedMs < 0.25 && throttleCmd < 0.02 && (brakeCmd > 0.1 || options.holdOnGrid)) {
      this.body.setLinvel({ x: 0, y: Math.min(0, lv.y), z: 0 }, true);
      this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }

    // Keep chassis from excessive yaw/pitch spinning on crazy barrier bounces
    const ang = this.body.angvel();
    const maxAng = 8.0;
    if (Math.abs(ang.x) > maxAng || Math.abs(ang.y) > maxAng || Math.abs(ang.z) > maxAng) {
      this.body.setAngvel(
        {
          x: clamp(ang.x, -maxAng, maxAng),
          y: clamp(ang.y, -maxAng, maxAng),
          z: clamp(ang.z, -maxAng, maxAng)
        },
        true
      );
    }

    // Suppress unphysical aerodynamic pitch/roll velocity overshoot from hard curb hits
    if (lateralSpeedMs !== 0 && !Number.isFinite(speedMs)) {
      this.reset({ x: 0, y: 0.5, z: 0 }, { x: 0, y: 0, z: 0, w: 1 });
    }
  }

  getInterpolatedTransform(alpha: number, outPos: THREE.Vector3, outQuat: THREE.Quaternion): void {
    const pos = this.body.translation();
    const rot = this.body.rotation();
    _prevPos.set(pos.x, pos.y, pos.z);
    _prevQuat.set(rot.x, rot.y, rot.z, rot.w);
    outPos.copy(this.prevPosition).lerp(_prevPos, alpha);
    outQuat.copy(this.prevRotation).slerp(_prevQuat, alpha);
  }

  getTelemetry(): VehicleTelemetry {
    const pos = this.body.translation();
    const rot = this.body.rotation();
    const lv = this.body.linvel();
    const av = this.body.angvel();

    _q.set(rot.x, rot.y, rot.z, rot.w);
    _qInv.copy(_q).invert();
    _v1.set(lv.x, lv.y, lv.z);
    _v3.copy(_v1).applyQuaternion(_qInv);

    const speedMs = _v1.length();
    const forwardSpeedMs = -_v3.z;
    const lateralSpeedMs = _v3.x;

    // Dominant surface from grounded wheels
    let surface: SurfaceType = 'asphalt';
    const worstRank: Record<SurfaceType, number> = {
      asphalt: 0,
      pit: 0,
      curb: 1,
      runoff: 2,
      grass: 3,
      gravel: 4
    };
    let bestRank = -1;
    for (const w of this.wheels) {
      if (w.grounded && worstRank[w.surface] > bestRank) {
        bestRank = worstRank[w.surface];
        surface = w.surface;
      }
    }

    const wheelsTel = this.wheels.map((w): WheelTelemetry => ({
      id: w.id,
      isFront: w.isFront,
      grounded: w.grounded,
      surface: w.surface,
      compression: w.compression,
      compressionRatio: clamp(w.compression / this.spec.suspensionMaxTravelM, 0, 1),
      normalLoad: w.normalLoad,
      slipRatio: w.slipRatio,
      slipAngle: w.slipAngle,
      omega: w.omega,
      wheelSpinAngle: w.spinAngle,
      steerAngle: w.steerAngle,
      skidIntensity: w.skidIntensity,
      locked: w.locked,
      brakeTemp: w.brakeTemp,
      treadTempC: w.thermal.treadC,
      carcassTempC: w.thermal.carcassC,
      tireWear: w.thermal.wear,
      worldContact: { x: w.worldContact.x, y: w.worldContact.y, z: w.worldContact.z },
      worldHub: { x: w.worldHub.x, y: w.worldHub.y, z: w.worldHub.z }
    })) as [WheelTelemetry, WheelTelemetry, WheelTelemetry, WheelTelemetry];

    return {
      position: { x: pos.x, y: pos.y, z: pos.z },
      rotation: { x: rot.x, y: rot.y, z: rot.z, w: rot.w },
      linearVelocity: { x: lv.x, y: lv.y, z: lv.z },
      angularVelocity: { x: av.x, y: av.y, z: av.z },
      speedMs,
      speedKmh: speedMs * 3.6,
      forwardSpeedMs,
      lateralSpeedMs,
      gear: this.powertrain.gear,
      rpm: this.powertrain.rpm,
      maxRpm: this.spec.maxRpm,
      throttle: this.lastInput.throttle,
      brake: this.lastInput.brake,
      steerAngle: this.currentSteerAngle,
      hybridEnergyJ: this.hybrid.energyJ,
      hybridDeployW: this.hybrid.deployedW,
      hybridRecoveryW: this.hybrid.recoveredW,
      downforceN: this.downforceN,
      dragN: this.dragN,
      lateralG: this.lateralG,
      longitudinalG: this.longitudinalG,
      wheels: wheelsTel,
      lastImpactSpeed: this.lastImpactSpeed,
      lastImpactTime: this.lastImpactTime,
      inPitLane: this.lastMeta.inPitLane,
      pitLimiterActive: this.lastMeta.pitLimiterActive,
      offTrack: this.lastMeta.offTrack,
      surface,
      trackProgress: this.lastMeta.trackProgress,
      lateralOffset: this.lastMeta.lateralOffset,
      absActive: this.absActive,
      tcActive: this.tcActive,
      drsAvailable: this.lastMeta.drsAvailable,
      drsActive: this.drsActive,
      overtakeActive: this.overtakeActive,
      overtakeAvailable: this.overtakeAvailable
    };
  }
}
