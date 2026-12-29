/**
 * Vehicle physical parameters in SI units (m, s, kg, N, rad, rad/s).
 * Values are documented engineering estimates / tuned for playable realism —
 * NOT presented as official licensed Formula One telemetry specifications.
 */
export interface CarSpec {
  // Mass & inertia (estimated dry+driver+fuel nominal)
  massKg: number;
  cgHeightM: number;
  /** Principal inertia about body axes: X pitch, Y yaw, Z roll (kg·m²). */
  chassisInertiaKgM2: { x: number; y: number; z: number };
  chassisLengthM: number;
  chassisWidthM: number;
  chassisHeightM: number;
  colliderHalfExtents: { x: number; y: number; z: number };
  colliderOffsetY: number;

  // Dimensions (estimated modern open-wheel proportions)
  wheelbaseM: number;
  frontAxleZ: number;   // negative = forward (-Z)
  rearAxleZ: number;    // positive = rear (+Z)
  frontTrackM: number;
  rearTrackM: number;
  frontWheelRadiusM: number;
  rearWheelRadiusM: number;
  frontWheelWidthM: number;
  rearWheelWidthM: number;
  wheelInertiaKgM2: number;

  // Suspension (tuned spring-damper for 1/120 s stability & crisp response)
  suspensionRestLengthM: number;
  suspensionMaxTravelM: number;
  frontSpringRateNm: number;
  rearSpringRateNm: number;
  frontDamperBumpNsM: number;
  frontDamperReboundNsM: number;
  rearDamperBumpNsM: number;
  rearDamperReboundNsM: number;
  frontAntiRollNm: number;
  rearAntiRollNm: number;
  rideHeightTargetM: number;

  // Steering (tuned for desktop keyboard & gamepad feel)
  maxSteerAngleRad: number;
  highSpeedSteerFactor: number;

  // Tires (estimated slick dry compound, tuned for progressive slip)
  frontPeakMu: number;
  rearPeakMu: number;
  loadSensitivityRefN: number;
  loadSensitivityFactor: number;
  longitudinalMagicFormula: MagicFormulaShape;
  frontLateralMagicFormula: MagicFormulaShape;
  rearLateralMagicFormula: MagicFormulaShape;

  // Aerodynamics (estimated modern ground-effect balance)
  airDensityKgM3: number;
  dragAreaCdA: number;        // Cd * A (m^2)
  drsDragReduction: number;   // fraction drag reduction when DRS open
  frontDownforceClA: number;  // Cl_front * A (m^2)
  rearDownforceClA: number;   // Cl_rear * A (m^2)

  // Brakes (estimated carbon-ceramic system)
  maxBrakeTorqueNm: number;
  brakeBiasFront: number;     // fraction on front axle
  handbrakeTorqueNm: number;

  // Powertrain (estimated hybrid-era V6 turbo equivalent curve)
  idleRpm: number;
  maxRpm: number;
  shiftUpRpm: number;
  shiftDownRpm: number;
  shiftTimeSec: number;
  finalDriveRatio: number;
  drivetrainEfficiency: number;
  gearRatios: Record<number, number>; // -1..8
  peakTorqueNm: number;
  engineBrakeTorqueNm: number;

  // Limits
  pitSpeedLimitMs: number;
}

/** Pure-slip Magic Formula shape. D is supplied as the load-dependent peak force. */
export interface MagicFormulaShape {
  b: number; // inverse slip input
  c: number;
  e: number;
}

export const DEFAULT_CAR_SPEC: CarSpec = {
  // Mass & geometry (estimated / tuned)
  massKg: 798,
  cgHeightM: 0.30,
  // Estimated from an 800 kg, 5.2 m × 2.0 m chassis with concentrated low mass.
  chassisInertiaKgM2: { x: 1380, y: 1620, z: 390 },
  chassisLengthM: 5.2,
  chassisWidthM: 2.0,
  chassisHeightM: 0.96,
  colliderHalfExtents: { x: 0.98, y: 0.36, z: 2.55 },
  colliderOffsetY: 0.56,

  // Wheelbase 3.60 m (46% front weight bias with CG at 0 -> front -1.94, rear +1.66)
  wheelbaseM: 3.6,
  frontAxleZ: -1.94,
  rearAxleZ: 1.66,
  frontTrackM: 1.62,
  rearTrackM: 1.60,
  frontWheelRadiusM: 0.36,
  rearWheelRadiusM: 0.36,
  frontWheelWidthM: 0.305,
  rearWheelWidthM: 0.405,
  wheelInertiaKgM2: 2.25, // includes reflected axle/drivetrain inertia for numerical realism

  // Suspension: raycast mounts above ground; wheel contacts smoothly
  // Rest length 0.34 + mountY 0.54 - rideHeight => ~0.18 m compression at static load
  suspensionRestLengthM: 0.36,
  suspensionMaxTravelM: 0.16,
  frontSpringRateNm: 68000,
  rearSpringRateNm: 76000,
  frontDamperBumpNsM: 6800,
  frontDamperReboundNsM: 9200,
  rearDamperBumpNsM: 7400,
  rearDamperReboundNsM: 10200,
  frontAntiRollNm: 26000,
  rearAntiRollNm: 22000,
  rideHeightTargetM: 0.08,

  // Steering
  maxSteerAngleRad: 0.38,      // ~21.8 deg max wheel lock for tight hairpins
  highSpeedSteerFactor: 0.28,  // tapers steering angle at high speed for stability

  // Tires: tuned for high mechanical grip + progressive controllable slide
  frontPeakMu: 1.66,
  rearPeakMu: 1.80,
  loadSensitivityRefN: 3400,
  loadSensitivityFactor: 0.05,
  longitudinalMagicFormula: { b: 15.12, c: 1.42, e: 0.12 },
  frontLateralMagicFormula: { b: 13.104, c: 1.42, e: 0.12 },
  rearLateralMagicFormula: { b: 14.112, c: 1.42, e: 0.12 },

  // Aero: at 83 m/s (300 km/h), downforce ~ 0.5 * 1.225 * 83^2 * 3.10 ≈ 13.1 kN (~1.67G extra load)
  airDensityKgM3: 1.225,
  dragAreaCdA: 0.90,
  drsDragReduction: 0.20,
  frontDownforceClA: 1.36,
  rearDownforceClA: 1.74,

  // Brakes (~4.5–5G peak deceleration with downforce)
  maxBrakeTorqueNm: 5400,
  brakeBiasFront: 0.59,
  handbrakeTorqueNm: 2800,

  // Powertrain (~735 kW peak output around 10,500–12,000 RPM)
  idleRpm: 3800,
  maxRpm: 12600,
  shiftUpRpm: 11850,
  shiftDownRpm: 7800,
  shiftTimeSec: 0.055,
  finalDriveRatio: 4.86,
  drivetrainEfficiency: 0.92,
  gearRatios: {
    [-1]: -3.35,
    [0]: 0,
    [1]: 3.10,
    [2]: 2.40,
    [3]: 1.94,
    [4]: 1.62,
    [5]: 1.39,
    [6]: 1.22,
    [7]: 1.09,
    [8]: 1.00
  },
  peakTorqueNm: 370,
  engineBrakeTorqueNm: 145,

  // Pit lane limit: 80 km/h
  pitSpeedLimitMs: 80 / 3.6
};
