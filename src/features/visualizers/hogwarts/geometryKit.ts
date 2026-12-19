import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CastleMaterials } from './castleTextures';

const _mat4 = new THREE.Matrix4();
const _euler = new THREE.Euler();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3(1, 1, 1);

function normalizeForMerge(rawGeo: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
  for (const name of Object.keys(geo.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv') {
      geo.deleteAttribute(name);
    }
  }
  if (!geo.attributes.normal) {
    geo.computeVertexNormals();
  }
  if (!geo.attributes.uv) {
    const count = geo.attributes.position.count;
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return geo;
}

function applyBoxWorldUVs(
  geo: THREE.BufferGeometry,
  w: number,
  h: number,
  d: number,
  tileScale = 0.36
): void {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (ny > 0.65) {
      uv.setXY(i, (x + w * 0.5) * tileScale, (z + d * 0.5) * tileScale);
    } else if (nx > 0.65) {
      uv.setXY(i, (z + d * 0.5) * tileScale, (y + h * 0.5) * tileScale);
    } else {
      uv.setXY(i, (x + w * 0.5) * tileScale, (y + h * 0.5) * tileScale);
    }
  }
  uv.needsUpdate = true;
}

function applyCylinderWorldUVs(
  geo: THREE.BufferGeometry,
  radius: number,
  h: number,
  tileScale = 0.36
): void {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  const circumference = Math.max(2, 2 * Math.PI * radius);
  for (let i = 0; i < pos.count; i++) {
    const ny = Math.abs(norm.getY(i));
    if (ny > 0.85) {
      uv.setXY(i, pos.getX(i) * tileScale, pos.getZ(i) * tileScale);
    } else {
      const u = uv.getX(i) * circumference * tileScale;
      const v = (pos.getY(i) + h * 0.5) * tileScale;
      uv.setXY(i, u, v);
    }
  }
  uv.needsUpdate = true;
}

function applyConeWorldUVs(
  geo: THREE.BufferGeometry,
  radius: number,
  h: number,
  tileScale = 0.4
): void {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  const slant = Math.hypot(radius, h);
  const circum = Math.max(2, 2 * Math.PI * radius);
  for (let i = 0; i < pos.count; i++) {
    if (norm.getY(i) < -0.85) {
      uv.setXY(i, pos.getX(i) * tileScale, pos.getZ(i) * tileScale);
    } else {
      const u = uv.getX(i) * circum * tileScale;
      const v = ((pos.getY(i) + h * 0.5) / h) * slant * tileScale;
      uv.setXY(i, u, v);
    }
  }
  uv.needsUpdate = true;
}

export interface RoundTurretOpts {
  segs?: number;
  dormerRings?: number;
  dormerCount?: number;
  windowRings?: number;
  finialH?: number;
  corbel?: boolean;
  plinthH?: number;
}

export interface SquareTowerOpts {
  windowTiers?: number;
  pinnacles?: boolean;
  dormers?: boolean;
  finialH?: number;
  ry?: number;
}

export class GeometryBucketBuilder {
  private readonly materials: CastleMaterials;
  private readonly buckets = new Map<string, THREE.BufferGeometry[]>();

  constructor(materials: CastleMaterials) {
    this.materials = materials;
  }

  private push(
    matKey: string,
    geo: THREE.BufferGeometry,
    x = 0,
    y = 0,
    z = 0,
    ry = 0,
    rx = 0,
    rz = 0
  ): void {
    const clean = normalizeForMerge(geo);
    if (x !== 0 || y !== 0 || z !== 0 || ry !== 0 || rx !== 0 || rz !== 0) {
      _euler.set(rx, ry, rz, 'YXZ');
      _quat.setFromEuler(_euler);
      _pos.set(x, y, z);
      _mat4.compose(_pos, _quat, _scale);
      clean.applyMatrix4(_mat4);
    }
    const list = this.buckets.get(matKey);
    if (list) {
      list.push(clean);
    } else {
      this.buckets.set(matKey, [clean]);
    }
  }

  addBox(
    matKey: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    ry = 0,
    rx = 0,
    rz = 0,
    uvScale = 0.36
  ): void {
    const geo = new THREE.BoxGeometry(w, h, d);
    const nonIdx = normalizeForMerge(geo);
    geo.dispose();
    if (matKey !== 'windowGlass' && matKey !== 'clockFace') {
      applyBoxWorldUVs(nonIdx, w, h, d, uvScale);
    }
    this.push(matKey, nonIdx, x, y, z, ry, rx, rz);
    nonIdx.dispose();
  }

  addCylinder(
    matKey: string,
    x: number,
    y: number,
    z: number,
    rTop: number,
    rBot: number,
    h: number,
    segs = 18,
    ry = 0,
    uvScale = 0.36
  ): void {
    const geo = new THREE.CylinderGeometry(rTop, rBot, h, segs);
    const nonIdx = normalizeForMerge(geo);
    geo.dispose();
    applyCylinderWorldUVs(nonIdx, Math.max(rTop, rBot), h, uvScale);
    this.push(matKey, nonIdx, x, y, z, ry);
    nonIdx.dispose();
  }

  addCone(
    matKey: string,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    segs = 20,
    ry = 0,
    uvScale = 0.4
  ): void {
    const geo = new THREE.ConeGeometry(r, h, segs);
    const nonIdx = normalizeForMerge(geo);
    geo.dispose();
    applyConeWorldUVs(nonIdx, r, h, uvScale);
    this.push(matKey, nonIdx, x, y, z, ry);
    nonIdx.dispose();
  }

  addPyramid(
    matKey: string,
    x: number,
    baseY: number,
    z: number,
    w: number,
    d: number,
    h: number,
    ry = 0,
    flared = 0.0,
    segsY = 5
  ): void {
    const hw = w * 0.5;
    const hd = d * 0.5;
    const positions: number[] = [];
    const uvs: number[] = [];
    const uvScale = 0.4;

    const ringPt = (t: number, side: number): [[number, number, number], [number, number, number]] => {
      const f = flared > 0 ? Math.pow(1 - t, 1 + flared) : 1 - t;
      const cw = hw * f;
      const cd = hd * f;
      const cy = t * h;
      if (side === 0) return [[-cw, cy, cd], [cw, cy, cd]];
      if (side === 1) return [[cw, cy, cd], [cw, cy, -cd]];
      if (side === 2) return [[cw, cy, -cd], [-cw, cy, -cd]];
      return [[-cw, cy, -cd], [-cw, cy, cd]];
    };

    const pushTri = (
      a: [number, number, number],
      b: [number, number, number],
      c: [number, number, number],
      uva: [number, number],
      uvb: [number, number],
      uvc: [number, number]
    ) => {
      positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      uvs.push(uva[0], uva[1], uvb[0], uvb[1], uvc[0], uvc[1]);
    };

    const steps = flared > 0 ? segsY : 1;
    const span = Math.max(w, d);
    const slant = Math.hypot(span * 0.5, h);

    for (let s = 0; s < 4; s++) {
      for (let i = 0; i < steps; i++) {
        const t0 = i / steps;
        const t1 = (i + 1) / steps;
        const [a0, b0] = ringPt(t0, s);
        const [a1, b1] = ringPt(t1, s);
        const v0 = t0 * slant * uvScale;
        const v1 = t1 * slant * uvScale;
        const uSpan0 = (1 - t0) * span * uvScale;
        const uSpan1 = (1 - t1) * span * uvScale;
        const uOff0 = (span * uvScale - uSpan0) * 0.5;
        const uOff1 = (span * uvScale - uSpan1) * 0.5;

        if (i === steps - 1) {
          pushTri(
            a0,
            b0,
            [0, h, 0],
            [uOff0, v0],
            [uOff0 + uSpan0, v0],
            [span * uvScale * 0.5, slant * uvScale]
          );
        } else {
          pushTri(a0, b0, b1, [uOff0, v0], [uOff0 + uSpan0, v0], [uOff1 + uSpan1, v1]);
          pushTri(a0, b1, a1, [uOff0, v0], [uOff1 + uSpan1, v1], [uOff1, v1]);
        }
      }
    }

    pushTri([-hw, 0, -hd], [hw, 0, -hd], [hw, 0, hd], [0, 0], [1, 0], [1, 1]);
    pushTri([-hw, 0, -hd], [hw, 0, hd], [-hw, 0, hd], [0, 0], [1, 1], [0, 1]);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    this.push(matKey, geo, x, baseY, z, ry);
    geo.dispose();
  }

  addGableRoof(
    x: number,
    baseY: number,
    z: number,
    length: number,
    width: number,
    height: number,
    ry = 0,
    withStoneGables = true
  ): void {
    const hl = length * 0.5;
    const hw = width * 0.5;
    const rhl = hl + 0.18;
    const rhw = hw + 0.24;
    const slopeLen = Math.hypot(rhw, height);
    const uvScale = 0.4;

    const positions: number[] = [];
    const uvs: number[] = [];
    const pushTri = (
      a: [number, number, number],
      b: [number, number, number],
      c: [number, number, number],
      uva: [number, number],
      uvb: [number, number],
      uvc: [number, number]
    ) => {
      positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      uvs.push(uva[0], uva[1], uvb[0], uvb[1], uvc[0], uvc[1]);
    };

    const uL = rhl * 2 * uvScale;
    const vS = slopeLen * uvScale;

    pushTri([-rhl, -0.08, rhw], [rhl, -0.08, rhw], [rhl, height, 0], [0, 0], [uL, 0], [uL, vS]);
    pushTri([-rhl, -0.08, rhw], [rhl, height, 0], [-rhl, height, 0], [0, 0], [uL, vS], [0, vS]);
    pushTri([rhl, -0.08, -rhw], [-rhl, -0.08, -rhw], [-rhl, height, 0], [0, 0], [uL, 0], [uL, vS]);
    pushTri([rhl, -0.08, -rhw], [-rhl, height, 0], [rhl, height, 0], [0, 0], [uL, vS], [0, vS]);
    pushTri([-rhl, -0.08, -rhw], [rhl, -0.08, -rhw], [rhl, -0.08, rhw], [0, 0], [1, 0], [1, 1]);
    pushTri([-rhl, -0.08, -rhw], [rhl, -0.08, rhw], [-rhl, -0.08, rhw], [0, 0], [1, 1], [0, 1]);

    const roofGeo = new THREE.BufferGeometry();
    roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    roofGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    roofGeo.computeVertexNormals();
    this.push('slateRoof', roofGeo, x, baseY, z, ry);
    roofGeo.dispose();

    this.addBox('stoneTrim', x, baseY + height + 0.06, z, length + 0.36, 0.18, 0.22, ry);

    if (withStoneGables) {
      const gPos: number[] = [];
      const gUv: number[] = [];
      const pushG = (
        a: [number, number, number],
        b: [number, number, number],
        c: [number, number, number]
      ) => {
        gPos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        gUv.push(a[2] * 0.22, a[1] * 0.22, b[2] * 0.22, b[1] * 0.22, c[2] * 0.22, c[1] * 0.22);
      };
      pushG([hl, 0, rhw - 0.18], [hl, 0, -rhw + 0.18], [hl, height, 0]);
      pushG([-hl, 0, -rhw + 0.18], [-hl, 0, rhw - 0.18], [-hl, height, 0]);
      const gGeo = new THREE.BufferGeometry();
      gGeo.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3));
      gGeo.setAttribute('uv', new THREE.Float32BufferAttribute(gUv, 2));
      gGeo.computeVertexNormals();
      this.push('stoneMain', gGeo, x, baseY, z, ry);
      gGeo.dispose();

      const rakeAngle = Math.atan2(height, hw);
      const rakeLen = Math.hypot(hw, height) + 0.15;
      const cos = Math.cos(ry);
      const sin = Math.sin(ry);
      for (const side of [-1, 1]) {
        const lx = side * hl;
        for (const zSide of [-1, 1]) {
          const lz = zSide * (hw * 0.5);
          const wx = x + lx * cos + lz * sin;
          const wz = z - lx * sin + lz * cos;
          this.addBox(
            'stoneTrim',
            wx,
            baseY + height * 0.5 + 0.05,
            wz,
            0.34,
            0.22,
            rakeLen,
            ry,
            zSide * rakeAngle,
            0
          );
        }
      }
    }
  }

  addGothicWindow(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    depth = 0.22,
    ry = 0
  ): void {
    const cos = Math.cos(ry);
    const sin = Math.sin(ry);
    const toWorld = (lx: number, ly: number, lz: number): [number, number, number] => [
      x + lx * cos + lz * sin,
      y + ly,
      z - lx * sin + lz * cos,
    ];

    const [gx, gy, gz] = toWorld(0, 0, depth * 0.18);
    this.addBox('windowGlass', gx, gy, gz, w * 0.78, h * 0.86, depth * 0.4, ry);

    const [tx, ty, tz] = toWorld(0, h * 0.44, depth * 0.18);
    this.addBox('windowGlass', tx, ty, tz, w * 0.48, h * 0.14, depth * 0.36, ry);

    for (const s of [-1, 1]) {
      const [jx, jy, jz] = toWorld(s * w * 0.46, 0, depth * 0.35);
      this.addBox('stoneTrim', jx, jy, jz, w * 0.16, h * 0.98, depth * 0.65, ry);
    }

    const [sx, sy, sz] = toWorld(0, -h * 0.52, depth * 0.42);
    this.addBox('stoneTrim', sx, sy, sz, w * 1.18, h * 0.1, depth * 0.85, ry);

    const [hx, hy, hz] = toWorld(0, h * 0.52, depth * 0.4);
    this.addBox('stoneTrim', hx, hy, hz, w * 1.06, h * 0.12, depth * 0.75, ry);
  }

  addWindowRow(
    x: number,
    y: number,
    z: number,
    span: number,
    count: number,
    winW: number,
    winH: number,
    depth = 0.22,
    ry = 0
  ): void {
    if (count <= 0) return;
    const cos = Math.cos(ry);
    const sin = Math.sin(ry);
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0 : (i / (count - 1) - 0.5) * span;
      this.addGothicWindow(x + t * cos, y, z - t * sin, winW, winH, depth, ry);
    }
  }

  addButtress(
    x: number,
    baseY: number,
    z: number,
    height: number,
    w = 0.52,
    d = 0.78,
    ry = 0,
    withPinnacle = true
  ): void {
    const cos = Math.cos(ry);
    const sin = Math.sin(ry);
    const off = (ld: number): [number, number] => [x + ld * sin, z + ld * cos];

    const h1 = height * 0.52;
    const [x1, z1] = off(d * 0.42);
    this.addBox('stoneDark', x1, baseY + h1 * 0.5, z1, w * 1.12, h1, d, ry);

    const h2 = height * 0.48;
    const [x2, z2] = off(d * 0.28);
    this.addBox('stoneTrim', x2, baseY + h1 + h2 * 0.5, z2, w * 0.88, h2, d * 0.7, ry);

    const [xc, zc] = off(d * 0.36);
    this.addBox('stoneTrim', xc, baseY + h1 + 0.05, zc, w * 1.16, 0.14, d * 0.88, ry);

    if (withPinnacle) {
      const [xp, zp] = off(d * 0.26);
      const pinBase = baseY + height;
      this.addBox('stoneTrim', xp, pinBase + 0.28, zp, w * 0.72, 0.56, w * 0.72, ry);
      this.addPyramid('stoneTrim', xp, pinBase + 0.56, zp, w * 0.74, w * 0.74, w * 1.65, ry);
    }
  }

  addDormer(x: number, y: number, z: number, scale = 1.0, ry = 0): void {
    const cos = Math.cos(ry);
    const sin = Math.sin(ry);
    const toW = (lx: number, ly: number, lz: number): [number, number, number] => [
      x + lx * cos + lz * sin,
      y + ly,
      z - lx * sin + lz * cos,
    ];

    const w = 0.54 * scale;
    const h = 0.76 * scale;
    const d = 0.9 * scale;

    this.addBox('stoneTrim', x, y + h * 0.45, z, w, h * 0.9, d, ry);
    const [wx, wy, wz] = toW(0, h * 0.44, d * 0.48);
    this.addBox('windowGlass', wx, wy, wz, w * 0.55, h * 0.62, 0.12 * scale, ry);
    this.addGableRoof(x, y + h * 0.88, z, d * 1.1, w * 1.18, h * 0.65, ry + Math.PI * 0.5, true);

    const [fx, fy, fz] = toW(0, h * 1.62, d * 0.42);
    this.addBox('stoneTrim', fx, fy, fz, 0.09 * scale, 0.36 * scale, 0.09 * scale, ry);
  }

  addCorbelRing(x: number, y: number, z: number, radius: number, count = 16): void {
    this.addCylinder('stoneTrim', x, y + 0.18, z, radius + 0.24, radius + 0.08, 0.36, Math.max(14, count));
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const cx = x + Math.sin(a) * (radius + 0.08);
      const cz = z + Math.cos(a) * (radius + 0.08);
      this.addBox('stoneTrim', cx, y - 0.1, cz, 0.22, 0.34, 0.28, a);
    }
  }

  addCrenellations(
    x: number,
    baseY: number,
    z: number,
    length: number,
    count: number,
    ry = 0,
    depth = 0.28,
    merlonH = 0.42
  ): void {
    const cos = Math.cos(ry);
    const sin = Math.sin(ry);
    this.addBox('stoneTrim', x, baseY + 0.14, z, length, 0.28, depth, ry);
    const step = length / Math.max(1, count);
    const merlonW = step * 0.54;
    for (let i = 0; i < count; i++) {
      const lx = -length * 0.5 + step * (i + 0.5);
      this.addBox(
        'stoneTrim',
        x + lx * cos,
        baseY + 0.28 + merlonH * 0.5,
        z - lx * sin,
        merlonW,
        merlonH,
        depth * 0.94,
        ry
      );
    }
  }

  addPointedArch(
    x: number,
    baseY: number,
    z: number,
    span: number,
    height: number,
    thickness = 0.42,
    depth = 0.65,
    ry = 0
  ): void {
    const cos = Math.cos(ry);
    const sin = Math.sin(ry);
    const toW = (lx: number, ly: number, lz = 0): [number, number, number] => [
      x + lx * cos + lz * sin,
      baseY + ly,
      z - lx * sin + lz * cos,
    ];

    const segs = 5;
    const halfSpan = span * 0.5;
    const springY = height * 0.42;
    const archH = height - springY;

    for (const s of [-1, 1]) {
      const [px, py, pz] = toW(s * (halfSpan + thickness * 0.4), springY * 0.5);
      this.addBox('stoneTrim', px, py, pz, thickness, springY, depth, ry);
    }

    for (const s of [-1, 1]) {
      for (let i = 0; i < segs; i++) {
        const tm = (i + 0.5) / segs;
        const lx = s * halfSpan * Math.cos(tm * Math.PI * 0.5);
        const ly = springY + archH * Math.sin(tm * Math.PI * 0.5);
        const dx = -s * halfSpan * Math.sin(tm * Math.PI * 0.5);
        const dy = archH * Math.cos(tm * Math.PI * 0.5);
        const segLen = (Math.hypot(dx, dy) * (Math.PI * 0.5)) / segs + 0.14;
        const angle = Math.atan2(dy, dx);
        const [vx, vy, vz] = toW(lx, ly);
        this.addBox('stoneTrim', vx, vy, vz, segLen, thickness * 0.9, depth * 0.96, ry, 0, angle);
      }
    }
  }

  addRoundTurret(
    x: number,
    baseY: number,
    z: number,
    radius: number,
    shaftH: number,
    roofH: number,
    opts: RoundTurretOpts = {}
  ): void {
    const {
      segs = 18,
      dormerRings = 1,
      dormerCount = 6,
      windowRings = 2,
      finialH = 1.15,
      corbel = true,
      plinthH = 1.6,
    } = opts;

    const actualPlinth = Math.min(plinthH, shaftH * 0.28);
    this.addCylinder(
      'stoneDark',
      x,
      baseY + actualPlinth * 0.5,
      z,
      radius * 1.04,
      radius * 1.18,
      actualPlinth,
      segs
    );

    this.addCylinder(
      'stoneMain',
      x,
      baseY + actualPlinth + (shaftH - actualPlinth) * 0.5,
      z,
      radius,
      radius * 1.03,
      shaftH - actualPlinth,
      segs
    );

    for (let r = 0; r < windowRings; r++) {
      const wy =
        baseY + actualPlinth + ((r + 0.65) / (windowRings + 0.25)) * (shaftH - actualPlinth);
      this.addCylinder('stoneTrim', x, wy - 0.38, z, radius + 0.08, radius + 0.08, 0.14, segs);
      const winCount = Math.max(4, Math.round(radius * 3.8));
      for (let i = 0; i < winCount; i++) {
        const a = (i / winCount) * Math.PI * 2 + r * 0.35;
        this.addGothicWindow(
          x + Math.sin(a) * (radius + 0.02),
          wy,
          z + Math.cos(a) * (radius + 0.02),
          Math.min(0.42, radius * 0.38),
          Math.min(0.95, shaftH * 0.16),
          0.16,
          a
        );
      }
    }

    const roofBaseY = baseY + shaftH;
    if (corbel) {
      this.addCorbelRing(x, roofBaseY - 0.25, z, radius, Math.max(10, Math.round(radius * 7)));
    }

    const overhangR = radius + 0.28;
    this.addCone('slateRoof', x, roofBaseY + roofH * 0.5, z, overhangR, roofH, segs);

    for (let ring = 0; ring < dormerRings; ring++) {
      const frac = 0.22 + ring * 0.26;
      const dy = roofBaseY + roofH * frac;
      const dr = overhangR * (1 - frac) * 0.88;
      const dScale = Math.max(0.48, radius * 0.42 * (1 - ring * 0.22));
      for (let i = 0; i < dormerCount; i++) {
        const a = (i / dormerCount) * Math.PI * 2 + ring * (Math.PI / dormerCount);
        this.addDormer(x + Math.sin(a) * dr, dy, z + Math.cos(a) * dr, dScale, a);
      }
    }

    if (finialH > 0) {
      this.addCylinder('stoneTrim', x, roofBaseY + roofH + finialH * 0.28, z, 0.06, 0.14, finialH * 0.56, 8);
      this.addCylinder('clockMetal', x, roofBaseY + roofH + finialH * 0.72, z, 0.02, 0.06, finialH * 0.55, 8);
    }
  }

  addSquareGothicTower(
    x: number,
    baseY: number,
    z: number,
    size: number,
    shaftH: number,
    roofH: number,
    opts: SquareTowerOpts = {}
  ): void {
    const {
      windowTiers = 2,
      pinnacles = true,
      dormers = true,
      finialH = 1.4,
      ry = 0,
    } = opts;

    const cos = Math.cos(ry);
    const sin = Math.sin(ry);
    const toW = (lx: number, ly: number, lz: number): [number, number, number] => [
      x + lx * cos + lz * sin,
      ly,
      z - lx * sin + lz * cos,
    ];

    const plinthH = Math.min(2.0, shaftH * 0.22);
    this.addBox('stoneDark', x, baseY + plinthH * 0.5, z, size + 0.36, plinthH, size + 0.36, ry);
    this.addBox('stoneMain', x, baseY + plinthH + (shaftH - plinthH) * 0.5, z, size, shaftH - plinthH, size, ry);

    const hs = size * 0.5;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const [bx, by, bz] = toW(sx * hs, baseY + shaftH * 0.5, sz * hs);
        this.addBox('stoneTrim', bx, by, bz, size * 0.18, shaftH, size * 0.18, ry);
      }
    }

    for (let t = 0; t < windowTiers; t++) {
      const wy = baseY + plinthH + ((t + 0.58) / (windowTiers + 0.25)) * (shaftH - plinthH);
      this.addBox('stoneTrim', x, wy - 0.55, z, size + 0.2, 0.16, size + 0.2, ry);
      for (let f = 0; f < 4; f++) {
        const fRot = ry + f * Math.PI * 0.5;
        const fc = Math.cos(fRot);
        const fs = Math.sin(fRot);
        const wx = x + (hs + 0.02) * fs;
        const wz = z + (hs + 0.02) * fc;
        this.addWindowRow(wx, wy, wz, size * 0.42, 2, size * 0.18, Math.min(1.85, shaftH * 0.2), 0.18, fRot);
      }
    }

    const topY = baseY + shaftH;
    this.addBox('stoneTrim', x, topY + 0.15, z, size + 0.44, 0.34, size + 0.44, ry);

    if (pinnacles) {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const [px, py, pz] = toW(sx * (hs + 0.06), topY + 0.3, sz * (hs + 0.06));
          this.addBox('stoneTrim', px, py + 0.45, pz, size * 0.16, 0.9, size * 0.16, ry);
          this.addPyramid('stoneTrim', px, py + 0.9, pz, size * 0.18, size * 0.18, size * 0.58, ry);
        }
      }
    }

    this.addPyramid('slateRoof', x, topY + 0.26, z, size * 0.94, size * 0.94, roofH, ry, 0.12, 5);

    if (dormers) {
      for (let f = 0; f < 4; f++) {
        const fRot = ry + f * Math.PI * 0.5;
        const dOff = size * 0.34;
        this.addDormer(
          x + Math.sin(fRot) * dOff,
          topY + 0.26 + roofH * 0.25,
          z + Math.cos(fRot) * dOff,
          Math.max(0.65, size * 0.26),
          fRot
        );
      }
    }

    if (finialH > 0) {
      this.addCylinder('stoneTrim', x, topY + 0.26 + roofH + finialH * 0.28, z, 0.06, 0.14, finialH * 0.56, 8);
      this.addCylinder('clockMetal', x, topY + 0.26 + roofH + finialH * 0.72, z, 0.02, 0.06, finialH * 0.55, 8);
    }
  }

  buildMeshes(): { group: THREE.Group; totalTriangles: number; drawCalls: number } {
    const group = new THREE.Group();
    let totalTriangles = 0;
    let drawCalls = 0;

    for (const [matKey, list] of this.buckets.entries()) {
      if (!list.length) continue;
      const mat = this.materials[matKey];
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) continue;

      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = `castle-${matKey}`;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      group.add(mesh);

      const verts = merged.attributes.position.count;
      totalTriangles += Math.round(verts / 3);
      drawCalls += 1;
    }

    this.buckets.clear();
    return { group, totalTriangles, drawCalls };
  }
}
