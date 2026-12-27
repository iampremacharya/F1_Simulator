import * as THREE from 'three';
import { clamp, wrap01, wrapAngle } from '../core/math.ts';
import type { InputState, VehicleTelemetry } from '../core/types.ts';
import type { BuiltTrack } from '../track/trackBuilder.ts';

const _fwd = new THREE.Vector3();
const _q = new THREE.Quaternion();

/**
 * Physics-driven AI racing controller.
 * Drives the exact same VehiclePhysics and Rapier collision bodies as the player:
 * follows the circuit racing line, brakes ahead of corners using curvature speed limits,
 * avoids nearby vehicles gently, and recovers cleanly if bumped off-track.
 */
export class AiDriver {
  readonly skill: number;         // 0.7..1.05
  readonly laneBias: number;      // subtle personal racing-line variation (m)
  private stuckTimerSec = 0;
  private recoverTimerSec = 0;

  constructor(skill = 0.90, laneBias = 0) {
    this.skill = clamp(skill, 0.65, 1.05);
    this.laneBias = laneBias;
  }

  reset(): void {
    this.stuckTimerSec = 0;
    this.recoverTimerSec = 0;
  }

  computeInput(
    dt: number,
    selfTel: VehicleTelemetry,
    track: BuiltTrack,
    otherCars: VehicleTelemetry[],
    allowDrive: boolean
  ): InputState {
    if (!allowDrive) {
      return {
        throttle: 0.35,
        brake: 1,
        steer: 0,
        handbrake: 0,
        shiftUp: false,
        shiftDown: false,
        lookBack: false
      };
    }

    const pos = selfTel.position;
    const speedMs = Math.max(0, selfTel.forwardSpeedMs);
    const proj = track.projectPoint(pos.x, pos.z, pos.y);

    // Dynamic lookahead distance along spline (14 m slow -> 38 m fast)
    const lookDistM = clamp(12 + speedMs * 0.42, 12, 38);
    const tAhead = wrap01(proj.t + lookDistM / track.totalLengthM);
    const ahead = track.getInterpolatedSample(tAhead);

    // Base target lateral offset on racing line (+ gentle lane bias + car avoidance)
    let targetOffset = clamp(
      ahead.racingLineOffset + this.laneBias,
      -(ahead.halfWidth - 2.3),
      ahead.halfWidth - 2.3
    );

    // Simple safe vehicle avoidance: check nearby cars ahead in our lane
    for (const other of otherCars) {
      const dx = other.position.x - pos.x;
      const dz = other.position.z - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.5 && dist < 24) {
        _q.set(selfTel.rotation.x, selfTel.rotation.y, selfTel.rotation.z, selfTel.rotation.w);
        _fwd.set(0, 0, -1).applyQuaternion(_q);
        const dot = (dx * _fwd.x + dz * _fwd.z) / dist;
        if (dot > 0.72) {
          const otherProj = track.projectPoint(other.position.x, other.position.z, other.position.y);
          const latDiff = Math.abs(otherProj.lateralOffset - proj.lateralOffset);
          if (latDiff < 3.4) {
            // Pull safely to whichever side has more room
            const dodgeDir = otherProj.lateralOffset > 0 ? -1 : 1;
            targetOffset = clamp(
              otherProj.lateralOffset + dodgeDir * 4.0,
              -(ahead.halfWidth - 2.0),
              ahead.halfWidth - 2.0
            );
          }
        }
      }
    }

    // Target world point
    const targetPt = ahead.pos.clone().addScaledVector(ahead.right, targetOffset);
    const toTargetX = targetPt.x - pos.x;
    const toTargetZ = targetPt.z - pos.z;

    // Heading error (+ = target is LEFT of car nose, matching steer > 0)
    _q.set(selfTel.rotation.x, selfTel.rotation.y, selfTel.rotation.z, selfTel.rotation.w);
    _fwd.set(0, 0, -1).applyQuaternion(_q);
    const carYaw = Math.atan2(-_fwd.x, -_fwd.z);
    const desiredYaw = Math.atan2(-toTargetX, -toTargetZ);
    const yawErr = wrapAngle(desiredYaw - carYaw);

    const steer = clamp(yawErr * 2.5, -1, 1);

    // Look ahead for upcoming braking zone (near + medium + far)
    const sNear = track.getInterpolatedSample(wrap01(proj.t + 12 / track.totalLengthM));
    const sMid = track.getInterpolatedSample(wrap01(proj.t + 28 / track.totalLengthM));
    const sFar = track.getInterpolatedSample(wrap01(proj.t + 56 / track.totalLengthM));
    const cornerTargetSpeed =
      Math.min(
        sNear.recommendedSpeedMs,
        sMid.recommendedSpeedMs * 1.03,
        sFar.recommendedSpeedMs * 1.12
      ) * this.skill;

    // Slow down gently if wide of asphalt or correcting a large heading error
    const surfaceCap = selfTel.offTrack ? Math.min(cornerTargetSpeed, 28) : cornerTargetSpeed;
    const steerPenalty = 1 - clamp(Math.abs(yawErr) * 0.35, 0, 0.32);
    const targetSpeed = surfaceCap * steerPenalty;

    const speedErr = targetSpeed - speedMs;
    let throttle = 0;
    let brake = 0;
    if (speedErr >= -0.6) {
      throttle = clamp(0.45 + speedErr * 0.14, 0, 1);
      brake = 0;
    } else {
      throttle = 0;
      brake = clamp((-speedErr - 0.6) * 0.28, 0, 1);
    }

    // Recovery latch if stalled nose-first against barrier
    if (this.recoverTimerSec > 0) {
      this.recoverTimerSec = Math.max(0, this.recoverTimerSec - dt);
      return {
        throttle: 0,
        brake: 0.85,
        steer: -Math.sign(yawErr || 1) * 0.8,
        handbrake: 0,
        shiftUp: false,
        shiftDown: false,
        lookBack: false
      };
    }

    if (speedMs < 2.0) {
      this.stuckTimerSec += dt;
    } else {
      this.stuckTimerSec = 0;
    }

    if (this.stuckTimerSec > 1.8) {
      this.stuckTimerSec = 0;
      this.recoverTimerSec = 1.05;
    }

    return {
      throttle,
      brake,
      steer,
      handbrake: 0,
      shiftUp: false,
      shiftDown: false,
      lookBack: false
    };
  }
}
