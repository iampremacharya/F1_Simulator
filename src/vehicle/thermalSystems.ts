import { clamp } from '../core/math.ts';

export interface TireThermalState {
  treadC: number;
  carcassC: number;
  wear: number;
}

export function createTireThermalState(): TireThermalState {
  return { treadC: 92, carcassC: 80, wear: 0 };
}

// Two thermal masses exchange heat. Slip work heats the tread and air speed
// controls convection. Parameters are estimated for a playable dry slick.
export function stepTireThermal(
  state: TireThermalState, dt: number, slipPowerW: number, speedMs: number, grounded: boolean
): void {
  const ambient = 28;
  const power = grounded ? clamp(slipPowerW, 0, 180000) : 0;
  const exchange = (state.treadC - state.carcassC) * 95;
  const airLoss = (state.treadC - ambient) * (12 + 0.65 * Math.abs(speedMs));
  const coreLoss = (state.carcassC - ambient) * 12;
  state.treadC = clamp(state.treadC + (power * 0.72 - exchange - airLoss) * dt / 7500, ambient, 190);
  state.carcassC = clamp(state.carcassC + (exchange - coreLoss) * dt / 28000, ambient, 160);
  state.wear = clamp(state.wear + power * dt / 1.8e8, 0, 1);
}

export function tireThermalGrip(state: TireThermalState): number {
  const distance = state.treadC < 92 ? (92 - state.treadC) / 65 : (state.treadC - 92) / 48;
  return clamp(1 - 0.32 * distance * distance, 0.58, 1) * (1 - 0.24 * state.wear);
}

export interface HybridState {
  energyJ: number;
  deployedW: number;
  recoveredW: number;
}

export const HYBRID_CAPACITY_J = 4e6;

export function createHybridState(): HybridState {
  return { energyJ: 2e6, deployedW: 0, recoveredW: 0 };
}

// Wheel-side power is limited by motor speed, battery charge and conversion loss.
export function stepHybrid(
  state: HybridState, dt: number, throttle: number, brake: number, rearOmega: number, speedMs: number
): { driveTorqueNm: number; regenTorqueNm: number } {
  const omega = Math.abs(rearOmega);
  const usable = Math.max(omega, 1);
  const efficiency = 0.90;
  const demand = clamp(throttle, 0, 1) * clamp((speedMs - 5) / 12, 0, 1) * (brake < 0.05 ? 1 : 0);
  const deploy = Math.min(120000 * demand, 450 * omega, state.energyJ * efficiency / dt);
  const recovery = Math.min(90000 * clamp(brake, 0, 1), 320 * clamp(brake, 0, 1) * omega,
    (HYBRID_CAPACITY_J - state.energyJ) / (dt * efficiency));
  state.energyJ = clamp(state.energyJ + (recovery * efficiency - deploy / efficiency) * dt, 0, HYBRID_CAPACITY_J);
  state.deployedW = deploy;
  state.recoveredW = recovery;
  return { driveTorqueNm: deploy / usable * Math.sign(rearOmega), regenTorqueNm: recovery / usable };
}

export interface GroundEffect {
  frontScale: number;
  rearScale: number;
  dragScale: number;
}

// Reduced-order aero map. Clearance is measured at each axle in metres.
// Low clearance models floor choking and high clearance models loss of suction.
export function groundEffectMap(frontClearance: number, rearClearance: number): GroundEffect {
  const suction = (height: number) => {
    const low = clamp((height - 0.025) / 0.055, 0, 1);
    const high = clamp((height - 0.085) / 0.24, 0, 1);
    return (0.50 + 0.50 * low * low * (3 - 2 * low)) * (1 - 0.40 * high);
  };
  const frontScale = 0.45 + 0.55 * suction(frontClearance);
  const rearScale = 0.35 + 0.65 * suction(rearClearance);
  return { frontScale, rearScale, dragScale: 1 + 0.08 * (2 - frontScale - rearScale) };
}

// Torque-sensitive limited-slip differential, bounded by available axle torque.
export function differentialTransfer(leftOmega: number, rightOmega: number, axleTorque: number): number {
  const capacity = Math.min(650, 80 + Math.abs(axleTorque) * 0.16);
  return clamp((leftOmega - rightOmega) * 240, -capacity, capacity);
}
