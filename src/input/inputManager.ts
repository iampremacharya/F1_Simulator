import { clamp, moveTowards } from '../core/math.ts';
import type { InputState, KeyBindings } from '../core/types.ts';

export type ActionCallback = () => void;

export interface InputCallbacks {
  onCameraCycle?: ActionCallback;
  onPauseToggle?: ActionCallback;
  onResetCar?: ActionCallback;
}

export class InputManager {
  private bindings: KeyBindings;
  private deadzone: number;
  private steeringSensitivity: number;
  private callbacks: InputCallbacks;

  private pressed = new Set<string>();
  private queuedShiftUp = false;
  private queuedShiftDown = false;
  private smoothThrottle = 0;
  private smoothBrake = 0;
  private smoothSteer = 0;
  private rebindListener: ((code: string) => void) | null = null;
  private drivingActive = false;

  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onBlurBound: () => void;
  private readonly onVisibilityBound: () => void;

  constructor(
    bindings: KeyBindings,
    deadzone = 0.1,
    steeringSensitivity = 1.0,
    callbacks: InputCallbacks = {}
  ) {
    this.bindings = bindings;
    this.deadzone = deadzone;
    this.steeringSensitivity = steeringSensitivity;
    this.callbacks = callbacks;

    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onKeyUpBound = (e) => this.handleKeyUp(e);
    this.onBlurBound = () => this.releaseAll();
    this.onVisibilityBound = () => {
      if (document.hidden) this.releaseAll();
    };

    window.addEventListener('keydown', this.onKeyDownBound, { passive: false });
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
    document.addEventListener('visibilitychange', this.onVisibilityBound);
  }

  setDrivingActive(active: boolean): void {
    this.drivingActive = active;
    if (!active) {
      this.releaseAll();
    }
  }

  updateSettings(bindings: KeyBindings, deadzone: number, steeringSensitivity: number): void {
    this.bindings = bindings;
    this.deadzone = deadzone;
    this.steeringSensitivity = steeringSensitivity;
  }

  captureNextKey(listener: (code: string) => void): void {
    this.rebindListener = listener;
  }

  cancelKeyCapture(): void {
    this.rebindListener = null;
  }

  releaseAll(): void {
    this.pressed.clear();
    this.queuedShiftUp = false;
    this.queuedShiftDown = false;
    this.smoothThrottle = 0;
    this.smoothBrake = 0;
    this.smoothSteer = 0;
  }

  private matches(code: string, list: string[]): boolean {
    return list.includes(code);
  }

  private isDrivingKey(code: string): boolean {
    const b = this.bindings;
    return (
      this.matches(code, b.accelerate) ||
      this.matches(code, b.brake) ||
      this.matches(code, b.steerLeft) ||
      this.matches(code, b.steerRight) ||
      this.matches(code, b.handbrake) ||
      this.matches(code, b.shiftUp) ||
      this.matches(code, b.shiftDown) ||
      this.matches(code, b.changeCamera) ||
      this.matches(code, b.resetCar) ||
      this.matches(code, b.lookBack) ||
      this.matches(code, b.overtake) ||
      this.matches(code, b.straightMode)
    );
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.rebindListener) {
      e.preventDefault();
      const cb = this.rebindListener;
      this.rebindListener = null;
      if (e.code !== 'Escape') {
        cb(e.code);
      }
      return;
    }

    const code = e.code;
    const isRepeat = e.repeat;

    // Prevent driving keys & arrows/space from scrolling the browser page
    if (
      this.drivingActive &&
      (this.isDrivingKey(code) ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Space')
    ) {
      e.preventDefault();
    }

    if (!isRepeat) {
      if (this.matches(code, this.bindings.pause)) {
        e.preventDefault();
        this.callbacks.onPauseToggle?.();
        return;
      }
      if (this.drivingActive) {
        if (this.matches(code, this.bindings.changeCamera)) {
          this.callbacks.onCameraCycle?.();
        } else if (this.matches(code, this.bindings.resetCar)) {
          this.callbacks.onResetCar?.();
        } else if (this.matches(code, this.bindings.shiftUp)) {
          this.queuedShiftUp = true;
        } else if (this.matches(code, this.bindings.shiftDown)) {
          this.queuedShiftDown = true;
        }
      }
    }

    this.pressed.add(code);
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.pressed.delete(e.code);
  }

  private anyPressed(list: string[]): boolean {
    for (const c of list) {
      if (this.pressed.has(c)) return true;
    }
    return false;
  }

  sample(dt: number, forwardSpeedMs: number): InputState {
    const b = this.bindings;

    let rawThrottle = this.anyPressed(b.accelerate) ? 1 : 0;
    let rawBrake = this.anyPressed(b.brake) ? 1 : 0;
    const left = this.anyPressed(b.steerLeft) ? 1 : 0;
    const right = this.anyPressed(b.steerRight) ? 1 : 0;
    let rawSteer = left - right; // +1 left, -1 right
    let handbrake = this.anyPressed(b.handbrake) ? 1 : 0;
    const lookBack = this.anyPressed(b.lookBack);
    const overtake = this.anyPressed(b.overtake);
    const straightMode = this.anyPressed(b.straightMode);

    // Optional Gamepad API polling with deadzone
    if (typeof navigator !== 'undefined' && navigator.getGamepads) {
      const pads = navigator.getGamepads();
      const pad = pads.find((p) => p && p.connected);
      if (pad) {
        const ax0 = pad.axes[0] ?? 0;
        const absAx = Math.abs(ax0);
        if (absAx > this.deadzone) {
          const norm = ((absAx - this.deadzone) / (1 - this.deadzone)) * Math.sign(ax0);
          // Gamepad axis right is positive -> invert to match +1 = left
          rawSteer = clamp(-norm * this.steeringSensitivity, -1, 1);
        }
        const rt = pad.buttons[7]?.value ?? 0;
        const lt = pad.buttons[6]?.value ?? 0;
        if (rt > 0.04) rawThrottle = Math.max(rawThrottle, rt);
        if (lt > 0.04) rawBrake = Math.max(rawBrake, lt);
        if (pad.buttons[0]?.pressed) handbrake = 1;
      }
    }

    // Progressive keyboard smoothing (faster release than press for crisp control)
    this.smoothThrottle = moveTowards(
      this.smoothThrottle,
      rawThrottle,
      (rawThrottle > this.smoothThrottle ? 6.5 : 10.5) * dt
    );
    this.smoothBrake = moveTowards(
      this.smoothBrake,
      rawBrake,
      (rawBrake > this.smoothBrake ? 8.0 : 12.0) * dt
    );

    // Slightly calmer steering rate at high speed for keyboard drivability
    const steerRate = (rawSteer === 0 ? 7.5 : 4.2 + clamp(1 - forwardSpeedMs / 85, 0, 1) * 2.2) * this.steeringSensitivity;
    this.smoothSteer = moveTowards(
      this.smoothSteer,
      clamp(rawSteer * this.steeringSensitivity, -1, 1),
      steerRate * dt
    );

    const shiftUp = this.queuedShiftUp;
    const shiftDown = this.queuedShiftDown;
    this.queuedShiftUp = false;
    this.queuedShiftDown = false;

    return {
      throttle: this.smoothThrottle,
      brake: this.smoothBrake,
      steer: this.smoothSteer,
      handbrake,
      shiftUp,
      shiftDown,
      lookBack,
      overtake,
      straightMode
    };
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onBlurBound);
    document.removeEventListener('visibilitychange', this.onVisibilityBound);
  }
}
