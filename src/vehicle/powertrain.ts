import { clamp } from '../core/math.ts';
import type { CarSpec } from './carSpec.ts';
import type { TransmissionMode } from '../core/types.ts';

export interface PowertrainState {
  gear: number;          // -1 (R), 0 (N), 1..8
  rpm: number;
  shiftCooldownSec: number;
  shiftTargetGear: number | null;
  revLimiterHit: boolean;
}

export function createPowertrainState(spec: CarSpec): PowertrainState {
  return {
    gear: 1,
    rpm: spec.idleRpm,
    shiftCooldownSec: 0,
    shiftTargetGear: null,
    revLimiterHit: false
  };
}

/**
 * Documented normalized hybrid-era engine torque curve (0..1 of peakTorqueNm).
 * Strong mid-range electric deployment tapering slightly near redline.
 */
export function evaluateTorqueCurve(rpm: number, spec: CarSpec): number {
  const t = clamp((rpm - spec.idleRpm) / (spec.maxRpm - spec.idleRpm), 0, 1);
  // Broad plateau from 0.25..0.85, gentle dip past 0.92 toward limiter
  if (t < 0.2) {
    return 0.72 + (t / 0.2) * 0.20;
  }
  if (t < 0.55) {
    return 0.92 + ((t - 0.2) / 0.35) * 0.08;
  }
  if (t < 0.88) {
    return 1.0 - ((t - 0.55) / 0.33) * 0.06;
  }
  return 0.94 - ((t - 0.88) / 0.12) * 0.18;
}

export function requestShiftUp(state: PowertrainState): void {
  if (state.shiftCooldownSec > 0) return;
  if (state.gear < 8) {
    state.shiftTargetGear = state.gear + 1;
    state.shiftCooldownSec = 0.055;
  }
}

export function requestShiftDown(state: PowertrainState, forwardSpeedMs: number): void {
  if (state.shiftCooldownSec > 0) return;
  if (state.gear === 1 && forwardSpeedMs > 6.5) return; // over-rev/reverse protection
  if (state.gear === 0 && forwardSpeedMs > 3.5) return;
  if (state.gear > -1) {
    state.shiftTargetGear = state.gear - 1;
    state.shiftCooldownSec = 0.055;
  }
}

export interface PowertrainStepOutput {
  driveTorqueTotalNm: number;  // Total torque applied across rear wheels
  shifted: boolean;
  shiftDirection: -1 | 0 | 1;
}

export function stepPowertrain(
  state: PowertrainState,
  spec: CarSpec,
  dt: number,
  throttle: number,
  brake: number,
  rearWheelOmega: number,
  forwardSpeedMs: number,
  transmission: TransmissionMode
): PowertrainStepOutput {
  let shifted = false;
  let shiftDirection: -1 | 0 | 1 = 0;

  if (state.shiftCooldownSec > 0) {
    state.shiftCooldownSec = Math.max(0, state.shiftCooldownSec - dt);
    if (state.shiftCooldownSec === 0 && state.shiftTargetGear !== null) {
      const prev = state.gear;
      state.gear = state.shiftTargetGear;
      state.shiftTargetGear = null;
      if (state.gear !== prev) {
        shifted = true;
        shiftDirection = state.gear > prev ? 1 : -1;
      }
    }
  }

  // Automatic transmission logic (including clean brake-to-reverse)
  if (transmission === 'auto' && state.shiftCooldownSec <= 0) {
    if (forwardSpeedMs < 1.2 && brake > 0.25 && throttle < 0.05) {
      if (state.gear !== -1) {
        state.gear = -1;
        shifted = true;
        shiftDirection = -1;
      }
    } else if (state.gear === -1 && throttle > 0.15 && forwardSpeedMs > -2.5) {
      state.gear = 1;
      shifted = true;
      shiftDirection = 1;
    } else if (state.gear === 0 && throttle > 0.1) {
      state.gear = 1;
      shifted = true;
      shiftDirection = 1;
    } else if (state.gear >= 1) {
      const gearRatio = spec.gearRatios[state.gear] ?? 1;
      const wheelDrivenRpm =
        (Math.abs(rearWheelOmega) * Math.abs(gearRatio) * spec.finalDriveRatio * 60) / (Math.PI * 2);

      if (state.gear < 8 && wheelDrivenRpm > spec.shiftUpRpm && throttle > 0.2) {
        state.shiftTargetGear = state.gear + 1;
        state.shiftCooldownSec = spec.shiftTimeSec;
      } else if (state.gear > 1 && wheelDrivenRpm < spec.shiftDownRpm) {
        const lowerRatio = spec.gearRatios[state.gear - 1] ?? 1;
        const lowerRpm =
          (Math.abs(rearWheelOmega) * Math.abs(lowerRatio) * spec.finalDriveRatio * 60) /
          (Math.PI * 2);
        if (lowerRpm < spec.maxRpm * 0.91) {
          state.shiftTargetGear = state.gear - 1;
          state.shiftCooldownSec = spec.shiftTimeSec;
        }
      }
    }
  }

  const ratio = spec.gearRatios[state.gear] ?? 0;
  const totalRatio = ratio * spec.finalDriveRatio;

  // Compute wheel-coupled engine RPM
  let targetRpm: number;
  if (state.gear === 0 || state.shiftCooldownSec > 0) {
    targetRpm = spec.idleRpm + throttle * (spec.maxRpm - spec.idleRpm) * 0.72;
  } else {
    const coupledRpm = (rearWheelOmega * totalRatio * 60) / (Math.PI * 2);
    const clutchBlend = clamp(Math.abs(forwardSpeedMs) / 7.5, 0, 1);
    const launchRpm = spec.idleRpm + throttle * 4600;
    targetRpm = Math.max(spec.idleRpm, launchRpm * (1 - clutchBlend) + Math.abs(coupledRpm) * clutchBlend);
  }

  const rpmRate = state.shiftCooldownSec > 0 ? 18 : 24;
  state.rpm += (targetRpm - state.rpm) * (1 - Math.exp(-rpmRate * dt));
  state.rpm = clamp(state.rpm, spec.idleRpm, spec.maxRpm + 250);

  state.revLimiterHit = state.rpm >= spec.maxRpm;

  // Torque output (cut slightly during shift and at rev limiter)
  let effectiveThrottle = throttle;
  if (state.gear === -1 && transmission === 'auto') {
    // In auto mode, pressing brake while stopped/reversing drives reverse throttle
    effectiveThrottle = Math.max(brake, throttle);
  }

  if (state.gear === 0 || state.shiftCooldownSec > 0) {
    return { driveTorqueTotalNm: 0, shifted, shiftDirection };
  }

  const limiterFactor = state.revLimiterHit ? 0.0 : clamp((spec.maxRpm - state.rpm) / 220, 0, 1);
  const curve = evaluateTorqueCurve(state.rpm, spec);
  const engineTorque = spec.peakTorqueNm * curve * effectiveThrottle * limiterFactor;
  const engineBrake =
    effectiveThrottle < 0.05 && Math.abs(rearWheelOmega) > 2
      ? -Math.sign(rearWheelOmega) * spec.engineBrakeTorqueNm * (state.rpm / spec.maxRpm)
      : 0;

  let wheelTorque = engineTorque * totalRatio * spec.drivetrainEfficiency;
  if (effectiveThrottle < 0.05) {
    wheelTorque += engineBrake * Math.abs(totalRatio) * 0.5;
  }

  return {
    driveTorqueTotalNm: wheelTorque,
    shifted,
    shiftDirection
  };
}
