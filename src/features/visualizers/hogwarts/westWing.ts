import type { GeometryBucketBuilder } from './geometryKit';

export function buildWestWing(kit: GeometryBucketBuilder): void {
  const ghX = -20.4;
  const ghZ = 3.2;
  const ghRot = 0.84;
  const cosG = Math.cos(ghRot);
  const sinG = Math.sin(ghRot);
  const ghWorld = (lx: number, ly: number, lz: number): [number, number, number] => [
    ghX + lx * cosG + lz * sinG,
    ly,
    ghZ - lx * sinG + lz * cosG,
  ];

  const ghBaseY = -3.4;
  const ghPadY = 0.25;
  const ghWallH = 5.4;
  const ghTopY = ghPadY + ghWallH;
  const ghLen = 11.4;
  const ghWid = 4.5;
  const ghRoofH = 4.3;

  kit.addBox('stoneDark', ghX, (ghBaseY + ghPadY) * 0.5, ghZ, ghLen + 0.5, ghPadY - ghBaseY, ghWid + 0.5, ghRot);
  kit.addBox('stoneMain', ghX, ghPadY + ghWallH * 0.5, ghZ, ghLen, ghWallH, ghWid, ghRot);
  kit.addBox('stoneTrim', ghX, ghTopY - 0.14, ghZ, ghLen + 0.35, 0.28, ghWid + 0.35, ghRot);

  const bayCount = 6;
  const baySpan = 9.4;
  for (const side of [-1, 1]) {
    const faceRot = side === 1 ? ghRot : ghRot + Math.PI;
    for (let i = 0; i <= bayCount; i++) {
      const lx = -baySpan * 0.5 + (i / bayCount) * baySpan;
      const [bx, by, bz] = ghWorld(lx, ghBaseY, side * (ghWid * 0.5));
      kit.addButtress(bx, by, bz, ghTopY - ghBaseY + 0.35, 0.44, 0.66, faceRot, true);

      if (i < bayCount) {
        const wx = lx + baySpan / (bayCount * 2);
        const [winX, winY, winZ] = ghWorld(wx, ghPadY + ghWallH * 0.52, side * (ghWid * 0.5 + 0.03));
        kit.addGothicWindow(winX, winY, winZ, 0.86, 3.1, 0.24, faceRot);
      }
    }
  }

  const swGableRot = ghRot - Math.PI * 0.5;
  const [swX, , swZ] = ghWorld(-ghLen * 0.5 - 0.05, 0, 0);
  kit.addGothicWindow(swX, ghPadY + 3.2, swZ, 2.2, 4.2, 0.32, swGableRot);
  for (const sz of [-1, 1]) {
    const [px, , pz] = ghWorld(-ghLen * 0.5 - 0.05, 0, sz * (ghWid * 0.5 + 0.15));
    kit.addSquareGothicTower(px, ghBaseY, pz, 0.88, ghTopY - ghBaseY + 1.2, 2.2, {
      windowTiers: 0,
      pinnacles: false,
      dormers: false,
      finialH: 0.75,
      ry: ghRot,
    });
  }

  kit.addGableRoof(ghX, ghTopY, ghZ, ghLen, ghWid, ghRoofH, ghRot, true);

  for (const side of [-1, 1]) {
    const slopeRot = side === 1 ? ghRot : ghRot + Math.PI;
    for (let i = 0; i < 5; i++) {
      const lx = -4.2 + i * 2.1;
      const [dx, dy, dz] = ghWorld(lx, ghTopY + ghRoofH * 0.22, side * (ghWid * 0.36));
      kit.addDormer(dx, dy, dz, 0.72, slopeRot);
    }
    for (let i = 0; i < 4; i++) {
      const lx = -3.15 + i * 2.1;
      const [dx, dy, dz] = ghWorld(lx, ghTopY + ghRoofH * 0.55, side * (ghWid * 0.2));
      kit.addDormer(dx, dy, dz, 0.52, slopeRot);
    }
  }

  const [fx, , fz] = ghWorld(-0.6, 0, 0);
  kit.addRoundTurret(fx, ghTopY + ghRoofH - 0.8, fz, 0.44, 1.9, 3.6, {
    segs: 12,
    dormerRings: 0,
    windowRings: 1,
    finialH: 1.0,
    corbel: true,
    plinthH: 0.3,
  });

  const [ctX, , ctZ] = ghWorld(0.6, 0, 4.9);
  const ctBaseY = -3.8;
  const ctTopY = 0.35;
  const ctLen = 9.2;
  const ctWid = 5.2;

  kit.addBox('stoneDark', ctX, (ctBaseY + ctTopY) * 0.5, ctZ, ctLen, ctTopY - ctBaseY, ctWid, ghRot);
  kit.addBox('courtyardStone', ctX, ctTopY + 0.06, ctZ, ctLen - 0.3, 0.14, ctWid - 0.3, ghRot);

  const [seWallX, , seWallZ] = ghWorld(0.6, 0, 7.35);
  kit.addBox('stoneMain', seWallX, ctTopY + 0.9, seWallZ, ctLen, 1.8, 0.45, ghRot);
  kit.addCrenellations(seWallX, ctTopY + 1.8, seWallZ, ctLen, 11, ghRot, 0.46, 0.36);
  const [seWinX, , seWinZ] = ghWorld(0.6, 0, 7.58);
  kit.addWindowRow(seWinX, ctTopY + 0.88, seWinZ, ctLen - 1.6, 7, 0.62, 1.15, 0.18, ghRot);

  const [swWallX, , swWallZ] = ghWorld(-3.85, 0, 4.9);
  kit.addBox('stoneMain', swWallX, ctTopY + 0.85, swWallZ, 0.45, 1.7, ctWid, ghRot);
  kit.addCrenellations(swWallX, ctTopY + 1.7, swWallZ, ctWid, 6, ghRot + Math.PI * 0.5, 0.46, 0.36);

  const [lookX, , lookZ] = ghWorld(-3.9, 0, 7.35);
  kit.addRoundTurret(lookX, -4.4, lookZ, 1.05, 6.2, 2.35, {
    segs: 14,
    dormerRings: 0,
    windowRings: 1,
    finialH: 0.65,
    corbel: true,
    plinthH: 2.4,
  });

  const stairRuns = [
    { x: -17.8, y: 0.1, z: 11.2, len: 5.4, ry: 0.62, steps: 9 },
    { x: -19.2, y: -2.1, z: 13.8, len: 5.0, ry: -0.58, steps: 8 },
    { x: -16.6, y: -4.3, z: 15.6, len: 5.2, ry: 0.32, steps: 8 },
  ];
  for (const run of stairRuns) {
    const c = Math.cos(run.ry);
    const s = Math.sin(run.ry);
    kit.addBox('stoneDark', run.x, run.y - 1.8, run.z, run.len, 3.6, 1.45, run.ry, 0, -0.34);
    for (let i = 0; i < run.steps; i++) {
      const t = i / (run.steps - 1) - 0.5;
      const sx = run.x + t * run.len * c;
      const sz = run.z - t * run.len * s;
      const sy = run.y + 0.9 - i * 0.23;
      kit.addBox('stoneTrim', sx, sy, sz, run.len / run.steps + 0.12, 0.32, 1.38, run.ry);
      kit.addBox(
        'stoneMain',
        sx + 0.66 * s,
        sy + 0.45,
        sz + 0.66 * c,
        run.len / run.steps + 0.08,
        0.72,
        0.22,
        run.ry
      );
    }
  }
  kit.addRoundTurret(-13.8, -8.5, 15.2, 0.85, 3.8, 1.8, {
    segs: 12,
    dormerRings: 0,
    windowRings: 1,
    finialH: 0.55,
    corbel: true,
    plinthH: 1.5,
  });

  const gstX = -13.2;
  const gstZ = 2.0;
  const gstBaseY = -3.2;
  const gstR = 3.45;
  const gstShaftH = 15.4;
  const gstRoofH = 12.2;

  kit.addCylinder('stoneDark', gstX, gstBaseY + 2.4, gstZ, gstR * 1.06, gstR * 1.24, 4.8, 22);
  kit.addCylinder('stoneMain', gstX, gstBaseY + 4.8 + (gstShaftH - 4.8) * 0.5, gstZ, gstR, gstR * 1.04, gstShaftH - 4.8, 22);

  for (let band = 0; band < 5; band++) {
    const wy = 1.8 + band * 2.05;
    kit.addCylinder('stoneTrim', gstX, wy - 0.52, gstZ, gstR + 0.1, gstR + 0.1, 0.16, 22);
    const wCount = 14;
    for (let i = 0; i < wCount; i++) {
      const a = (i / wCount) * Math.PI * 2 + band * 0.18;
      kit.addGothicWindow(
        gstX + Math.sin(a) * (gstR + 0.03),
        wy,
        gstZ + Math.cos(a) * (gstR + 0.03),
        0.42,
        0.92,
        0.18,
        a
      );
    }
  }

  const gstRoofBaseY = gstBaseY + gstShaftH;
  kit.addCorbelRing(gstX, gstRoofBaseY - 0.35, gstZ, gstR, 20);

  const gstRoofR = gstR + 0.38;
  kit.addCone('slateRoof', gstX, gstRoofBaseY + gstRoofH * 0.5, gstZ, gstRoofR, gstRoofH, 24);

  const colAngles = [0.22, 1.26, 2.3, 3.35, 4.4, 5.42];
  for (const ang of colAngles) {
    for (let tier = 0; tier < 5; tier++) {
      const frac = 0.14 + tier * 0.155;
      const dy = gstRoofBaseY + gstRoofH * frac;
      const dr = gstRoofR * (1 - frac) * 0.92;
      const sc = 0.72 * (1 - tier * 0.12);
      kit.addDormer(gstX + Math.sin(ang) * dr, dy, gstZ + Math.cos(ang) * dr, sc, ang);
    }
  }

  kit.addCylinder('stoneTrim', gstX, gstRoofBaseY + gstRoofH + 0.65, gstZ, 0.08, 0.2, 1.3, 8);
  kit.addCylinder('clockMetal', gstX, gstRoofBaseY + gstRoofH + 1.55, gstZ, 0.02, 0.07, 0.85, 8);

  const bartAngle = -2.45;
  const bartR = 2.35;
  const bartX = gstX + Math.sin(bartAngle) * bartR;
  const bartZ = gstZ + Math.cos(bartAngle) * bartR;
  const bartBaseY = gstRoofBaseY + 3.2;

  kit.addBox('stoneTrim', bartX, bartBaseY - 0.5, bartZ, 1.3, 1.4, 1.3, bartAngle);
  kit.addRoundTurret(bartX, bartBaseY, bartZ, 0.54, 2.8, 2.6, {
    segs: 12,
    dormerRings: 0,
    windowRings: 1,
    finialH: 0.65,
    corbel: true,
    plinthH: 0.4,
  });
  for (const side of [-1, 1]) {
    const subA = bartAngle + side * 0.42;
    const sx = gstX + Math.sin(subA) * (bartR + 0.28);
    const sz = gstZ + Math.cos(subA) * (bartR + 0.28);
    kit.addRoundTurret(sx, bartBaseY - 0.35, sz, 0.36, 2.1, 1.9, {
      segs: 10,
      dormerRings: 0,
      windowRings: 1,
      finialH: 0.45,
      corbel: false,
      plinthH: 0.3,
    });
  }

  const [ehX, , ehZ] = ghWorld(5.8, 0, 2.2);
  kit.addBox('stoneMain', ehX, 2.2, ehZ, 4.4, 4.8, 3.6, ghRot - 0.3);
  kit.addGableRoof(ehX, 4.6, ehZ, 4.4, 3.6, 2.6, ghRot - 0.3, true);
  kit.addGothicWindow(ehX + 0.4, 2.5, ehZ + 1.82, 1.35, 2.5, 0.22, ghRot - 0.3);

  kit.addBox('stoneDark', -13.6, -1.5, -5.6, 7.6, 4.2, 4.2, -0.35);
  kit.addBox('stoneMain', -13.6, 3.2, -5.6, 7.4, 5.2, 4.0, -0.35);
  kit.addGableRoof(-13.6, 5.8, -5.6, 7.4, 4.0, 3.4, -0.35, true);
  kit.addWindowRow(-13.6, 3.2, -7.62, 5.2, 4, 0.65, 2.2, 0.2, Math.PI - 0.35);

  for (let i = 0; i < 4; i++) {
    const bx = -16.8 + i * 1.9;
    const bz = -7.6 - i * 0.45;
    kit.addButtress(bx, -4.6, bz, 10.6, 0.48, 0.78, Math.PI - 0.35, true);
  }

  const nwTurrets: Array<[number, number, number, number, number, number]> = [
    [-17.4, -2.5, -2.6, 0.92, 8.8, 4.8],
    [-16.4, -3.2, -5.8, 0.85, 9.8, 5.2],
    [-14.2, -2.8, -8.4, 1.02, 10.4, 5.8],
    [-11.4, -2.6, -7.8, 1.15, 11.2, 6.2],
    [-9.4, -2.2, -5.6, 0.88, 10.2, 5.4],
    [-11.2, -2.2, -2.4, 0.95, 10.6, 5.4],
  ];
  for (const [tx, tby, tz, tr, tsh, trh] of nwTurrets) {
    kit.addRoundTurret(tx, tby, tz, tr, tsh, trh, {
      segs: 14,
      dormerRings: 1,
      dormerCount: 4,
      windowRings: 2,
      finialH: 1.0,
      corbel: true,
      plinthH: 2.0,
    });
  }
}
