import type { LapTimer } from './lapTimer.ts';

export interface RuleEvent {
  type: 'track_limit' | 'pit_speed' | 'penalty';
  message: string;
  severity: 'info' | 'warn' | 'penalty';
}

/**
 * Enforces track limits, repeated-violation penalties, and pit-lane speed limit warning.
 */
export class RaceRules {
  private wasOffTrack = false;
  private offTrackDurationSec = 0;
  private cooldownSec = 0;
  private lastPenaltySeconds = 0;

  reset(): void {
    this.wasOffTrack = false;
    this.offTrackDurationSec = 0;
    this.cooldownSec = 0;
    this.lastPenaltySeconds = 0;
  }

  update(
    dt: number,
    offTrack: boolean,
    inPitLane: boolean,
    forwardSpeedMs: number,
    pitSpeedLimitMs: number,
    lapTimer: LapTimer,
    strictTrackLimits: boolean
  ): RuleEvent[] {
    const events: RuleEvent[] = [];
    if (this.cooldownSec > 0) this.cooldownSec = Math.max(0, this.cooldownSec - dt);

    // Pit-lane speed limit check (80 km/h)
    const speedingInPit = inPitLane && forwardSpeedMs > pitSpeedLimitMs + 0.6;
    lapTimer.setPitLimitWarning(speedingInPit);
    if (speedingInPit && this.cooldownSec <= 0) {
      events.push({
        type: 'pit_speed',
        message: 'PIT LIMITER — 80 KM/H',
        severity: 'warn'
      });
    }

    // Track limits detection: trigger when cleanly leaving track for >0.25 s
    if (offTrack && forwardSpeedMs > 8) {
      this.offTrackDurationSec += dt;
      if (!this.wasOffTrack && this.offTrackDurationSec > 0.25 && this.cooldownSec <= 0) {
        this.wasOffTrack = true;
        this.cooldownSec = 2.0;

        if (strictTrackLimits) {
          lapTimer.invalidateCurrentLap('Track limits exceeded');
          const count = lapTimer.addTrackLimitWarning();
          const snap = lapTimer.getSnapshot();
          if (snap.penaltySeconds > this.lastPenaltySeconds) {
            this.lastPenaltySeconds = snap.penaltySeconds;
            events.push({
              type: 'penalty',
              message: `TIME PENALTY +5s (${count} track limits)`,
              severity: 'penalty'
            });
          } else {
            events.push({
              type: 'track_limit',
              message: `LAP INVALID — TRACK LIMITS (${count}/3)`,
              severity: 'warn'
            });
          }
        }
      }
    } else {
      this.offTrackDurationSec = 0;
      if (!offTrack) {
        this.wasOffTrack = false;
      }
    }

    return events;
  }
}
