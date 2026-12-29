import { describe, expect, it } from 'vitest';
import { computeAerodynamicForces } from '../../src/vehicle/aerodynamics.ts';
import { DEFAULT_CAR_SPEC } from '../../src/vehicle/carSpec.ts';
import { groundEffectMap } from '../../src/vehicle/thermalSystems.ts';

describe('Air-relative aerodynamic forces', () => {
  it('uses dynamic pressure and directs drag opposite relative airflow', () => {
    const relativeAirMs = { x: -10, y: 0, z: -40 };
    const groundEffect = groundEffectMap(0.085, 0.085);
    const forces = computeAerodynamicForces(relativeAirMs, DEFAULT_CAR_SPEC, groundEffect, false);
    const speedMs = Math.hypot(relativeAirMs.x, relativeAirMs.y, relativeAirMs.z);
    const q = 0.5 * DEFAULT_CAR_SPEC.airDensityKgM3 * speedMs ** 2;

    expect(forces.dynamicPressurePa).toBeCloseTo(q, 8);
    expect(forces.dragN).toBeCloseTo(q * DEFAULT_CAR_SPEC.dragAreaCdA * groundEffect.dragScale, 8);
    expect(forces.dragForceWorldN.x).toBeGreaterThan(0);
    expect(forces.dragForceWorldN.z).toBeGreaterThan(0);
    expect(
      forces.dragForceWorldN.x * relativeAirMs.x + forces.dragForceWorldN.z * relativeAirMs.z
    ).toBeLessThan(0);
  });

  it('returns finite zero aero forces at zero relative airspeed', () => {
    const forces = computeAerodynamicForces(
      { x: 0, y: 0, z: 0 },
      DEFAULT_CAR_SPEC,
      groundEffectMap(0.085, 0.085),
      false
    );

    expect(forces.dynamicPressurePa).toBe(0);
    expect(forces.dragN).toBe(0);
    expect(forces.frontDownforceN).toBe(0);
    expect(forces.rearDownforceN).toBe(0);
    expect(Object.values(forces.dragForceWorldN).every(Number.isFinite)).toBe(true);
  });

  it('applies DRS drag reduction and lower wing incidence', () => {
    const input = { x: 0, y: 0, z: -60 };
    const groundEffect = groundEffectMap(0.085, 0.085);
    const closed = computeAerodynamicForces(input, DEFAULT_CAR_SPEC, groundEffect, false);
    const open = computeAerodynamicForces(input, DEFAULT_CAR_SPEC, groundEffect, true);

    expect(open.dragN).toBeCloseTo(closed.dragN * (1 - DEFAULT_CAR_SPEC.drsDragReduction), 8);
    expect(open.frontDownforceN).toBeCloseTo(closed.frontDownforceN * 0.78, 8);
    expect(open.rearDownforceN).toBeCloseTo(closed.rearDownforceN * 0.78, 8);
  });
});
