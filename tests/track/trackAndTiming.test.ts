import { describe, expect, it } from 'vitest';
import { BuiltTrack } from '../../src/track/trackBuilder.ts';
import { CIRCUITS } from '../../src/track/circuits/index.ts';
import { LapTimer } from '../../src/gameplay/lapTimer.ts';
import { RaceRules } from '../../src/gameplay/raceRules.ts';

describe('M3 — Track Geometry & Barrier Continuity', () => {
  for (const def of CIRCUITS) {
    it(`${def.name} forms a valid closed loop with zero barrier gaps and zero self-intersections`, () => {
      const track = new BuiltTrack(def, 5.0);
      const report = track.validate();
      console.log(
        `[M3 Track] ${def.name}: len=${report.totalLengthM}m | samples=${report.sampleCount} | seam=${report.closedSeamGapM}m | minR=${report.minRadiusM}m | maxSlope=${report.maxSlopePercent}% | barriers=${report.barrierCount} | gap=${report.maxBarrierGapM}m | selfX=${report.selfIntersectionPairs}`
      );
      expect(report.hasNaN).toBe(false);
      expect(report.maxBarrierGapM).toBe(0);
      expect(report.selfIntersectionPairs).toBe(0);
      expect(report.closedSeamGapM).toBeLessThan(12);
      expect(report.totalLengthM).toBeGreaterThan(2000);
      expect(report.passed).toBe(true);
    });
  }

  it('correctly classifies asphalt, curb, runoff, outer surface, and off-track limits', () => {
    const track = new BuiltTrack(CIRCUITS[0], 5.0);
    const s = track.sampleAtT(0.25); // curved section with curbs
    const center = track.projectPoint(s.pos.x, s.pos.z, s.pos.y);
    expect(center.surface).toBe('asphalt');
    expect(center.offTrack).toBe(false);

    const farOut = s.pos.clone().addScaledVector(s.right, s.halfWidth + 4.5);
    const outProj = track.projectPoint(farOut.x, farOut.z, farOut.y);
    expect(outProj.offTrack).toBe(true);
    expect(['runoff', 'grass', 'gravel']).toContain(outProj.surface);
  });
});

describe('M5 — Lap Timer & Race Rules', () => {
  it('requires full S1 -> S2 -> Finish crossing and never counts hovering at start/finish', () => {
    const timer = new LapTimer(2, 4200);
    timer.reset(0.996);
    timer.startSession();

    // Hover back and forth across start/finish line without doing sectors
    expect(timer.update(0.01, 200)).toHaveLength(0);
    expect(timer.update(0.99, 200)).toHaveLength(0);
    expect(timer.update(0.01, 200)).toHaveLength(0);
    expect(timer.getSnapshot().currentLap).toBe(1);

    // Properly traverse S1 -> S2 -> approach finish -> cross finish
    const e1 = timer.update(0.35, 28000);
    expect(e1.some((e) => e.type === 'sector' && e.sectorIndex === 0)).toBe(true);
    const e2 = timer.update(0.68, 29000);
    expect(e2.some((e) => e.type === 'sector' && e.sectorIndex === 1)).toBe(true);
    expect(timer.update(0.95, 24000)).toHaveLength(0);
    const e3 = timer.update(0.01, 5000);
    expect(e3.some((e) => e.type === 'lap' && e.lapRecord?.valid)).toBe(true);
    expect(timer.getSnapshot().currentLap).toBe(2);
    expect(timer.getSnapshot().bestLapTimeMs).toBeGreaterThan(80000);
  });

  it('invalidates lap on track-limit violation and applies +5s penalty on 3rd warning', () => {
    const timer = new LapTimer(3, 4200);
    const rules = new RaceRules();
    timer.reset(0.996);
    timer.startSession();

    for (let strike = 1; strike <= 3; strike++) {
      // Leave track for 0.5 s at speed
      for (let i = 0; i < 6; i++) {
        rules.update(0.1, true, false, 45, 80 / 3.6, timer, true);
      }
      // Return to track and clear cooldown
      for (let i = 0; i < 25; i++) {
        rules.update(0.1, false, false, 45, 80 / 3.6, timer, true);
      }
    }

    const snap = timer.getSnapshot();
    expect(snap.lapValid).toBe(false);
    expect(snap.trackLimitWarnings).toBe(3);
    expect(snap.penaltySeconds).toBe(5);
  });
});
