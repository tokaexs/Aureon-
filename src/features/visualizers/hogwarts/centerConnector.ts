import type { GeometryBucketBuilder } from './geometryKit';

export function buildCenterConnector(kit: GeometryBucketBuilder): void {
  const vStartX = -10.5;
  const vEndX = -0.8;
  const vZ = 7.2;
  const vLen = vEndX - vStartX;
  const vMidX = (vStartX + vEndX) * 0.5;
  const deckY = 1.6;
  const pierBotY = -10.5;
  const pierCount = 6;
  const bayCount = pierCount + 1;
  const bayW = vLen / bayCount;

  kit.addBox('stoneMain', vMidX, deckY - 0.35, vZ, vLen + 0.8, 0.7, 1.85);
  kit.addBox('stoneTrim', vMidX, deckY + 0.04, vZ, vLen + 1.0, 0.16, 2.08);
  kit.addBox('courtyardStone', vMidX, deckY + 0.15, vZ, vLen + 0.6, 0.08, 1.72);

  for (const s of [-1, 1]) {
    kit.addCrenellations(vMidX, deckY + 0.16, vZ + s * 0.86, vLen + 0.4, 14, 0, 0.24, 0.38);
  }

  const archSpringY = deckY - 1.9;
  for (let i = 1; i <= pierCount; i++) {
    const px = vStartX + i * bayW;
    const pierH = archSpringY - pierBotY;
    kit.addBox('stoneDark', px, pierBotY + 1.6, vZ, 0.68, 3.2, 2.08);
    kit.addBox('stoneMain', px, pierBotY + 3.2 + (pierH - 3.2) * 0.5, vZ, 0.48, pierH - 3.2, 1.74);
    kit.addBox('stoneTrim', px, archSpringY - 0.14, vZ, 0.64, 0.28, 1.92);
  }

  for (let i = 0; i < bayCount; i++) {
    const ax = vStartX + (i + 0.5) * bayW;
    kit.addPointedArch(ax, archSpringY - 0.75, vZ, bayW * 0.78, 1.95, 0.26, 1.7, 0);
    kit.addBox('stoneMain', ax, deckY - 0.72, vZ, bayW * 0.96, 0.42, 1.66);
  }

  const ehX = -5.7;
  const ehZ = 1.3;
  const ehLen = 8.4;
  const ehWid = 3.9;
  const ehBaseY = -3.8;
  const ehPadY = 0.5;
  const ehWallH = 5.6;
  const ehTopY = ehPadY + ehWallH;

  kit.addBox('stoneDark', ehX, (ehBaseY + ehPadY) * 0.5, ehZ, ehLen + 0.4, ehPadY - ehBaseY, ehWid + 0.4);
  kit.addBox('stoneMain', ehX, ehPadY + ehWallH * 0.5, ehZ, ehLen, ehWallH, ehWid);
  kit.addBox('stoneTrim', ehX, ehTopY - 0.14, ehZ, ehLen + 0.3, 0.28, ehWid + 0.3);
  kit.addGableRoof(ehX, ehTopY, ehZ, ehLen, ehWid, 3.2, 0, true);

  const gateZ = ehZ + ehWid * 0.5 + 0.08;
  kit.addBox('stoneDark', ehX + 0.4, ehPadY + 1.45, gateZ - 0.12, 2.2, 2.9, 0.45);
  kit.addPointedArch(ehX + 0.4, ehPadY, gateZ + 0.14, 2.05, 3.1, 0.38, 0.46, 0);

  kit.addWindowRow(ehX, ehPadY + 4.25, gateZ, 6.2, 5, 0.52, 1.45, 0.2, 0);
  kit.addWindowRow(ehX, ehPadY + 4.0, ehZ - ehWid * 0.5 - 0.03, 6.2, 5, 0.52, 1.55, 0.2, Math.PI);

  for (let i = 0; i < 3; i++) {
    kit.addDormer(ehX - 2.2 + i * 2.2, ehTopY + 0.75, ehZ + 1.25, 0.55, 0);
    kit.addDormer(ehX - 2.2 + i * 2.2, ehTopY + 0.75, ehZ - 1.25, 0.55, Math.PI);
  }

  kit.addRoundTurret(-2.0, -3.5, 2.0, 1.28, 13.8, 7.2, {
    segs: 16,
    dormerRings: 2,
    dormerCount: 5,
    windowRings: 3,
    finialH: 1.2,
    corbel: true,
    plinthH: 3.2,
  });

  kit.addRoundTurret(-8.9, -3.2, 3.2, 1.1, 10.6, 5.4, {
    segs: 14,
    dormerRings: 1,
    dormerCount: 4,
    windowRings: 2,
    finialH: 0.95,
    corbel: true,
    plinthH: 2.6,
  });

  kit.addRoundTurret(-0.6, -4.6, 7.6, 1.65, 11.4, 6.1, {
    segs: 18,
    dormerRings: 1,
    dormerCount: 6,
    windowRings: 3,
    finialH: 1.15,
    corbel: true,
    plinthH: 3.8,
  });

  kit.addRoundTurret(1.6, -3.4, 5.8, 1.12, 12.6, 6.8, {
    segs: 14,
    dormerRings: 1,
    dormerCount: 5,
    windowRings: 3,
    finialH: 1.1,
    corbel: true,
    plinthH: 2.8,
  });

  kit.addBox('stoneDark', -0.9, -1.5, 4.8, 1.6, 4.8, 4.6);
  kit.addBox('stoneMain', -0.9, 2.4, 4.8, 1.5, 3.2, 4.4);
  kit.addCrenellations(-1.62, 4.0, 4.8, 4.2, 6, Math.PI * 0.5, 0.28, 0.38);

  kit.addBox('stoneDark', -1.8, -1.8, -3.8, 6.8, 4.8, 5.4);
  kit.addBox('courtyardStone', -1.8, 0.65, -3.8, 6.4, 0.14, 5.0);

  const nbMidX = -5.2;
  const nbZ = -6.2;
  const nbLen = 6.2;
  const nbDeckY = 1.9;
  kit.addBox('stoneMain', nbMidX, nbDeckY - 0.3, nbZ, nbLen, 0.6, 1.55);
  kit.addBox('stoneTrim', nbMidX, nbDeckY + 0.04, nbZ, nbLen + 0.2, 0.14, 1.72);
  kit.addCrenellations(nbMidX, nbDeckY + 0.12, nbZ - 0.72, nbLen, 9, Math.PI, 0.22, 0.34);
  kit.addCrenellations(nbMidX, nbDeckY + 0.12, nbZ + 0.72, nbLen, 9, 0, 0.22, 0.34);

  for (let i = 0; i < 4; i++) {
    const px = -8.0 + i * 1.86;
    kit.addBox('stoneDark', px, -2.8, nbZ, 0.48, 7.6, 1.6);
    if (i < 3) {
      kit.addPointedArch(px + 0.93, -0.35, nbZ, 1.4, 1.85, 0.24, 1.48, 0);
    }
  }

  kit.addBox('stoneMain', -1.2, 2.2, -1.6, 5.4, 3.0, 1.8);
  kit.addGableRoof(-1.2, 3.7, -1.6, 5.4, 1.8, 1.6, 0, true);
  kit.addWindowRow(-1.2, 2.2, -0.68, 4.2, 4, 0.48, 1.35, 0.16, 0);
}
