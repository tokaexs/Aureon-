import * as THREE from 'three';

function createCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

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
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

function makeTexture(
  canvas: HTMLCanvasElement,
  { srgb = false, repeat = true, anisotropy = 4 } = {}
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function buildAshlarSet({
  size = 256,
  rows = 16,
  cols = 8,
  baseRGB = [154, 146, 134] as [number, number, number],
  mortarRGB = [78, 72, 65] as [number, number, number],
  variation = 18,
  mossy = 0.14,
}) {
  const albedo = createCanvas(size, size);
  const bump = createCanvas(size, size);
  const rough = createCanvas(size, size);

  const aData = albedo.ctx.createImageData(size, size);
  const bData = bump.ctx.createImageData(size, size);
  const rData = rough.ctx.createImageData(size, size);

  const rowH = size / rows;
  const colW = size / cols;

  for (let y = 0; y < size; y++) {
    const rowIdx = Math.floor(y / rowH);
    const localY = (y - rowIdx * rowH) / rowH;
    const offset = (rowIdx % 2) * (colW * 0.5);

    for (let x = 0; x < size; x++) {
      const shiftedX = (x + offset) % size;
      const colIdx = Math.floor(shiftedX / colW);
      const localX = (shiftedX - colIdx * colW) / colW;
      const idx = (y * size + x) * 4;

      const mortarY = localY < 0.08 || localY > 0.92;
      const mortarX = localX < 0.048 || localX > 0.952;
      const edgeDistY = Math.min(localY, 1 - localY);
      const edgeDistX = Math.min(localX, 1 - localX);

      const stoneSeed = hash2(colIdx + 13.7, rowIdx + 5.3);
      const nMacro = fbm((x / size) * 12, (y / size) * 12, 2);
      const nMicro = fbm((x / size) * 32 + stoneSeed * 10, (y / size) * 32, 2);
      const rainStreak = fbm((x / size) * 20, (y / size) * 4.5, 2);

      let r: number;
      let g: number;
      let b: number;
      let heightVal: number;
      let roughVal: number;

      if (mortarX || mortarY) {
        const mNoise = (nMicro - 0.5) * 16;
        r = mortarRGB[0] + mNoise;
        g = mortarRGB[1] + mNoise;
        b = mortarRGB[2] + mNoise;
        heightVal = 42 + nMicro * 28;
        roughVal = 235;
      } else {
        const tone = (stoneSeed - 0.5) * variation * 2;
        const streak = (rainStreak - 0.45) * 24;
        const grain = (nMicro - 0.5) * 22 + (nMacro - 0.5) * 16;
        const mossFactor = Math.max(0, nMacro - 0.58) * mossy * 120;
        const bevel = Math.min(1, Math.min(edgeDistX * 14, edgeDistY * 10));

        r = baseRGB[0] + tone + grain - streak * 0.65 - mossFactor * 0.7;
        g = baseRGB[1] + tone + grain - streak * 0.6 + mossFactor * 0.2;
        b = baseRGB[2] + tone * 0.85 + grain - streak * 0.5 - mossFactor * 0.5;
        heightVal = 135 + bevel * 65 + (nMicro - 0.5) * 50 + (stoneSeed - 0.5) * 26;
        roughVal = 188 + (1 - bevel) * 28 + (nMicro - 0.5) * 32;
      }

      aData.data[idx] = Math.max(0, Math.min(255, r));
      aData.data[idx + 1] = Math.max(0, Math.min(255, g));
      aData.data[idx + 2] = Math.max(0, Math.min(255, b));
      aData.data[idx + 3] = 255;

      const hv = Math.max(0, Math.min(255, heightVal));
      bData.data[idx] = hv;
      bData.data[idx + 1] = hv;
      bData.data[idx + 2] = hv;
      bData.data[idx + 3] = 255;

      const rv = Math.max(0, Math.min(255, roughVal));
      rData.data[idx] = rv;
      rData.data[idx + 1] = rv;
      rData.data[idx + 2] = rv;
      rData.data[idx + 3] = 255;
    }
  }

  albedo.ctx.putImageData(aData, 0, 0);
  bump.ctx.putImageData(bData, 0, 0);
  rough.ctx.putImageData(rData, 0, 0);

  return {
    map: makeTexture(albedo.canvas, { srgb: true, repeat: true }),
    bumpMap: makeTexture(bump.canvas, { srgb: false, repeat: true }),
    roughnessMap: makeTexture(rough.canvas, { srgb: false, repeat: true }),
  };
}

function buildSlateRoofSet() {
  const size = 256;
  const rows = 20;
  const cols = 14;
  const albedo = createCanvas(size, size);
  const bump = createCanvas(size, size);
  const rough = createCanvas(size, size);

  const aData = albedo.ctx.createImageData(size, size);
  const bData = bump.ctx.createImageData(size, size);
  const rData = rough.ctx.createImageData(size, size);

  const rowH = size / rows;
  const colW = size / cols;

  for (let y = 0; y < size; y++) {
    const rowIdx = Math.floor(y / rowH);
    const localY = (y - rowIdx * rowH) / rowH;
    const offset = (rowIdx % 2) * (colW * 0.5);

    for (let x = 0; x < size; x++) {
      const shiftedX = (x + offset) % size;
      const colIdx = Math.floor(shiftedX / colW);
      const localX = (shiftedX - colIdx * colW) / colW;
      const idx = (y * size + x) * 4;

      const tileSeed = hash2(colIdx + 31.1, rowIdx + 17.9);
      const slateGrain = fbm((x / size) * 20, (y / size) * 48 + tileSeed * 5, 2);

      const gapX = localX < 0.05 || localX > 0.95;
      const shadowLip = localY > 0.85;
      const tone = (tileSeed - 0.5) * 24 + (slateGrain - 0.5) * 16;

      let r = 74 + tone;
      let g = 79 + tone;
      let b = 90 + tone * 1.05;

      const gradient = 0.9 + (1 - localY) * 0.16;
      r *= gradient;
      g *= gradient;
      b *= gradient;

      let h = 110 + (1 - localY) * 95 + (slateGrain - 0.5) * 25;
      let rg = 135 + (tileSeed - 0.5) * 35 + (slateGrain - 0.5) * 22;

      if (shadowLip) {
        r *= 0.62;
        g *= 0.62;
        b *= 0.64;
        h = 36;
        rg = 210;
      } else if (gapX) {
        r *= 0.72;
        g *= 0.72;
        b *= 0.74;
        h = 58;
        rg = 200;
      }

      aData.data[idx] = Math.max(0, Math.min(255, r));
      aData.data[idx + 1] = Math.max(0, Math.min(255, g));
      aData.data[idx + 2] = Math.max(0, Math.min(255, b));
      aData.data[idx + 3] = 255;

      const hv = Math.max(0, Math.min(255, h));
      bData.data[idx] = hv;
      bData.data[idx + 1] = hv;
      bData.data[idx + 2] = hv;
      bData.data[idx + 3] = 255;

      const rv = Math.max(0, Math.min(255, rg));
      rData.data[idx] = rv;
      rData.data[idx + 1] = rv;
      rData.data[idx + 2] = rv;
      rData.data[idx + 3] = 255;
    }
  }

  albedo.ctx.putImageData(aData, 0, 0);
  bump.ctx.putImageData(bData, 0, 0);
  rough.ctx.putImageData(rData, 0, 0);

  return {
    map: makeTexture(albedo.canvas, { srgb: true, repeat: true }),
    bumpMap: makeTexture(bump.canvas, { srgb: false, repeat: true }),
    roughnessMap: makeTexture(rough.canvas, { srgb: false, repeat: true }),
  };
}

function buildCliffRockSet() {
  const size = 256;
  const albedo = createCanvas(size, size);
  const bump = createCanvas(size, size);
  const rough = createCanvas(size, size);

  const aData = albedo.ctx.createImageData(size, size);
  const bData = bump.ctx.createImageData(size, size);
  const rData = rough.ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const idx = (y * size + x) * 4;

      const strata = fbm(u * 5.0, v * 19.0 + fbm(u * 4, v * 4, 2) * 1.4, 3);
      const ridge = 1.0 - Math.abs(fbm(u * 12, v * 12, 2) * 2.0 - 1.0);
      const micro = fbm(u * 32, v * 32, 2);
      const crack = Math.pow(ridge, 3.0);

      const base = 0.45 * strata + 0.35 * ridge + 0.2 * micro;
      let r = 68 + base * 88 - crack * 38;
      let g = 50 + base * 66 - crack * 28;
      let b = 28 + base * 38 - crack * 16;

      if (strata > 0.68 && micro > 0.56) {
        r -= 8;
        g += 6;
        b -= 4;
      }

      const h = 45 + strata * 95 + micro * 50 + (1 - crack) * 45;
      const rg = 205 + crack * 40 + (micro - 0.5) * 35;

      aData.data[idx] = Math.max(0, Math.min(255, r));
      aData.data[idx + 1] = Math.max(0, Math.min(255, g));
      aData.data[idx + 2] = Math.max(0, Math.min(255, b));
      aData.data[idx + 3] = 255;

      const hv = Math.max(0, Math.min(255, h));
      bData.data[idx] = hv;
      bData.data[idx + 1] = hv;
      bData.data[idx + 2] = hv;
      bData.data[idx + 3] = 255;

      const rv = Math.max(0, Math.min(255, rg));
      rData.data[idx] = rv;
      rData.data[idx + 1] = rv;
      rData.data[idx + 2] = rv;
      rData.data[idx + 3] = 255;
    }
  }

  albedo.ctx.putImageData(aData, 0, 0);
  bump.ctx.putImageData(bData, 0, 0);
  rough.ctx.putImageData(rData, 0, 0);

  return {
    map: makeTexture(albedo.canvas, { srgb: true, repeat: true }),
    bumpMap: makeTexture(bump.canvas, { srgb: false, repeat: true }),
    roughnessMap: makeTexture(rough.canvas, { srgb: false, repeat: true }),
  };
}

function buildWindowGlassSet() {
  const size = 256;
  const albedo = createCanvas(size, size);
  const emissive = createCanvas(size, size);
  const rough = createCanvas(size, size);

  const c = albedo.ctx;
  const e = emissive.ctx;
  const r = rough.ctx;

  c.fillStyle = '#1e2530';
  c.fillRect(0, 0, size, size);
  e.fillStyle = '#000000';
  e.fillRect(0, 0, size, size);
  r.fillStyle = '#383838';
  r.fillRect(0, 0, size, size);

  const cols = 6;
  const rows = 10;
  const cw = size / cols;
  const rh = size / rows;

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const lit = hash2(col + 3.2, row + 9.7);
      const px = col * cw;
      const py = row * rh;
      const shade = 26 + Math.floor(lit * 22);
      c.fillStyle = `rgb(${shade}, ${shade + 7}, ${shade + 18})`;
      c.fillRect(px + 1, py + 1, cw - 2, rh - 2);

      const warmStrength = 0.4 + lit * 0.6;
      const er = Math.floor(255 * warmStrength);
      const eg = Math.floor(220 * warmStrength);
      const eb = Math.floor(170 * warmStrength);
      e.fillStyle = `rgb(${er}, ${eg}, ${eb})`;
      e.fillRect(px + 2, py + 2, cw - 4, rh - 4);
    }
  }

  c.strokeStyle = '#34302b';
  e.strokeStyle = '#000000';
  r.strokeStyle = '#d4d4d4';
  c.lineWidth = 5;
  e.lineWidth = 5;
  r.lineWidth = 5;
  for (let i = 1; i < 3; i++) {
    const x = (size / 3) * i;
    c.beginPath(); c.moveTo(x, 0); c.lineTo(x, size); c.stroke();
    e.beginPath(); e.moveTo(x, 0); e.lineTo(x, size); e.stroke();
    r.beginPath(); r.moveTo(x, 0); r.lineTo(x, size); r.stroke();
  }

  c.lineWidth = 2;
  e.lineWidth = 2;
  for (let row = 0; row <= rows; row++) {
    const y = row * rh;
    c.beginPath(); c.moveTo(0, y); c.lineTo(size, y); c.stroke();
    e.beginPath(); e.moveTo(0, y); e.lineTo(size, y); e.stroke();
  }
  for (let col = 0; col <= cols; col++) {
    const x = col * cw;
    c.beginPath(); c.moveTo(x, 0); c.lineTo(x, size); c.stroke();
    e.beginPath(); e.moveTo(x, 0); e.lineTo(x, size); e.stroke();
  }

  c.strokeStyle = '#5c554c';
  c.lineWidth = 11;
  c.strokeRect(0, 0, size, size);
  e.strokeStyle = '#000000';
  e.lineWidth = 11;
  e.strokeRect(0, 0, size, size);

  return {
    map: makeTexture(albedo.canvas, { srgb: true, repeat: false }),
    emissiveMap: makeTexture(emissive.canvas, { srgb: true, repeat: false }),
    roughnessMap: makeTexture(rough.canvas, { srgb: false, repeat: false }),
  };
}

function buildClockFaceSet() {
  const size = 256;
  const albedo = createCanvas(size, size);
  const emissive = createCanvas(size, size);

  const drawClock = (ctx: CanvasRenderingContext2D, isEmissive: boolean) => {
    const cx = size / 2;
    const cy = size / 2;
    const outerR = size * 0.46;

    ctx.fillStyle = isEmissive ? '#000000' : '#2a2622';
    ctx.fillRect(0, 0, size, size);

    const grad = ctx.createRadialGradient(cx, cy, outerR * 0.05, cx, cy, outerR);
    if (isEmissive) {
      grad.addColorStop(0, '#fff7dc');
      grad.addColorStop(0.75, '#f4dfb0');
      grad.addColorStop(1, '#c9a66b');
    } else {
      grad.addColorStop(0, '#fff6df');
      grad.addColorStop(0.82, '#ebdab4');
      grad.addColorStop(1, '#bfa97e');
    }
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = isEmissive ? '#1b1610' : '#2b251e';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR - 2, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR * 0.87, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR * 0.62, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 60; i++) {
      const ang = (i / 60) * Math.PI * 2 - Math.PI / 2;
      const isHour = i % 5 === 0;
      const r1 = outerR * (isHour ? 0.86 : 0.89);
      const r2 = outerR * 0.94;
      ctx.lineWidth = isHour ? 2.5 : 1;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      ctx.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2);
      ctx.stroke();
    }

    const numerals = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    ctx.fillStyle = '#181410';
    ctx.font = 'bold 16px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2 - Math.PI / 2;
      const nr = outerR * 0.74;
      ctx.save();
      ctx.translate(cx + Math.cos(ang) * nr, cy + Math.sin(ang) * nr);
      ctx.rotate(ang + Math.PI / 2);
      ctx.fillText(numerals[i], 0, 0);
      ctx.restore();
    }

    ctx.strokeStyle = '#2a2219';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * outerR * 0.16, cy + Math.sin(ang) * outerR * 0.16);
      ctx.lineTo(cx + Math.cos(ang) * outerR * 0.58, cy + Math.sin(ang) * outerR * 0.58);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, outerR * 0.34, 0, Math.PI * 2);
    ctx.stroke();
  };

  drawClock(albedo.ctx, false);
  drawClock(emissive.ctx, true);

  return {
    map: makeTexture(albedo.canvas, { srgb: true, repeat: false }),
    emissiveMap: makeTexture(emissive.canvas, { srgb: true, repeat: false }),
  };
}

function buildGreenhouseGlassSet() {
  const size = 256;
  const albedo = createCanvas(size, size);
  const emissive = createCanvas(size, size);
  const rough = createCanvas(size, size);

  const c = albedo.ctx;
  const e = emissive.ctx;
  const r = rough.ctx;

  c.fillStyle = '#9aa8a4';
  c.fillRect(0, 0, size, size);
  e.fillStyle = '#3b4a33';
  e.fillRect(0, 0, size, size);
  r.fillStyle = '#888888';
  r.fillRect(0, 0, size, size);

  const cols = 8;
  const rows = 8;
  const cw = size / cols;
  const rh = size / rows;

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const v = hash2(col + 5, row + 11);
      const shade = 148 + Math.floor(v * 34);
      c.fillStyle = `rgb(${shade}, ${shade + 8}, ${shade + 4})`;
      c.fillRect(col * cw + 2, row * rh + 2, cw - 4, rh - 4);

      const glow = 0.55 + v * 0.45;
      e.fillStyle = `rgb(${Math.floor(165 * glow)}, ${Math.floor(205 * glow)}, ${Math.floor(145 * glow)})`;
      e.fillRect(col * cw + 2, row * rh + 2, cw - 4, rh - 4);
    }
  }

  c.strokeStyle = '#3e4245';
  e.strokeStyle = '#080808';
  r.strokeStyle = '#cccccc';
  c.lineWidth = 3;
  e.lineWidth = 3;
  r.lineWidth = 3;

  for (let i = 0; i <= cols; i++) {
    const x = i * cw;
    c.beginPath(); c.moveTo(x, 0); c.lineTo(x, size); c.stroke();
    e.beginPath(); e.moveTo(x, 0); e.lineTo(x, size); e.stroke();
    r.beginPath(); r.moveTo(x, 0); r.lineTo(x, size); r.stroke();
  }
  for (let i = 0; i <= rows; i++) {
    const y = i * rh;
    c.beginPath(); c.moveTo(0, y); c.lineTo(size, y); c.stroke();
    e.beginPath(); e.moveTo(0, y); e.lineTo(size, y); e.stroke();
    r.beginPath(); r.moveTo(0, y); r.lineTo(size, y); r.stroke();
  }

  return {
    map: makeTexture(albedo.canvas, { srgb: true, repeat: true }),
    emissiveMap: makeTexture(emissive.canvas, { srgb: true, repeat: true }),
    roughnessMap: makeTexture(rough.canvas, { srgb: false, repeat: true }),
  };
}

function buildMoteTexture() {
  const size = 64;
  const { canvas, ctx } = createCanvas(size, size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.28, 'rgba(255, 240, 210, 0.7)');
  grad.addColorStop(0.65, 'rgba(255, 210, 150, 0.18)');
  grad.addColorStop(1, 'rgba(255, 200, 140, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return makeTexture(canvas, { srgb: true, repeat: false });
}

export interface CastleTextures {
  stoneMain: ReturnType<typeof buildAshlarSet>;
  stoneTrim: ReturnType<typeof buildAshlarSet>;
  stoneDark: ReturnType<typeof buildAshlarSet>;
  courtyardStone: ReturnType<typeof buildAshlarSet>;
  slateRoof: ReturnType<typeof buildSlateRoofSet>;
  cliffRock: ReturnType<typeof buildCliffRockSet>;
  windowGlass: ReturnType<typeof buildWindowGlassSet>;
  clockFace: ReturnType<typeof buildClockFaceSet>;
  greenhouseGlass: ReturnType<typeof buildGreenhouseGlassSet>;
  moteMap: THREE.CanvasTexture;
}

export interface CastleMaterials {
  stoneMain: THREE.MeshStandardMaterial;
  stoneTrim: THREE.MeshStandardMaterial;
  stoneDark: THREE.MeshStandardMaterial;
  courtyardStone: THREE.MeshStandardMaterial;
  slateRoof: THREE.MeshStandardMaterial;
  cliffRock: THREE.MeshStandardMaterial;
  windowGlass: THREE.MeshStandardMaterial;
  clockFace: THREE.MeshStandardMaterial;
  clockMetal: THREE.MeshStandardMaterial;
  greenhouseGlass: THREE.MeshStandardMaterial;
  [key: string]: THREE.MeshStandardMaterial;
}

export function createCastleTextures(): CastleTextures {
  const stoneMain = buildAshlarSet({
    size: 256,
    rows: 18,
    cols: 9,
    baseRGB: [158, 150, 138],
    mortarRGB: [98, 92, 83],
    variation: 13,
    mossy: 0.12,
  });

  const stoneTrim = buildAshlarSet({
    size: 256,
    rows: 12,
    cols: 7,
    baseRGB: [178, 169, 155],
    mortarRGB: [122, 115, 104],
    variation: 8,
    mossy: 0.05,
  });

  const stoneDark = buildAshlarSet({
    size: 256,
    rows: 14,
    cols: 8,
    baseRGB: [116, 109, 98],
    mortarRGB: [68, 63, 56],
    variation: 12,
    mossy: 0.2,
  });

  const courtyardStone = buildAshlarSet({
    size: 256,
    rows: 14,
    cols: 14,
    baseRGB: [138, 132, 122],
    mortarRGB: [82, 77, 70],
    variation: 11,
    mossy: 0.16,
  });

  const slateRoof = buildSlateRoofSet();
  const cliffRock = buildCliffRockSet();
  const windowGlass = buildWindowGlassSet();
  const clockFace = buildClockFaceSet();
  const greenhouseGlass = buildGreenhouseGlassSet();
  const moteMap = buildMoteTexture();

  return {
    stoneMain,
    stoneTrim,
    stoneDark,
    courtyardStone,
    slateRoof,
    cliffRock,
    windowGlass,
    clockFace,
    greenhouseGlass,
    moteMap,
  };
}

export function createCastleMaterials(textures: CastleTextures): CastleMaterials {
  const stoneMain = new THREE.MeshStandardMaterial({
    map: textures.stoneMain.map,
    bumpMap: textures.stoneMain.bumpMap,
    bumpScale: 0.065,
    roughnessMap: textures.stoneMain.roughnessMap,
    roughness: 0.88,
    metalness: 0.04,
  });

  const stoneTrim = new THREE.MeshStandardMaterial({
    map: textures.stoneTrim.map,
    bumpMap: textures.stoneTrim.bumpMap,
    bumpScale: 0.04,
    roughnessMap: textures.stoneTrim.roughnessMap,
    roughness: 0.82,
    metalness: 0.05,
  });

  const stoneDark = new THREE.MeshStandardMaterial({
    map: textures.stoneDark.map,
    bumpMap: textures.stoneDark.bumpMap,
    bumpScale: 0.075,
    roughnessMap: textures.stoneDark.roughnessMap,
    roughness: 0.92,
    metalness: 0.03,
  });

  const courtyardStone = new THREE.MeshStandardMaterial({
    map: textures.courtyardStone.map,
    bumpMap: textures.courtyardStone.bumpMap,
    bumpScale: 0.045,
    roughnessMap: textures.courtyardStone.roughnessMap,
    roughness: 0.9,
    metalness: 0.03,
  });

  const slateRoof = new THREE.MeshStandardMaterial({
    map: textures.slateRoof.map,
    bumpMap: textures.slateRoof.bumpMap,
    bumpScale: 0.055,
    roughnessMap: textures.slateRoof.roughnessMap,
    roughness: 0.66,
    metalness: 0.14,
  });

  const cliffRock = new THREE.MeshStandardMaterial({
    map: textures.cliffRock.map,
    bumpMap: textures.cliffRock.bumpMap,
    bumpScale: 0.65,
    roughnessMap: textures.cliffRock.roughnessMap,
    roughness: 0.94,
    metalness: 0.02,
    vertexColors: true,
  });

  const windowGlass = new THREE.MeshStandardMaterial({
    map: textures.windowGlass.map,
    emissive: new THREE.Color('#ffaf52'),
    emissiveMap: textures.windowGlass.emissiveMap,
    emissiveIntensity: 1.35,
    roughnessMap: textures.windowGlass.roughnessMap,
    roughness: 0.22,
    metalness: 0.25,
  });

  const clockFace = new THREE.MeshStandardMaterial({
    map: textures.clockFace.map,
    emissive: new THREE.Color('#ffe5ad'),
    emissiveMap: textures.clockFace.emissiveMap,
    emissiveIntensity: 1.75,
    roughness: 0.35,
    metalness: 0.08,
  });

  const clockMetal = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#23201d'),
    roughness: 0.42,
    metalness: 0.72,
  });

  const greenhouseGlass = new THREE.MeshStandardMaterial({
    map: textures.greenhouseGlass.map,
    emissive: new THREE.Color('#9cd184'),
    emissiveMap: textures.greenhouseGlass.emissiveMap,
    emissiveIntensity: 0.72,
    roughnessMap: textures.greenhouseGlass.roughnessMap,
    roughness: 0.34,
    metalness: 0.18,
  });

  return {
    stoneMain,
    stoneTrim,
    stoneDark,
    courtyardStone,
    slateRoof,
    cliffRock,
    windowGlass,
    clockFace,
    clockMetal,
    greenhouseGlass,
  };
}
