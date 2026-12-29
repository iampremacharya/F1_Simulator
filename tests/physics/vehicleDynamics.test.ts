import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ensureRapierInitialized, PhysicsWorld } from '../../src/physics/physicsWorld.ts';
import { VehiclePhysics } from '../../src/vehicle/vehiclePhysics.ts';
import { DEFAULT_CAR_SPEC } from '../../src/vehicle/carSpec.ts';
import { FixedTimestepLoop } from '../../src/core/fixedLoop.ts';
import { computeTireForces } from '../../src/vehicle/tireModel.ts';
import type { InputState, Quat } from '../../src/core/types.ts';

const ZERO_INPUT: InputState = {
  throttle: 0,
  brake: 0,
  steer: 0,
  handbrake: 0,
  shiftUp: false,
  shiftDown: false,
  lookBack: false
};

function yawQuat(rad: number): Quat {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rad);
  return { x: q.x, y: q.y, z: q.z, w: q.w };
}

describe('M2 — Vehicle Dynamics', () => {
  it('accelerates coherently through gears, develops downforce & drag, and achieves Formula-class pace', async () => {
    await ensureRapierInitialized();
    const dt = 1 / 120;
    const pw = new PhysicsWorld(-9.81, dt);
    pw.addFlatGround(1000, 1000, 0, 1.0);
    const car = new VehiclePhysics(pw, { x: 0, y: 0.05, z: 0 }, yawQuat(0), true);

    let timeTo100 = -1;
    let timeTo200 = -1;
    let maxGear = 1;
    let maxSpeedKmh = 0;
    let downforceAtHighSpeed = 0;
    let dragAtHighSpeed = 0;

    for (let i = 0; i < 120 * 14; i++) {
      const t = i * dt;
      car.step(pw, { ...ZERO_INPUT, throttle: 1, straightMode: true }, dt, {
        transmission: 'auto',
        abs: true,
        tractionControl: true,
        simTimeSec: t,
        drsAvailable: true
      });
      pw.step(dt);
      const tel = car.getTelemetry();
      maxSpeedKmh = Math.max(maxSpeedKmh, tel.speedKmh);
      maxGear = Math.max(maxGear, tel.gear);
      if (timeTo100 < 0 && tel.speedKmh >= 100) timeTo100 = t;
      if (timeTo200 < 0 && tel.speedKmh >= 200) timeTo200 = t;
      if (tel.speedKmh > 250) {
        downforceAtHighSpeed = tel.downforceN;
        dragAtHighSpeed = tel.dragN;
      }
    }

    console.log(
      `[M2 Accel] 0-100=${timeTo100.toFixed(2)}s | 0-200=${timeTo200.toFixed(2)}s | peakSpeed=${maxSpeedKmh.toFixed(1)} km/h | maxGear=${maxGear} | DF=${downforceAtHighSpeed.toFixed(0)}N | Drag=${dragAtHighSpeed.toFixed(0)}N`
    );

    expect(timeTo100).toBeGreaterThan(1.5);
    expect(timeTo100).toBeLessThan(4.5);
    expect(timeTo200).toBeGreaterThan(3.5);
    expect(timeTo200).toBeLessThan(9.5);
    expect(maxGear).toBeGreaterThanOrEqual(6);
    expect(maxSpeedKmh).toBeGreaterThan(280);
    expect(downforceAtHighSpeed).toBeGreaterThan(6000);
    expect(dragAtHighSpeed).toBeGreaterThan(1800);
    pw.dispose();
  });

  it('brakes strongly with forward pitch weight transfer and stops cleanly', async () => {
    await ensureRapierInitialized();
    const dt = 1 / 120;
    const pw = new PhysicsWorld(-9.81, dt);
    pw.addFlatGround(800, 800, 0, 1.0);
    const car = new VehiclePhysics(pw, { x: 0, y: 0.05, z: 0 }, yawQuat(0), true);
    car.setInitialVelocity({ x: 0, y: 0, z: -200 / 3.6 });

    let maxFrontLoad = 0;
    let minRearLoad = Infinity;
    let stopTime = -1;

    for (let i = 0; i < 120 * 5; i++) {
      const t = i * dt;
      car.step(pw, { ...ZERO_INPUT, brake: 1 }, dt, {
        transmission: 'auto',
        abs: true,
        tractionControl: true,
        simTimeSec: t
      });
      pw.step(dt);
      const tel = car.getTelemetry();
      if (t > 0.15 && tel.speedKmh > 60) {
        maxFrontLoad = Math.max(maxFrontLoad, tel.wheels[0].normalLoad + tel.wheels[1].normalLoad);
        minRearLoad = Math.min(minRearLoad, tel.wheels[2].normalLoad + tel.wheels[3].normalLoad);
      }
      if (stopTime < 0 && tel.speedKmh < 3) stopTime = t;
    }

    console.log(
      `[M2 Brake] 200-0=${stopTime.toFixed(2)}s | peakFrontLoad=${maxFrontLoad.toFixed(0)}N | minRearLoad=${minRearLoad.toFixed(0)}N`
    );
    expect(stopTime).toBeGreaterThan(1.0);
    expect(stopTime).toBeLessThan(3.5);
    expect(maxFrontLoad).toBeGreaterThan(minRearLoad + 500);
    pw.dispose();
  });

  it('steers left (positive yaw) with lateral roll weight transfer onto outside (right) tires', async () => {
    await ensureRapierInitialized();
    const dt = 1 / 120;
    const pw = new PhysicsWorld(-9.81, dt);
    pw.addFlatGround(800, 800, 0, 1.0);
    const car = new VehiclePhysics(pw, { x: 0, y: 0.05, z: 0 }, yawQuat(0), true);
    car.setInitialVelocity({ x: 0, y: 0, z: -140 / 3.6 });

    let maxRightLoad = 0;
    let minLeftLoad = Infinity;

    for (let i = 0; i < 120 * 2; i++) {
      car.step(pw, { ...ZERO_INPUT, throttle: 0.45, steer: 0.85 }, dt, {
        transmission: 'auto',
        abs: true,
        tractionControl: true,
        simTimeSec: i * dt
      });
      pw.step(dt);
      const tel = car.getTelemetry();
      if (i > 40) {
        maxRightLoad = Math.max(maxRightLoad, tel.wheels[1].normalLoad + tel.wheels[3].normalLoad);
        minLeftLoad = Math.min(minLeftLoad, tel.wheels[0].normalLoad + tel.wheels[2].normalLoad);
      }
    }

    const pos = car.body.translation();
    console.log(
      `[M2 Steer] pos=(${pos.x.toFixed(1)}, ${pos.z.toFixed(1)}) | rightLoad=${maxRightLoad.toFixed(0)}N | leftLoad=${minLeftLoad.toFixed(0)}N`
    );
    // Turning left pushes car toward negative X
    expect(pos.x).toBeLessThan(-10);
    // Outside (right) wheels gain load compared to inside (left) wheels
    expect(maxRightLoad).toBeGreaterThan(minLeftLoad + 800);
    pw.dispose();
  });

  it('produces distinctly lower grip on grass/gravel than asphalt and reduces lateral bite when locked', () => {
    const asphalt = computeTireForces(
      { normalLoadN: 3000, vWheelFwd: 40, vWheelRight: 5, omega: 40 / 0.36, wheelRadiusM: 0.36, surfaceGrip: 1.0, isFront: true, locked: false },
      DEFAULT_CAR_SPEC
    );
    const grass = computeTireForces(
      { normalLoadN: 3000, vWheelFwd: 40, vWheelRight: 5, omega: 40 / 0.36, wheelRadiusM: 0.36, surfaceGrip: 0.50, isFront: true, locked: false },
      DEFAULT_CAR_SPEC
    );
    const locked = computeTireForces(
      { normalLoadN: 3000, vWheelFwd: 40, vWheelRight: 5, omega: 0, wheelRadiusM: 0.36, surfaceGrip: 1.0, isFront: true, locked: true },
      DEFAULT_CAR_SPEC
    );

    expect(Math.abs(grass.fyRight)).toBeLessThan(Math.abs(asphalt.fyRight) * 0.6);
    expect(Math.abs(locked.fyRight)).toBeLessThan(Math.abs(asphalt.fyRight) * 0.5);
  });

  it('scales aerodynamic drag with headwind and tailwind through vehicle step options', async () => {
    await ensureRapierInitialized();
    const measureDrag = (windZMs: number) => {
      const dt = 1 / 120;
      const pw = new PhysicsWorld(-9.81, dt);
      pw.addFlatGround(800, 800, 0, 1.0);
      const car = new VehiclePhysics(pw, { x: 0, y: 0.05, z: 0 }, yawQuat(0), true);
      car.setInitialVelocity({ x: 0, y: 0, z: -40 });
      car.step(pw, ZERO_INPUT, dt, {
        transmission: 'auto',
        abs: true,
        tractionControl: true,
        simTimeSec: 0,
        windVelocityWorldMs: { x: 0, y: 0, z: windZMs }
      });
      const drag = car.getTelemetry().dragN;
      pw.dispose();
      return drag;
    };

    const tailwindDrag = measureDrag(-10);
    const calmDrag = measureDrag(0);
    const headwindDrag = measureDrag(10);
    expect(headwindDrag).toBeGreaterThan(calmDrag);
    expect(calmDrag).toBeGreaterThan(tailwindDrag);
  });

  it('produces identical trajectories at 30 FPS vs 144 FPS render cadence via fixed timestep', async () => {
    await ensureRapierInitialized();
    const runAtFps = (fps: number) => {
      const fixedDt = 1 / 120;
      const pw = new PhysicsWorld(-9.81, fixedDt);
      pw.addFlatGround(800, 800, 0, 1.0);
      const car = new VehiclePhysics(pw, { x: 0, y: 0.05, z: 0 }, yawQuat(0), true);
      const loop = new FixedTimestepLoop({ fixedStepSec: fixedDt, maxFrameDtSec: 0.1, maxSubSteps: 12 });
      const totalFrames = fps * 3;
      let simT = 0;
      for (let f = 0; f < totalFrames; f++) {
        loop.advance(1 / fps, (stepDt) => {
          car.step(
            pw,
            { ...ZERO_INPUT, throttle: 0.9, steer: simT > 1.2 ? 0.35 : 0 },
            stepDt,
            { transmission: 'auto', abs: true, tractionControl: true, simTimeSec: simT }
          );
          pw.step(stepDt);
          simT += stepDt;
        });
      }
      const p = car.body.translation();
      const s = car.getTelemetry().speedKmh;
      pw.dispose();
      return { x: p.x, z: p.z, s, simT };
    };

    const r30 = runAtFps(30);
    const r144 = runAtFps(144);
    console.log(
      `[M2 FPS Invariance] 30fps=(${r30.x.toFixed(2)}, ${r30.z.toFixed(2)}, ${r30.s.toFixed(1)}km/h) vs 144fps=(${r144.x.toFixed(2)}, ${r144.z.toFixed(2)}, ${r144.s.toFixed(1)}km/h)`
    );
    expect(Math.abs(r30.x - r144.x)).toBeLessThan(0.5);
    expect(Math.abs(r30.z - r144.z)).toBeLessThan(0.5);
    expect(Math.abs(r30.s - r144.s)).toBeLessThan(1.0);
  });
});
