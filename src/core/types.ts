export type SurfaceType = 'asphalt' | 'curb' | 'runoff' | 'grass' | 'gravel' | 'pit';

export type CameraMode = 'chase' | 'cockpit' | 'tcam' | 'trackside';

export type SessionMode = 'time_trial' | 'practice' | 'race';

export type SessionPhase =
  | 'menu'
  | 'pre_race'
  | 'countdown'
  | 'driving'
  | 'paused'
  | 'results';

export type TransmissionMode = 'auto' | 'manual';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface InputState {
  throttle: number;   // 0..1
  brake: number;      // 0..1
  steer: number;      // -1 (right) .. +1 (left) â€” positive = left yaw (+Y)
  handbrake: number;  // 0..1
  shiftUp: boolean;
  shiftDown: boolean;
  lookBack: boolean;
  overtake?: boolean;
  straightMode?: boolean;
}

export interface KeyBindings {
  accelerate: string[];
  brake: string[];
  steerLeft: string[];
  steerRight: string[];
  handbrake: string[];
  shiftUp: string[];
  shiftDown: string[];
  changeCamera: string[];
  pause: string[];
  resetCar: string[];
  lookBack: string[];
  overtake: string[];
  straightMode: string[];
}

export interface UserSettings {
  transmission: TransmissionMode;
  abs: boolean;
  tractionControl: boolean;
  graphicsQuality: GraphicsQuality;
  rayMarchedReflections: boolean;
  pixelRatioCap: number;
  shadows: boolean;
  masterVolume: number;   // 0..1
  engineVolume: number;   // 0..1
  sfxVolume: number;      // 0..1
  muted: boolean;
  gamepadDeadzone: number; // 0..0.35
  steeringSensitivity: number; // 0.5..1.5
  cameraShake: number;    // 0..1
  showMinimap: boolean;
  showTelemetry: boolean;
  keyBindings: KeyBindings;
}

export interface SessionConfig {
  circuitId: string;
  mode: SessionMode;
  laps: number;
  aiCount: number;        // 0..5 (used in race mode)
  aiDifficulty: number;   // 0.7..1.05
  transmission: TransmissionMode;
  abs: boolean;
  tractionControl: boolean;
}

export interface WheelTelemetry {
  id: 'FL' | 'FR' | 'RL' | 'RR';
  isFront: boolean;
  grounded: boolean;
  surface: SurfaceType;
  compression: number;      // m (0..maxTravel)
  compressionRatio: number; // 0..1
  normalLoad: number;       // N
  slipRatio: number;
  slipAngle: number;        // rad
  omega: number;            // rad/s
  wheelSpinAngle: number;   // rad (accumulated visual rotation)
  steerAngle: number;       // rad
  skidIntensity: number;    // 0..1
  locked: boolean;
  brakeTemp: number;        // normalized 0..1 for glow
  treadTempC: number;
  carcassTempC: number;
  tireWear: number;
  worldContact: Vec3;
  worldHub: Vec3;
}

export interface VehicleTelemetry {
  position: Vec3;
  rotation: Quat;
  linearVelocity: Vec3;
  angularVelocity: Vec3;
  speedMs: number;
  speedKmh: number;
  forwardSpeedMs: number;
  lateralSpeedMs: number;
  gear: number;             // -1 = R, 0 = N, 1..8
  rpm: number;
  maxRpm: number;
  throttle: number;
  brake: number;
  steerAngle: number;
  hybridEnergyJ: number;
  hybridDeployW: number;
  hybridRecoveryW: number;
  downforceN: number;
  dragN: number;
  lateralG: number;
  longitudinalG: number;
  wheels: [WheelTelemetry, WheelTelemetry, WheelTelemetry, WheelTelemetry];
  lastImpactSpeed: number;
  lastImpactTime: number;
  inPitLane: boolean;
  pitLimiterActive: boolean;
  offTrack: boolean;
  surface: SurfaceType;
  trackProgress: number;    // 0..1 normalized arc-length
  lateralOffset: number;    // m from centerline (+ right)
  absActive: boolean;
  tcActive: boolean;
  drsAvailable: boolean;
  drsActive: boolean;
  overtakeActive: boolean;
  overtakeAvailable: boolean;
}

export interface LapRecord {
  lapNumber: number;
  timeMs: number;
  sectorTimesMs: [number, number, number];
  valid: boolean;
  invalidationReason?: string;
}

export interface TimingSnapshot {
  currentLap: number;
  totalLaps: number;
  currentLapTimeMs: number;
  previousLapTimeMs: number | null;
  bestLapTimeMs: number | null;
  currentSector: 0 | 1 | 2;
  currentSectorTimesMs: [number | null, number | null, number | null];
  bestSectorTimesMs: [number | null, number | null, number | null];
  lastSectorSplitDeltaMs: number | null;
  lapValid: boolean;
  invalidationReason: string | null;
  lapHistory: LapRecord[];
  totalSessionTimeMs: number;
  trackLimitWarnings: number;
  penaltySeconds: number;
  falseStartPenalty: boolean;
  pitLimitWarning: boolean;
}

export interface StandingEntry {
  id: string;
  name: string;
  team: string;
  color: string;
  isPlayer: boolean;
  position: number;
  lap: number;
  progress: number;
  totalDistance: number;
  bestLapMs: number | null;
  lastLapMs: number | null;
  totalTimeMs: number;
  penaltySeconds: number;
  finished: boolean;
  finishTimeMs: number | null;
  gapText: string;
}

export interface CollisionTestResult {
  id: number;
  name: string;
  setup: string;
  initialSpeedKmh: number;
  impactCondition: string;
  minBarrierClearanceM: number;
  maxPenetrationM: number;
  maxVerticalLaunchM: number;
  finalSpeedKmh: number;
  stable: boolean;
  passed: boolean;
  notes: string;
}

export interface TrackPoint {
  x: number;
  y: number;
  z: number;
  halfWidth: number;
  curbLeft?: boolean;
  curbRight?: boolean;
  runoffLeft?: number;   // extra runoff width beyond curb before barrier
  runoffRight?: number;
  surfaceOuter?: 'grass' | 'gravel';
  banking?: number;      // radians (small subtle banking)
  drsZone?: boolean;
}

export interface CircuitDefinition {
  id: string;
  name: string;
  country: string;
  description: string;
  styleTag: string;
  lapsDefault: number;
  turnCount: number;
  targetLapSec: number;
  barrierHeight: number;
  barrierThickness: number;
  pitLaneStartT?: number;
  pitLaneEndT?: number;
  pitLaneSide?: -1 | 1; // -1 = left, +1 = right
  controlPoints: TrackPoint[];
  tracksideCameras: Array<{
    t: number;
    side: -1 | 1;
    offset: number;
    height: number;
    label: string;
  }>;
  theme: {
    skyTop: string;
    skyBottom: string;
    horizonFog: string;
    grassColor: string;
    grassAccent: string;
    asphaltTint: string;
    barrierPrimary: string;
    barrierSecondary: string;
    ambientLight: number;
    sunColor: string;
    sunIntensity: number;
    sunPosition: [number, number, number];
  };
}

export interface CarIdentity {
  id: string;
  name: string;
  shortName: string;
  team: string;
  number: number;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  helmetColor: string;
  isPlayer: boolean;
}
