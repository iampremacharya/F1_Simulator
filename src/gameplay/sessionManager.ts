import type { SessionConfig, SessionPhase } from '../core/types.ts';

export interface CountdownState {
  lightsLit: number;    // 0..5
  lightsOut: boolean;
  goBannerTimerSec: number;
  label: string;
}

/**
 * Full session lifecycle state machine:
 * menu -> pre_race -> countdown -> driving <-> paused -> results
 */
export class SessionManager {
  phase: SessionPhase = 'menu';
  config: SessionConfig = {
    circuitId: 'silvermere',
    mode: 'time_trial',
    laps: 3,
    aiCount: 4,
    aiDifficulty: 0.92,
    transmission: 'auto',
    abs: true,
    tractionControl: true
  };

  private previousPhaseBeforePause: SessionPhase = 'driving';
  private countdownElapsedSec = 0;
  private lightsOutHoldSec = 0.45;
  private goBannerTimerSec = 0;

  setConfig(partial: Partial<SessionConfig>): void {
    this.config = { ...this.config, ...partial };
  }

  enterPreRace(): void {
    this.phase = 'pre_race';
    this.countdownElapsedSec = 0;
    this.goBannerTimerSec = 0;
  }

  beginCountdown(): void {
    this.phase = 'countdown';
    this.countdownElapsedSec = 0;
    this.lightsOutHoldSec = 0.35 + Math.random() * 0.65;
    this.goBannerTimerSec = 0;
  }

  /**
   * Returns true on the exact tick lights go out and driving becomes active.
   */
  update(dt: number): boolean {
    if (this.goBannerTimerSec > 0) {
      this.goBannerTimerSec = Math.max(0, this.goBannerTimerSec - dt);
    }

    if (this.phase === 'countdown') {
      this.countdownElapsedSec += dt;
      // 5 lights lit one every 0.65 s = 3.25 s, then hold briefly, then lights out!
      const lightsOutAt = 3.25 + this.lightsOutHoldSec;
      if (this.countdownElapsedSec >= lightsOutAt) {
        this.phase = 'driving';
        this.goBannerTimerSec = 1.6;
        return true;
      }
    }
    return false;
  }

  togglePause(): SessionPhase {
    if (this.phase === 'driving' || this.phase === 'countdown') {
      this.previousPhaseBeforePause = this.phase;
      this.phase = 'paused';
    } else if (this.phase === 'paused') {
      this.phase = this.previousPhaseBeforePause;
    }
    return this.phase;
  }

  finish(): void {
    this.phase = 'results';
  }

  returnToMenu(): void {
    this.phase = 'menu';
    this.countdownElapsedSec = 0;
    this.goBannerTimerSec = 0;
  }

  getCountdownState(): CountdownState {
    if (this.phase === 'countdown') {
      const lightsLit = Math.min(5, Math.floor(this.countdownElapsedSec / 0.65) + 1);
      return {
        lightsLit,
        lightsOut: false,
        goBannerTimerSec: 0,
        label: lightsLit < 5 ? 'HOLD BRAKE' : 'STANDBY'
      };
    }
    if (this.phase === 'driving' && this.goBannerTimerSec > 0) {
      return {
        lightsLit: 0,
        lightsOut: true,
        goBannerTimerSec: this.goBannerTimerSec,
        label: 'LIGHTS OUT — GO!'
      };
    }
    return { lightsLit: 0, lightsOut: false, goBannerTimerSec: 0, label: '' };
  }
}
