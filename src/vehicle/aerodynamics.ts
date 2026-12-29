import type { Vec3 } from '../core/types.ts';
import type { CarSpec } from './carSpec.ts';
import type { GroundEffect } from './thermalSystems.ts';

export interface AerodynamicForces {
  dynamicPressurePa: number;
  dragForceWorldN: Vec3;
  dragN: number;
  frontDownforceN: number;
  rearDownforceN: number;
}

/**
 * Reduced-order aero forces from air-relative flow. CdA and ClA are measured
 * or estimated vehicle coefficients; this function does not infer them from CFD.
 */
export function computeAerodynamicForces(
  airRelativeVelocityWorldMs: Vec3,
  spec: CarSpec,
  groundEffect: GroundEffect,
  drsActive: boolean
): AerodynamicForces {
  const speedMs = Math.hypot(
    airRelativeVelocityWorldMs.x,
    airRelativeVelocityWorldMs.y,
    airRelativeVelocityWorldMs.z
  );
  const dynamicPressurePa = 0.5 * spec.airDensityKgM3 * speedMs * speedMs;
  const drsDragScale = drsActive ? 1 - spec.drsDragReduction : 1;
  const effectiveCdA = spec.dragAreaCdA * groundEffect.dragScale * drsDragScale;
  const dragN = dynamicPressurePa * effectiveCdA;
  const dragScale = speedMs > 1e-9 ? -dragN / speedMs : 0;
  const wingIncidenceScale = drsActive ? 0.78 : 1;

  return {
    dynamicPressurePa,
    dragForceWorldN: {
      x: airRelativeVelocityWorldMs.x * dragScale,
      y: airRelativeVelocityWorldMs.y * dragScale,
      z: airRelativeVelocityWorldMs.z * dragScale
    },
    dragN,
    frontDownforceN: dynamicPressurePa * spec.frontDownforceClA * groundEffect.frontScale * wingIncidenceScale,
    rearDownforceN: dynamicPressurePa * spec.rearDownforceClA * groundEffect.rearScale * wingIncidenceScale
  };
}
