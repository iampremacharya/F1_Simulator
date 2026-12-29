import type { KeyBindings, UserSettings } from './types.ts';

const SETTINGS_KEY = 'apex_gp_settings_v1';
const BEST_LAPS_KEY = 'apex_gp_best_laps_v1';

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  accelerate: ['KeyW', 'ArrowUp'],
  brake: ['KeyS', 'ArrowDown'],
  steerLeft: ['KeyA', 'ArrowLeft'],
  steerRight: ['KeyD', 'ArrowRight'],
  handbrake: ['Space'],
  shiftUp: ['KeyE'],
  shiftDown: ['KeyQ'],
  changeCamera: ['KeyC'],
  pause: ['Escape'],
  resetCar: ['KeyR'],
  lookBack: ['KeyB'],
  overtake: ['KeyF'],
  straightMode: ['KeyG']
};

export const DEFAULT_SETTINGS: UserSettings = {
  transmission: 'auto',
  abs: true,
  tractionControl: true,
  graphicsQuality: 'high',
  rayMarchedReflections: false,
  pixelRatioCap: 2,
  shadows: true,
  masterVolume: 0.72,
  engineVolume: 0.85,
  sfxVolume: 0.75,
  muted: false,
  gamepadDeadzone: 0.1,
  steeringSensitivity: 1.0,
  cameraShake: 0.55,
  showMinimap: true,
  showTelemetry: true,
  keyBindings: DEFAULT_KEY_BINDINGS
};

function hasStorage(): boolean {
  try {
    return typeof localStorage !== 'undefined';
  } catch {
    return false;
  }
}

export function loadSettings(): UserSettings {
  if (!hasStorage()) return cloneDefaultSettings();
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return cloneDefaultSettings();
    const parsed = JSON.parse(raw) as Partial<UserSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      keyBindings: {
        ...DEFAULT_KEY_BINDINGS,
        ...(parsed.keyBindings ?? {})
      }
    };
  } catch {
    return cloneDefaultSettings();
  }
}

export function saveSettings(settings: UserSettings): void {
  if (!hasStorage()) return;
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota errors
  }
}

export function cloneDefaultSettings(): UserSettings {
  return {
    ...DEFAULT_SETTINGS,
    keyBindings: {
      accelerate: [...DEFAULT_KEY_BINDINGS.accelerate],
      brake: [...DEFAULT_KEY_BINDINGS.brake],
      steerLeft: [...DEFAULT_KEY_BINDINGS.steerLeft],
      steerRight: [...DEFAULT_KEY_BINDINGS.steerRight],
      handbrake: [...DEFAULT_KEY_BINDINGS.handbrake],
      shiftUp: [...DEFAULT_KEY_BINDINGS.shiftUp],
      shiftDown: [...DEFAULT_KEY_BINDINGS.shiftDown],
      changeCamera: [...DEFAULT_KEY_BINDINGS.changeCamera],
      pause: [...DEFAULT_KEY_BINDINGS.pause],
      resetCar: [...DEFAULT_KEY_BINDINGS.resetCar],
      lookBack: [...DEFAULT_KEY_BINDINGS.lookBack],
      overtake: [...DEFAULT_KEY_BINDINGS.overtake],
      straightMode: [...DEFAULT_KEY_BINDINGS.straightMode]
    }
  };
}

export interface StoredBestLap {
  timeMs: number;
  sectorTimesMs: [number, number, number];
  dateIso: string;
}

export function loadBestLap(circuitId: string): StoredBestLap | null {
  if (!hasStorage()) return null;
  try {
    const raw = localStorage.getItem(BEST_LAPS_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, StoredBestLap>;
    return map[circuitId] ?? null;
  } catch {
    return null;
  }
}

export function saveBestLap(
  circuitId: string,
  timeMs: number,
  sectorTimesMs: [number, number, number]
): void {
  if (!hasStorage()) return;
  try {
    const raw = localStorage.getItem(BEST_LAPS_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, StoredBestLap>) : {};
    const existing = map[circuitId];
    if (!existing || timeMs < existing.timeMs) {
      map[circuitId] = {
        timeMs,
        sectorTimesMs,
        dateIso: new Date().toISOString()
      };
      localStorage.setItem(BEST_LAPS_KEY, JSON.stringify(map));
    }
  } catch {
    // ignore storage errors
  }
}
