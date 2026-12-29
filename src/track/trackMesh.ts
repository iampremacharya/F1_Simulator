import * as THREE from 'three';
import type { BuiltTrack } from './trackBuilder.ts';
import { addCircuitScenery } from './circuitScenery.ts';

export interface BuiltTrackVisuals {
  group: THREE.Group;
  startLightMeshes: THREE.Mesh[];
  dispose: () => void;
}

function makeAsphaltTexture(tint: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle aggregate grain
  for (let i = 0; i < 18000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const shade = 28 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgba(${shade + 6},${shade + 8},${shade + 12},0.35)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Rubberized racing-line bands
  const gradL = ctx.createLinearGradient(110, 0, 210, 0);
  gradL.addColorStop(0, 'rgba(10,12,16,0)');
  gradL.addColorStop(0.5, 'rgba(10,12,16,0.28)');
  gradL.addColorStop(1, 'rgba(10,12,16,0)');
  ctx.fillStyle = gradL;
  ctx.fillRect(110, 0, 100, 512);

  const gradR = ctx.createLinearGradient(300, 0, 400, 0);
  gradR.addColorStop(0, 'rgba(10,12,16,0)');
  gradR.addColorStop(0.5, 'rgba(10,12,16,0.28)');
  gradR.addColorStop(1, 'rgba(10,12,16,0)');
  ctx.fillStyle = gradR;
  ctx.fillRect(300, 0, 100, 512);

  // Crisp track-limit white edge lines
  ctx.fillStyle = 'rgba(242,245,250,0.92)';
  ctx.fillRect(14, 0, 12, 512);
  ctx.fillRect(486, 0, 12, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeAsphaltMicroTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(size, size);
  let seed = 0x34a81f27;
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const coarse = new Float32Array((size / 8) * (size / 8));
  for (let i = 0; i < coarse.length; i++) coarse[i] = (next() - 0.5) * 44;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cell = (y >> 3) * (size >> 3) + (x >> 3);
      const value = Math.max(0, Math.min(255, 158 + coarse[cell] + (next() - 0.5) * 30));
      const pixel = (y * size + x) * 4;
      image.data[pixel] = value;
      image.data[pixel + 1] = value;
      image.data[pixel + 2] = value;
      image.data[pixel + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

function makeCurbTexture(primary: string, secondary: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const stripes = 4;
  const h = canvas.height / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? secondary : primary;
    ctx.fillRect(0, i * h, 128, h);
    // Subtle dark seam between curb blocks
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, i * h, 128, 3);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeGrassTexture(base: string, accent: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);
  // Subtle mowed grass stripes
  ctx.fillStyle = accent;
  for (let i = 0; i < 512; i += 64) {
    ctx.fillRect(0, i, 512, 32);
  }
  for (let i = 0; i < 9000; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.045)';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 3, 3);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(42, 42);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBarrierTexture(primary: string, secondary: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, 512, 128);
  // Bold motorsport chevron band
  ctx.fillStyle = secondary;
  ctx.fillRect(0, 44, 512, 34);
  // Dark concrete bottom plinth & metallic rail
  ctx.fillStyle = 'rgba(20,24,32,0.28)';
  ctx.fillRect(0, 100, 512, 28);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(0, 0, 512, 10);
  // Panel joints
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  for (let x = 0; x < 512; x += 64) {
    ctx.fillRect(x, 0, 2, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCheckerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const cols = 16;
  const rows = 4;
  const cw = canvas.width / cols;
  const ch = canvas.height / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f4f6f8' : '#12151a';
      ctx.fillRect(c * cw, r * ch, cw, ch);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSkyDome(topHex: string, bottomHex: string, sunPosition: [number, number, number]): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      zenith: { value: new THREE.Color(topHex) },
      horizon: { value: new THREE.Color(bottomHex) },
      sunDir: { value: new THREE.Vector3(...sunPosition).normalize() }
    },
    vertexShader: `
      varying vec3 worldPos;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        worldPos = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      uniform vec3 zenith;
      uniform vec3 horizon;
      uniform vec3 sunDir;
      varying vec3 worldPos;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        for(int i=0;i<4;i++) { v += a*noise(p); p = p*2.03+vec2(17.1,9.2); a *= 0.5; }
        return v;
      }
      void main() {
        vec3 d = normalize(worldPos-cameraPosition);
        float h = max(d.y,0.0);
        vec3 col = mix(horizon, zenith, pow(clamp(h*1.65,0.0,1.0),0.65));
        float sun = max(dot(d,sunDir),0.0);
        col += vec3(1.0,0.76,0.46)*pow(sun,24.0)*0.22;
        col += vec3(1.0,0.92,0.76)*smoothstep(0.9993,0.9998,sun)*1.8;
        if(d.y > 0.025) {
          vec2 uv = d.xz / max(d.y,0.055) * 1.4;
          float cloud = smoothstep(0.49,0.75,fbm(uv));
          cloud *= smoothstep(0.025,0.18,d.y)*0.58;
          col = mix(col, mix(horizon,vec3(1.0),0.68),cloud);
        }
        gl_FragColor = vec4(col,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  return { mesh: new THREE.Mesh(new THREE.SphereGeometry(2400, 32, 20), material), material };
}

function buildRibbonGeometry(
  track: BuiltTrack,
  getOffsets: (i: number) => [number, number],
  yBias: number,
  vScale: number
): THREE.BufferGeometry {
  const n = track.samples.length;
  const positions = new Float32Array((n + 1) * 2 * 3);
  const normals = new Float32Array((n + 1) * 2 * 3);
  const uvs = new Float32Array((n + 1) * 2 * 2);
  const indices = new Uint32Array(n * 6);

  let vi = 0;
  let ui = 0;
  for (let i = 0; i <= n; i++) {
    const idx = i % n;
    const s = track.samples[idx];
    const [offL, offR] = getOffsets(idx);

    const pL = s.pos.clone().addScaledVector(s.right, offL).addScaledVector(s.normal, yBias);
    const pR = s.pos.clone().addScaledVector(s.right, offR).addScaledVector(s.normal, yBias);

    positions[vi] = pL.x;
    positions[vi + 1] = pL.y;
    positions[vi + 2] = pL.z;
    positions[vi + 3] = pR.x;
    positions[vi + 4] = pR.y;
    positions[vi + 5] = pR.z;

    normals[vi] = s.normal.x;
    normals[vi + 1] = s.normal.y;
    normals[vi + 2] = s.normal.z;
    normals[vi + 3] = s.normal.x;
    normals[vi + 4] = s.normal.y;
    normals[vi + 5] = s.normal.z;

    const vCoord = (i / n) * (track.totalLengthM / vScale);
    uvs[ui] = 0;
    uvs[ui + 1] = vCoord;
    uvs[ui + 2] = 1;
    uvs[ui + 3] = vCoord;

    vi += 6;
    ui += 4;
  }

  let ii = 0;
  for (let i = 0; i < n; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices[ii++] = a;
    indices[ii++] = b;
    indices[ii++] = c;
    indices[ii++] = b;
    indices[ii++] = d;
    indices[ii++] = c;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  return geo;
}

export function buildTrackVisuals(track: BuiltTrack, shadows: boolean): BuiltTrackVisuals {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const theme = track.def.theme;

  // Sky dome
  const sky = makeSkyDome(theme.skyTop, theme.skyBottom, theme.sunPosition);
  group.add(sky.mesh);
  disposables.push(sky.mesh.geometry, sky.material);

  // Textures
  const asphaltTex = makeAsphaltTexture(theme.asphaltTint);
  const asphaltMicroTex = makeAsphaltMicroTexture();
  const curbTex = makeCurbTexture(theme.barrierPrimary, theme.barrierSecondary);
  const grassTex = makeGrassTexture(theme.grassColor, theme.grassAccent);
  const barrierTex = makeBarrierTexture(theme.barrierPrimary, theme.barrierSecondary);
  const checkerTex = makeCheckerTexture();
  disposables.push(asphaltTex, asphaltMicroTex, curbTex, grassTex, barrierTex, checkerTex);

  // Distant surrounding meadow/coastal floor well below track elevation
  const envGeo = new THREE.PlaneGeometry(3600, 3600);
  envGeo.rotateX(-Math.PI / 2);
  const envMat = new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.96, metalness: 0.0 });
  const envMesh = new THREE.Mesh(envGeo, envMat);
  envMesh.position.y = -3.2;
  envMesh.receiveShadow = shadows;
  group.add(envMesh);
  disposables.push(envGeo, envMat);

  // Outer runoff / grass / gravel apron spanning past barriers
  const apronGeo = buildRibbonGeometry(
    track,
    (i) => {
      const s = track.samples[i];
      return [s.barrierLeftOffset - 8, s.barrierRightOffset + 8];
    },
    -0.06,
    24
  );
  const apronMat = new THREE.MeshStandardMaterial({ color: '#4d5b49', roughness: 0.95, metalness: 0.0 });
  const apronMesh = new THREE.Mesh(apronGeo, apronMat);
  apronMesh.receiveShadow = shadows;
  group.add(apronMesh);
  disposables.push(apronGeo, apronMat);

  // Tarmac shoulder / runoff band immediately outside track edge
  const runoffMat = new THREE.MeshStandardMaterial({ color: '#414953', roughness: 0.90, metalness: 0.0 });
  const runoffLGeo = buildRibbonGeometry(
    track,
    (i) => {
      const s = track.samples[i];
      return [-(s.halfWidth + Math.min(4.6, s.runoffLeft * 0.55)), -s.halfWidth + 0.05];
    },
    -0.025,
    18
  );
  const runoffRGeo = buildRibbonGeometry(
    track,
    (i) => {
      const s = track.samples[i];
      return [s.halfWidth - 0.05, s.halfWidth + Math.min(4.6, s.runoffRight * 0.55)];
    },
    -0.025,
    18
  );
  const runoffL = new THREE.Mesh(runoffLGeo, runoffMat);
  const runoffR = new THREE.Mesh(runoffRGeo, runoffMat);
  runoffL.receiveShadow = shadows;
  runoffR.receiveShadow = shadows;
  group.add(runoffL, runoffR);
  disposables.push(runoffLGeo, runoffRGeo, runoffMat);

  // Main racing asphalt surface
  const roadGeo = buildRibbonGeometry(
    track,
    (i) => {
      const s = track.samples[i];
      return [-s.halfWidth, s.halfWidth];
    },
    0.0,
    18
  );
  const roadMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    roughnessMap: asphaltMicroTex,
    bumpMap: asphaltMicroTex,
    bumpScale: 0.012,
    roughness: 0.84,
    metalness: 0.0
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = shadows;
  group.add(roadMesh);
  disposables.push(roadGeo, roadMat);

  // Curbs (left/right colored serrated strips where enabled)
  const curbMat = new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.72, metalness: 0.05 });
  disposables.push(curbMat);
  const addCurbs = (side: -1 | 1) => {
    const n = track.samples.length;
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let vertCursor = 0;

    for (let i = 0; i < n; i++) {
      const sA = track.samples[i];
      const sB = track.samples[(i + 1) % n];
      const active = side < 0 ? sA.curbLeft : sA.curbRight;
      if (!active) continue;

      const offInA = side * (sA.halfWidth - 0.12);
      const offOutA = side * (sA.halfWidth + sA.curbWidth);
      const offInB = side * (sB.halfWidth - 0.12);
      const offOutB = side * (sB.halfWidth + sB.curbWidth);

      const p0 = sA.pos.clone().addScaledVector(sA.right, offInA).addScaledVector(sA.normal, 0.025);
      const p1 = sA.pos.clone().addScaledVector(sA.right, offOutA).addScaledVector(sA.normal, 0.035);
      const p2 = sB.pos.clone().addScaledVector(sB.right, offInB).addScaledVector(sB.normal, 0.025);
      const p3 = sB.pos.clone().addScaledVector(sB.right, offOutB).addScaledVector(sB.normal, 0.035);

      positions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
      for (let k = 0; k < 4; k++) normals.push(sA.normal.x, sA.normal.y, sA.normal.z);
      uvs.push(0, 0, 1, 0, 0, 1.2, 1, 1.2);
      if (side < 0) {
        indices.push(vertCursor, vertCursor + 2, vertCursor + 1, vertCursor + 1, vertCursor + 2, vertCursor + 3);
      } else {
        indices.push(vertCursor, vertCursor + 1, vertCursor + 2, vertCursor + 1, vertCursor + 3, vertCursor + 2);
      }
      vertCursor += 4;
    }

    if (indices.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      const mesh = new THREE.Mesh(geo, curbMat);
      mesh.receiveShadow = shadows;
      group.add(mesh);
      disposables.push(geo);
    }
  };
  addCurbs(-1);
  addCurbs(1);

  // Subtle racing line rubber groove helper on asphalt (very faint visual cue)
  const linePts = track.samples.map((s) =>
    s.pos.clone().addScaledVector(s.right, s.racingLineOffset).addScaledVector(s.normal, 0.025)
  );
  linePts.push(linePts[0].clone());
  const lineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
  const lineMat = new THREE.LineBasicMaterial({ color: '#111419', transparent: true, opacity: 0.25 });
  group.add(new THREE.Line(lineGeo, lineMat));
  disposables.push(lineGeo, lineMat);

  // Barriers rendered 1:1 from physics barrier colliders using InstancedMesh
  const barrierUnitGeo = new THREE.BoxGeometry(2, 2, 2);
  const barrierMat = new THREE.MeshStandardMaterial({
    map: barrierTex,
    roughness: 0.65,
    metalness: 0.14
  });
  const barrierInst = new THREE.InstancedMesh(barrierUnitGeo, barrierMat, track.barriers.length);
  barrierInst.castShadow = shadows;
  barrierInst.receiveShadow = shadows;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < track.barriers.length; i++) {
    const b = track.barriers[i];
    dummy.position.set(b.center.x, b.center.y, b.center.z);
    if (b.rotation) dummy.quaternion.set(b.rotation.x, b.rotation.y, b.rotation.z, b.rotation.w);
    else dummy.quaternion.identity();
    dummy.scale.set(b.halfExtents.x, b.halfExtents.y, b.halfExtents.z);
    dummy.updateMatrix();
    barrierInst.setMatrixAt(i, dummy.matrix);
  }
  barrierInst.instanceMatrix.needsUpdate = true;
  group.add(barrierInst);
  disposables.push(barrierUnitGeo, barrierMat);

  // Start / Finish checkered line & starting grid boxes
  const startSample = track.samples[0];
  const sfGeo = new THREE.PlaneGeometry(startSample.halfWidth * 2.02, 3.0);
  sfGeo.rotateX(-Math.PI / 2);
  const sfMat = new THREE.MeshBasicMaterial({ map: checkerTex });
  const sfMesh = new THREE.Mesh(sfGeo, sfMat);
  sfMesh.position.copy(startSample.pos).addScaledVector(startSample.normal, 0.03);
  sfMesh.rotation.y = Math.atan2(-startSample.tangent.x, -startSample.tangent.z);
  group.add(sfMesh);
  disposables.push(sfGeo, sfMat);

  // Sector 1 & 2 road lines (blue / cyan subtle motorsport lines)
  const sectorMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.72 });
  const sectorGeo = new THREE.PlaneGeometry(15.2, 0.55);
  sectorGeo.rotateX(-Math.PI / 2);
  disposables.push(sectorMat, sectorGeo);
  for (const st of track.sectorThresholds) {
    const ss = track.sampleAtT(st);
    const sm = new THREE.Mesh(sectorGeo, sectorMat);
    sm.position.copy(ss.pos).addScaledVector(ss.normal, 0.032);
    sm.rotation.y = Math.atan2(-ss.tangent.x, -ss.tangent.z);
    group.add(sm);
  }

  // Painted starting grid brackets
  const bracketMat = new THREE.MeshBasicMaterial({ color: '#eef2f6' });
  const frontBarGeo = new THREE.PlaneGeometry(2.8, 0.22);
  frontBarGeo.rotateX(-Math.PI / 2);
  const sideBarGeo = new THREE.PlaneGeometry(0.22, 1.4);
  sideBarGeo.rotateX(-Math.PI / 2);
  disposables.push(bracketMat, frontBarGeo, sideBarGeo);

  for (let g = 0; g < 6; g++) {
    const sp = track.getSpawnTransform(g);
    const bracket = new THREE.Group();
    bracket.position.set(sp.position.x, sp.position.y - 0.05, sp.position.z);
    bracket.rotation.y = sp.yaw;
    const fb = new THREE.Mesh(frontBarGeo, bracketMat);
    fb.position.set(0, 0, -2.5);
    const sl = new THREE.Mesh(sideBarGeo, bracketMat);
    sl.position.set(-1.3, 0, -1.9);
    const sr = new THREE.Mesh(sideBarGeo, bracketMat);
    sr.position.set(1.3, 0, -1.9);
    bracket.add(fb, sl, sr);
    group.add(bracket);
  }

  // Start / Finish Gantry + 5 live F1-style race lights
  const gantryGroup = new THREE.Group();
  const gantryYaw = Math.atan2(-startSample.tangent.x, -startSample.tangent.z);
  gantryGroup.position.copy(startSample.pos);
  gantryGroup.rotation.y = gantryYaw;

  const steelMat = new THREE.MeshStandardMaterial({ color: '#1b2029', roughness: 0.45, metalness: 0.7 });
  const pillarGeo = new THREE.BoxGeometry(1.1, 8.8, 1.1);
  const span = startSample.halfWidth * 2 + 4.4;
  const beamGeo = new THREE.BoxGeometry(span, 1.45, 1.4);
  const pillarL = new THREE.Mesh(pillarGeo, steelMat);
  pillarL.position.set(-span * 0.5, 4.4, 0);
  const pillarR = new THREE.Mesh(pillarGeo, steelMat);
  pillarR.position.set(span * 0.5, 4.4, 0);
  const beam = new THREE.Mesh(beamGeo, steelMat);
  beam.position.set(0, 8.1, 0);
  gantryGroup.add(pillarL, pillarR, beam);
  disposables.push(steelMat, pillarGeo, beamGeo);

  // Header accent strip
  const bannerGeo = new THREE.BoxGeometry(span - 2, 0.35, 1.52);
  const bannerMat = new THREE.MeshStandardMaterial({
    color: theme.barrierSecondary,
    roughness: 0.4,
    emissive: theme.barrierSecondary,
    emissiveIntensity: 0.25
  });
  const banner = new THREE.Mesh(bannerGeo, bannerMat);
  banner.position.set(0, 8.75, 0);
  gantryGroup.add(banner);
  disposables.push(bannerGeo, bannerMat);

  // 5 live start lights facing approaching cars (+Z local faces back toward grid!)
  const startLightMeshes: THREE.Mesh[] = [];
  const podGeo = new THREE.BoxGeometry(0.95, 1.55, 0.35);
  const lampGeo = new THREE.CircleGeometry(0.28, 18);
  disposables.push(podGeo, lampGeo);

  for (let i = 0; i < 5; i++) {
    const lx = (i - 2) * 1.45;
    const pod = new THREE.Mesh(podGeo, steelMat);
    pod.position.set(lx, 6.75, 0.2);
    gantryGroup.add(pod);

    const lMat = new THREE.MeshStandardMaterial({
      color: '#2b0909',
      emissive: '#ff1e1e',
      emissiveIntensity: 0.0,
      roughness: 0.25
    });
    const lamp = new THREE.Mesh(lampGeo, lMat);
    lamp.position.set(lx, 6.75, 0.39);
    gantryGroup.add(lamp);
    startLightMeshes.push(lamp);
    disposables.push(lMat);
  }
  group.add(gantryGroup);

  // Circuit architecture and spectators
  const disposeScenery = addCircuitScenery(group, track, shadows);
  disposables.push({ dispose: disposeScenery });
  const pitSide = track.def.pitLaneSide ?? 1;
  const standMat = new THREE.MeshStandardMaterial({ color: '#cfd6df', roughness: 0.72, metalness: 0.12 });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#385c82', roughness: 0.2, metalness: 0.7 });
  const garageGeo = new THREE.BoxGeometry(12, 6.2, 16);
  const doorGeo = new THREE.BoxGeometry(0.35, 3.8, 11);
  disposables.push(standMat, glassMat, garageGeo, doorGeo);

  // Pit garage complex on pit lane side
  for (let i = 0; i < 6; i++) {
    const gt = (0.94 + i * 0.018) % 1;
    const gs = track.sampleAtT(gt);
    const gYaw = Math.atan2(-gs.tangent.x, -gs.tangent.z);
    const gPos = gs.pos.clone().addScaledVector(gs.right, pitSide * (gs.halfWidth + 24));
    const box = new THREE.Mesh(garageGeo, standMat);
    box.position.set(gPos.x, gPos.y + 3.0, gPos.z);
    box.rotation.y = gYaw;
    box.castShadow = shadows;
    box.receiveShadow = shadows;
    const door = new THREE.Mesh(doorGeo, glassMat);
    const dPos = gs.pos.clone().addScaledVector(gs.right, pitSide * (gs.halfWidth + 17.9));
    door.position.set(dPos.x, dPos.y + 2.0, dPos.z);
    door.rotation.y = gYaw;
    group.add(box, door);
  }

  // Distance marker boards before major braking zones
  const markerGeo = new THREE.BoxGeometry(0.18, 1.4, 2.2);
  const markerColors = ['#ffffff', '#ffd43b', '#ff5252'];
  const markerMats = markerColors.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 })
  );
  disposables.push(markerGeo, ...markerMats);

  const n = track.samples.length;
  for (let i = 0; i < n; i += 6) {
    const s = track.samples[i];
    const next = track.samples[(i + 10) % n];
    if (s.recommendedSpeedMs > 58 && next.recommendedSpeedMs < 38) {
      const turnDir = next.curvature > 0 ? 1 : -1; // board on outside edge
      for (let m = 0; m < 3; m++) {
        const ms = track.samples[(i - m * 4 + n) % n];
        const sideDist = turnDir * (ms.halfWidth + 3.2);
        const bp = ms.pos.clone().addScaledVector(ms.right, sideDist);
        const board = new THREE.Mesh(markerGeo, markerMats[m]);
        board.position.set(bp.x, bp.y + 0.85, bp.z);
        board.rotation.y = Math.atan2(-ms.tangent.x, -ms.tangent.z);
        group.add(board);
      }
    }
  }

  // Instanced trackside trees for speed sensation & spatial framing
  const treeCount = 260;
  const trunkGeo = new THREE.CylinderGeometry(0.35, 0.55, 3.8, 6);
  const canopyGeo = new THREE.ConeGeometry(3.2, 8.8, 7);
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#5b402c', roughness: 0.95 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: '#274c2b', roughness: 0.88 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCount);
  let placed = 0;
  let seed = 4219;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let attempt = 0; attempt < 1000 && placed < treeCount; attempt++) {
    const idx = Math.floor(rand() * n);
    const s = track.samples[idx];
    const side = rand() < 0.5 ? -1 : 1;
    const dist = (side < 0 ? Math.abs(s.barrierLeftOffset) : s.barrierRightOffset) + 12 + rand() * 55;
    const tp = s.pos.clone().addScaledVector(s.right, side * dist);
    // Keep trees away from any other part of the circuit
    const check = track.projectPoint(tp.x, tp.z, tp.y);
    if (Math.abs(check.lateralOffset) < check.sample.halfWidth + 24) continue;
    const sc = 0.85 + rand() * 0.65;
    dummy.position.set(tp.x, tp.y - 0.5 + 1.9 * sc, tp.z);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    trunks.setMatrixAt(placed, dummy.matrix);

    dummy.position.set(tp.x, tp.y - 0.5 + 6.8 * sc, tp.z);
    dummy.scale.set(sc, sc * (0.9 + rand() * 0.25), sc);
    dummy.updateMatrix();
    canopies.setMatrixAt(placed, dummy.matrix);
    placed++;
  }
  trunks.count = placed;
  canopies.count = placed;
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  group.add(trunks, canopies);
  disposables.push(trunkGeo, canopyGeo, trunkMat, canopyMat);

  return {
    group,
    startLightMeshes,
    dispose: () => {
      for (const d of disposables) {
        d.dispose();
      }
    }
  };
}

