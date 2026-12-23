import type { Rgb } from '@/utils/edgeLight';

export type ElementCategory =
  | 'noble-gas'
  | 'alkali-metal'
  | 'transition-metal'
  | 'nonmetal'
  | 'halogen'
  | 'lanthanide'
  | 'actinide'
  | 'metalloid';

export interface ChemicalElement {
  number: number;
  symbol: string;
  name: string;
  mass: string;
  col: number; // 0..17
  row: number; // 0..6 main, 7.45 lanthanides, 8.48 actinides
  category: ElementCategory;
  shells: number[];
  electronConfig: string;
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
LANTHANOIDS.forEach((sym, i) => COORDS_BY_SYMBOL.set(sym, { col: 2 + i, row: 7.45 }));
ACTINOIDS.forEach((sym, i) => COORDS_BY_SYMBOL.set(sym, { col: 2 + i, row: 8.48 }));

const NOBLE_GASES = new Set([2, 10, 18, 36, 54, 86, 118]);
const HALOGENS = new Set([9, 17, 35, 53, 85, 117]);
const METALLOIDS = new Set([5, 14, 32, 33, 51, 52, 84]);
const NONMETALS = new Set([1, 6, 7, 8, 15, 16, 34]);
const ALKALI_AND_ALKALINE = new Set([3, 4, 11, 12, 19, 20, 37, 38, 55, 56, 87, 88]);

function classifyElement(atomicNumber: number): ElementCategory {
  if (NOBLE_GASES.has(atomicNumber)) return 'noble-gas';
  if (HALOGENS.has(atomicNumber)) return 'halogen';
  if (NONMETALS.has(atomicNumber)) return 'nonmetal';
  if (METALLOIDS.has(atomicNumber)) return 'metalloid';
  if (atomicNumber >= 57 && atomicNumber <= 71) return 'lanthanide';
  if (atomicNumber >= 89 && atomicNumber <= 103) return 'actinide';
  if (ALKALI_AND_ALKALINE.has(atomicNumber)) return 'alkali-metal';
  return 'transition-metal';
}

const SUPERSCRIPTS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
function toSup(n: number): string {
  return String(n)
    .split('')
    .map((ch) => SUPERSCRIPTS[Number(ch)] ?? ch)
    .join('');
}

const SUBSHELLS: ReadonlyArray<[number, string, number]> = [
  [1, 's', 2],
  [2, 's', 2],
  [2, 'p', 6],
  [3, 's', 2],
  [3, 'p', 6],
  [4, 's', 2],
  [3, 'd', 10],
  [4, 'p', 6],
  [5, 's', 2],
  [4, 'd', 10],
  [5, 'p', 6],
  [6, 's', 2],
  [4, 'f', 14],
  [5, 'd', 10],
  [6, 'p', 6],
  [7, 's', 2],
  [5, 'f', 14],
  [6, 'd', 10],
  [7, 'p', 6],
];

const NOBLE_CORES: ReadonlyArray<{ z: number; label: string }> = [
  { z: 86, label: '[Rn]' },
  { z: 54, label: '[Xe]' },
  { z: 36, label: '[Kr]' },
  { z: 18, label: '[Ar]' },
  { z: 10, label: '[Ne]' },
];

function computeShellsAndConfig(atomicNumber: number): {
  shells: number[];
  electronConfig: string;
} {
  const shellCounts = new Array<number>(7).fill(0);
  const parts: Array<{ count: number; label: string; zEnd: number }> = [];

  let rem = Math.max(1, atomicNumber);
  let cumulative = 0;
  for (const [n, orb, cap] of SUBSHELLS) {
    if (rem <= 0) break;
    const take = Math.min(rem, cap);
    shellCounts[n - 1] += take;
    cumulative += take;
    parts.push({ count: take, label: `${n}${orb}${toSup(take)}`, zEnd: cumulative });
    rem -= take;
  }

  const shells = shellCounts.filter((c) => c > 0);

  let prefix = '';
  let startZ = 0;
  if (atomicNumber > 10) {
    const core = NOBLE_CORES.find((c) => atomicNumber > c.z);
    if (core) {
      prefix = `${core.label} `;
      startZ = core.z;
    }
  }

  const valence = parts
    .filter((p) => p.zEnd > startZ)
    .map((p) => p.label)
    .join(' ');

  return {
    shells: shells.length > 0 ? shells : [1],
    electronConfig: `${prefix}${valence}`.trim(),
  };
}

export const ELEMENTS: ChemicalElement[] = RAW_ELEMENTS.split('|').map((entry, idx) => {
  const atomicNumber = idx + 1;
  const [symbol, name, mass] = entry.split(' ');
  const coord = COORDS_BY_SYMBOL.get(symbol) ?? { col: idx % 18, row: Math.floor(idx / 18) };
  const { shells, electronConfig } = computeShellsAndConfig(atomicNumber);
  return {
    number: atomicNumber,
    symbol,
    name,
    mass,
    col: coord.col,
    row: coord.row,
    category: classifyElement(atomicNumber),
    shells,
    electronConfig,
  };
});

export const ELEMENT_BY_LOWER = new Map<string, ChemicalElement>();
ELEMENTS.forEach((el) => ELEMENT_BY_LOWER.set(el.symbol.toLowerCase(), el));

export function getCategoryLabel(category: ElementCategory): string {
  switch (category) {
    case 'noble-gas':
      return 'NOBLE GAS';
    case 'alkali-metal':
      return 'ALKALI METAL';
    case 'transition-metal':
      return 'TRANSITION METAL';
    case 'nonmetal':
      return 'NONMETAL';
    case 'halogen':
      return 'HALOGEN';
    case 'lanthanide':
      return 'LANTHANIDE';
    case 'actinide':
      return 'ACTINIDE';
    case 'metalloid':
    default:
      return 'METALLOID';
  }
}

function blendRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

/**
 * Category-specific glow signature harmoniously blended with the song's
 * vibrant primary & accent palette.
 */
export function getCategoryGlowRgb(
  category: ElementCategory,
  primary: Rgb,
  accent: Rgb
): Rgb {
  switch (category) {
    case 'noble-gas':
      return blendRgb(primary, [168, 85, 247], 0.42);
    case 'alkali-metal':
    case 'transition-metal':
      return blendRgb(accent, [125, 249, 255], 0.48);
    case 'nonmetal':
    case 'halogen':
      return blendRgb(primary, [103, 232, 249], 0.44);
    case 'lanthanide':
    case 'actinide':
      return blendRgb(accent, [244, 63, 142], 0.48);
    case 'metalloid':
    default:
      return blendRgb(primary, [52, 211, 153], 0.44);
  }
}

export function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h = Math.imul(h ^ input.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

export type WordSegment =
  | { type: 'text'; text: string }
  | { type: 'element'; text: string; element: ChemicalElement };

export function fuseWordWithElements(
  word: string,
  maxTiles: number
): {
  segments: WordSegment[];
  matched: ChemicalElement[];
} {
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
        break;
      }
    }
  }

  // Pass 2: Fall back to a 1-letter symbol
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
