import { describe, expect, it } from 'vitest';
import { ensureRapierInitialized, PhysicsWorld } from '../../src/physics/physicsWorld.ts';
import { BuiltTrack } from '../../src/track/trackBuilder.ts';
import { CIRCUITS } from '../../src/track/circuits/index.ts';
import { VehiclePhysics } from '../../src/vehicle/vehiclePhysics.ts';
import { AiDriver } from '../../src/ai/aiDriver.ts';
import { LapTimer } from '../../src/gameplay/lapTimer.ts';
import { formatLapTime } from '../../src/core/math.ts';

describe('M7 — Physics-Driven AI Full Lap Integration', () => {
  for (const def of CIRCUITS) {
    it(`AI completes a full lap around ${def.name} using real physics and barriers`, async () => {
      await ensureRapierInitialized();
      const dt = 1 / 120;
      const track = new BuiltTrack(def, 5.0);
      const pw = new PhysicsWorld(-9.81, dt);
      track.mountPhysics(pw);

      const spawn = track.getSpawnTransform(0);
      const car = new VehiclePhysics(pw, spawn.position, spawn.rotation, false);
      const ai = new AiDriver(0.92, 0);
      const timer = new LapTimer(1, track.totalLengthM);
      const startProj = track.projectPoint(spawn.position.x, spawn.position.z, spawn.position.y);
      timer.reset(startProj.t, 1);
      timer.startSession();

      let completedLapMs: number | null = null;
      let maxSpeedKmh = 0;
      let maxAbsY = 0;
      let simT = 0;

      // Simulate up to 140 seconds of real-time physics at 120 Hz
      for (let i = 0; i < 120 * 140; i++) {
        const tel = car.getTelemetry();
        const proj = track.projectPoint(tel.position.x, tel.position.z, tel.position.y);
        const inp = ai.computeInput(dt, tel, track, [], true);
        car.step(pw, inp, dt, {
          transmission: 'auto',
          abs: true,
          tractionControl: true,
          inPitLane: proj.inPitLane,
          drsAvailable: proj.sample.drsZone,
          simTimeSec: simT,
          trackProgress: proj.t,
          lateralOffset: proj.lateralOffset,
          offTrack: proj.offTrack
        });
        pw.step(dt);
        simT += dt;

        maxSpeedKmh = Math.max(maxSpeedKmh, tel.speedKmh);
        maxAbsY = Math.max(maxAbsY, Math.abs(tel.position.y));

        const events = timer.update(proj.t, dt * 1000, false);
        const lapEv = events.find((e) => e.type === 'lap' && e.lapRecord);
        if (lapEv?.lapRecord) {
          completedLapMs = lapEv.lapRecord.timeMs;
          break;
        }
      }

      const finalTel = car.getTelemetry();
      console.log(
        `[M7 AI] ${def.name}: lap=${formatLapTime(completedLapMs)} | vmax=${maxSpeedKmh.toFixed(1)} km/h | maxAbsY=${maxAbsY.toFixed(1)}m | endPos=(${finalTel.position.x.toFixed(1)}, ${finalTel.position.z.toFixed(1)})`
      );
      expect(completedLapMs).not.toBeNull();
      expect(maxSpeedKmh).toBeGreaterThan(220);
      expect(maxAbsY).toBeLessThan(25);
      pw.dispose();
    });
  }
});
