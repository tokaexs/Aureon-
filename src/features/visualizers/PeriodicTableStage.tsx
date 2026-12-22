import { memo, useEffect, useMemo, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useSyncedLyricIndex } from '@/hooks/useSyncedLyricIndex';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { audioEngine } from '@/utils/audioAnalyser';
import { hexToRgb } from '@/utils/starBeat';

interface ChemicalElement {
  number: number;
  symbol: string;
  name: string;
  mass: string;
  col: number; // 0..17
  row: number; // 0..6 main, 7.38 lanthanoids, 8.38 actinoids
}

const RAW_ELEMENTS =
  'H Hydrogen 1.008|He Helium 4.003|Li Lithium 6.94|Be Beryllium 9.012|B Boron 10.81|C Carbon 12.011|N Nitrogen 14.007|O Oxygen 15.999|F Fluorine 18.998|Ne Neon 20.180|Na Sodium 22.990|Mg Magnesium 24.305|Al Aluminium 26.982|Si Silicon 28.085|P Phosphorus 30.974|S Sulfur 32.06|Cl Chlorine 35.45|Ar Argon 39.948|K Potassium 39.098|Ca Calcium 40.078|Sc Scandium 44.956|Ti Titanium 47.867|V Vanadium 50.942|Cr Chromium 51.996|Mn Manganese 54.938|Fe Iron 55.845|Co Cobalt 58.933|Ni Nickel 58.693|Cu Copper 63.546|Zn Zinc 65.38|Ga Gallium 69.723|Ge Germanium 72.630|As Arsenic 74.922|Se Selenium 78.971|Br Bromine 79.904|Kr Krypton 83.798|Rb Rubidium 85.468|Sr Strontium 87.62|Y Yttrium 88.906|Zr Zirconium 91.224|Nb Niobium 92.906|Mo Molybdenum 95.95|Tc Technetium 98|Ru Ruthenium 101.07|Rh Rhodium 102.91|Pd Palladium 106.42|Ag Silver 107.87|Cd Cadmium 112.41|In Indium 114.82|Sn Tin 118.71|Sb Antimony 121.76|Te Tellurium 127.60|I Iodine 126.90|Xe Xenon 131.29|Cs Caesium 132.91|Ba Barium 137.33|La Lanthanum 138.91|Ce Cerium 140.12|Pr Praseodymium 140.91|Nd Neodymium 144.24|Pm Promethium 145|Sm Samarium 150.36|Eu Europium 151.96|Gd Gadolinium 157.25|Tb Terbium 158.93|Dy Dysprosium 162.50|Ho Holmium 164.93|Er Erbium 167.26|Tm Thulium 168.93|Yb Ytterbium 173.05|Lu Lutetium 174.97|Hf Hafnium 178.49|Ta Tantalum 180.95|W Tungsten 183.84|Re Rhenium 186.21|Os Osmium 190.23|Ir Iridium 192.22|Pt Platinum 195.08|Au Gold 196.97|Hg Mercury 200.59|Tl Thallium 204.38|Pb Lead 207.2|Bi Bismuth 208.98|Po Polonium 209|At Astatine 210|Rn Radon 222|Fr Francium 223|Ra Radium 226|Ac Actinium 227|Th Thorium 232.04|Pa Protactinium 231.04|U Uranium 238.03|Np Neptunium 237|Pu Plutonium 244|Am Americium 243|Cm Curium 247|Bk Berkelium 247|Cf Californium 251|Es Einsteinium 252|Fm Fermium 257|Md Mendelevium 258|No Nobelium 259|Lr Lawrencium 266|Rf Rutherfordium 267|Db Dubnium 268|Sg Seaborgium 269|Bh Bohrium 270|Hs Hassium 277|Mt Meitnerium 278|Ds Darmstadtium 281|Rg Roentgenium 282|Cn Copernicium 285|Nh Nihonium 286|Fl Flerovium 289|Mc Moscovium 290|Lv Livermorium 293|Ts Tennessine 294|Og Oganesson 294';

const PERIODS: string[][] = [
  ['H', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 'He'],
  ['Li', 'Be', '', '', '', '', '', '', '', '', '', '', 'B', 'C', 'N', 'O', 'F', 'Ne'],
  ['Na', 'Mg', '', '', '', '', '', '', '', '', '', '', 'Al', 'Si', 'P', 'S', 'Cl', 'Ar'],
  ['K', 'Ca', 'Sc', 'Ti', 'V', 'Cr', 'Mn', 'Fe', 'Co', 'Ni', 'Cu', 'Zn', 'Ga', 'Ge', 'As', 'Se', 'Br', 'Kr'],
  ['Rb', 'Sr', 'Y', 'Zr', 'Nb', 'Mo', 'Tc', 'Ru', 'Rh', 'Pd', 'Ag', 'Cd', 'In', 'Sn', 'Sb', 'Te', 'I', 'Xe'],
  ['Cs', 'Ba', '', 'Hf', 'Ta', 'W', 'Re', 'Os', 'Ir', 'Pt', 'Au', 'Hg', 'Tl', 'Pb', 'Bi', 'Po', 'At', 'Rn'],
  ['Fr', 'Ra', '', 'Rf', 'Db', 'Sg', 'Bh', 'Hs', 'Mt', 'Ds', 'Rg', 'Cn', 'Nh', 'Fl', 'Mc', 'Lv', 'Ts', 'Og'],
];

const LANTHANOIDS = ['La', 'Ce', 'Pr', 'Nd', 'Pm', 'Sm', 'Eu', 'Gd', 'Tb', 'Dy', 'Ho', 'Er', 'Tm', 'Yb', 'Lu'];
const ACTINOIDS = ['Ac', 'Th', 'Pa', 'U', 'Np', 'Pu', 'Am', 'Cm', 'Bk', 'Cf', 'Es', 'Fm', 'Md', 'No', 'Lr'];

const COORDS_BY_SYMBOL = new Map<string, { col: number; row: number }>();
PERIODS.forEach((period, row) => {
  period.forEach((sym, col) => {
    if (sym) COORDS_BY_SYMBOL.set(sym, { col, row });
  });
});
LANTHANOIDS.forEach((sym, i) => COORDS_BY_SYMBOL.set(sym, { col: 2 + i, row: 7.4 }));
ACTINOIDS.forEach((sym, i) => COORDS_BY_SYMBOL.set(sym, { col: 2 + i, row: 8.4 }));

const ELEMENTS: ChemicalElement[] = RAW_ELEMENTS.split('|').map((entry, idx) => {
  const [symbol, name, mass] = entry.split(' ');
  const coord = COORDS_BY_SYMBOL.get(symbol) ?? { col: idx % 18, row: Math.floor(idx / 18) };
  return { number: idx + 1, symbol, name, mass, col: coord.col, row: coord.row };
});

const ELEMENT_BY_LOWER = new Map<string, ChemicalElement>();
ELEMENTS.forEach((el) => ELEMENT_BY_LOWER.set(el.symbol.toLowerCase(), el));

function getElectronShells(atomicNumber: number): number[] {
  const capacities = [2, 8, 18, 32, 32, 18, 8];
  const shells: number[] = [];
  let rem = Math.max(1, atomicNumber);
  for (let i = 0; i < capacities.length && rem > 0; i++) {
    const take = Math.min(rem, capacities[i]);
    shells.push(take);
    rem -= take;
  }
  return shells;
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h = Math.imul(h ^ input.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

type WordSegment =
  | { type: 'text'; text: string }
  | { type: 'element'; text: string; element: ChemicalElement };

function fuseWordWithElements(word: string, maxTiles: number): {
  segments: WordSegment[];
  matched: ChemicalElement[];
} {
  // Only attempt inline symbol matching on ASCII Latin letters
  const letterRanges: Array<{ start: number; end: number; lower: string; raw: string }> = [];
  let idx = 0;
  while (idx < word.length) {
    if (/[A-Za-z]/.test(word[idx])) {
      const start = idx;
      while (idx < word.length && /[A-Za-z]/.test(word[idx])) idx++;
      letterRanges.push({
        start,
        end: idx,
        lower: word.slice(start, idx).toLowerCase(),
        raw: word.slice(start, idx),
      });
    } else {
      idx++;
    }
  }

  if (letterRanges.length === 0) {
    return { segments: [{ type: 'text', text: word }], matched: [] };
  }

  const hits: Array<{ start: number; end: number; element: ChemicalElement }> = [];
  const used = (s: number, e: number) => hits.some((h) => s < h.end && e > h.start);

  // Pass 1: Prefer crisp 2-letter IUPAC symbols
  for (const range of letterRanges) {
    for (let i = 0; i + 2 <= range.lower.length && hits.length < maxTiles; i++) {
      const sub = range.lower.slice(i, i + 2);
      const el = ELEMENT_BY_LOWER.get(sub);
      const absS = range.start + i;
      const absE = absS + 2;
      if (el && !used(absS, absE)) {
        hits.push({ start: absS, end: absE, element: el });
        break; // At most 1 from this pass per word chunk
      }
    }
  }

  // Pass 2: If no 2-letter hit and word length >= 2, fall back to a 1-letter symbol
  if (hits.length === 0) {
    for (const range of letterRanges) {
      if (range.lower.length < 2) continue;
      for (let i = 0; i < range.lower.length; i++) {
        const el = ELEMENT_BY_LOWER.get(range.lower[i]);
        const absS = range.start + i;
        if (el) {
          hits.push({ start: absS, end: absS + 1, element: el });
          break;
        }
      }
      if (hits.length > 0) break;
    }
  }

  if (hits.length === 0) {
    return { segments: [{ type: 'text', text: word }], matched: [] };
  }

  hits.sort((a, b) => a.start - b.start);
  const segments: WordSegment[] = [];
  let cursor = 0;
  for (const h of hits) {
    if (h.start > cursor) {
      segments.push({ type: 'text', text: word.slice(cursor, h.start) });
    }
    segments.push({
      type: 'element',
      text: word.slice(h.start, h.end),
      element: h.element,
    });
    cursor = h.end;
  }
  if (cursor < word.length) {
    segments.push({ type: 'text', text: word.slice(cursor) });
  }

  return { segments, matched: hits.map((h) => h.element) };
}

interface QuantumShockwave {
  r: number;
  maxR: number;
  speed: number;
  alpha: number;
  lineW: number;
  colorSlot: 0 | 1 | 2;
}

interface AtomicSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  colorSlot: 0 | 1 | 2;
}

interface MicroAtom {
  x: number;
  y: number;
  vy: number;
  drift: number;
  size: number;
  alpha: number;
  phase: number;
  colorSlot: 0 | 1 | 2;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export const PeriodicTableStage = memo(function PeriodicTableStage() {
  const { lyrics, activeIndex, track } = useSyncedLyricIndex();
  const palette = useCleflyricStore((s) => s.palette);
  const vibeEnergy = useCleflyricStore((s) => s.vibe.energy);
  const beatSync = useCleflyricStore((s) => s.beatSync);
  const reducedMotion = useCleflyricStore((s) => s.settings.reducedMotion);
  const performanceMode = useCleflyricStore((s) => s.settings.performanceMode);
  const isPlaying = useCleflyricStore((s) => s.playback.isPlaying);

  // ONLY the currently playing lyric
  const activeText = useMemo(() => {
    const line = lyrics?.lines[activeIndex]?.text?.trim();
    if (line) return line;
    return track?.title?.trim() || '';
  }, [lyrics, activeIndex, track?.title]);

  const fused = useMemo(() => {
    const tokens = activeText.split(/(\s+)/);
    const wordSegments: Array<{ key: string; segments: WordSegment[] }> = [];
    const seen = new Set<number>();
    const ignited: ChemicalElement[] = [];

    tokens.forEach((tok, i) => {
      if (!tok) return;
      if (/^\s+$/.test(tok)) {
        wordSegments.push({ key: `ws-${i}`, segments: [{ type: 'text', text: tok }] });
        return;
      }
      const maxTiles = tok.length >= 9 ? 2 : 1;
      const { segments, matched } = fuseWordWithElements(tok, maxTiles);
      wordSegments.push({ key: `w-${i}`, segments });
      for (const el of matched) {
        if (!seen.has(el.number)) {
          seen.add(el.number);
          ignited.push(el);
        }
      }
    });

    // If no Latin symbol matches (e.g. Punjabi/Hindi/Korean/instrumental), choose a deterministic Reaction Element
    const fallbackElement =
      ignited.length === 0
        ? ELEMENTS[hashString(`${track?.id ?? 'cleflyric'}-${activeIndex}`) % ELEMENTS.length]
        : null;

    if (fallbackElement) {
      ignited.push(fallbackElement);
    }

    return { wordSegments, ignited, fallbackElement };
  }, [activeText, track?.id, activeIndex]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ignitedSetRef = useRef<Set<number>>(new Set());
  const ignitedListRef = useRef<ChemicalElement[]>([]);
  const transitionPulseRef = useRef(false);
  const primaryElementRef = useRef<ChemicalElement>(ELEMENTS[9]); // Ne default

  useEffect(() => {
    ignitedListRef.current = fused.ignited;
    ignitedSetRef.current = new Set(fused.ignited.map((e) => e.number));
    if (fused.ignited.length > 0) {
      primaryElementRef.current = fused.ignited[0];
    }
    transitionPulseRef.current = true;
  }, [fused]);

  const liveRef = useRef({
    primary: palette.primary || '#8b5cf6',
    secondary: palette.secondary || '#06b6d4',
    accent: palette.accent || '#fb7185',
    vibeEnergy,
    beatSync,
    reducedMotion,
    isPlaying,
    trackId: track?.id,
  });
  liveRef.current = {
    primary: palette.primary || '#8b5cf6',
    secondary: palette.secondary || '#06b6d4',
    accent: palette.accent || '#fb7185',
    vibeEnergy,
    beatSync,
    reducedMotion,
    isPlaying,
    trackId: track?.id,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let w = canvas.clientWidth || 1280;
    let h = canvas.clientHeight || 720;
    const dprCap = performanceMode === 'low' ? 1 : performanceMode === 'balanced' ? 1.25 : 1.5;
    let dpr = Math.min(window.devicePixelRatio || 1, dprCap);

    const resize = () => {
      w = canvas.clientWidth || 1280;
      h = canvas.clientHeight || 720;
      dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    // Smooth tile ignition levels (0..1)
    const ignitionLevels = new Float32Array(ELEMENTS.length);
    const colLevels = new Float32Array(18);
    const shockwaves: QuantumShockwave[] = [];
    const sparks: AtomicSpark[] = [];
    const microAtoms: MicroAtom[] = Array.from(
      { length: performanceMode === 'low' ? 20 : performanceMode === 'balanced' ? 36 : 52 },
      (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      vy: 0.01 + Math.random() * 0.025,
      drift: Math.random() * Math.PI * 2,
      size: 1.0 + Math.random() * 2.2,
      alpha: 0.16 + Math.random() * 0.44,
      phase: Math.random() * Math.PI * 2,
      colorSlot: (i % 3) as 0 | 1 | 2,
    }));

    let rafId = 0;
    let lastNow = performance.now();
    let t = 0;
    let lastBeatAt = 0;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;
      const {
        primary,
        secondary,
        accent,
        vibeEnergy: energy,
        beatSync: syncOn,
        reducedMotion: rm,
        isPlaying: playing,
        trackId,
      } = liveRef.current;

      const pRgb = hexToRgb(primary, [139, 92, 246]);
      const sRgb = hexToRgb(secondary, [6, 182, 212]);
      const aRgb = hexToRgb(accent, [251, 113, 133]);
      const cols: Array<[number, number, number]> = [pRgb, aRgb, sRgb];

      const sample = syncOn ? audioEngine.sample(dt, energy, trackId, playing) : null;
      const bp = playing && !rm && sample ? sample.beatPulse * 0.7 + sample.bass * 0.3 : 0;
      const midE = playing && !rm && sample ? sample.mid : 0;
      const highE = playing && !rm && sample ? sample.high : 0;
      t += dt * (rm ? 0.18 : 1 + bp * 0.55);

      const cx = w * 0.5;
      const cy = h * 0.46;

      // Update 18-column spectrum levels
      const bands = sample?.bands;
      for (let c = 0; c < 18; c++) {
        let target = 0.08;
        if (playing && bands && bands.length > 0) {
          const idx = Math.min(bands.length - 1, Math.floor((c / 18) * bands.length * 0.85));
          target = Math.max(0.08, Math.min(1, (bands[idx] ?? 0) / 255));
        } else if (playing) {
          target = 0.25 + 0.3 * Math.abs(Math.sin(t * 2 + c * 0.45));
        }
        const rate = target > colLevels[c] ? 16 : 5.5;
        colLevels[c] += (target - colLevels[c]) * Math.min(1, dt * rate);
      }

      // Smoothly ramp tile ignition levels for active lyric elements
      const ignitedSet = ignitedSetRef.current;
      for (let i = 0; i < ELEMENTS.length; i++) {
        const el = ELEMENTS[i];
        const target = ignitedSet.has(el.number) ? 1 : 0;
        ignitionLevels[i] += (target - ignitionLevels[i]) * Math.min(1, dt * (target ? 10 : 4.2));
      }

      // Trigger quantum shockwaves & spark bursts on lyric transitions and strong beats
      const emitBurst = (big: boolean) => {
        if (rm) return;
        if (shockwaves.length < 10) {
          shockwaves.push({
            r: big ? 36 : 24,
            maxR: Math.max(w, h) * (big ? 0.56 : 0.38),
            speed: big ? 460 : 340,
            alpha: big ? 0.5 : 0.32,
            lineW: big ? 2.6 : 1.6,
            colorSlot: (big ? 1 : 0),
          });
        }
        const count = big ? 26 : 14;
        for (let i = 0; i < count && sparks.length < 140; i++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = (90 + Math.random() * 240) * (big ? 1.15 : 0.85);
          sparks.push({
            x: cx,
            y: cy,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            life: 0,
            maxLife: 0.4 + Math.random() * 0.48,
            size: 1.4 + Math.random() * 2.0,
            colorSlot: (i % 3) as 0 | 1 | 2,
          });
        }
      };

      if (transitionPulseRef.current) {
        transitionPulseRef.current = false;
        emitBurst(true);
      } else if (!rm && playing && (sample?.beatHit || bp > 0.72) && now - lastBeatAt > 360) {
        lastBeatAt = now;
        emitBurst(Boolean(sample?.isBarDownbeat));
      }

      // ============== DRAW FRAME ==============
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Layer 1: Deep obsidian void + dynamic palette radial aura blooms
      ctx.fillStyle = '#04040a';
      ctx.fillRect(0, 0, w, h);

      const bgA = ctx.createRadialGradient(w * 0.2, h * 0.22, 0, w * 0.2, h * 0.22, Math.max(w, h) * 0.55);
      bgA.addColorStop(0, `rgba(${pRgb[0]},${pRgb[1]},${pRgb[2]},${(0.18 + bp * 0.08).toFixed(3)})`);
      bgA.addColorStop(1, 'rgba(4,4,10,0)');
      ctx.fillStyle = bgA;
      ctx.fillRect(0, 0, w, h);

      const bgB = ctx.createRadialGradient(w * 0.82, h * 0.74, 0, w * 0.82, h * 0.74, Math.max(w, h) * 0.52);
      bgB.addColorStop(0, `rgba(${aRgb[0]},${aRgb[1]},${aRgb[2]},${(0.16 + midE * 0.08).toFixed(3)})`);
      bgB.addColorStop(1, 'rgba(4,4,10,0)');
      ctx.fillStyle = bgB;
      ctx.fillRect(0, 0, w, h);

      // Layer 2: Living 118-Element Audio Spectrum Matrix
      const safeLeft = Math.max(36, w * 0.055);
      const safeRight = Math.max(36, w * 0.055);
      const safeTop = 84;
      const safeBottom = 172;
      const availW = Math.max(200, w - safeLeft - safeRight);
      const availH = Math.max(160, h - safeTop - safeBottom);
      const gap = Math.max(3, Math.min(7, availW * 0.0045));
      const cellW = Math.min((availW - gap * 17) / 18, (availH - gap * 8.4) / 9.4 * 0.94);
      const cellH = cellW * 1.02;
      const gridTotalW = cellW * 18 + gap * 17;
      const gridTotalH = cellH * 9.4 + gap * 8.4;
      const originX = (w - gridTotalW) * 0.5;
      const originY = safeTop + (availH - gridTotalH) * 0.5;

      const ignitedPositions: Array<{ x: number; y: number; level: number; el: ChemicalElement }> = [];

      for (let i = 0; i < ELEMENTS.length; i++) {
        const el = ELEMENTS[i];
        const ig = ignitionLevels[i];
        const tx = originX + el.col * (cellW + gap);
        const ty = originY + el.row * (cellH + gap);
        const tileCx = tx + cellW * 0.5;
        const tileCy = ty + cellH * 0.5;

        // Spectrum equalizer bar illumination rising from bottom of table
        const colLvl = colLevels[Math.min(17, el.col)];
        const rowFromBottom = Math.max(0, 7 - Math.min(7, el.row)) / 7;
        const eqLit = Math.max(0, Math.min(1, (colLvl - rowFromBottom * 0.65) * 2.2));
        const baseColor = el.col < 6 ? pRgb : el.col < 12 ? sRgb : aRgb;

        const scale = 1 + ig * (0.14 + bp * 0.14);
        const dw = cellW * scale;
        const dh = cellH * scale;
        const dx = tileCx - dw * 0.5;
        const dy = tileCy - dh * 0.5;

        if (ig > 0.05) {
          ignitedPositions.push({ x: tileCx, y: tileCy, level: ig, el });
        }

        const fillAlpha = 0.04 + eqLit * 0.14 + ig * 0.36;
        const strokeAlpha = 0.12 + eqLit * 0.34 + ig * 0.65;

        ctx.save();
        if (ig > 0.15) {
          ctx.shadowColor = `rgba(${aRgb[0]},${aRgb[1]},${aRgb[2]},${(ig * 0.85).toFixed(3)})`;
          ctx.shadowBlur = 14 + ig * 16 + bp * 10;
        }
        drawRoundedRect(ctx, dx, dy, dw, dh, Math.max(4, dw * 0.14));
        ctx.fillStyle = `rgba(${ig > 0.2 ? aRgb[0] : baseColor[0]},${ig > 0.2 ? aRgb[1] : baseColor[1]},${ig > 0.2 ? aRgb[2] : baseColor[2]},${fillAlpha.toFixed(3)})`;
        ctx.fill();
        ctx.lineWidth = ig > 0.2 ? 1.5 : 1;
        ctx.strokeStyle = ig > 0.2
          ? `rgba(255,255,255,${Math.min(0.92, strokeAlpha).toFixed(3)})`
          : `rgba(${baseColor[0]},${baseColor[1]},${baseColor[2]},${strokeAlpha.toFixed(3)})`;
        ctx.stroke();
        ctx.restore();

        // Tile symbol + atomic number
        if (cellW >= 22) {
          const textAlpha = 0.16 + eqLit * 0.26 + ig * 0.65;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = ig > 0.35
            ? `rgba(255,255,255,${Math.min(1, textAlpha).toFixed(3)})`
            : `rgba(${Math.min(255, baseColor[0] + 90)},${Math.min(255, baseColor[1] + 90)},${Math.min(255, baseColor[2] + 90)},${textAlpha.toFixed(3)})`;
          ctx.font = `700 ${Math.max(8, Math.round(dw * 0.36))}px "Syne", "Plus Jakarta Sans", sans-serif`;
          ctx.fillText(el.symbol, tileCx, tileCy + dh * 0.04);

          if (cellW >= 34) {
            ctx.font = `500 ${Math.max(6, Math.round(dw * 0.17))}px "JetBrains Mono", monospace`;
            ctx.textAlign = 'left';
            ctx.fillStyle = `rgba(255,255,255,${(0.14 + ig * 0.55).toFixed(3)})`;
            ctx.fillText(String(el.number), dx + dw * 0.12, dy + dh * 0.2);
          }
        }
      }

      // Layer 2.5: Curved Quantum Energy Arcs from Ignited Tiles to Center Atomic Core
      ctx.globalCompositeOperation = 'lighter';
      for (const ip of ignitedPositions) {
        const arcGrad = ctx.createLinearGradient(ip.x, ip.y, cx, cy);
        arcGrad.addColorStop(0, `rgba(${aRgb[0]},${aRgb[1]},${aRgb[2]},${(ip.level * 0.72).toFixed(3)})`);
        arcGrad.addColorStop(0.5, `rgba(${pRgb[0]},${pRgb[1]},${pRgb[2]},${(ip.level * 0.42).toFixed(3)})`);
        arcGrad.addColorStop(1, 'rgba(255,255,255,0)');

        const mx = (ip.x + cx) * 0.5 + (ip.y - cy) * 0.18;
        const my = (ip.y + cy) * 0.5 - (ip.x - cx) * 0.18;

        ctx.strokeStyle = arcGrad;
        ctx.lineWidth = 1.4 + ip.level * 1.4 + bp * 0.8;
        ctx.beginPath();
        ctx.moveTo(ip.x, ip.y);
        ctx.quadraticCurveTo(mx, my, cx, cy);
        ctx.stroke();
      }

      // Layer 3: 3D-Projected Bohr Atomic Orbitals centered behind the active lyric
      const activeEl = primaryElementRef.current;
      const shells = getElectronShells(activeEl.number);
      const visibleShells = Math.min(4, Math.max(3, shells.length));
      const baseOrbitR = Math.min(w, h) * (0.21 + bp * 0.032);

      for (let s = 0; s < visibleShells; s++) {
        const rx = baseOrbitR * (0.72 + s * 0.27);
        const ry = rx * (0.34 + (s % 2) * 0.1);
        const tilt = (s / visibleShells) * Math.PI + t * (0.14 + (s % 2 === 0 ? 0.07 : -0.06));
        const col = cols[s % cols.length];

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tilt);

        ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${(0.2 + bp * 0.22 + highE * 0.12).toFixed(3)})`;
        ctx.lineWidth = 1.2 + bp * 0.6;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Zipping electrons with comet tails
        const eCount = Math.min(4, Math.max(1, Math.ceil((shells[s] ?? 2) / 3)));
        const speed = (0.75 + (visibleShells - s) * 0.35) * (s % 2 === 0 ? 1 : -1) * (1 + bp * 0.45);
        for (let e = 0; e < eCount; e++) {
          const theta = t * speed + (e / eCount) * Math.PI * 2 + s * 1.1;
          const ex = Math.cos(theta) * rx;
          const ey = Math.sin(theta) * ry;
          const prevTheta = theta - 0.38 * Math.sign(speed);
          const px = Math.cos(prevTheta) * rx;
          const py = Math.sin(prevTheta) * ry;

          const tail = ctx.createLinearGradient(px, py, ex, ey);
          tail.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},0)`);
          tail.addColorStop(1, `rgba(255,255,255,${(0.75 + bp * 0.25).toFixed(3)})`);
          ctx.strokeStyle = tail;
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(ex, ey);
          ctx.stroke();

          ctx.fillStyle = '#ffffff';
          ctx.shadowColor = `rgba(${col[0]},${col[1]},${col[2]},0.95)`;
          ctx.shadowBlur = 12;
          ctx.beginPath();
          ctx.arc(ex, ey, 2.8 + bp * 1.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
        }

        ctx.restore();
      }

      // Quantum Shockwave Rings
      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.r += sw.speed * dt;
        const frac = sw.r / sw.maxR;
        if (frac >= 1) {
          shockwaves.splice(i, 1);
          continue;
        }
        const fade = (1 - frac) * (1 - frac);
        const col = cols[sw.colorSlot];
        ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${(sw.alpha * fade).toFixed(3)})`;
        ctx.lineWidth = sw.lineW * (1 - frac * 0.5);
        ctx.beginPath();
        ctx.arc(cx, cy, sw.r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Radial Atomic Spark Bursts
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          sparks.splice(i, 1);
          continue;
        }
        const prevX = sp.x;
        const prevY = sp.y;
        sp.vx *= Math.exp(-3.0 * dt);
        sp.vy *= Math.exp(-3.0 * dt);
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        const f = 1 - sp.life / sp.maxLife;
        const col = cols[sp.colorSlot];
        ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${(f * 0.85).toFixed(3)})`;
        ctx.lineWidth = sp.size * f;
        ctx.beginPath();
        ctx.moveTo(prevX, prevY);
        ctx.lineTo(sp.x, sp.y);
        ctx.stroke();
      }

      // Layer 4: Subtle Floating Micro-Atoms
      for (let i = 0; i < microAtoms.length; i++) {
        const ma = microAtoms[i];
        ma.y -= ma.vy * dt * (rm ? 0.12 : 1 + midE * 0.6);
        if (ma.y < -0.02) {
          ma.y = 1.02;
          ma.x = Math.random();
        }
        const mx = ma.x * w + Math.sin(t * 1.1 + ma.drift) * 14;
        const my = ma.y * h;
        const tw = 0.55 + 0.45 * Math.sin(t * 2 + ma.phase);
        const col = cols[ma.colorSlot];
        ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${(ma.alpha * tw * (0.7 + highE * 0.45)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(mx, my, ma.size * (1 + bp * 0.25), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalCompositeOperation = 'source-over';
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [performanceMode]);

  const primaryHex = palette.primary || '#8b5cf6';
  const accentHex = palette.accent || '#fb7185';

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#04040a] select-none">
      {/* Full-Viewport 60fps Live Audio-Reactive 118-Tile Matrix + 3D Bohr Orbitals */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 block h-full w-full"
      />

      {/* Focused Radial Contrast Scrim Behind Active Lyric */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 68% 36% at 50% 47%, rgba(4,4,10,0.74) 0%, rgba(4,4,10,0.34) 55%, transparent 100%)',
        }}
      />

      {/* Foreground Stage: Currently Playing Lyric ONLY, Fused with Glowing Element Tiles */}
      <div className="pointer-events-none relative z-10 flex h-full w-full flex-col items-center justify-center px-8 sm:px-16 pt-16 pb-36 text-center">
        <AnimatePresence mode="wait">
          <motion.div
            key={`${track?.id ?? 'none'}-${activeIndex}`}
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="flex max-w-4xl flex-col items-center justify-center gap-4"
          >
            {/* Hero Signature Element Tile for non-Latin / unmatched lyrics */}
            {fused.fallbackElement && (
              <div
                className="relative flex h-20 w-20 flex-col items-center justify-center rounded-2xl border backdrop-blur-md"
                style={{
                  borderColor: `${accentHex}cc`,
                  background: `linear-gradient(145deg, ${primaryHex}38, rgba(8,8,18,0.86))`,
                  boxShadow: `0 0 28px ${primaryHex}55, inset 0 1px 0 rgba(255,255,255,0.28)`,
                }}
              >
                <span className="absolute top-1.5 left-2 font-mono text-[9px] font-medium text-white/65">
                  {fused.fallbackElement.number}
                </span>
                <span className="font-display text-3xl font-extrabold leading-none text-white">
                  {fused.fallbackElement.symbol}
                </span>
                <span className="mt-0.5 text-[8px] font-semibold tracking-wider text-white/70 uppercase truncate max-w-[68px]">
                  {fused.fallbackElement.name}
                </span>
                <span className="font-mono text-[7px] text-white/45">
                  {fused.fallbackElement.mass}
                </span>
              </div>
            )}

            {/* Current Lyric Line with Inline Breaking-Bad Style Periodic Element Tiles */}
            {activeText && (
              <div
                className="font-display text-3xl sm:text-5xl md:text-[3.15rem] font-bold leading-[1.32] tracking-tight text-white"
                style={{
                  textShadow: `0 2px 10px rgba(0,0,0,0.95), 0 0 24px ${primaryHex}66`,
                }}
              >
                {fused.wordSegments.map((word) => (
                  <span key={word.key} className="inline whitespace-pre-wrap">
                    {word.segments.map((seg, si) => {
                      if (seg.type === 'text') {
                        return <span key={si}>{seg.text}</span>;
                      }
                      const el = seg.element;
                      return (
                        <span
                          key={si}
                          className="relative inline-flex flex-col items-center justify-center align-middle mx-[0.07em] -translate-y-[0.05em] min-w-[1.22em] rounded-xl border px-[0.26em] py-[0.1em] backdrop-blur-md"
                          style={{
                            borderColor: `${accentHex}d9`,
                            background: `linear-gradient(145deg, ${primaryHex}4d, rgba(10,10,22,0.88))`,
                            boxShadow: `0 0 22px ${primaryHex}66, inset 0 1px 0 rgba(255,255,255,0.32)`,
                            textShadow: 'none',
                          }}
                        >
                          <span className="font-mono text-[0.22em] leading-none font-semibold text-white/75 self-start mb-[0.06em]">
                            {el.number}
                          </span>
                          <span className="text-[0.86em] leading-[0.95] font-extrabold tracking-tight text-white">
                            {seg.text}
                          </span>
                          <span className="font-sans text-[0.18em] leading-none font-semibold uppercase tracking-[0.08em] text-white/70 mt-[0.14em] max-w-[6.2em] truncate">
                            {el.name}
                          </span>
                        </span>
                      );
                    })}
                  </span>
                ))}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
});
