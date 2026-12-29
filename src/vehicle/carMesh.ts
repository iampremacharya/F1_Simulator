import * as THREE from 'three';
import type { CarIdentity, VehicleTelemetry } from '../core/types.ts';
import type { CarSpec } from './carSpec.ts';
import { clamp } from '../core/math.ts';

// Smooth cross sections give the bodywork a continuous, moulded surface.
function bodyLoft(sections: Array<[number, number, number, number]>): THREE.BufferGeometry {
  const vertices: number[] = [];
  const indices: number[] = [];
  const sides = 20;
  for (const [z, halfWidth, halfHeight, centerY] of sections) {
    for (let j = 0; j < sides; j++) {
      const angle = j / sides * Math.PI * 2;
      const c = Math.cos(angle), t = Math.sin(angle);
      const x = Math.sign(c) * Math.pow(Math.abs(c), 0.72) * halfWidth;
      const y = Math.sign(t) * Math.pow(Math.abs(t), 0.72) * halfHeight;
      vertices.push(x, centerY + y, z);
    }
  }
  for (let i = 0; i < sections.length - 1; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j, b = i * sides + (j + 1) % sides;
      const c = a + sides, d = b + sides;
      indices.push(a, b, c, b, d, c);
    }
  }
  for (let j = 1; j < sides - 1; j++) {
    const last = (sections.length - 1) * sides;
    indices.push(0, j + 1, j, last, last + j, last + j + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function makeNumberDecal(identity: CarIdentity): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(6,10,17,0.88)';
  ctx.strokeStyle = identity.accentColor;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.roundRect(20, 16, 472, 224, 34);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 164px Arial, sans-serif';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#10151d';
  ctx.strokeText(String(identity.number), 256, 125);
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(String(identity.number), 256, 125);
  ctx.fillStyle = identity.accentColor;
  ctx.font = '700 32px Arial, sans-serif';
  ctx.fillText(identity.shortName, 256, 211);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export class FormulaCarMesh {
  readonly root = new THREE.Group();
  readonly identity: CarIdentity;

  private readonly wheelPivots: THREE.Group[] = [];
  private readonly wheelSpinners: THREE.Group[] = [];
  private readonly brakeGlowMats: THREE.MeshStandardMaterial[] = [];
  private readonly wishboneBars: THREE.Mesh[] = [];
  private readonly steeringWheel: THREE.Group;
  private readonly drsFlap: THREE.Mesh;
  private readonly frontWingFlap: THREE.Mesh;
  private readonly rearLightMat: THREE.MeshStandardMaterial;
  private readonly shiftLeds: THREE.MeshStandardMaterial[] = [];
  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor(identity: CarIdentity, spec: CarSpec, shadows = true) {
    this.identity = identity;

    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: identity.primaryColor,
      roughness: 0.30,
      metalness: 0.12,
      clearcoat: 0.86,
      clearcoatRoughness: 0.16,
      envMapIntensity: 1.0
    });
    const secondaryMat = new THREE.MeshStandardMaterial({
      color: identity.secondaryColor,
      roughness: 0.34,
      metalness: 0.28
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: identity.accentColor,
      roughness: 0.3,
      metalness: 0.45,
      emissive: identity.accentColor,
      emissiveIntensity: 0.14
    });
    const carbonMat = new THREE.MeshStandardMaterial({
      color: '#181c22',
      roughness: 0.48,
      metalness: 0.32
    });
    const tireMat = new THREE.MeshStandardMaterial({
      color: '#16181c',
      roughness: 0.90,
      metalness: 0.04
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: '#2c323c',
      roughness: 0.32,
      metalness: 0.72
    });
    const titaniumMat = new THREE.MeshStandardMaterial({
      color: '#6b7280',
      roughness: 0.3,
      metalness: 0.85
    });
    const visorMat = new THREE.MeshStandardMaterial({
      color: '#0b192c',
      roughness: 0.08,
      metalness: 0.95
    });
    const helmetMat = new THREE.MeshStandardMaterial({
      color: identity.helmetColor,
      roughness: 0.22,
      metalness: 0.28
    });

    this.disposables.push(bodyMat, secondaryMat, accentMat, carbonMat, tireMat, rimMat, titaniumMat, visorMat, helmetMat);

    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, pos: [number, number, number], rot?: [number, number, number], parent: THREE.Object3D = this.root) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(pos[0], pos[1], pos[2]);
      if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
      m.castShadow = shadows;
      m.receiveShadow = shadows;
      parent.add(m);
      this.disposables.push(geo);
      return m;
    };

    // Floor plank & diffuser
    add(new THREE.BoxGeometry(1.48, 0.06, 3.35), carbonMat, [0, 0.14, 0.15]);
    add(new THREE.BoxGeometry(1.16, 0.24, 0.55), carbonMat, [0, 0.24, 1.98], [-0.28, 0, 0]);

    // Central monocoque tub
    add(bodyLoft([
      [-1.48, 0.23, 0.14, 0.34], [-1.05, 0.31, 0.19, 0.39],
      [-0.45, 0.35, 0.22, 0.41], [0.35, 0.32, 0.21, 0.42],
      [0.90, 0.24, 0.15, 0.40]
    ]), bodyMat, [0, 0, 0]);
    // Tapered nose cone heading -Z
    add(bodyLoft([
      [-2.85, 0.08, 0.055, 0.24], [-2.58, 0.13, 0.08, 0.26],
      [-2.05, 0.20, 0.12, 0.31], [-1.45, 0.25, 0.16, 0.35],
      [-1.20, 0.27, 0.17, 0.37]
    ]), bodyMat, [0, 0, 0]);
    // Nose accent stripe
    add(new THREE.BoxGeometry(0.18, 0.05, 1.6), accentMat, [0, 0.44, -1.78], [0.1, 0, 0]);

    // Sculpted sidepods & intakes
    for (const s of [-1, 1]) {
      add(bodyLoft([
        [-0.72, 0.19, 0.15, 0.38], [-0.38, 0.23, 0.19, 0.39],
        [0.15, 0.21, 0.17, 0.37], [0.62, 0.16, 0.12, 0.32],
        [1.08, 0.06, 0.07, 0.27]
      ]), bodyMat, [s * 0.56, 0, 0]);
      
      add(new THREE.BoxGeometry(0.40, 0.22, 0.08), carbonMat, [s * 0.56, 0.40, -0.71]);
      // Sidepod floor winglet
      add(new THREE.BoxGeometry(0.12, 0.08, 0.65), carbonMat, [s * 0.74, 0.19, -0.38]);
      // Mirrors
      add(new THREE.BoxGeometry(0.22, 0.07, 0.10), secondaryMat, [s * 0.48, 0.65, -0.62]);
    }

    const numberTexture = makeNumberDecal(identity);
    const numberMat = new THREE.MeshStandardMaterial({
      map: numberTexture,
      transparent: true,
      depthWrite: false,
      roughness: 0.42,
      metalness: 0.04,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1
    });
    this.disposables.push(numberTexture, numberMat);
    for (const side of [-1, 1]) {
      const decal = new THREE.Mesh(new THREE.PlaneGeometry(0.50, 0.25), numberMat);
      decal.position.set(side * 0.792, 0.405, 0.12);
      decal.rotation.y = side * Math.PI * 0.5;
      decal.castShadow = false;
      decal.receiveShadow = false;
      this.root.add(decal);
      this.disposables.push(decal.geometry);
    }

    // Engine cover, shark fin, and airbox / T-Cam pod
    add(bodyLoft([
      [0.08, 0.19, 0.23, 0.68], [0.36, 0.25, 0.28, 0.70],
      [0.75, 0.24, 0.24, 0.64], [1.20, 0.17, 0.16, 0.54],
      [1.65, 0.07, 0.08, 0.43]
    ]), bodyMat, [0, 0, 0]);
    add(new THREE.BoxGeometry(0.04, 0.38, 1.28), secondaryMat, [0, 0.80, 1.05]);
    // Airbox roll hoop
    add(new THREE.BoxGeometry(0.32, 0.28, 0.48), secondaryMat, [0, 0.90, 0.28]);
    // T-Cam pod mounted above airbox
    add(new THREE.BoxGeometry(0.46, 0.06, 0.12), carbonMat, [0, 1.06, 0.26]);

    // Front wing multi-element assembly
    add(new THREE.BoxGeometry(1.98, 0.05, 0.48), carbonMat, [0, 0.14, -2.52]);
    add(new THREE.BoxGeometry(1.96, 0.04, 0.24), bodyMat, [0, 0.20, -2.42], [0.22, 0, 0]);
    this.frontWingFlap = add(new THREE.BoxGeometry(1.92, 0.035, 0.18), accentMat, [0, 0.25, -2.30], [0.30, 0, 0]);
    for (const s of [-1, 1]) {
      add(new THREE.BoxGeometry(0.04, 0.34, 0.56), secondaryMat, [s * 0.98, 0.28, -2.48]);
      // Wing pylon mounts
      add(new THREE.BoxGeometry(0.04, 0.22, 0.26), carbonMat, [s * 0.14, 0.24, -2.52]);
    }

    // Rear wing + DRS movable upper flap
    add(new THREE.BoxGeometry(1.06, 0.05, 0.34), secondaryMat, [0, 0.92, 2.28], [0.16, 0, 0]);
    this.drsFlap = add(new THREE.BoxGeometry(1.06, 0.04, 0.24), accentMat, [0, 1.06, 2.38], [0.38, 0, 0]);
    for (const s of [-1, 1]) {
      add(new THREE.BoxGeometry(0.04, 0.62, 0.58), bodyMat, [s * 0.53, 0.86, 2.32]);
      add(new THREE.BoxGeometry(0.05, 0.46, 0.14), carbonMat, [s * 0.18, 0.66, 2.26]);
    }
    // Beam wing
    add(new THREE.BoxGeometry(0.96, 0.04, 0.22), carbonMat, [0, 0.44, 2.24], [0.15, 0, 0]);

    // Rear rain / ERS safety light
    this.rearLightMat = new THREE.MeshStandardMaterial({
      color: '#550000',
      emissive: '#ff1818',
      emissiveIntensity: 0.35,
      roughness: 0.3
    });
    this.disposables.push(this.rearLightMat);
    add(new THREE.BoxGeometry(0.08, 0.14, 0.06), this.rearLightMat, [0, 0.32, 2.34]);

    // Cockpit interior, driver torso, helmet, visor
    add(new THREE.BoxGeometry(0.46, 0.28, 0.85), carbonMat, [0, 0.48, -0.18]);
    add(new THREE.SphereGeometry(0.145, 16, 12), helmetMat, [0, 0.68, -0.14]);
    add(new THREE.BoxGeometry(0.22, 0.07, 0.12), visorMat, [0, 0.69, -0.25]);

    // Titanium Halo safety structure
    const haloCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.31, 0.60, 0.22),
      new THREE.Vector3(-0.30, 0.78, -0.24),
      new THREE.Vector3(0, 0.80, -0.58),
      new THREE.Vector3(0.30, 0.78, -0.24),
      new THREE.Vector3(0.31, 0.60, 0.22)
    ]);
    add(new THREE.TubeGeometry(haloCurve, 24, 0.030, 10, false), titaniumMat, [0, 0, 0]);
    // Central Halo strut
    add(new THREE.BoxGeometry(0.05, 0.24, 0.08), titaniumMat, [0, 0.68, -0.60], [0.22, 0, 0]);

    // Live steering wheel visible in Cockpit camera
    this.steeringWheel = new THREE.Group();
    this.steeringWheel.position.set(0, 0.56, -0.52);
    this.steeringWheel.rotation.x = -0.22;
    add(new THREE.BoxGeometry(0.26, 0.13, 0.03), carbonMat, [0, 0, 0], undefined, this.steeringWheel);
    const dashScreenMat = new THREE.MeshStandardMaterial({
      color: '#0e1726',
      emissive: '#38bdf8',
      emissiveIntensity: 0.45
    });
    this.disposables.push(dashScreenMat);
    add(new THREE.BoxGeometry(0.11, 0.06, 0.032), dashScreenMat, [0, 0.005, 0.005], undefined, this.steeringWheel);
    // 5 mini shift LEDs on steering wheel top
    for (let i = 0; i < 5; i++) {
      const ledMat = new THREE.MeshStandardMaterial({
        color: '#222',
        emissive: i < 2 ? '#22c55e' : i < 4 ? '#ef4444' : '#3b82f6',
        emissiveIntensity: 0
      });
      this.shiftLeds.push(ledMat);
      this.disposables.push(ledMat);
      add(new THREE.BoxGeometry(0.022, 0.012, 0.034), ledMat, [(i - 2) * 0.03, 0.052, 0.004], undefined, this.steeringWheel);
    }
    this.root.add(this.steeringWheel);

    // 4 wheels with suspension travel, steering knuckles, brake glow, sidewall ring & wishbones
    const wheelConfigs = [
      { x: -spec.frontTrackM * 0.5, z: spec.frontAxleZ, r: spec.frontWheelRadiusM, w: spec.frontWheelWidthM, side: -1 },
      { x: spec.frontTrackM * 0.5, z: spec.frontAxleZ, r: spec.frontWheelRadiusM, w: spec.frontWheelWidthM, side: 1 },
      { x: -spec.rearTrackM * 0.5, z: spec.rearAxleZ, r: spec.rearWheelRadiusM, w: spec.rearWheelWidthM, side: -1 },
      { x: spec.rearTrackM * 0.5, z: spec.rearAxleZ, r: spec.rearWheelRadiusM, w: spec.rearWheelWidthM, side: 1 }
    ];

    const armGeo = new THREE.BoxGeometry(0.56, 0.028, 0.05);
    this.disposables.push(armGeo);

    for (let i = 0; i < 4; i++) {
      const wc = wheelConfigs[i];
      const pivot = new THREE.Group();
      pivot.position.set(wc.x, wc.r, wc.z);

      const spinner = new THREE.Group();
      const tireGeo = new THREE.CylinderGeometry(wc.r, wc.r, wc.w, 26);
      tireGeo.rotateZ(Math.PI / 2);
      const tire = new THREE.Mesh(tireGeo, tireMat);
      tire.castShadow = shadows;
      tire.receiveShadow = shadows;
      spinner.add(tire);
      this.disposables.push(tireGeo);

      // Soft/medium sidewall ring so rolling wheel spin is unmistakably visible
      const ringGeo = new THREE.TorusGeometry(wc.r * 0.72, 0.015, 6, 24);
      ringGeo.rotateY(Math.PI / 2);
      const ringMat = new THREE.MeshStandardMaterial({ color: '#e11d48', roughness: 0.4 });
      const ringOut = new THREE.Mesh(ringGeo, ringMat);
      ringOut.position.x = wc.side * (wc.w * 0.502);
      spinner.add(ringOut);
      this.disposables.push(ringGeo, ringMat);

      // Rim spokes
      const rimGeo = new THREE.CylinderGeometry(wc.r * 0.54, wc.r * 0.54, wc.w * 1.01, 14);
      rimGeo.rotateZ(Math.PI / 2);
      const rim = new THREE.Mesh(rimGeo, rimMat);
      spinner.add(rim);
      this.disposables.push(rimGeo);

      // Brake disc glow (visible on inner side)
      const discMat = new THREE.MeshStandardMaterial({
        color: '#2b2b2b',
        emissive: '#ff5500',
        emissiveIntensity: 0
      });
      const discGeo = new THREE.CylinderGeometry(wc.r * 0.42, wc.r * 0.42, 0.06, 16);
      discGeo.rotateZ(Math.PI / 2);
      const disc = new THREE.Mesh(discGeo, discMat);
      disc.position.x = -wc.side * (wc.w * 0.34);
      spinner.add(disc);
      this.brakeGlowMats.push(discMat);
      this.disposables.push(discGeo, discMat);

      pivot.add(spinner);
      this.root.add(pivot);
      this.wheelPivots.push(pivot);
      this.wheelSpinners.push(spinner);

      // Upper & lower exposed wishbone arms connecting chassis to wheel hub
      const upperArm = new THREE.Mesh(armGeo, carbonMat);
      upperArm.position.set(wc.x * 0.62, wc.r + 0.14, wc.z);
      const lowerArm = new THREE.Mesh(armGeo, carbonMat);
      lowerArm.position.set(wc.x * 0.62, wc.r - 0.10, wc.z);
      this.root.add(upperArm, lowerArm);
      this.wishboneBars.push(upperArm, lowerArm);
    }
  }

  syncFromTelemetry(
    tel: VehicleTelemetry,
    pos: THREE.Vector3,
    quat: THREE.Quaternion,
    timeSec: number
  ): void {
    this.root.position.copy(pos);
    this.root.quaternion.copy(quat);

    // Steering wheel rotation (visually crisp 1.8x rack ratio)
    this.steeringWheel.rotation.z = tel.steerAngle * 2.1;

    // Steering wheel shift LEDs
    const rpmFrac = clamp((tel.rpm - 9200) / (tel.maxRpm - 9400), 0, 1);
    for (let i = 0; i < this.shiftLeds.length; i++) {
      this.shiftLeds[i].emissiveIntensity = rpmFrac > (i + 0.2) / 5 ? 2.1 : 0.0;
    }

    // Both front and rear wing elements move into straight-line trim together.
    this.drsFlap.rotation.x = tel.drsActive ? 0.06 : 0.38;
    this.frontWingFlap.rotation.x = tel.drsActive ? 0.02 : 0.30;

    // Rear light pulses under braking/pit limit
    if (tel.pitLimiterActive || tel.brake > 0.15) {
      this.rearLightMat.emissiveIntensity = Math.sin(timeSec * 24) > 0 ? 2.6 : 0.4;
    } else {
      this.rearLightMat.emissiveIntensity = 0.25;
    }

    // Sync 4 wheels: suspension compression height, steering angle, spin angle, brake glow
    for (let i = 0; i < 4; i++) {
      const w = tel.wheels[i];
      const baseR = i < 2 ? 0.36 : 0.36;
      const hubOffset = clamp(w.compression - 0.03, -0.09, 0.11);
      const pivot = this.wheelPivots[i];
      pivot.position.y = baseR + hubOffset;
      pivot.rotation.y = w.steerAngle;

      this.wheelSpinners[i].rotation.x = -w.wheelSpinAngle;
      this.brakeGlowMats[i].emissiveIntensity = w.brakeTemp * 1.9;

      // Tilt wishbones subtly to track hub height
      const sign = i % 2 === 0 ? -1 : 1;
      const tilt = sign * hubOffset * 1.4;
      this.wishboneBars[i * 2].rotation.z = tilt;
      this.wishboneBars[i * 2 + 1].rotation.z = tilt;
    }
  }

  dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
