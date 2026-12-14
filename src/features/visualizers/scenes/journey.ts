import * as THREE from 'three';

const glow = () =>
  new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });

/** Set pieces: a twisting hexagon portal every few seconds, plus warp streaks at speed. */
export function createJourney() {
  const group = new THREE.Group();
  const hex = new THREE.TorusGeometry(2.7, 0.035, 4, 6);
  const portal = new THREE.Group();
  const gates = Array.from({ length: 9 }, (_, i) => {
    const gate = new THREE.Mesh(hex, glow());
    gate.position.z = -i * 2.2;
    portal.add(gate);
    return gate;
  });
  const bit = new THREE.BoxGeometry(0.012, 0.012, 1);
  const streakMat = glow();
  streakMat.color.set('#cdb8ff');
  const streaks = new THREE.InstancedMesh(bit, streakMat, 140);
  streaks.frustumCulled = false;
  const seeds = Array.from({ length: 140 }, (_, i) => ({
    a: i * 2.4,
    r: 1.9 + ((i * 37) % 100) / 45,
    z: (i * 53) % 90,
  }));
  const dummy = new THREE.Object3D();
  group.add(portal, streaks);
  let time = 0;
  let travel = 0;
  portal.position.z = -200;

  return {
    group,
    update(dt: number, speed: number, color: THREE.Color, streakColor?: THREE.Color) {
      const before = Math.floor((time + 11) / 12);
      time += dt;
      travel += dt * speed * 1.6;
      if (Math.floor((time + 11) / 12) !== before) portal.position.z = -90;
      portal.position.z += dt * speed * 1.2;
      portal.visible = portal.position.z < 22 && portal.position.z > -150;
      gates.forEach((g, i) => {
        g.rotation.z = time * 0.6 + i * 0.17;
        g.material.color.copy(color).multiplyScalar(1.4);
      });
      if (streakColor) {
        streakMat.color.copy(streakColor);
      }
      streakMat.opacity = THREE.MathUtils.clamp((speed - 9) / 25, 0, 0.8);
      seeds.forEach((s, i) => {
        dummy.position.set(Math.cos(s.a) * s.r * 1.4, Math.sin(s.a) * s.r, ((s.z + travel) % 90) - 88);
        dummy.scale.z = 0.3 + speed * 0.09;
        dummy.updateMatrix();
        streaks.setMatrixAt(i, dummy.matrix);
      });
      streaks.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      hex.dispose();
      bit.dispose();
      streakMat.dispose();
      gates.forEach((g) => g.material.dispose());
    },
  };
}

/** Crossfades the tunnel's violet and amber families toward two album colours. */
export function tintTunnel(tunnel: THREE.Group, primary: THREE.Color, secondary: THREE.Color, dt: number) {
  const k = 1 - Math.exp(-dt * 1.5);
  const want = new THREE.Color();
  const hsl = { h: 0, s: 0, l: 0 };
  const to = { h: 0, s: 0, l: 0 };
  tunnel.children.forEach((child) => {
    const m = (child as THREE.Mesh).material as THREE.MeshBasicMaterial;
    const orig: THREE.Color = (m.userData.orig ??= (m.userData.base as THREE.Color).clone());
    const max = Math.max(orig.r, orig.g, orig.b);
    if (max <= 0) return;
    want.copy(orig).multiplyScalar(1 / max).getHSL(hsl);
    const violet = hsl.h > 0.6 && hsl.h < 0.88;
    if (!violet && !(hsl.h < 0.16)) return; // leave the dark panels alone
    (violet ? primary : secondary).getHSL(to);
    if (to.s < 0.2) want.copy(orig); // greyscale cover: keep the original
    else want.setHSL(to.h, hsl.s, hsl.l).multiplyScalar(max);
    (m.userData.base as THREE.Color).lerp(want, k);
    if (child.renderOrder !== 2) m.color.lerp(want, k);
  });
}
