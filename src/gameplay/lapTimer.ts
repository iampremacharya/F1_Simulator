import type { LapRecord, TimingSnapshot } from '../core/types.ts';

export interface LapCrossingEvent {
  type: 'sector' | 'lap';
  sectorIndex?: 0 | 1 | 2;
  sectorTimeMs?: number;
  lapRecord?: LapRecord;
  sessionFinished?: boolean;
}

/**
 * Monotonic lap & 3-sector crossing detector.
 * Requires forward progress across sector gates (S1 at 1/3, S2 at 2/3, S3/Finish at 0)
 * so reversing or hovering near the start/finish line never falsely triggers a lap.
 */
export class LapTimer {
  totalLaps: number;
  private prevT = 0;
  private armedForFinish = false;
  private visitedS1 = false;
  private visitedS2 = false;
  private currentLap = 1;
  private lapStartMs = 0;
  private sectorStartMs = 0;
  private currentSector: 0 | 1 | 2 = 0;
  private currentSectorTimesMs: [number | null, number | null, number | null] = [null, null, null];
  private bestSectorTimesMs: [number | null, number | null, number | null] = [null, null, null];
  private lastSectorSplitDeltaMs: number | null = null;
  private previousLapTimeMs: number | null = null;
  private bestLapTimeMs: number | null = null;
  private lapValid = true;
  private invalidationReason: string | null = null;
  private lapHistory: LapRecord[] = [];
  private totalSessionTimeMs = 0;
  private trackLimitWarnings = 0;
  private penaltySeconds = 0;
  private falseStartPenalty = false;
  private pitLimitWarning = false;
  private started = false;
  private finishTimeMs: number | null = null;
  private totalDistanceM = 0;
  private trackLengthM: number;

  constructor(totalLaps: number, trackLengthM: number) {
    this.totalLaps = Math.max(1, totalLaps);
    this.trackLengthM = trackLengthM;
  }

  reset(startT: number, totalLaps?: number): void {
    if (totalLaps !== undefined) this.totalLaps = Math.max(1, totalLaps);
    this.prevT = startT;
    // Grid slots sit just behind start line (e.g. t = 0.996). Crossing into 0 begins Lap 1 timing immediately!
    this.armedForFinish = false;
    this.visitedS1 = false;
    this.visitedS2 = false;
    this.currentLap = 1;
    this.lapStartMs = 0;
    this.sectorStartMs = 0;
    this.currentSector = 0;
    this.currentSectorTimesMs = [null, null, null];
    this.bestSectorTimesMs = [null, null, null];
    this.lastSectorSplitDeltaMs = null;
    this.previousLapTimeMs = null;
    this.bestLapTimeMs = null;
    this.lapValid = true;
    this.invalidationReason = null;
    this.lapHistory = [];
    this.totalSessionTimeMs = 0;
    this.trackLimitWarnings = 0;
    this.penaltySeconds = 0;
    this.falseStartPenalty = false;
    this.pitLimitWarning = false;
    this.started = false;
    this.finishTimeMs = null;
    this.totalDistanceM = 0;
  }

  seedBestLap(timeMs: number, sectorTimesMs: [number, number, number]): void {
    this.bestLapTimeMs = timeMs;
    this.bestSectorTimesMs = [...sectorTimesMs];
  }

  startSession(): void {
    this.started = true;
    this.lapStartMs = 0;
    this.sectorStartMs = 0;
    this.totalSessionTimeMs = 0;
  }

  invalidateCurrentLap(reason: string): void {
    if (!this.lapValid) return;
    this.lapValid = false;
    this.invalidationReason = reason;
  }

  addTrackLimitWarning(): number {
    this.trackLimitWarnings++;
    if (this.trackLimitWarnings >= 3 && (this.trackLimitWarnings - 3) % 2 === 0) {
      this.penaltySeconds += 5;
    }
    return this.trackLimitWarnings;
  }

  applyFalseStartPenalty(): void {
    if (this.falseStartPenalty) return;
    this.falseStartPenalty = true;
    this.penaltySeconds += 5;
  }

  setPitLimitWarning(active: boolean): void {
    this.pitLimitWarning = active;
  }

  getTotalDistanceM(): number {
    return this.totalDistanceM;
  }

  getFinishTimeMs(): number | null {
    return this.finishTimeMs;
  }

  update(currentT: number, dtMs: number, unlimitedLaps = false): LapCrossingEvent[] {
    if (!this.started || this.finishTimeMs !== null) {
      this.prevT = currentT;
      return [];
    }

    const events: LapCrossingEvent[] = [];
    this.totalSessionTimeMs += dtMs;

    // Wrapped forward delta in [-0.5, +0.5]
    let dT = currentT - this.prevT;
    if (dT < -0.5) dT += 1;
    if (dT > 0.5) dT -= 1;

    this.totalDistanceM += dT * this.trackLengthM;

    const crossedS1 = this.prevT < 1 / 3 && currentT >= 1 / 3 && dT > 0;
    const crossedS2 = this.prevT < 2 / 3 && currentT >= 2 / 3 && dT > 0;
    const crossedFinish = this.prevT > 0.85 && currentT < 0.15 && dT > 0;

    if (crossedS1 && !this.visitedS1) {
      this.visitedS1 = true;
      const sTime = Math.max(0, this.totalSessionTimeMs - this.sectorStartMs);
      this.currentSectorTimesMs[0] = sTime;
      const prevBest = this.bestSectorTimesMs[0];
      this.lastSectorSplitDeltaMs = prevBest !== null ? sTime - prevBest : null;
      if (this.lapValid && (prevBest === null || sTime < prevBest)) {
        this.bestSectorTimesMs[0] = sTime;
      }
      this.sectorStartMs = this.totalSessionTimeMs;
      this.currentSector = 1;
      events.push({ type: 'sector', sectorIndex: 0, sectorTimeMs: sTime });
    }

    if (crossedS2 && this.visitedS1 && !this.visitedS2) {
      this.visitedS2 = true;
      this.armedForFinish = true;
      const sTime = Math.max(0, this.totalSessionTimeMs - this.sectorStartMs);
      this.currentSectorTimesMs[1] = sTime;
      const prevBest = this.bestSectorTimesMs[1];
      this.lastSectorSplitDeltaMs = prevBest !== null ? sTime - prevBest : null;
      if (this.lapValid && (prevBest === null || sTime < prevBest)) {
        this.bestSectorTimesMs[1] = sTime;
      }
      this.sectorStartMs = this.totalSessionTimeMs;
      this.currentSector = 2;
      events.push({ type: 'sector', sectorIndex: 1, sectorTimeMs: sTime });
    }

    if (crossedFinish && this.armedForFinish && this.visitedS1 && this.visitedS2) {
      const s3Time = Math.max(0, this.totalSessionTimeMs - this.sectorStartMs);
      this.currentSectorTimesMs[2] = s3Time;
      const prevBestS3 = this.bestSectorTimesMs[2];
      this.lastSectorSplitDeltaMs = prevBestS3 !== null ? s3Time - prevBestS3 : null;
      if (this.lapValid && (prevBestS3 === null || s3Time < prevBestS3)) {
        this.bestSectorTimesMs[2] = s3Time;
      }

      const lapTimeMs = Math.max(0, this.totalSessionTimeMs - this.lapStartMs);
      const record: LapRecord = {
        lapNumber: this.currentLap,
        timeMs: lapTimeMs,
        sectorTimesMs: [
          this.currentSectorTimesMs[0] ?? 0,
          this.currentSectorTimesMs[1] ?? 0,
          s3Time
        ],
        valid: this.lapValid,
        invalidationReason: this.invalidationReason ?? undefined
      };
      this.lapHistory.push(record);
      this.previousLapTimeMs = lapTimeMs;
      if (this.lapValid && (this.bestLapTimeMs === null || lapTimeMs < this.bestLapTimeMs)) {
        this.bestLapTimeMs = lapTimeMs;
      }

      const sessionFinished = !unlimitedLaps && this.currentLap >= this.totalLaps;
      if (sessionFinished) {
        this.finishTimeMs = this.totalSessionTimeMs + this.penaltySeconds * 1000;
      } else {
        this.currentLap++;
      }

      // Reset per-lap state
      this.armedForFinish = false;
      this.visitedS1 = false;
      this.visitedS2 = false;
      this.lapStartMs = this.totalSessionTimeMs;
      this.sectorStartMs = this.totalSessionTimeMs;
      this.currentSector = 0;
      this.currentSectorTimesMs = [null, null, null];
      this.lapValid = true;
      this.invalidationReason = null;

      events.push({ type: 'lap', lapRecord: record, sessionFinished });
    }

    this.prevT = currentT;
    return events;
  }

  getSnapshot(): TimingSnapshot {
    return {
      currentLap: this.currentLap,
      totalLaps: this.totalLaps,
      currentLapTimeMs: this.started && this.finishTimeMs === null
        ? Math.max(0, this.totalSessionTimeMs - this.lapStartMs)
        : 0,
      previousLapTimeMs: this.previousLapTimeMs,
      bestLapTimeMs: this.bestLapTimeMs,
      currentSector: this.currentSector,
      currentSectorTimesMs: [...this.currentSectorTimesMs] as [number | null, number | null, number | null],
      bestSectorTimesMs: [...this.bestSectorTimesMs] as [number | null, number | null, number | null],
      lastSectorSplitDeltaMs: this.lastSectorSplitDeltaMs,
      lapValid: this.lapValid,
      invalidationReason: this.invalidationReason,
      lapHistory: [...this.lapHistory],
      totalSessionTimeMs: this.totalSessionTimeMs,
      trackLimitWarnings: this.trackLimitWarnings,
      penaltySeconds: this.penaltySeconds,
      falseStartPenalty: this.falseStartPenalty,
      pitLimitWarning: this.pitLimitWarning
    };
  }
}
