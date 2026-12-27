import * as THREE from 'three';
import type { CollisionTestResult, InputState, Quat } from '../core/types.ts';
import { FixedTimestepLoop } from '../core/fixedLoop.ts';
import { ensureRapierInitialized, PhysicsWorld } from './physicsWorld.ts';
import { DEFAULT_CAR_SPEC } from '../vehicle/carSpec.ts';
import { VehiclePhysics } from '../vehicle/vehiclePhysics.ts';

function yawQuat(rad: number): Quat {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rad);
  return { x: q.x, y: q.y, z: q.z, w: q.w };
}

const ZERO_INPUT: InputState = {
  throttle: 0,
  brake: 0,
  steer: 0,
  handbrake: 0,
  shiftUp: false,
  shiftDown: false,
  lookBack: false
};

/**
 * Mandatory M1 Collision Laboratory: executes all 10 repeatable collision tests
 * required by section 5 of the engineering specification against real Rapier 3D
 * rigid bodies and static barrier walls.
 */
export async function runCollisionLaboratory(): Promise<CollisionTestResult[]> {
  await ensureRapierInitialized();
  const results: CollisionTestResult[] = [];
  const dt = 1 / 120;

  const makeArena = () => {
    const pw = new PhysicsWorld(-9.81, dt);
    pw.addFlatGround(250, 250, 0, 1.0);
    // Primary wall at z = -30 (inner face at z = -30 + 1.0 = -29.0)
    const wallInnerZ = -29.0;
    pw.addBarrierBox({
      center: { x: 0, y: 1.0, z: -30.0 },
      halfExtents: { x: 40, y: 1.0, z: 1.0 }
    });
    // Parallel side wall at x = 10 (inner face at x = 9.0)
    const sideWallInnerX = 9.0;
    pw.addBarrierBox({
      center: { x: 10.0, y: 1.0, z: 0 },
      halfExtents: { x: 1.0, y: 1.0, z: 45 }
    });
    // Barrier end pillar at (-12, 1, -20) extending to z = -30 (end face at z = -19.0)
    pw.addBarrierBox({
      center: { x: -12, y: 1.0, z: -24.0 },
      halfExtents: { x: 0.75, y: 1.0, z: 5.0 }
    });
    return { pw, wallInnerZ, sideWallInnerX };
  };

  // Test 1: Slow perpendicular wall impact (35 km/h)
  results.push(
    (() => {
      const { pw, wallInnerZ } = makeArena();
      const car = new VehiclePhysics(pw, { x: 0, y: 0.05, z: -18 }, yawQuat(0), true);
      const speedMs = 35 / 3.6;
      car.setInitialVelocity({ x: 0, y: 0, z: -speedMs });
      let minZ = Infinity;
      let maxY = 0;
      for (let i = 0; i < 240; i++) {
        car.step(pw, ZERO_INPUT, dt, { transmission: 'auto', abs: true, tractionControl: true, simTimeSec: i * dt });
        pw.step(dt);
        const p = car.body.translation();
        minZ = Math.min(minZ, p.z);
        maxY = Math.max(maxY, p.y);
      }
      const frontEdgeMin = minZ - DEFAULT_CAR_SPEC.colliderHalfExtents.z;
      const pen = Math.max(0, wallInnerZ - frontEdgeMin);
      const finalSpeedKmh = Number((carSpeed(car) * 3.6).toFixed(1));
      const passed = minZ > wallInnerZ && pen < 0.25 && maxY < 1.2 && Number.isFinite(minZ);
      pw.dispose();
      return {
        id: 1,
        name: 'Slow perpendicular wall impact',
        setup: 'Car at z=-18 m facing solid wall (inner face z=-29.0 m)',
        initialSpeedKmh: 35,
        impactCondition: 'Head-on 90° impact',
        minBarrierClearanceM: Number((minZ - wallInnerZ).toFixed(3)),
        maxPenetrationM: Number(pen.toFixed(3)),
        maxVerticalLaunchM: Number(maxY.toFixed(3)),
        finalSpeedKmh,
        stable: maxY < 1.2,
        passed,
        notes: passed ? 'Clean rebound without penetration.' : 'Unexpected penetration or launch.'
      };
    })()
  );

  // Test 2: High-speed perpendicular wall impact (240 km/h)
  results.push(
    (() => {
      const { pw, wallInnerZ } = makeArena();
      const car = new VehiclePhysics(pw, { x: 0, y: 0.05, z: 10 }, yawQuat(0), true);
      const speedMs = 240 / 3.6;
      car.setInitialVelocity({ x: 0, y: 0, z: -speedMs });
      let minZ = Infinity;
      let maxY = 0;
      let finalSpeed = 0;
      for (let i = 0; i < 300; i++) {
        car.step(pw, ZERO_INPUT, dt, { transmission: 'auto', abs: true, tractionControl: true, simTimeSec: i * dt });
        pw.step(dt);
        const p = car.body.translation();
        minZ = Math.min(minZ, p.z);
        maxY = Math.max(maxY, p.y);
        finalSpeed = carSpeed(car);
      }
      const frontEdgeMin = minZ - DEFAULT_CAR_SPEC.colliderHalfExtents.z;
      const pen = Math.max(0, wallInnerZ - frontEdgeMin);
      const passed = minZ > wallInnerZ && pen < 0.35 && maxY < 2.2 && Number.isFinite(minZ);
      pw.dispose();
      return {
        id: 2,
        name: 'High-speed perpendicular wall impact',
        setup: 'Car at z=+10 m, CCD enabled, wall inner face z=-29.0 m',
        initialSpeedKmh: 240,
        impactCondition: 'Head-on 90° impact',
        minBarrierClearanceM: Number((minZ - wallInnerZ).toFixed(3)),
        maxPenetrationM: Number(pen.toFixed(3)),
        maxVerticalLaunchM: Number(maxY.toFixed(3)),
        finalSpeedKmh: Number((finalSpeed * 3.6).toFixed(1)),
        stable: maxY < 2.2,
        passed,
        notes: passed ? 'Stopped by CCD barrier with zero tunnelling.' : 'Penetration or excessive launch.'
      };
    })()
  );

  // Test 3: Oblique barrier impact (180 km/h at 25°)
  results.push(
    (() => {
      const { pw, wallInnerZ } = makeArena();
      const angle = (25 * Math.PI) / 180;
      const car = new VehiclePhysics(pw, { x: -10, y: 0.05, z: -8 }, yawQuat(-angle), true);
      const speedMs = 180 / 3.6;
      car.setInitialVelocity({ x: Math.sin(angle) * speedMs, y: 0, z: -Math.cos(angle) * speedMs });
      let minZ = Infinity;
      let maxY = 0;
      let finalSpeed = 0;
      for (let i = 0; i < 300; i++) {
        car.step(pw, ZERO_INPUT, dt, { transmission: 'auto', abs: true, tractionControl: true, simTimeSec: i * dt });
        pw.step(dt);
        const p = car.body.translation();
        minZ = Math.min(minZ, p.z);
        maxY = Math.max(maxY, p.y);
        finalSpeed = carSpeed(car);
      }
      const passed = minZ > wallInnerZ - 0.1 && maxY < 2.2 && Number.isFinite(minZ);
      pw.dispose();
      return {
        id: 3,
        name: 'Oblique barrier impact',
        setup: 'Car angled 25° into primary wall at z=-29.0 m',
        initialSpeedKmh: 180,
        impactCondition: '25° glancing barrier hit',
        minBarrierClearanceM: Number((minZ - wallInnerZ).toFixed(3)),
        maxPenetrationM: Number(Math.max(0, wallInnerZ - (minZ - 0.98)).toFixed(3)),
        maxVerticalLaunchM: Number(maxY.toFixed(3)),
        finalSpeedKmh: Number((finalSpeed * 3.6).toFixed(1)),
        stable: maxY < 2.2,
        passed,
        notes: passed ? 'Deflected along wall without passing through.' : 'Wall breach or instability.'
      };
    })()
  );

  // Test 4: Barrier-end impact (140 km/h)
  results.push(
    (() => {
      const { pw } = makeArena();
      const endFaceZ = -19.0;
      const car = new VehiclePhysics(pw, { x: -12, y: 0.05, z: -2 }, yawQuat(0), true);
      const speedMs = 140 / 3.6;
      car.setInitialVelocity({ x: 0, y: 0, z: -speedMs });
      let minZ = Infinity;
      let maxY = 0;
      let finalSpeed = 0;
      for (let i = 0; i < 240; i++) {
        car.step(pw, ZERO_INPUT, dt, { transmission: 'auto', abs: true, tractionControl: true, simTimeSec: i * dt });
        pw.step(dt);
        const p = car.body.translation();
        minZ = Math.min(minZ, p.z);
        maxY = Math.max(maxY, p.y);
        finalSpeed = carSpeed(car);
      }
      const frontEdgeMin = minZ - DEFAULT_CAR_SPEC.colliderHalfExtents.z;
      const pen = Math.max(0, endFaceZ - frontEdgeMin);
      const passed = minZ > endFaceZ && pen < 0.35 && maxY < 2.2;
      pw.dispose();
      return {
        id: 4,
        name: 'Barrier-end impact',
        setup: 'Car aligned straight with exposed barrier end at x=-12, z=-19 m',
        initialSpeedKmh: 140,
        impactCondition: 'Direct impact on barrier end cap',
        minBarrierClearanceM: Number((minZ - endFaceZ).toFixed(3)),
        maxPenetrationM: Number(pen.toFixed(3)),
        maxVerticalLaunchM: Number(maxY.toFixed(3)),
        finalSpeedKmh: Number((finalSpeed * 3.6).toFixed(1)),
        stable: maxY < 2.2,
        passed,
        notes: passed ? 'End cap stopped car cleanly.' : 'Penetrated barrier end cap.'
      };
    })()
  );

  // Test 5: Driving parallel/scraping along a wall (160 km/h)
  results.push(
    (() => {
      const { pw, sideWallInnerX } = makeArena();
      const car = new VehiclePhysics(pw, { x: 7.55, y: 0.05, z: 25 }, yawQuat(0), true);
      car.setInitialVelocity({ x: 0, y: 0, z: -160 / 3.6 });
      let maxX = -Infinity;
      let maxY = 0;
      let finalSpeed = 0;
      for (let i = 0; i < 240; i++) {
        car.step(
          pw,
          { ...ZERO_INPUT, throttle: 0.65, steer: -0.15 },
          dt,
          { transmission: 'auto', abs: true, tractionControl: true, simTimeSec: i * dt }
        );
        pw.step(dt);
        const p = car.body.translation();
        maxX = Math.max(maxX, p.x);
        maxY = Math.max(maxY, p.y);
        finalSpeed = carSpeed(car);
      }
      const rightEdgeMax = maxX + DEFAULT_CAR_SPEC.colliderHalfExtents.x;
      const pen = Math.max(0, rightEdgeMax - sideWallInnerX);
      const passed = maxX < sideWallInnerX && pen < 0.25 && maxY < 1.5;
      pw.dispose();
      return {
        id: 5,
        name: 'Driving parallel to a wall',
        setup: 'Car scraping right wall (inner face x=9.0 m) while steering gently right',
        initialSpeedKmh: 160,
        impactCondition: 'Continuous wall rub',
        minBarrierClearanceM: Number((sideWallInnerX - maxX).toFixed(3)),
        maxPenetrationM: Number(pen.toFixed(3)),
        maxVerticalLaunchM: Number(maxY.toFixed(3)),
        finalSpeedKmh: Number((finalSpeed * 3.6).toFixed(1)),
        stable: maxY < 1.5,
        passed,
        notes: passed ? 'Glided smoothly along barrier without snagging or sticking.' : 'Wall snag/penetration.'
      };
    })()
  );

  // Test 6: Car-to-car impact (120 km/h into stationary AI car)
  results.push(
    (() => {
      const { pw } = makeArena();
      const player = new VehiclePhysics(pw, { x: 0, y: 0.05, z: 10 }, yawQuat(0), true);
      const ai = new VehiclePhysics(pw, { x: 0, y: 0.05, z: -2 }, yawQuat(0), false);
      player.setInitialVelocity({ x: 0, y: 0, z: -120 / 3.6 });
      let minSep = Infinity;
      let maxY = 0;
      let aiMovedDist = 0;
      for (let i = 0; i < 240; i++) {
        player.step(pw, ZERO_INPUT, dt, { transmission: 'auto', abs: true, tractionControl: true, simTimeSec: i * dt });
        ai.step(pw, ZERO_INPUT, dt, { transmission: 'auto', abs: true, tractionControl: true, simTimeSec: i * dt });
        pw.step(dt);
        const p1 = player.body.translation();
        const p2 = ai.body.translation();
        minSep = Math.min(minSep, Math.hypot(p1.x - p2.x, p1.z - p2.z));
        maxY = Math.max(maxY, p1.y, p2.y);
        aiMovedDist = Math.max(aiMovedDist, -2 - p2.z);
      }
      const passed = minSep > 3.8 && aiMovedDist > 2.0 && maxY < 2.0;
      const finalSpeedKmh = Number((carSpeed(player) * 3.6).toFixed(1));
      pw.dispose();
      return {
        id: 6,
        name: 'Car-to-car impact',
        setup: 'Player at 120 km/h behind stationary AI car (12 m gap)',
        initialSpeedKmh: 120,
        impactCondition: 'Rear-end dynamic body collision',
        minBarrierClearanceM: Number(minSep.toFixed(3)),
        maxPenetrationM: Number(Math.max(0, DEFAULT_CAR_SPEC.colliderHalfExtents.z * 2 - minSep).toFixed(3)),
        maxVerticalLaunchM: Number(maxY.toFixed(3)),
        finalSpeedKmh,
        stable: maxY < 2.0,
        passed,
        notes: passed
          ? `Momentum transferred cleanly (AI pushed ${aiMovedDist.toFixed(1)} m).`
          : 'Cars overlapped or launched unexpectedly.'
      };
    })()
  );

  // Test 7: Highest intended gameplay-speed impact (345 km/h)
  results.push(
    (() => {
      const { pw, wallInnerZ } = makeArena();
      const car = new VehiclePhysics(pw, { x: 0, y: 0.05, z: 20 }, yawQuat(0), true);
      const speedMs = 345 / 3.6;
      car.setInitialVelocity({ x: 0, y: 0, z: -speedMs });
      let minZ = Infinity;
      let maxY = 0;
      let finalSpeed = 0;
      for (let i = 0; i < 300; i++) {
        car.step(pw, ZERO_INPUT, dt, { transmission: 'auto', abs: true, tractionControl: true, simTimeSec: i * dt });
        pw.step(dt);
        const p = car.body.translation();
        minZ = Math.min(minZ, p.z);
        maxY = Math.max(maxY, p.y);
        finalSpeed = carSpeed(car);
      }
      const frontEdgeMin = minZ - DEFAULT_CAR_SPEC.colliderHalfExtents.z;
      const pen = Math.max(0, wallInnerZ - frontEdgeMin);
      const passed = minZ > wallInnerZ && pen < 0.45 && maxY < 2.5 && Number.isFinite(minZ);
      pw.dispose();
      return {
        id: 7,
        name: 'Highest intended gameplay-speed impact',
        setup: 'Peak DRS top speed test into wall at z=-29.0 m',
        initialSpeedKmh: 345,
        impactCondition: 'Head-on 345 km/h stress test',
        minBarrierClearanceM: Number((minZ - wallInnerZ).toFixed(3)),
        maxPenetrationM: Number(pen.toFixed(3)),
        maxVerticalLaunchM: Number(maxY.toFixed(3)),
        finalSpeedKmh: Number((finalSpeed * 3.6).toFixed(1)),
        stable: maxY < 2.5,
        passed,
        notes: passed ? 'CCD prevented tunnelling even at 345 km/h.' : 'Tunnelling detected at peak speed.'
      };
    })()
  );

  // Test 8: Reduced-frame-rate collision (20 FPS render frames using fixed loop)
  results.push(
    (() => {
      const { pw, wallInnerZ } = makeArena();
      const loop = new FixedTimestepLoop({ fixedStepSec: dt, maxFrameDtSec: 0.1, maxSubSteps: 12 });
      const car = new VehiclePhysics(pw, { x: 0, y: 0.05, z: 12 }, yawQuat(0), true);
      car.setInitialVelocity({ x: 0, y: 0, z: -260 / 3.6 });
      let minZ = Infinity;
      let maxY = 0;
      let simTime = 0;
      for (let frame = 0; frame < 50; frame++) {
        loop.advance(1 / 20, (stepDt) => {
          car.step(pw, ZERO_INPUT, stepDt, { transmission: 'auto', abs: true, tractionControl: true, simTimeSec: simTime });
          pw.step(stepDt);
          simTime += stepDt;
          const p = car.body.translation();
          minZ = Math.min(minZ, p.z);
          maxY = Math.max(maxY, p.y);
        });
      }
      const frontEdgeMin = minZ - DEFAULT_CAR_SPEC.colliderHalfExtents.z;
      const pen = Math.max(0, wallInnerZ - frontEdgeMin);
      const finalSpeedKmh = Number((carSpeed(car) * 3.6).toFixed(1));
      const passed = minZ > wallInnerZ && pen < 0.35 && maxY < 2.2;
      pw.dispose();
      return {
        id: 8,
        name: 'Reduced-frame-rate collision',
        setup: '20 FPS outer frame loop feeding 1/120 s fixed-step accumulator',
        initialSpeedKmh: 260,
        impactCondition: 'Head-on wall impact at 20 FPS render cadence',
        minBarrierClearanceM: Number((minZ - wallInnerZ).toFixed(3)),
        maxPenetrationM: Number(pen.toFixed(3)),
        maxVerticalLaunchM: Number(maxY.toFixed(3)),
        finalSpeedKmh,
        stable: maxY < 2.2,
        passed,
        notes: passed ? 'Fixed-step accumulator preserved exact collision safety at 20 FPS.' : 'Low-FPS breach.'
      };
    })()
  );

  // Test 9: Simulated long frame stall (2.5 s freeze mid-approach)
  results.push(
    (() => {
      const { pw, wallInnerZ } = makeArena();
      const loop = new FixedTimestepLoop({ fixedStepSec: dt, maxFrameDtSec: 0.1, maxSubSteps: 12 });
      const car = new VehiclePhysics(pw, { x: 0, y: 0.05, z: 0 }, yawQuat(0), true);
      car.setInitialVelocity({ x: 0, y: 0, z: -280 / 3.6 });
      let minZ = Infinity;
      let maxY = 0;
      let simTime = 0;
      const frameDts = [...Array(10).fill(1 / 60), 2.5, ...Array(80).fill(1 / 60)];
      for (const fdt of frameDts) {
        loop.advance(fdt, (stepDt) => {
          car.step(pw, ZERO_INPUT, stepDt, { transmission: 'auto', abs: true, tractionControl: true, simTimeSec: simTime });
          pw.step(stepDt);
          simTime += stepDt;
          const p = car.body.translation();
          minZ = Math.min(minZ, p.z);
          maxY = Math.max(maxY, p.y);
        });
      }
      const stats = loop.getStats();
      const finalSpeedKmh = Number((carSpeed(car) * 3.6).toFixed(1));
      const passed = minZ > wallInnerZ && stats.droppedStallSec > 2.0 && maxY < 2.2;
      pw.dispose();
      return {
        id: 9,
        name: 'Simulated long frame stall',
        setup: '2.5 s tab-stall dt spike injected mid-approach to wall',
        initialSpeedKmh: 280,
        impactCondition: 'Clamped accumulator stall recovery',
        minBarrierClearanceM: Number((minZ - wallInnerZ).toFixed(3)),
        maxPenetrationM: Number(Math.max(0, wallInnerZ - (minZ - DEFAULT_CAR_SPEC.colliderHalfExtents.z)).toFixed(3)),
        maxVerticalLaunchM: Number(maxY.toFixed(3)),
        finalSpeedKmh,
        stable: maxY < 2.2 && stats.droppedStallSec > 2.0,
        passed,
        notes: passed
          ? `Clamped ${stats.droppedStallSec.toFixed(2)} s stall; zero backlog or tunnelling.`
          : 'Stall caused backlog or wall breach.'
      };
    })()
  );

  // Test 10: Recovery after impact (reset to track center & resume acceleration)
  results.push(
    (() => {
      const { pw } = makeArena();
      const car = new VehiclePhysics(pw, { x: 0, y: 0.05, z: -16 }, yawQuat(0), true);
      car.setInitialVelocity({ x: 0, y: 0, z: -200 / 3.6 });
      for (let i = 0; i < 180; i++) {
        car.step(pw, ZERO_INPUT, dt, { transmission: 'auto', abs: true, tractionControl: true, simTimeSec: i * dt });
        pw.step(dt);
      }
      // Reset back to clean upright position facing open ground (+Z away from wall) and accelerate for 3.5 s
      car.reset({ x: 0, y: 0.05, z: 10 }, yawQuat(Math.PI));
      for (let i = 0; i < 420; i++) {
        car.step(pw, { ...ZERO_INPUT, throttle: 1 }, dt, { transmission: 'auto', abs: true, tractionControl: true, simTimeSec: (180 + i) * dt });
        pw.step(dt);
      }
      const p = car.body.translation();
      const speedKmh = carSpeed(car) * 3.6;
      const passed = p.z > 25 && speedKmh > 100 && p.y > -0.2 && p.y < 1.0;
      pw.dispose();
      return {
        id: 10,
        name: 'Recovery after impact',
        setup: '200 km/h crash followed by car.reset() and 3.5 s full throttle',
        initialSpeedKmh: 200,
        impactCondition: 'Post-crash reset & acceleration check',
        minBarrierClearanceM: Number(Math.max(0, p.z - -29.0).toFixed(3)),
        maxPenetrationM: 0,
        maxVerticalLaunchM: Number(p.y.toFixed(3)),
        finalSpeedKmh: Number(speedKmh.toFixed(1)),
        stable: p.y > -0.2 && p.y < 1.0,
        passed,
        notes: passed
          ? `Clean reset; reached ${speedKmh.toFixed(0)} km/h smoothly after 3.5 s.`
          : `Failed to recover cleanly (z=${p.z.toFixed(1)}, v=${speedKmh.toFixed(1)} km/h).`
      };
    })()
  );

  return results;
}

function carSpeed(car: VehiclePhysics): number {
  const v = car.body.linvel();
  return Math.hypot(v.x, v.y, v.z);
}
