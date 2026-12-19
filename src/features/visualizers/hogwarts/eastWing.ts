import type { GeometryBucketBuilder } from './geometryKit';

function addGreenhouse(
  kit: GeometryBucketBuilder,
  x: number,
  baseY: number,
  z: number,
  length: number,
  width: number,
  wallH: number,
  roofH: number,
  ry: number
): void {
  const cos = Math.cos(ry);
  const sin = Math.sin(ry);
  const toW = (lx: number, ly: number, lz: number): [number, number, number] => [
    x + lx * cos + lz * sin,
    baseY + ly,
    z - lx * sin + lz * cos,
  ];

  kit.addBox('stoneMain', x, baseY + wallH * 0.35, z, length, wallH * 0.7, width, ry);
  kit.addBox('greenhouseGlass', x, baseY + wallH * 0.85, z, length - 0.16, wallH * 0.55, width - 0.16, ry);

  const hw = width * 0.5;
  const slopeAngle = Math.atan2(roofH, hw);
  const slopeLen = Math.hypot(hw, roofH) + 0.08;
  for (const side of [-1, 1]) {
    const [rx, ryPos, rz] = toW(0, wallH + roofH * 0.5, side * hw * 0.5);
    kit.addBox('greenhouseGlass', rx, ryPos, rz, length + 0.08, 0.08, slopeLen, ry, side * slopeAngle, 0);
  }
  kit.addBox('clockMetal', x, baseY + wallH + roofH + 0.04, z, length + 0.16, 0.12, 0.12, ry);
  for (const endS of [-1, 1]) {
    const [ex, ey, ez] = toW(endS * (length * 0.5), wallH * 0.65, 0);
    kit.addBox('stoneTrim', ex, ey, ez, 0.14, wallH * 1.25, width + 0.04, ry);
  }

  const ribCount = Math.max(3, Math.round(length / 0.85));
  for (let i = 0; i <= ribCount; i++) {
    const lx = -length * 0.5 + (i / ribCount) * length;
    for (const side of [-1, 1]) {
      const [px, py, pz] = toW(lx, wallH * 0.6, side * (hw + 0.01));
      kit.addBox('clockMetal', px, py, pz, 0.07, wallH * 1.15, 0.07, ry);
    }
  }
}

export function buildEastWing(kit: GeometryBucketBuilder): void {
  const lgX = 12.8;
  const lgZ = 2.8;
  const lgLen = 11.4;
  const lgWid = 3.9;
  const lgBaseY = -3.4;
  const lgPadY = 0.45;
  const lgWallH = 5.4;
  const lgTopY = lgPadY + lgWallH;

  kit.addBox('stoneDark', lgX, (lgBaseY + lgPadY) * 0.5, lgZ, lgLen + 0.4, lgPadY - lgBaseY, lgWid + 0.4);
  kit.addBox('stoneMain', lgX, lgPadY + lgWallH * 0.5, lgZ, lgLen, lgWallH, lgWid);
  kit.addBox('stoneTrim', lgX, lgTopY - 0.14, lgZ, lgLen + 0.3, 0.28, lgWid + 0.3);

  const midY = lgPadY + 2.65;
  kit.addBox('stoneTrim', lgX, midY, lgZ, lgLen + 0.2, 0.18, lgWid + 0.2);

  const bays = 8;
  const span = 9.8;
  for (const side of [-1, 1]) {
    const faceRot = side === 1 ? 0 : Math.PI;
    const faceZ = lgZ + side * (lgWid * 0.5 + 0.03);
    for (let i = 0; i <= bays; i++) {
      const bx = lgX - span * 0.5 + (i / bays) * span;
      kit.addButtress(bx, lgBaseY, lgZ + side * (lgWid * 0.5), lgTopY - lgBaseY + 0.25, 0.36, 0.48, faceRot, true);

      if (i < bays) {
        const wx = bx + span / (bays * 2);
        kit.addGothicWindow(wx, lgPadY + 1.35, faceZ, 0.72, 1.8, 0.2, faceRot);
        kit.addGothicWindow(wx, midY + 1.4, faceZ, 0.68, 1.9, 0.2, faceRot);
      }
    }
  }

  kit.addGableRoof(lgX, lgTopY, lgZ, lgLen, lgWid, 3.0, 0, true);
  for (const side of [-1, 1]) {
    const fRot = side === 1 ? 0 : Math.PI;
    for (let i = 0; i < 4; i++) {
      kit.addDormer(lgX - 3.6 + i * 2.4, lgTopY + 0.72, lgZ + side * 1.28, 0.56, fRot);
    }
  }
  kit.addRoundTurret(lgX - 4.2, lgTopY + 2.5, lgZ, 0.38, 1.6, 3.0, {
    segs: 12,
    dormerRings: 0,
    windowRings: 1,
    finialH: 0.9,
    corbel: false,
    plinthH: 0.3,
  });

  const btX = 19.8;
  const btSize = 3.15;
  const btBaseY = -3.2;
  const btShaftH = 17.0;
  const btRoofH = 8.4;

  for (const btZ of [0.9, 4.9]) {
    kit.addSquareGothicTower(btX, btBaseY, btZ, btSize, btShaftH, btRoofH, {
      windowTiers: 3,
      pinnacles: true,
      dormers: true,
      finialH: 1.35,
      ry: 0,
    });
  }

  kit.addBox('stoneDark', btX, -1.2, 2.9, 3.2, 4.4, 2.6);
  kit.addBox('stoneMain', btX, 6.2, 2.9, 3.0, 10.6, 2.4);
  kit.addGableRoof(btX, 11.5, 2.9, 3.0, 2.4, 2.6, Math.PI * 0.5, true);
  kit.addGothicWindow(btX + 1.54, 7.6, 2.9, 1.15, 3.2, 0.24, Math.PI * 0.5);

  kit.addRoundTurret(19.6, -3.4, -1.4, 0.92, 10.4, 4.4, {
    segs: 14,
    dormerRings: 0,
    windowRings: 2,
    finialH: 0.9,
    corbel: true,
    plinthH: 2.6,
  });

  const terX = 13.8;
  const terZ = 8.0;
  const terLen = 14.6;
  const terWid = 5.8;
  const terBaseY = -4.2;
  const terTopY = 0.2;

  kit.addBox('stoneDark', terX, (terBaseY + terTopY) * 0.5, terZ, terLen, terTopY - terBaseY, terWid);
  kit.addBox('courtyardStone', terX, terTopY + 0.06, terZ, terLen - 0.35, 0.14, terWid - 0.35);

  kit.addBox('stoneMain', terX, terTopY + 0.55, terZ + terWid * 0.5 - 0.18, terLen, 1.1, 0.38);
  kit.addCrenellations(terX, terTopY + 1.1, terZ + terWid * 0.5 - 0.18, terLen, 18, 0, 0.36, 0.32);

  kit.addBox('stoneMain', terX + terLen * 0.5 - 0.18, terTopY + 0.55, terZ, 0.38, 1.1, terWid);
  kit.addCrenellations(
    terX + terLen * 0.5 - 0.18,
    terTopY + 1.1,
    terZ,
    terWid,
    8,
    Math.PI * 0.5,
    0.36,
    0.32
  );

  kit.addBox('stoneMain', terX - terLen * 0.5 + 0.18, terTopY + 0.55, terZ, 0.38, 1.1, terWid);

  const ghClusters = [
    { x: 9.2, z: 7.4, len: 2.9, wid: 1.25, wh: 0.72, rh: 0.65, ry: 0.32 },
    { x: 10.6, z: 9.2, len: 3.1, wid: 1.25, wh: 0.72, rh: 0.65, ry: 0.32 },
    { x: 12.6, z: 6.9, len: 2.8, wid: 1.18, wh: 0.7, rh: 0.62, ry: -0.46 },
    { x: 13.8, z: 8.8, len: 3.2, wid: 1.28, wh: 0.74, rh: 0.68, ry: -0.46 },
    { x: 16.4, z: 7.1, len: 2.6, wid: 1.15, wh: 0.68, rh: 0.6, ry: 0.24 },
    { x: 17.8, z: 8.9, len: 3.4, wid: 1.28, wh: 0.74, rh: 0.68, ry: 0.18 },
    { x: 19.3, z: 7.3, len: 2.3, wid: 1.15, wh: 0.68, rh: 0.6, ry: -0.35 },
  ];
  for (const g of ghClusters) {
    addGreenhouse(kit, g.x, terTopY + 0.12, g.z, g.len, g.wid, g.wh, g.rh, g.ry);
  }

  const gzX = 21.8;
  const gzZ = 9.0;
  const gzBaseY = -4.2;
  const gzTopY = 2.8;
  kit.addCylinder('stoneDark', gzX, (gzBaseY + 0.4) * 0.5, gzZ, 1.05, 1.22, 0.4 - gzBaseY, 14);
  kit.addCylinder('stoneMain', gzX, 0.4 + (gzTopY - 0.4) * 0.5, gzZ, 0.96, 1.04, gzTopY - 0.4, 14);
  kit.addCorbelRing(gzX, gzTopY - 0.15, gzZ, 0.96, 10);
  kit.addCylinder('slateRoof', gzX, gzTopY + 0.45, gzZ, 0.72, 1.06, 0.85, 14);
  kit.addCone('slateRoof', gzX, gzTopY + 1.25, gzZ, 0.72, 0.85, 14);
  kit.addCylinder('stoneTrim', gzX, gzTopY + 1.95, gzZ, 0.04, 0.1, 0.6, 8);
}
