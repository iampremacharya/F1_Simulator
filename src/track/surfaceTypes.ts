import type { SurfaceType } from '../core/types.ts';

export interface SurfaceProperties {
  type: SurfaceType;
  gripMultiplier: number;       // Scales peak tire mu
  rollingResistance: number;    // Additional rolling drag coeff
  dampingBoost: number;         // Slight bump/drag feel on loose surfaces
  rumbleIntensity: number;      // Suspension vibration cue
  dustColor: string;
}

/**
 * Documented surface parameters (tuned gameplay/sim estimates).
 */
export const SURFACE_PROPERTIES: Record<SurfaceType, SurfaceProperties> = {
  asphalt: {
    type: 'asphalt',
    gripMultiplier: 1.0,
    rollingResistance: 0.015,
    dampingBoost: 0,
    rumbleIntensity: 0,
    dustColor: '#3a3f46'
  },
  curb: {
    type: 'curb',
    gripMultiplier: 0.90,
    rollingResistance: 0.022,
    dampingBoost: 0.08,
    rumbleIntensity: 0.65,
    dustColor: '#b0b5bc'
  },
  runoff: {
    type: 'runoff',
    gripMultiplier: 0.82,
    rollingResistance: 0.028,
    dampingBoost: 0.05,
    rumbleIntensity: 0.12,
    dustColor: '#4c5664'
  },
  grass: {
    type: 'grass',
    gripMultiplier: 0.50,
    rollingResistance: 0.075,
    dampingBoost: 0.28,
    rumbleIntensity: 0.42,
    dustColor: '#567542'
  },
  gravel: {
    type: 'gravel',
    gripMultiplier: 0.44,
    rollingResistance: 0.19,
    dampingBoost: 0.45,
    rumbleIntensity: 0.72,
    dustColor: '#b4a282'
  },
  pit: {
    type: 'pit',
    gripMultiplier: 0.94,
    rollingResistance: 0.016,
    dampingBoost: 0,
    rumbleIntensity: 0,
    dustColor: '#383d44'
  }
};
