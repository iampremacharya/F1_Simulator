import * as THREE from 'three';
import type { BuiltTrack } from './trackBuilder.ts';

export function addCircuitScenery(group: THREE.Group, track: BuiltTrack, shadows: boolean): () => void {
  const owned: Array<{ dispose(): void }> = [];
  const own = <T extends { dispose(): void }>(item: T): T => { owned.push(item); return item; };
  let seed = 91873;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const concrete = own(new THREE.MeshStandardMaterial({ color: '#929ba5', roughness: 0.88 }));
  const steel = own(new THREE.MeshStandardMaterial({ color: '#303b49', metalness: 0.65, roughness: 0.42 }));
  const roofMat = own(new THREE.MeshStandardMaterial({ color: '#273646', metalness: 0.55, roughness: 0.45 }));
  const box = own(new THREE.BoxGeometry(1, 1, 1));
  const dummy = new THREE.Object3D();
  const makeBox = (parent: THREE.Group, mat: THREE.Material, x: number, y: number, z: number, a: number, b: number, c: number) => {
    const mesh = new THREE.Mesh(box, mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(a, b, c);
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    parent.add(mesh);
    return mesh;
  };

  // Grandstands face the circuit, with stepped seating and individual spectators.
  const side = -(track.def.pitLaneSide ?? 1);
  const seatGeo = own(new THREE.BoxGeometry(0.52, 0.22, 0.55));
  const personGeo = own(new THREE.CapsuleGeometry(0.19, 0.38, 3, 6));
  const seatMat = own(new THREE.MeshStandardMaterial({ roughness: 0.8 }));
  const personMat = own(new THREE.MeshStandardMaterial({ roughness: 0.9 }));
  const palette = ['#d64a3f', '#e8d8ad', '#3567a5', '#dddddc', '#343d50', '#f1aa48'];
  for (const t of [0.025, 0.32, 0.71]) {
    const s = track.sampleAtT(t);
    const stand = new THREE.Group();
    stand.position.copy(s.pos).addScaledVector(s.right, side * (s.halfWidth + 30));
    // Local +X points away from the track for the tier direction.
    const outward = s.right.clone().multiplyScalar(side);
    stand.rotation.y = Math.atan2(-outward.z, outward.x);
    group.add(stand);
    const seats = new THREE.InstancedMesh(seatGeo, seatMat, 12 * 64);
    const people = new THREE.InstancedMesh(personGeo, personMat, 12 * 64);
    let occupied = 0;
    for (let row = 0; row < 12; row++) {
      const x = row * 0.88;
      const y = 0.65 + row * 0.47;
      makeBox(stand, concrete, x, y / 2 - 0.25, 0, 0.9, y + 0.5, 40);
      for (let col = 0; col < 64; col++) {
        const z = (col - 31.5) * 0.60;
        dummy.position.set(x, y + 0.12, z);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        const index = row * 64 + col;
        seats.setMatrixAt(index, dummy.matrix);
        seats.setColorAt(index, new THREE.Color(palette[(Math.floor(col / 8) + Math.floor(row / 4)) % palette.length]));
        if (random() < 0.68) {
          dummy.position.y = y + 0.52;
          dummy.rotation.z = (random() - 0.5) * 0.12;
          dummy.updateMatrix();
          people.setMatrixAt(occupied, dummy.matrix);
          people.setColorAt(occupied, new THREE.Color(palette[Math.floor(random() * palette.length)]));
          occupied++;
          dummy.rotation.z = 0;
        }
      }
    }
    people.count = occupied;
    stand.add(seats, people);
    makeBox(stand, roofMat, 4.8, 9.0, 0, 14, 0.38, 43);
    for (let z = -19; z <= 19; z += 9.5) {
      makeBox(stand, steel, 10.2, 4.4, z, 0.26, 9, 0.26);
      const brace = makeBox(stand, steel, 6.5, 8.2, z, 0.18, 5.0, 0.18);
      brace.rotation.z = -0.75;
    }
    makeBox(stand, steel, -1.0, 1.1, 0, 0.12, 0.12, 40);
  }

  // Safety catch fencing follows the physical barrier, batched into instances.
  const postGeo = own(new THREE.BoxGeometry(0.13, 3.4, 0.13));
  const posts = new THREE.InstancedMesh(postGeo, steel, track.barriers.length);
  const wirePositions: number[] = [];
  const barrierCount = track.barriers.length;
  for (let i = 0; i < barrierCount; i++) {
    const b = track.barriers[i];
    dummy.position.set(b.center.x, b.center.y + b.halfExtents.y + 1.55, b.center.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    posts.setMatrixAt(i, dummy.matrix);
  }
  group.add(posts);
  // Mesh cables run along the top and middle of each outer safety boundary.
  for (let i = 0; i < track.samples.length; i++) {
    const a = track.samples[i], b = track.samples[(i + 1) % track.samples.length];
    for (const sideOffset of ['barrierLeftOffset', 'barrierRightOffset'] as const) {
      for (const height of [1.8, 2.5, 3.2, 4.0]) {
        const p = a.pos.clone().addScaledVector(a.right, a[sideOffset]).addScaledVector(a.normal, height);
        const q = b.pos.clone().addScaledVector(b.right, b[sideOffset]).addScaledVector(b.normal, height);
        wirePositions.push(p.x, p.y, p.z, q.x, q.y, q.z);
      }
    }
  }
  const wires = own(new THREE.BufferGeometry());
  wires.setAttribute('position', new THREE.Float32BufferAttribute(wirePositions, 3));
  group.add(new THREE.LineSegments(wires, own(new THREE.LineBasicMaterial({ color: '#46515b', transparent: true, opacity: 0.52 }))));

  // Distant rolling terrain gives the horizon depth without intersecting the track.
  const center = new THREE.Vector3();
  for (const s of track.samples) center.add(s.pos);
  center.divideScalar(track.samples.length);
  let radius = 0;
  for (const s of track.samples) radius = Math.max(radius, Math.hypot(s.pos.x - center.x, s.pos.z - center.z));
  const hillGeo = own(new THREE.IcosahedronGeometry(1, 2));
  const hillMat = own(new THREE.MeshStandardMaterial({ color: '#64785f', roughness: 1, flatShading: false }));
  const hills = new THREE.InstancedMesh(hillGeo, hillMat, 40);
  for (let i = 0; i < 40; i++) {
    const angle = i / 40 * Math.PI * 2;
    const distance = radius + 350 + random() * 650;
    dummy.position.set(center.x + Math.cos(angle) * distance, -30, center.z + Math.sin(angle) * distance);
    dummy.rotation.set(0, random() * Math.PI, 0);
    dummy.scale.set(140 + random() * 220, 55 + random() * 130, 150 + random() * 240);
    dummy.updateMatrix();
    hills.setMatrixAt(i, dummy.matrix);
  }
  group.add(hills);
  return () => { for (const resource of owned) resource.dispose(); };
}
