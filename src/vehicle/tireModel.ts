import { clamp } from '../core/math.ts';
import type { CarSpec } from './carSpec.ts';

export interface TireInput {
  normalLoadN: number;
  vWheelFwd: number;      // wheel center speed along wheel heading (+ = forward)
  vWheelRight: number;    // wheel center speed along wheel right (+ = right)
  omega: number;          // wheel angular velocity (rad/s, + = forward roll)
  wheelRadiusM: number;
  surfaceGrip: number;
  isFront: boolean;
  locked: boolean;
  thermalGrip?: number;
}

export interface TireOutput {
  fxFwd: number;          // force along wheel heading (N)
  fyRight: number;        // force along wheel right (N)
  slipRatio: number;
  slipAngle: number;      // rad
  skidIntensity: number;  // 0..1
  effectiveMu: number;
}

/**
 * Combined-slip brush/Pacejka-inspired tire force model with:
 * - Vertical load sensitivity (higher load slightly decreases peak mu)
 * - Low-speed regularization to prevent singularities or sign-flip oscillation
 * - Friction-circle combined braking/traction + cornering saturation
 * - Progressive falloff beyond peak slip for controllable understeer/oversteer
 */
export function computeTireForces(input: TireInput, spec: CarSpec): TireOutput {
  const fz = Math.max(0, input.normalLoadN);
  if (fz <= 1) {
    return { fxFwd: 0, fyRight: 0, slipRatio: 0, slipAngle: 0, skidIntensity: 0, effectiveMu: 0 };
  }

  // Load sensitivity: slight mu reduction under heavy load
  const baseMu = input.isFront ? spec.frontPeakMu : spec.rearPeakMu;
  const loadRatio = fz / spec.loadSensitivityRefN;
  const loadPenalty = clamp(spec.loadSensitivityFactor * (loadRatio - 1), -0.14, 0.22);
  const effectiveMu = Math.max(0.25, (baseMu - loadPenalty) * input.surfaceGrip * (input.thermalGrip ?? 1));

  const maxForce = fz * effectiveMu;
  const vTire = input.omega * input.wheelRadiusM;
  const vAbsFwd = Math.abs(input.vWheelFwd);
  const vRef = Math.max(vAbsFwd, Math.abs(vTire), 1.8);

  // Longitudinal slip ratio (regularized at low speed)
  const rawSlipRatio = (vTire - input.vWheelFwd) / vRef;
  const slipRatio = clamp(rawSlipRatio, -1.5, 1.5);

  // Lateral slip angle (regularized at low speed so parked cars do not jitter)
  const vLatRef = Math.max(vAbsFwd, 2.2);
  const slipAngle = Math.atan2(input.vWheelRight, vLatRef);

  // Pacejka-like normalized curve: rises smoothly to 1.0, falls off gently to plateau
  const cLong = spec.longitudinalStiffness;
  const cLat = input.isFront ? spec.frontCorneringStiffness : spec.rearCorneringStiffness;

  const lonNorm = tireCurve(slipRatio * cLong, spec.slipFalloffLong);
  // Lateral force opposes rightward slip velocity
  const latNorm = -tireCurve(Math.tan(slipAngle) * cLat, spec.slipFalloffLat);

  // Locked wheel loses lateral bite sharply and shifts slightly lower longitudinally
  const lockedLatScale = input.locked ? 0.34 : 1.0;
  const lockedLonScale = input.locked ? 0.84 : 1.0;

  let fx = lonNorm * maxForce * lockedLonScale;
  let fy = latNorm * maxForce * lockedLatScale;

  // Low-speed smooth damping on lateral force to avoid resting drift
  if (vAbsFwd < 1.2) {
    const lowSpeedDamp = clamp(vAbsFwd / 1.2, 0, 1);
    const staticResist = clamp(-input.vWheelRight * fz * 1.4, -maxForce, maxForce);
    fy = fy * lowSpeedDamp + staticResist * (1 - lowSpeedDamp);
  }

  // Friction circle combination: limit resultant force to peak available grip
  const combinedMag = Math.hypot(fx, fy);
  if (combinedMag > maxForce && combinedMag > 1e-6) {
    const scale = maxForce / combinedMag;
    fx *= scale;
    fy *= scale;
  }

  // Skid intensity for audio/visual feedback (0..1)
  const speedFade = clamp((Math.hypot(input.vWheelFwd, input.vWheelRight) - 2.5) / 8.0, 0, 1);
  const slipDemand = Math.max(
    Math.abs(slipRatio) / 0.22,
    Math.abs(slipAngle) / 0.20,
    input.locked ? 0.95 : 0
  );
  const skidIntensity = clamp((slipDemand - 0.55) * 1.15, 0, 1) * speedFade;

  return {
    fxFwd: fx,
    fyRight: fy,
    slipRatio,
    slipAngle,
    skidIntensity,
    effectiveMu
  };
}

/**
 * Smooth single-peak tire response curve.
 * Input x is normalized slip * stiffness; output is in [-1, 1].
 */
function tireCurve(x: number, plateau: number): number {
  const s = Math.sign(x);
  const ax = Math.abs(x);
  // Peaks around ax ≈ 2.2, smoothly tapers toward `plateau` at high slip
  const bx = 0.72 * ax;
  const curvature = 0.12;
  const peak = Math.sin(1.42 * Math.atan(bx - curvature * (bx - Math.atan(bx))));
  const tailBlend = clamp((ax - 3.0) / 5.0, 0, 1);
  const mag = peak * (1 - tailBlend) + plateau * tailBlend;
  return s * clamp(mag, 0, 1);
}
