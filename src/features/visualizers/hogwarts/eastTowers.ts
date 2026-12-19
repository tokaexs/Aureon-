import * as THREE from 'three';
import type { CastleMaterials } from './castleTextures';
import type { GeometryBucketBuilder } from './geometryKit';

export interface ClockHandPair {
  hourPivot: THREE.Group;
  minPivot: THREE.Group;
}

export function buildEastTowers(
  kit: GeometryBucketBuilder,
  materials: CastleMaterials
): { clockGroup: THREE.Group; clockHands: ClockHandPair[] } {
  const ctX = 4.6;
  const ctZ = -5.6;
  const ctBaseY = -3.8;
  const ctPadY = 0.8;
  const shaftW = 4.6;
  const shaftTopY = 19.6;

  kit.addBox('stoneDark', ctX, (ctBaseY + ctPadY) * 0.5, ctZ, shaftW + 0.7, ctPadY - ctBaseY, shaftW + 0.7);
  kit.addBox('stoneMain', ctX, ctPadY + (shaftTopY - ctPadY) * 0.5, ctZ, shaftW, shaftTopY - ctPadY, shaftW);

  const hs = shaftW * 0.5;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      kit.addBox('stoneDark', ctX + sx * hs, ctPadY + 4.5, ctZ + sz * hs, 0.88, 9.0, 0.88);
      kit.addBox('stoneTrim', ctX + sx * hs, ctPadY + 9.0 + (shaftTopY - ctPadY - 9.0) * 0.5, ctZ + sz * hs, 0.72, shaftTopY - ctPadY - 9.0, 0.72);
    }
  }

  const bandBottoms = [1.8, 6.2, 10.6, 15.0];
  const bandH = 3.8;
  for (let b = 0; b < bandBottoms.length; b++) {
    const by = bandBottoms[b];
    kit.addBox('stoneTrim', ctX, by - 0.14, ctZ, shaftW + 0.34, 0.24, shaftW + 0.34);

    for (let f = 0; f < 4; f++) {
      const fRot = f * Math.PI * 0.5;
      const fc = Math.cos(fRot);
      const fs = Math.sin(fRot);
      const faceX = ctX + (hs + 0.04) * fs;
      const faceZ = ctZ + (hs + 0.04) * fc;

      for (let m = 0; m < 5; m++) {
        const off = (m - 2) * 0.76;
        kit.addBox('stoneTrim', faceX + off * fc, by + bandH * 0.5, faceZ - off * fs, 0.16, bandH, 0.2, fRot);
      }

      if (b === 0 && (f === 0 || f === 2)) {
        kit.addPointedArch(faceX, by, faceZ + (f === 0 ? 0.1 : -0.1), 1.6, 3.3, 0.28, 0.36, fRot);
        kit.addBox('stoneDark', faceX, by + 1.4, faceZ, 1.35, 2.8, 0.22, fRot);
      } else {
        kit.addWindowRow(faceX, by + bandH * 0.52, faceZ, 2.4, 4, 0.38, 2.55, 0.16, fRot);
      }
    }
  }

  const clockStageBase = 19.6;
  const clockStageH = 4.8;
  const clockCenterY = clockStageBase + clockStageH * 0.5;
  const clockStageW = 4.85;

  kit.addBox('stoneTrim', ctX, clockStageBase + 0.18, ctZ, clockStageW + 0.42, 0.36, clockStageW + 0.42);
  kit.addBox('stoneMain', ctX, clockCenterY, ctZ, clockStageW, clockStageH, clockStageW);
  const parapetY = clockStageBase + clockStageH;
  kit.addBox('stoneTrim', ctX, parapetY + 0.18, ctZ, clockStageW + 0.48, 0.38, clockStageW + 0.48);

  const chs = clockStageW * 0.5 + 0.04;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = ctX + sx * chs;
      const pz = ctZ + sz * chs;
      kit.addBox('stoneTrim', px, clockCenterY, pz, 0.62, clockStageH + 0.4, 0.62);
      kit.addBox('stoneTrim', px, parapetY + 0.75, pz, 0.54, 1.5, 0.54);
      kit.addPyramid('stoneTrim', px, parapetY + 1.5, pz, 0.58, 0.58, 1.55, 0);
    }
  }

  for (let f = 0; f < 4; f++) {
    const fRot = f * Math.PI * 0.5;
    kit.addCrenellations(
      ctX + Math.sin(fRot) * (clockStageW * 0.5 + 0.08),
      parapetY + 0.34,
      ctZ + Math.cos(fRot) * (clockStageW * 0.5 + 0.08),
      clockStageW - 0.8,
      7,
      fRot,
      0.22,
      0.42
    );
  }

  kit.addBox('slateRoof', ctX, parapetY + 1.15, ctZ, 4.15, 2.3, 4.15);
  kit.addPyramid('slateRoof', ctX, parapetY + 0.3, ctZ, 4.45, 4.45, 4.2, 0, 0, 1);

  for (let f = 0; f < 4; f++) {
    const fRot = f * Math.PI * 0.5;
    kit.addDormer(ctX + Math.sin(fRot) * 1.65, parapetY + 0.9, ctZ + Math.cos(fRot) * 1.65, 0.66, fRot);
  }

  const belfryBase = 27.0;
  const belfryH = 2.2;
  const belfryW = 2.55;
  kit.addBox('stoneTrim', ctX, belfryBase + 0.14, ctZ, belfryW + 0.32, 0.28, belfryW + 0.32);
  kit.addBox('stoneMain', ctX, belfryBase + belfryH * 0.5, ctZ, belfryW, belfryH, belfryW);
  kit.addBox('stoneTrim', ctX, belfryBase + belfryH + 0.1, ctZ, belfryW + 0.34, 0.24, belfryW + 0.34);

  for (let f = 0; f < 4; f++) {
    const fRot = f * Math.PI * 0.5;
    kit.addWindowRow(
      ctX + Math.sin(fRot) * (belfryW * 0.5 + 0.02),
      belfryBase + belfryH * 0.5,
      ctZ + Math.cos(fRot) * (belfryW * 0.5 + 0.02),
      1.05,
      2,
      0.42,
      1.25,
      0.16,
      fRot
    );
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const bx = ctX + sx * (belfryW * 0.5 + 0.05);
      const bz = ctZ + sz * (belfryW * 0.5 + 0.05);
      kit.addBox('stoneTrim', bx, belfryBase + belfryH + 0.45, bz, 0.34, 0.9, 0.34);
      kit.addPyramid('stoneTrim', bx, belfryBase + belfryH + 0.9, bz, 0.36, 0.36, 0.85, 0);
    }
  }

  const spireBase = belfryBase + belfryH + 0.15;
  kit.addPyramid('slateRoof', ctX, spireBase, ctZ, belfryW * 0.98, belfryW * 0.98, 4.6, 0, 0.18, 5);
  kit.addCylinder('stoneTrim', ctX, spireBase + 4.95, ctZ, 0.06, 0.16, 0.8, 8);
  kit.addCylinder('clockMetal', ctX, spireBase + 5.75, ctZ, 0.02, 0.06, 0.95, 8);

  const clockGroup = new THREE.Group();
  clockGroup.name = 'clock-dials';
  const clockHands: ClockHandPair[] = [];

  const dialRadius = 1.62;
  const dialGeo = new THREE.CircleGeometry(dialRadius, 28);
  const bezelGeo = new THREE.TorusGeometry(dialRadius + 0.08, 0.14, 8, 28);
  const outerSqFrameGeo = new THREE.BoxGeometry(3.65, 3.65, 0.16);
  const hourHandGeo = new THREE.BoxGeometry(0.11, 0.88, 0.05);
  hourHandGeo.translate(0, 0.34, 0);
  const minHandGeo = new THREE.BoxGeometry(0.07, 1.24, 0.05);
  minHandGeo.translate(0, 0.5, 0);
  const centerBossGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.1, 10);
  centerBossGeo.rotateX(Math.PI * 0.5);

  for (let f = 0; f < 4; f++) {
    const fRot = f * Math.PI * 0.5;
    const facePivot = new THREE.Group();
    facePivot.position.set(
      ctX + Math.sin(fRot) * (clockStageW * 0.5 + 0.06),
      clockCenterY,
      ctZ + Math.cos(fRot) * (clockStageW * 0.5 + 0.06)
    );
    facePivot.rotation.y = fRot;

    const frameMesh = new THREE.Mesh(outerSqFrameGeo, materials.stoneTrim);
    frameMesh.position.z = -0.05;
    frameMesh.castShadow = false;
    frameMesh.receiveShadow = false;
    facePivot.add(frameMesh);

    const bezelMesh = new THREE.Mesh(bezelGeo, materials.stoneTrim);
    bezelMesh.position.z = 0.04;
    bezelMesh.castShadow = false;
    facePivot.add(bezelMesh);

    const dialMesh = new THREE.Mesh(dialGeo, materials.clockFace);
    dialMesh.position.z = 0.06;
    facePivot.add(dialMesh);

    const hourPivot = new THREE.Group();
    hourPivot.position.z = 0.1;
    hourPivot.add(new THREE.Mesh(hourHandGeo, materials.clockMetal));
    facePivot.add(hourPivot);

    const minPivot = new THREE.Group();
    minPivot.position.z = 0.13;
    minPivot.add(new THREE.Mesh(minHandGeo, materials.clockMetal));
    facePivot.add(minPivot);

    const bossMesh = new THREE.Mesh(centerBossGeo, materials.clockMetal);
    bossMesh.position.z = 0.13;
    facePivot.add(bossMesh);

    clockHands.push({ hourPivot, minPivot });
    clockGroup.add(facePivot);
  }

  kit.addRoundTurret(9.4, -2.8, -3.4, 1.72, 20.6, 8.2, {
    segs: 18,
    dormerRings: 2,
    dormerCount: 6,
    windowRings: 4,
    finialH: 1.35,
    corbel: true,
    plinthH: 3.4,
  });

  kit.addBox('stoneTrim', 10.6, 10.2, -2.8, 1.6, 1.8, 1.2, 0.35);
  kit.addRoundTurret(11.15, 10.2, -2.6, 0.68, 8.6, 4.4, {
    segs: 12,
    dormerRings: 0,
    windowRings: 2,
    finialH: 0.9,
    corbel: true,
    plinthH: 0.8,
  });

  kit.addSquareGothicTower(5.8, -2.5, 1.6, 3.1, 14.5, 8.6, {
    windowTiers: 3,
    pinnacles: true,
    dormers: true,
    finialH: 1.35,
    ry: 0.15,
  });

  const archMidX = 7.6;
  const archMidZ = -0.9;
  const archRot = Math.atan2(5.0, 3.6);
  kit.addBox('stoneMain', archMidX, 11.4, archMidZ, 6.2, 1.35, 1.45, archRot);
  kit.addGableRoof(archMidX, 12.08, archMidZ, 6.2, 1.45, 1.25, archRot, true);
  kit.addPointedArch(archMidX, 6.2, archMidZ, 3.8, 4.6, 0.48, 1.42, archRot);

  kit.addRoundTurret(8.2, -3.0, -7.2, 1.08, 14.8, 6.6, {
    segs: 14,
    dormerRings: 1,
    dormerCount: 4,
    windowRings: 3,
    finialH: 1.05,
    corbel: true,
    plinthH: 2.6,
  });

  const chX = 4.6;
  const chZ = 6.2;
  const chRot = Math.PI * 0.5;
  kit.addBox('stoneDark', chX, -1.6, chZ, 5.2, 4.0, 4.2, chRot);
  kit.addBox('stoneMain', chX, 2.8, chZ, 5.0, 4.8, 4.0, chRot);
  kit.addGableRoof(chX, 5.2, chZ, 5.0, 4.0, 3.1, chRot, true);

  kit.addGothicWindow(chX, 3.1, chZ + 2.52, 1.65, 3.3, 0.28, 0);
  for (const sx of [-1, 1]) {
    kit.addButtress(chX + sx * 1.98, -2.8, chZ + 2.48, 8.2, 0.42, 0.62, 0, true);
  }
  kit.addRoundTurret(2.8, -2.6, 4.2, 0.94, 9.8, 5.2, {
    segs: 14,
    dormerRings: 1,
    dormerCount: 4,
    windowRings: 2,
    finialH: 0.95,
    corbel: true,
    plinthH: 2.4,
  });

  return { clockGroup, clockHands };
}
