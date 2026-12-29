import { describe, expect, it } from 'vitest';
import {
  createHybridState, createTireThermalState, differentialTransfer, groundEffectMap,
  HYBRID_CAPACITY_J, stepHybrid, stepTireThermal, tireThermalGrip
} from '../../src/vehicle/thermalSystems.ts';
import { computeTireForces } from '../../src/vehicle/tireModel.ts';
import { DEFAULT_CAR_SPEC } from '../../src/vehicle/carSpec.ts';

describe('Reduced-order vehicle systems', () => {
  it('heats tires through slip work and reduces grip with heat and wear', () => {
    const tire = createTireThermalState();
    const grip = tireThermalGrip(tire);
    for (let i = 0; i < 1200; i++) stepTireThermal(tire, 1 / 120, 60000, 60, true);
    expect(tire.treadC).toBeGreaterThan(92);
    expect(tire.carcassC).toBeGreaterThan(80);
    expect(tire.wear).toBeGreaterThan(0);
    expect(tireThermalGrip(tire)).toBeLessThan(grip);
    expect(tireThermalGrip(tire)).toBeGreaterThan(0);
  });
  it('keeps hybrid energy bounded during deployment and recovery', () => {
    const state = createHybridState();
    for (let i = 0; i < 3000; i++) stepHybrid(state, 0.01, 1, 0, 180, 70, 0.1);
    expect(state.energyJ).toBeCloseTo(0, 4);
    expect(state.deployedW).toBe(0);
    for (let i = 0; i < 10000; i++) stepHybrid(state, 0.01, 0, 1, 180, 70, 0.2);
    expect(state.energyJ).toBeLessThanOrEqual(HYBRID_CAPACITY_J);
    expect(state.energyJ).toBeGreaterThan(0);
  });
  it('applies the ERS speed-power cap, start gate and direction-correct regeneration', () => {
    const state = createHybridState();
    stepHybrid(state, 0.01, 1, 0, 150, 0, 0.1, 18);
    expect(state.deployedW).toBe(0);
    expect(state.startGateCleared).toBe(false);

    stepHybrid(state, 0.01, 1, 0, 150, 50 / 3.6, 0.1, 18);
    expect(state.startGateCleared).toBe(true);
    expect(state.deployedW).toBeCloseTo(350000, -3);
    expect(state.deployedW).toBeLessThanOrEqual(350000);

    const reverse = createHybridState();
    reverse.startGateCleared = true;
    const recovered = stepHybrid(reverse, 0.01, 0, 1, -150, 70 / 3.6, 0.1, 18);
    expect(reverse.recoveredW).toBeGreaterThan(0);
    expect(recovered.regenTorqueNm).toBeLessThan(0);
    expect(-recovered.regenTorqueNm * Math.sign(-150)).toBeLessThan(0);
  });
  it('reduces floor suction at excessive or insufficient clearance', () => {
    const nominal = groundEffectMap(0.085, 0.085);
    expect(groundEffectMap(0.025, 0.025).frontScale).toBeLessThan(nominal.frontScale);
    expect(groundEffectMap(0.32, 0.32).rearScale).toBeLessThan(nominal.rearScale);
    expect(differentialTransfer(30, 10, 1000)).toBeGreaterThan(0);
    expect(differentialTransfer(10, 30, 1000)).toBeLessThan(0);
  });
  it('limits combined tire force to available grip', () => {
    const out = computeTireForces({
      normalLoadN: 4000, vWheelFwd: 30, vWheelRight: 7, omega: 110,
      wheelRadiusM: 0.36, surfaceGrip: 1, isFront: true, locked: false, thermalGrip: 0.8
    }, DEFAULT_CAR_SPEC);
    expect(Math.hypot(out.fxFwd, out.fyRight)).toBeLessThanOrEqual(4000 * out.effectiveMu + 1e-6);
  });
});

