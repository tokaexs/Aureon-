import * as THREE from 'three';
import type { CastleMaterials } from './castleTextures';

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, octaves = 3): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * valueNoise(x * freq, y * freq);
    freq *= 2.04;
    amp *= 0.5;
  }
  return val;
}

function ridgedFbm(x: number, y: number, octaves = 3): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  let weight = 1;
  for (let i = 0; i < octaves; i++) {
    let n = 1.0 - Math.abs(valueNoise(x * freq, y * freq) * 2.0 - 1.0);
    n = n * n * weight;
    weight = Math.max(0.15, Math.min(1.0, n * 1.8));
    val += n * amp;
    freq *= 2.07;
    amp *= 0.5;
  }
  return val;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function sampleIsland(x: number, z: number): {
  height: number;
  mask: number;
  gorgeCut: number;
} {
  const n1 = fbm(x * 0.08 + 4.1, z * 0.08 + 1.7, 3) - 0.5;
  const n2 = fbm(x * 0.22 + 9.3, z * 0.22 + 6.4, 2) - 0.5;
  const ridge = ridgedFbm(x * 0.14 + 2.5, z * 0.14 - 3.2, 3);

  const dxW = (x + 15.8) / 11.2;
  const dzW = (z - 0.8) / 12.6;
  const dW = Math.hypot(dxW, dzW) + n1 * 0.24 + n2 * 0.1;

  const dxNose = (x + 16.5) / 6.2;
  const dzNose = (z - 11.5) / 5.4;
  const dNose = Math.hypot(dxNose, dzNose) + n1 * 0.2;

  const dxE = (x - 10.6) / 15.4;
  const dzE = (z - 0.4) / 13.8;
  const dE = Math.hypot(dxE, dzE) + n1 * 0.23 + n2 * 0.1;

  const dxC = (x + 4.2) / 6.5;
  const dzC = (z + 0.5) / 5.2;
  const dC = Math.hypot(dxC, dzC) + n1 * 0.18;

  const rawDist = Math.min(dW, dNose, dE, dC);
  const islandMask = 1.0 - smoothstep(0.68, 1.08, rawDist);

  const gorgeX = Math.exp(-Math.pow((x + 5.3) / 3.2, 2));
  const gorgeZ = smoothstep(2.0, 6.0, z) * (1.0 - smoothstep(11.5, 16.0, z));
  const gorgeCut = gorgeX * gorgeZ;

  const northX = Math.exp(-Math.pow((x + 5.2) / 3.9, 2));
  const northZ = smoothstep(-2.0, -5.2, z) * (1.0 - smoothstep(-10.5, -15.5, z));
  const northCut = northX * northZ * 0.92;

  const baseFloor = -11.5;
  let cliffH = baseFloor + islandMask * (11.4 + ridge * 4.2 + n2 * 1.6);

  const slopeZone = islandMask * (1.0 - smoothstep(0.58, 0.88, islandMask));
  const rockRib = ridgedFbm(x * 0.34 - 1.7, z * 0.34 + 5.2, 2);
  cliffH += (Math.sin(cliffH * 1.25 + ridge * 2.4) * 0.45 + (rockRib - 0.35) * 2.1) * slopeZone;

  cliffH -= gorgeCut * 10.2;
  cliffH -= northCut * 7.2;

  const pads = [
    { cx: -18.2, cz: 4.8, rx: 6.4, rz: 6.2, y: 0.25, rot: -0.42 },
    { cx: -12.6, cz: 1.6, rx: 4.8, rz: 4.6, y: 0.55, rot: 0 },
    { cx: -12.8, cz: -6.2, rx: 4.6, rz: 4.4, y: 0.1, rot: 0 },
    { cx: -6.0, cz: 1.3, rx: 4.4, rz: 2.3, y: 0.5, rot: 0 },
    { cx: 3.2, cz: -3.2, rx: 5.4, rz: 5.4, y: 0.6, rot: 0 },
    { cx: 14.0, cz: 2.8, rx: 8.6, rz: 4.5, y: 0.45, rot: 0 },
    { cx: 13.8, cz: 8.2, rx: 7.4, rz: 3.5, y: 0.05, rot: 0 },
    { cx: 2.2, cz: 6.8, rx: 3.6, rz: 3.0, y: 0.2, rot: 0 },
  ];

  let padWeight = 0;
  let padHeight = cliffH;

  for (const pad of pads) {
    const c = Math.cos(pad.rot);
    const s = Math.sin(pad.rot);
    const lx = (x - pad.cx) * c - (z - pad.cz) * s;
    const lz = (x - pad.cx) * s + (z - pad.cz) * c;
    const d = Math.hypot(lx / pad.rx, lz / pad.rz);
    const w = 1.0 - smoothstep(0.68, 1.08, d);
    if (w > padWeight) {
      padWeight = w;
      padHeight = pad.y;
    }
  }

  const finalH = cliffH * (1 - padWeight) + padHeight * padWeight;
  return {
    height: Math.max(baseFloor, finalH),
    mask: islandMask,
    gorgeCut,
  };
}

export function buildCliffTerrain(materials: CastleMaterials): THREE.Group {
  const minX = -31.5;
  const maxX = 29.5;
  const minZ = -18.5;
  const maxZ = 19.5;
  const segX = 104;
  const segZ = 78;

  const cols = segX + 1;
  const rows = segZ + 1;
  const positions = new Float32Array(cols * rows * 3);
  const colors = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);

  const warmRock = new THREE.Color('#a8824c');
  const midRock = new THREE.Color('#78572f');
  const deepCrevice = new THREE.Color('#3b2713');
  const topSlate = new THREE.Color('#8a7858');
  const cTmp = new THREE.Color();

  for (let iz = 0; iz <= segZ; iz++) {
    const vz = iz / segZ;
    const z = minZ + vz * (maxZ - minZ);
    for (let ix = 0; ix <= segX; ix++) {
      const ux = ix / segX;
      const x = minX + ux * (maxX - minX);
      const idx = iz * cols + ix;

      const { height, gorgeCut } = sampleIsland(x, z);

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = height;
      positions[idx * 3 + 2] = z;

      uvs[idx * 2] = x * 0.14;
      uvs[idx * 2 + 1] = z * 0.14;

      const hNorm = Math.max(0, Math.min(1, (height + 11.5) / 12.2));
      const detail = fbm(x * 0.35 + 1.2, z * 0.35 - 4.7, 2);
      cTmp.copy(deepCrevice).lerp(midRock, smoothstep(0.05, 0.45, hNorm));
      cTmp.lerp(warmRock, smoothstep(0.35, 0.9, hNorm) * (0.65 + detail * 0.35));
      if (hNorm > 0.88 && detail > 0.52) {
        cTmp.lerp(topSlate, 0.38);
      }
      if (gorgeCut > 0.35) {
        cTmp.lerp(deepCrevice, gorgeCut * 0.55);
      }

      colors[idx * 3] = cTmp.r;
      colors[idx * 3 + 1] = cTmp.g;
      colors[idx * 3 + 2] = cTmp.b;
    }
  }

  const indices: number[] = [];
  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iz * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;

      const ha = positions[a * 3 + 1];
      const hb = positions[b * 3 + 1];
      const hc = positions[c * 3 + 1];
      const hd = positions[d * 3 + 1];

      if (ha <= -11.42 && hb <= -11.42 && hc <= -11.42 && hd <= -11.42) {
        continue;
      }

      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const group = new THREE.Group();
  group.name = 'hogwarts-cliff-island';

  const islandMesh = new THREE.Mesh(geo, materials.cliffRock);
  islandMesh.castShadow = false;
  islandMesh.receiveShadow = false;
  group.add(islandMesh);

  const boulderSpecs: Array<[number, number, number, number, number, number, number]> = [
    [-25.2, -5.8, 4.5, 2.6, 3.4, 2.7, 0.4],
    [-22.8, -5.2, 10.2, 2.3, 3.0, 2.2, 1.1],
    [-10.8, -5.8, 11.4, 2.0, 3.4, 2.0, 0.7],
    [-8.6, -7.6, 8.6, 1.7, 3.8, 1.9, 2.2],
    [-2.0, -7.8, 9.2, 1.9, 3.6, 2.0, 1.5],
    [-1.4, -5.8, 11.6, 2.2, 3.3, 2.4, 0.3],
    [7.2, -6.2, 12.2, 2.6, 3.0, 2.2, 1.8],
    [18.8, -5.8, 11.2, 2.5, 3.2, 2.3, 0.9],
    [24.8, -5.8, 4.8, 2.4, 3.5, 2.6, 2.1],
    [23.2, -5.5, -5.8, 2.6, 3.4, 2.4, 0.6],
    [6.4, -6.0, -11.2, 2.4, 3.6, 2.4, 1.3],
    [-16.2, -6.0, -11.2, 2.5, 3.5, 2.3, 2.6],
  ];

  for (let idx = 0; idx < boulderSpecs.length; idx++) {
    const [bx, by, bz, sx, sy, sz, rot] = boulderSpecs[idx];
    const bGeo = new THREE.IcosahedronGeometry(1.0, 2);
    const pos = bGeo.attributes.position;
    const uvAttr = bGeo.attributes.uv;
    const colArr = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const nR = ridgedFbm(vx * 1.4 + idx * 3.1, vz * 1.4 + vy * 1.1, 2);
      const nF = fbm(vx * 2.8 + idx, vy * 2.8 - vz * 2.1, 2);
      const warp = 0.68 + 0.42 * nR + 0.16 * nF;
      pos.setXYZ(i, vx * sx * warp, vy * sy * warp, vz * sz * warp);
      uvAttr.setXY(i, (vx * sx + vz * sz) * 0.2, vy * sy * 0.25);
      const shade = 0.44 + 0.38 * (vy * 0.5 + 0.5) + 0.16 * nR;
      colArr[i * 3] = 0.58 * shade;
      colArr[i * 3 + 1] = 0.42 * shade;
      colArr[i * 3 + 2] = 0.23 * shade;
    }
    bGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    bGeo.computeVertexNormals();
    const bMesh = new THREE.Mesh(bGeo, materials.cliffRock);
    bMesh.position.set(bx, by, bz);
    bMesh.rotation.y = rot;
    bMesh.castShadow = false;
    bMesh.receiveShadow = false;
    group.add(bMesh);
  }

  return group;
}
