import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const SEG = 9;

export interface TunnelThemeColors {
  panel: string;
  panel2: string;
  metal: string;
  lamp: string;
  barA: string;
  barB: string;
  core: string;
  reflA: string;
  reflB: string;
  washA: string;
  washB: string;
}

/** Endless mirrored neon corridor: a handful of draw calls, scrolled by one segment. */
export function createTunnel(segments = 16) {
  const mk = (hex: string, boost = 1, opacity = 1) => {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(boost) });
    if (opacity < 1) Object.assign(m, { transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending });
    m.userData.base = m.color.clone();
    m.userData.boost = boost;
    return m;
  };
  const mats = {
    panel: mk('#2a0812'), panel2: mk('#43101c'), metal: mk('#0a0309'),
    lamp: mk('#ffd29a', 2.6), amber: mk('#ff9a0a', 1.7), violet: mk('#8b12ff', 2.2), core: mk('#e9b8ff', 2.4),
    amberRefl: mk('#ff7a00', 1, 0.3), violetRefl: mk('#7a10ff', 1, 0.28),
    washV: mk('#8a14ff', 1, 0.55), washA: mk('#ff6a00', 1, 0.6),
  };
  // soft-edged reflection washes
  const N = 64, px = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const d = Math.hypot(x / (N - 1) - 0.5, y / (N - 1) - 0.5) * 2;
      const v = Math.round(255 * Math.max(0, 1 - d) ** 1.6);
      px.set([v, v, v, 255], (y * N + x) * 4);
    }
  const soft = new THREE.DataTexture(px, N, N);
  soft.needsUpdate = true;
  for (const w of [mats.washV, mats.washA]) Object.assign(w, { alphaMap: soft, side: THREE.DoubleSide });
  type Key = keyof typeof mats;
  const parts = Object.fromEntries(Object.keys(mats).map((k) => [k, [] as THREE.BufferGeometry[]])) as Record<Key, THREE.BufferGeometry[]>;

  for (let s = 0; s < segments; s++) {
    const z0 = -s * SEG;
    const box = (k: Key, x: number, y: number, z: number, w: number, h: number, d: number, rot = 0) => {
      const g = new THREE.BoxGeometry(w, h, d);
      g.rotateZ(rot);
      g.translate(x, y, z0 + z);
      parts[k].push(g);
    };
    const wash = (k: Key, x: number, y: number, z: number, w: number, h: number, rx: number, ry: number) => {
      const g = new THREE.PlaneGeometry(w, h);
      g.rotateX(rx);
      g.rotateY(ry);
      g.translate(x, y, z0 + z);
      parts[k].push(g);
    };
    let n = 7;
    const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647;
    // centre runway: four bright lamps on a black deck
    box('metal', 0, -3.15, 0, 4.6, 0.1, SEG);
    [-1.35, -0.48, 0.48, 1.35].forEach((x) => box('lamp', x, -3.06, 0, 0.52, 0.04, 5.6));
    // ceiling
    box('panel2', 0, 3.3, 0, 4.9, 0.1, SEG - 0.5);
    box('metal', 0, 3.22, 0, 0.08, 0.05, SEG);
    [-0.75, -0.25, 0.25, 0.75].forEach((x) => box('amber', x, 3.2, -4.2, 0.36, 0.05, 0.5));

    const ring = [[-2.45, -3.02], [2.45, -3.02], [4.55, -1.85], [4.55, 1.65], [2.55, 3.22], [-2.55, 3.22], [-4.55, 1.65], [-4.55, -1.85]];
    ring.forEach(([x, y], i) => {
      const [x2, y2] = ring[(i + 1) % ring.length];
      const len = Math.hypot(x2 - x, y2 - y), a = Math.atan2(y2 - y, x2 - x);
      box('metal', (x + x2) / 2, (y + y2) / 2, -4.5, len, 0.22, 0.3, a);
      if (i) box('violetRefl', (x + x2) * 0.493, (y + y2) * 0.493, -4.3, len * 0.8, 0.035, 0.04, a);
    });
    for (const m of [-1, 1]) {
      // chamfered floor and ceiling slabs
      box('metal', m * 3.6, -2.45, 0, 2.2, 0.1, SEG - 0.2, m * 0.57);
      box('panel', m * 3.55, 2.5, 0, 2.55, 0.1, SEG - 0.5, -m * 0.67);
      // side walls and pillars
      box('metal', m * 5.6, 0, 0, 0.1, 3.8, SEG);
      box('panel', m * 5.1, 0, -4.3, 0.9, 3.8, 0.35);
      box('metal', m * 4.6, 0, -4.1, 0.12, 3.8, 0.12);
      // twin violet light bars facing the camera
      [4.75, 5.3].forEach((x) => {
        box('violet', m * x, 0.15, -4.05, 0.24, 2.1, 0.08);
        box('core', m * x, 0.15, -4, 0.07, 1.9, 0.05);
        box('violetRefl', m * x, -2.1, -4, 0.3, 0.9, 0.05);
      });
      // glossy streaks on walls
      box('amber', m * 5.45, -1.25, 0.5, 0.05, 0.13, 5);
      box('amberRefl', m * 5.4, -1.55, 0.5, 0.05, 0.42, 6.5);
      box('amberRefl', m * 4.7, -1.85, 0.8, 1.3, 0.03, 3.5);
      box('violet', m * 5.45, 1.05, 1.5, 0.04, 0.05, 3.2);
      box('violetRefl', m * 5.42, -0.35, -0.5, 0.04, 0.09, 6);
      // mirror-gloss: washes plus hundreds of fine slivers of reflected light
      wash('washV', m * 5.3, 0.2, -4, 4.5, 4.5, 0, -m * Math.PI / 2);
      wash('washA', m * 5.3, -1.45, 0.5, 8, 1.3, 0, -m * Math.PI / 2);
      wash('washA', m * 3.9, -2.2, 0.5, 2.4, 8, -Math.PI / 2, 0);
      wash('washV', m * 2.55, -3.0, -2, 0.9, 7, -Math.PI / 2, 0);
      wash('washV', m * 3.2, 2.7, -3, 2.5, 6, -Math.PI / 2, 0);
      for (let i = 0; i < 16; i++) {
        const k: Key = i % 3 ? 'violetRefl' : 'amberRefl';
        box(k, m * 5.48, -1.8 + rnd() * 3.6, rnd() * 8 - 4, 0.03, 0.015 + rnd() * 0.04, 0.8 + rnd() * 3);
        const x = 2.4 + rnd() * 2;
        box(k, m * x, -3.08 + Math.max(0, x - 2.6) * 0.64, rnd() * 8 - 4, 0.035, 0.02, 0.4 + rnd() * 2, m * 0.57);
      }
      box('violetRefl', m * 1.95, -3.07, 0, 0.06, 0.02, SEG);
      box('amberRefl', m * 0.91, -3.07, 0, 0.04, 0.02, SEG);
      // edge dashes and corner lamps
      [[2.45, -3.02], [4.55, -1.85], [4.55, 1.65], [2.55, 3.22]].forEach(([x, y], i) => {
        box('metal', m * x, y, 0, 0.14, 0.14, SEG);
        box('violet', m * x * 0.985, y * 0.985, i % 2 ? 2 : -1.5, 0.07, 0.07, 1.1);
        box('violetRefl', m * x * 0.985, y * 0.985, i % 2 ? -2.5 : 3, 0.05, 0.05, 2.4);
      });
      [0, 0.42].forEach((o) => box('amber', m * (3.55 + o * 0.8), 2.42 - o * 0.65, -4.4, 0.3, 0.08, 0.7, -m * 0.67));
    }
  }

  const group = new THREE.Group();
  (Object.keys(mats) as Key[]).forEach((k) => {
    const mesh = new THREE.Mesh(mergeGeometries(parts[k]), mats[k]);
    mesh.frustumCulled = false;
    group.add(mesh);
    parts[k].forEach((g) => g.dispose());
  });

  // true mirror images: the lights repeated beyond each glossy surface
  const lights = ['lamp', 'amber', 'violet', 'core'] as const;
  const mirrors = [[1, -1, 0, -6.22, 0.2], [-1, 1, 11.2, 0, 0.24], [-1, 1, -11.2, 0, 0.24], [1, -1, 0, 6.5, 0.07]];
  const refl = lights.map((k) => {
    const m = mats[k].clone();
    Object.assign(m, { transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
    return m;
  });
  const geo = group.children.slice() as THREE.Mesh[];
  mirrors.forEach(([sx, sy, x, y, o]) =>
    lights.forEach((k, i) => {
      const src = geo[(Object.keys(mats) as Key[]).indexOf(k)];
      const m = refl[i].clone();
      m.opacity = o;
      m.userData.baseOpacity = o;
      m.userData.base = mats[k].userData.base;
      const mesh = new THREE.Mesh(src.geometry, m);
      mesh.scale.set(sx, sy, 1);
      mesh.position.set(x, y, 0);
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      group.add(mesh);
    }),
  );

  let travelled = 0;
  const applyColor = (mat: THREE.MeshBasicMaterial, hex: string) => {
    const boost = (mat.userData.boost as number) || 1;
    const c = new THREE.Color(hex).multiplyScalar(boost);
    (mat.userData.base as THREE.Color).copy(c);
    mat.color.copy(c);
  };

  return {
    group,
    setTheme(colors: TunnelThemeColors) {
      applyColor(mats.panel, colors.panel);
      applyColor(mats.panel2, colors.panel2);
      applyColor(mats.metal, colors.metal);
      applyColor(mats.lamp, colors.lamp);
      applyColor(mats.amber, colors.barA);
      applyColor(mats.violet, colors.barB);
      applyColor(mats.core, colors.core);
      applyColor(mats.amberRefl, colors.reflA);
      applyColor(mats.violetRefl, colors.reflB);
      applyColor(mats.washA, colors.washA);
      applyColor(mats.washV, colors.washB);
    },
    update(dt: number, speed: number, pulse: number, reflectionBoost = 0) {
      travelled = (travelled + dt * speed) % SEG;
      group.position.z = travelled + SEG;
      const glow = Math.max(0.14, 0.38 + pulse * 1.95);
      const washGlow = Math.max(0.18, 0.45 + pulse * 1.55) * (1 + reflectionBoost * 0.5);
      for (const k of ['lamp', 'amber', 'violet', 'core'] as const) {
        mats[k].color.copy(mats[k].userData.base as THREE.Color).multiplyScalar(glow);
      }
      for (const k of ['amberRefl', 'violetRefl', 'washA', 'washV'] as const) {
        mats[k].color.copy(mats[k].userData.base as THREE.Color).multiplyScalar(washGlow);
      }
      group.children.forEach((c) => {
        const m = (c as THREE.Mesh).material as THREE.MeshBasicMaterial;
        if (c.renderOrder === 2) {
          const baseOpacity = (m.userData.baseOpacity as number) ?? m.opacity;
          m.opacity = Math.min(0.68, baseOpacity * (1 + reflectionBoost * 0.95));
          m.color.copy(m.userData.base as THREE.Color).multiplyScalar(glow * (1 + reflectionBoost * 0.65));
        }
      });
    },
    dispose() {
      group.children.forEach((c) => (c as THREE.Mesh).geometry.dispose());
      Object.values(mats).forEach((m) => m.dispose());
      group.children.forEach((c) => ((c as THREE.Mesh).material as THREE.Material).dispose());
      soft.dispose();
    },
  };
}
