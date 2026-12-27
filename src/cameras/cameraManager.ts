import * as THREE from 'three';
import type { CameraMode, VehicleTelemetry } from '../core/types.ts';
import type { BuiltTrack } from '../track/trackBuilder.ts';
import { clamp, damp, lerp } from '../core/math.ts';

export const CAMERA_ORDER: CameraMode[] = ['chase', 'cockpit', 'tcam', 'trackside'];

export const CAMERA_LABELS: Record<CameraMode, string> = {
  chase: 'CHASE',
  cockpit: 'COCKPIT',
  tcam: 'T-CAM',
  trackside: 'TRACKSIDE TV'
};

const _carForward = new THREE.Vector3();
const _carRight = new THREE.Vector3();
const _carUp = new THREE.Vector3();
const _desiredPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();
const _shakeOffset = new THREE.Vector3();

export class CameraManager {
  mode: CameraMode = 'tcam';
  readonly camera: THREE.PerspectiveCamera;

  private smoothedPos = new THREE.Vector3(0, 6, 12);
  private smoothedTarget = new THREE.Vector3(0, 1, 0);
  private currentFov = 58;
  private initialized = false;
  private activeTvCamLabel = '';
  private activeTvCamIndex = 0;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(58, aspect, 0.12, 3200);
  }

  setMode(mode: CameraMode): void {
    this.mode = mode;
  }

  cycleMode(): CameraMode {
    const idx = CAMERA_ORDER.indexOf(this.mode);
    this.mode = CAMERA_ORDER[(idx + 1) % CAMERA_ORDER.length];
    return this.mode;
  }

  snapNextFrame(): void {
    this.initialized = false;
  }

  getActiveTvLabel(): string {
    return this.activeTvCamLabel;
  }

  update(
    dt: number,
    carPos: THREE.Vector3,
    carQuat: THREE.Quaternion,
    tel: VehicleTelemetry,
    track: BuiltTrack | null,
    lookBack: boolean,
    shakeStrength: number,
    simTimeSec: number
  ): void {
    _carForward.set(0, 0, -1).applyQuaternion(carQuat);
    _carRight.set(1, 0, 0).applyQuaternion(carQuat);
    _carUp.set(0, 1, 0).applyQuaternion(carQuat);

    const viewDir = lookBack ? -1 : 1;
    const speedFrac = clamp(tel.speedKmh / 310, 0, 1);

    let posLambda = 16;
    let targetLambda = 20;
    let targetFov = 58;

    if (this.mode === 'chase') {
      const dist = lerp(7.0, 8.2, speedFrac) * viewDir;
      const height = lerp(2.65, 2.95, speedFrac);
      _desiredPos
        .copy(carPos)
        .addScaledVector(_carForward, -dist)
        .addScaledVector(_carUp, height)
        .addScaledVector(_carRight, clamp(tel.lateralG * 0.08, -0.35, 0.35) * viewDir);
      _desiredTarget
        .copy(carPos)
        .addScaledVector(_carForward, 14 * viewDir)
        .addScaledVector(_carUp, 1.0);
      posLambda = 9.5;
      targetLambda = 14;
      targetFov = lerp(56, 70, speedFrac);
    } else if (this.mode === 'cockpit') {
      // Driver eye position cleanly behind Halo arch, showing steering wheel & nose
      _desiredPos
        .copy(carPos)
        .addScaledVector(_carUp, 0.87)
        .addScaledVector(_carForward, -0.02);
      _desiredTarget
        .copy(_desiredPos)
        .addScaledVector(_carForward, 26 * viewDir)
        .addScaledVector(_carUp, -0.14);
      posLambda = 42;
      targetLambda = 42;
      targetFov = lerp(66, 74, speedFrac);
    } else if (this.mode === 'tcam') {
      // Classic broadcast onboard mounted above airbox roll hoop
      _desiredPos
        .copy(carPos)
        .addScaledVector(_carUp, 1.24)
        .addScaledVector(_carForward, -0.28 * viewDir);
      _desiredTarget
        .copy(carPos)
        .addScaledVector(_carForward, 24 * viewDir)
        .addScaledVector(_carUp, 0.42);
      posLambda = 28;
      targetLambda = 30;
      targetFov = lerp(60, 71, speedFrac);
    } else {
      // Trackside TV cameras: pick nearest tower along track progress
      if (track && track.def.tracksideCameras.length > 0) {
        const cams = track.def.tracksideCameras;
        let bestIdx = 0;
        let bestDiff = Infinity;
        for (let i = 0; i < cams.length; i++) {
          let d = Math.abs(cams[i].t - tel.trackProgress);
          if (d > 0.5) d = 1 - d;
          if (d < bestDiff) {
            bestDiff = d;
            bestIdx = i;
          }
        }
        const camDef = cams[bestIdx];
        const s = track.sampleAtT(camDef.t);
        _desiredPos
          .copy(s.pos)
          .addScaledVector(s.right, camDef.side * camDef.offset)
          .addScaledVector(s.normal, camDef.height);
        _desiredTarget.copy(carPos).addScaledVector(_carUp, 0.6);
        const distToCar = _desiredPos.distanceTo(carPos);
        targetFov = clamp(42 - distToCar * 0.08, 22, 48);

        if (bestIdx !== this.activeTvCamIndex) {
          this.activeTvCamIndex = bestIdx;
          this.smoothedPos.copy(_desiredPos);
        }
        this.activeTvCamLabel = camDef.label;
        posLambda = 12;
        targetLambda = 15;
      } else {
        // Fallback elevated arena overview
        _desiredPos.set(carPos.x + 18, 12, carPos.z + 22);
        _desiredTarget.copy(carPos);
        targetFov = 46;
      }
    }

    // Subtle surface rumble & impact shake (scaled by user setting)
    _shakeOffset.set(0, 0, 0);
    if (shakeStrength > 0.01 && this.mode !== 'trackside') {
      const surfaceAmp = tel.surface === 'curb' || tel.surface === 'gravel' ? 0.025 : tel.surface === 'grass' ? 0.016 : 0.0025;
      const speedAmp = speedFrac * surfaceAmp * shakeStrength;
      const impactAge = simTimeSec - tel.lastImpactTime;
      const impactAmp = impactAge >= 0 && impactAge < 0.35
        ? clamp(tel.lastImpactSpeed / 30, 0, 1) * (1 - impactAge / 0.35) * 0.22 * shakeStrength
        : 0;
      const totalAmp = speedAmp + impactAmp;
      _shakeOffset.set(
        Math.sin(simTimeSec * 47.3) * totalAmp,
        Math.cos(simTimeSec * 61.7) * totalAmp * 0.8,
        0
      );
    }

    if (!this.initialized) {
      this.smoothedPos.copy(_desiredPos);
      this.smoothedTarget.copy(_desiredTarget);
      this.currentFov = targetFov;
      this.initialized = true;
    } else if (this.mode === 'cockpit') {
      this.smoothedPos.copy(_desiredPos);
      this.smoothedTarget.copy(_desiredTarget);
      this.currentFov = damp(this.currentFov, targetFov, 7, dt);
    } else {
      this.smoothedPos.set(
        damp(this.smoothedPos.x, _desiredPos.x, posLambda, dt),
        damp(this.smoothedPos.y, _desiredPos.y, posLambda, dt),
        damp(this.smoothedPos.z, _desiredPos.z, posLambda, dt)
      );
      this.smoothedTarget.set(
        damp(this.smoothedTarget.x, _desiredTarget.x, targetLambda, dt),
        damp(this.smoothedTarget.y, _desiredTarget.y, targetLambda, dt),
        damp(this.smoothedTarget.z, _desiredTarget.z, targetLambda, dt)
      );
      this.currentFov = damp(this.currentFov, targetFov, 6, dt);
    }

    this.camera.position.copy(this.smoothedPos).add(_shakeOffset);
    this.camera.up.set(0, 1, 0);
    if (this.mode === 'cockpit' || this.mode === 'tcam') {
      // Subtle horizon tilt synced to car roll so onboard views feel bolted to chassis
      this.camera.up.lerp(_carUp, this.mode === 'cockpit' ? 0.88 : 0.65).normalize();
    }
    this.camera.lookAt(this.smoothedTarget);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}
