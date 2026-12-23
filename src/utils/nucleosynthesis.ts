import type { LyricLine } from '@/types/cleflyric';
import type { Rgb } from '@/utils/edgeLight';
import {
  buildLineTimings,
  splitLyricTokens,
} from '@/utils/lyricTimeline';
import {
  type ChemicalElement,
  ELEMENT_BY_LOWER,
  ELEMENTS,
  getCategoryGlowRgb,
  hashString,
} from '@/utils/periodicElements';

export type ElementArchetype =
  | 'noble-gas'
  | 'alkali'
  | 'metal'
  | 'radioactive'
  | 'gas-cloud'
  | 'dark-matter';

export type WordPacing = 'quick' | 'normal' | 'held';

export type WordLifePhase = 'forge' | 'live' | 'decay' | 'gap';

export type NucleoSegment =
  | {
      kind: 'element';
      text: string;
      element: ChemicalElement;
      archetype: ElementArchetype;
    }
  | {
      kind: 'dark-matter';
      text: string;
    }
  | {
      kind: 'unicode-word';
      text: string;
    }
  | {
      kind: 'punct';
      text: string;
    };

export interface NucleoWord {
  wordIndex: number;
  lineIndex: number;
  lineText: string;
  raw: string;
  cleaned: string;
  segments: NucleoSegment[];
  elements: ChemicalElement[];
  primaryElement: ChemicalElement;
  primaryArchetype: ElementArchetype;
  /** True when mapped deterministically via stellar fusion resonance rather than direct Latin spelling. */
  isResonantMatch: boolean;
  /** Sleek poetic fusion stage label (e.g. "STELLAR CORE · H → He" or archetype label). */
  fusionStageLabel: string;
  /** True when the word contains non-ASCII script (Devanagari, Japanese, Korean, Arabic, etc.). */
  hasNonLatin: boolean;
  startMs: number;
  endMs: number;
  durationMs: number;
  forgeLeadMs: number;
  forgeStartMs: number;
  decayDurationMs: number;
  decayStartMs: number;
  pacing: WordPacing;
  isChorus: boolean;
}

export interface NucleosynthesisTimeline {
  words: NucleoWord[];
  totalDurationMs: number;
  isStandby: boolean;
}

export interface NucleoEvaluation {
  word: NucleoWord | null;
  wordIndex: number;
  nextWord: NucleoWord | null;
  lineIndex: number;
  lineText: string;
  phase: WordLifePhase;
  /** 0 -> 1 during forge; hits 1.0 right at word.startMs */
  forgeProgress: number;
  /** 0 -> 1 across live hold window */
  liveProgress: number;
  /** 0 -> 1 across decay shatter window */
  decayProgress: number;
  isInstrumentalGap: boolean;
  isSongEnd: boolean;
}

interface FusionChainEntry {
  atomicNumber: number;
  label: string;
}

const STELLAR_FUSION_CHAIN: readonly FusionChainEntry[] = [
  { atomicNumber: 1, label: 'STELLAR CORE · H → He' },
  { atomicNumber: 2, label: 'PROTON CHAIN · H → He' },
  { atomicNumber: 6, label: 'TRIPLE-ALPHA · He → C' },
  { atomicNumber: 7, label: 'CNO CYCLE · C → N' },
  { atomicNumber: 8, label: 'CARBON FUSION · C → O' },
  { atomicNumber: 10, label: 'NEON SHELL · O → Ne' },
  { atomicNumber: 12, label: 'NEON BURN · Ne → Mg' },
  { atomicNumber: 14, label: 'OXYGEN SHELL · O → Si' },
  { atomicNumber: 16, label: 'SILICON BURN · Si → S' },
  { atomicNumber: 18, label: 'ALPHA CAPTURE · S → Ar' },
  { atomicNumber: 20, label: 'ALPHA LADDER · Ar → Ca' },
  { atomicNumber: 22, label: 'DEEP CORE · Ca → Ti' },
  { atomicNumber: 26, label: 'IRON CORE · Si → Fe' },
  { atomicNumber: 28, label: 'QUASI-EQ · Fe → Ni' },
  { atomicNumber: 29, label: 'NEUTRON CAPTURE · Fe → Cu' },
  { atomicNumber: 36, label: 'S-PROCESS · Kr' },
  { atomicNumber: 47, label: 'R-PROCESS · Ag' },
  { atomicNumber: 54, label: 'SUPERNOVA · Xe' },
  { atomicNumber: 78, label: 'NEUTRON MERGER · Pt' },
  { atomicNumber: 79, label: 'SUPERNOVA · Fe → Au' },
];

const GROUP_1_ALKALI = new Set([3, 11, 19, 37, 55, 87]);
const POST_TRANSITION_METALS = new Set([13, 31, 49, 50, 81, 82, 83]);

const NOBLE_GAS_SPECTRAL_RGB: Record<number, Rgb> = {
  2: [255, 214, 138], // He: warm gold
  10: [255, 88, 42],  // Ne: vivid red-orange
  18: [176, 102, 255], // Ar: luminous violet
  36: [176, 232, 255], // Kr: ice-cyan
  54: [68, 196, 255], // Xe: electric blue
  86: [248, 76, 108], // Rn: crimson
  118: [236, 128, 252], // Og: plasma magenta
};

const EDGE_STRIP_RE =
  /^[()[\]{}.,;:"'“”‘’…—–|।॥!?\u200B-\u200D\uFEFF]+|[()[\]{}.,;:"'“”‘’…—–|।॥!?\u200B-\u200D\uFEFF]+$/g;
const WRAP_PUNCT_CHAR_RE = /[()[\]{}.,;:"'“”‘’…—–|।॥!?]/;
const ASCII_LETTER_RE = /[A-Za-z]/;
const NON_ASCII_RE = /[^\x20-\x7E]/;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function blendRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

/**
 * Strip stray outer punctuation and brackets like `(भाई`, `फोटो,`, `[shine]` while
 * preserving internal apostrophes, hyphens, and Devanagari combining matras.
 */
export function cleanDisplayToken(raw: string): string {
  return raw.replace(EDGE_STRIP_RE, '').trim();
}

export function classifyArchetype(el: ChemicalElement): ElementArchetype {
  if (el.number >= 84 || el.number === 43 || el.number === 61) return 'radioactive';
  if (el.category === 'noble-gas') return 'noble-gas';
  if (GROUP_1_ALKALI.has(el.number)) return 'alkali';
  if (
    el.category === 'transition-metal' ||
    el.category === 'alkali-metal' ||
    el.category === 'lanthanide' ||
    el.category === 'actinide' ||
    POST_TRANSITION_METALS.has(el.number)
  ) {
    return 'metal';
  }
  return 'gas-cloud';
}

export function getArchetypeLabel(archetype: ElementArchetype): string {
  switch (archetype) {
    case 'noble-gas':
      return 'NOBLE DISCHARGE';
    case 'alkali':
      return 'ALKALI IGNITION';
    case 'metal':
      return 'LIQUID METAL';
    case 'radioactive':
      return 'RADIOACTIVE';
    case 'dark-matter':
      return 'STELLAR CORE';
    case 'gas-cloud':
    default:
      return 'IONIZED GAS';
  }
}

/** Harmoniously blend any RGB value with the active track palette. */
export function blendWithSongPalette(rgb: Rgb, paletteRgb: Rgb, songWeight = 0.42): Rgb {
  return blendRgb(rgb, paletteRgb, clamp(songWeight, 0, 1));
}

export function getSpectralEmissionRgb(
  el: ChemicalElement,
  paletteRgb: Rgb,
  accentRgb?: Rgb
): Rgb {
  const archetype = classifyArchetype(el);
  let base: Rgb;
  if (archetype === 'noble-gas') {
    base = NOBLE_GAS_SPECTRAL_RGB[el.number] ?? [168, 130, 255];
    return blendRgb(base, paletteRgb, 0.22);
  }
  if (archetype === 'radioactive') {
    base = blendRgb([64, 255, 178], [40, 224, 255], (el.number % 7) / 6);
    return blendRgb(base, paletteRgb, 0.26);
  }
  if (archetype === 'alkali') {
    base = blendRgb([255, 184, 82], [255, 108, 62], ((el.number * 3) % 10) / 10);
    return blendRgb(base, accentRgb ?? paletteRgb, 0.28);
  }
  if (archetype === 'metal') {
    base = blendRgb([214, 228, 255], accentRgb ?? paletteRgb, 0.36);
    return blendRgb(base, paletteRgb, 0.25);
  }
  return getCategoryGlowRgb(el.category, paletteRgb, accentRgb ?? [108, 218, 255]);
}

/**
 * Deterministically map any non-Latin or unmatched word to a living stellar
 * nucleosynthesis element and poetic fusion stage label so every language
 * (Hindi / Devanagari, Japanese, Korean, Arabic, etc.) gets rich fusion visuals.
 */
export function resolveResonantStellarElement(
  cleanedWord: string,
  wordIndex: number
): { element: ChemicalElement; fusionStageLabel: string } {
  const seed = hashString(cleanedWord.normalize('NFC'));
  const idx = (seed + Math.max(0, wordIndex) * 3) % STELLAR_FUSION_CHAIN.length;
  const entry = STELLAR_FUSION_CHAIN[idx];
  const element = ELEMENTS[entry.atomicNumber - 1] ?? ELEMENTS[0];
  return {
    element,
    fusionStageLabel: entry.label,
  };
}

interface DpState {
  covered: number;
  twoLetter: number;
  tiles: number;
  choice: -1 | 1 | 2;
  element: ChemicalElement | null;
}

function isBetterState(a: DpState, b: DpState): boolean {
  if (a.covered !== b.covered) return a.covered > b.covered;
  if (a.twoLetter !== b.twoLetter) return a.twoLetter > b.twoLetter;
  return a.tiles < b.tiles;
}

function solveAlphaRunDP(raw: string): NucleoSegment[] {
  const lower = raw.toLowerCase();
  const n = lower.length;
  const dp: DpState[] = new Array(n + 1);
  dp[n] = { covered: 0, twoLetter: 0, tiles: 0, choice: -1, element: null };

  for (let i = n - 1; i >= 0; i--) {
    const skipNext = dp[i + 1];
    let best: DpState = {
      covered: skipNext.covered,
      twoLetter: skipNext.twoLetter,
      tiles: skipNext.tiles,
      choice: -1,
      element: null,
    };

    const el1 = ELEMENT_BY_LOWER.get(lower[i]);
    if (el1) {
      const next = dp[i + 1];
      const cand: DpState = {
        covered: 1 + next.covered,
        twoLetter: next.twoLetter,
        tiles: 1 + next.tiles,
        choice: 1,
        element: el1,
      };
      if (isBetterState(cand, best)) best = cand;
    }

    if (i + 2 <= n) {
      const el2 = ELEMENT_BY_LOWER.get(lower.slice(i, i + 2));
      if (el2) {
        const next = dp[i + 2];
        const cand: DpState = {
          covered: 2 + next.covered,
          twoLetter: 1 + next.twoLetter,
          tiles: 1 + next.tiles,
          choice: 2,
          element: el2,
        };
        if (isBetterState(cand, best)) best = cand;
      }
    }

    dp[i] = best;
  }

  const out: NucleoSegment[] = [];
  let cursor = 0;
  let darkBuf = '';

  const flushDark = () => {
    if (darkBuf.length > 0) {
      out.push({ kind: 'dark-matter', text: darkBuf });
      darkBuf = '';
    }
  };

  while (cursor < n) {
    const st = dp[cursor];
    if (st.choice === 2 && st.element) {
      flushDark();
      out.push({
        kind: 'element',
        text: raw.slice(cursor, cursor + 2),
        element: st.element,
        archetype: classifyArchetype(st.element),
      });
      cursor += 2;
    } else if (st.choice === 1 && st.element) {
      flushDark();
      out.push({
        kind: 'element',
        text: raw.slice(cursor, cursor + 1),
        element: st.element,
        archetype: classifyArchetype(st.element),
      });
      cursor += 1;
    } else {
      darkBuf += raw[cursor];
      cursor += 1;
    }
  }
  flushDark();

  return out;
}

/**
 * O(n) dynamic programming splitter that decomposes ASCII letter runs into
 * chemical element symbols maximizing total covered letters, while keeping
 * non-Latin / Devanagari / CJK / Arabic words intact as `unicode-word` segments.
 */
export function splitWordOptimalDP(word: string): {
  segments: NucleoSegment[];
  elements: ChemicalElement[];
  hasNonLatin: boolean;
} {
  const segments: NucleoSegment[] = [];
  const elements: ChemicalElement[] = [];
  const hasNonLatin = NON_ASCII_RE.test(word);

  let i = 0;
  while (i < word.length) {
    const ch = word[i];
    if (ASCII_LETTER_RE.test(ch)) {
      const start = i;
      while (i < word.length && ASCII_LETTER_RE.test(word[i])) i++;
      const runSegments = solveAlphaRunDP(word.slice(start, i));
      for (const seg of runSegments) {
        segments.push(seg);
        if (seg.kind === 'element') elements.push(seg.element);
      }
    } else if (word.charCodeAt(i) > 127 && !WRAP_PUNCT_CHAR_RE.test(ch)) {
      const start = i;
      while (
        i < word.length &&
        word.charCodeAt(i) > 127 &&
        !WRAP_PUNCT_CHAR_RE.test(word[i]) &&
        !/\s/.test(word[i])
      ) {
        i++;
      }
      segments.push({ kind: 'unicode-word', text: word.slice(start, i) });
    } else {
      const start = i;
      while (
        i < word.length &&
        !ASCII_LETTER_RE.test(word[i]) &&
        (word.charCodeAt(i) <= 127 || WRAP_PUNCT_CHAR_RE.test(word[i]))
      ) {
        i++;
      }
      const chunk = word.slice(start, i);
      if (chunk.trim().length > 0) {
        segments.push({ kind: 'punct', text: chunk });
      }
    }
  }

  return { segments, elements, hasNonLatin };
}

function archetypePriority(archetype: ElementArchetype): number {
  switch (archetype) {
    case 'noble-gas':
      return 5;
    case 'radioactive':
      return 4;
    case 'alkali':
      return 3;
    case 'metal':
      return 2;
    case 'gas-cloud':
      return 1;
    case 'dark-matter':
    default:
      return 0;
  }
}

export function choosePrimaryElement(segments: NucleoSegment[]): ChemicalElement | null {
  let bestEl: ChemicalElement | null = null;
  let bestScore = -1;

  for (const seg of segments) {
    if (seg.kind !== 'element') continue;
    const isTwoLetter = seg.element.symbol.length === 2 ? 1 : 0;
    const score =
      archetypePriority(seg.archetype) * 10 +
      isTwoLetter * 4 +
      (seg.element.shells.length >= 2 ? 2 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestEl = seg.element;
    }
  }

  return bestEl;
}

function normalizeLineKey(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}\s]+/gu, '').replace(/\s+/g, ' ').trim();
}

function createWordTiming(
  base: {
    wordIndex: number;
    lineIndex: number;
    lineText: string;
    raw: string;
    cleaned: string;
    startMs: number;
    endMs: number;
    isChorus: boolean;
  },
  prevEndFloorMs: number
): NucleoWord {
  const { segments, elements, hasNonLatin } = splitWordOptimalDP(base.cleaned);
  const directPrimary = choosePrimaryElement(segments);

  let primaryElement: ChemicalElement;
  let isResonantMatch = false;
  let fusionStageLabel: string;

  if (directPrimary) {
    primaryElement = directPrimary;
    fusionStageLabel = getArchetypeLabel(classifyArchetype(directPrimary));
  } else {
    const resonant = resolveResonantStellarElement(base.cleaned, base.wordIndex);
    primaryElement = resonant.element;
    fusionStageLabel = resonant.fusionStageLabel;
    isResonantMatch = true;
  }

  const primaryArchetype = classifyArchetype(primaryElement);

  const durationMs = Math.max(120, base.endMs - base.startMs);
  const pacing: WordPacing =
    durationMs < 420 ? 'quick' : durationMs >= 1200 ? 'held' : 'normal';

  const forgeLeadMs =
    pacing === 'quick'
      ? clamp(durationMs * 0.28, 95, 190)
      : pacing === 'held'
        ? clamp(durationMs * 0.32, 260, 440)
        : clamp(durationMs * 0.34, 160, 340);

  const forgeStartMs = Math.max(prevEndFloorMs, Math.max(0, base.startMs - forgeLeadMs));

  const decayDurationMs =
    pacing === 'quick'
      ? clamp(durationMs * 0.26, 90, 170)
      : pacing === 'held'
        ? clamp(durationMs * 0.22, 220, 380)
        : clamp(durationMs * 0.24, 150, 280);

  const minLiveMs = Math.min(durationMs * 0.55, 160);
  const decayStartMs = Math.max(base.startMs + minLiveMs, base.endMs - decayDurationMs);

  return {
    wordIndex: base.wordIndex,
    lineIndex: base.lineIndex,
    lineText: base.lineText,
    raw: base.raw,
    cleaned: base.cleaned,
    segments,
    elements,
    primaryElement,
    primaryArchetype,
    isResonantMatch,
    fusionStageLabel,
    hasNonLatin,
    startMs: base.startMs,
    endMs: base.endMs,
    durationMs,
    forgeLeadMs: Math.max(0, base.startMs - forgeStartMs),
    forgeStartMs,
    decayDurationMs: Math.max(60, base.endMs - decayStartMs),
    decayStartMs,
    pacing,
    isChorus: base.isChorus,
  };
}

export function buildNucleosynthesisTimeline(
  lines: LyricLine[],
  isSynced: boolean,
  trackDurationMs: number
): NucleosynthesisTimeline {
  const timedLines = buildLineTimings(lines, isSynced, trackDurationMs);
  if (timedLines.length === 0) {
    return { words: [], totalDurationMs: Math.max(1000, trackDurationMs), isStandby: false };
  }

  const freq = new Map<string, number>();
  for (const line of timedLines) {
    const key = normalizeLineKey(line.text);
    if (!key) continue;
    freq.set(key, (freq.get(key) ?? 0) + 1);
  }

  const words: NucleoWord[] = [];
  let prevFloorMs = 0;

  for (const line of timedLines) {
    const rawTokens = splitLyricTokens(line.text);
    const tokens = rawTokens
      .map((raw) => ({ raw, cleaned: cleanDisplayToken(raw) }))
      .filter((t) => t.cleaned.length > 0);
    if (tokens.length === 0) continue;

    const key = normalizeLineKey(line.text);
    const count = freq.get(key) ?? 0;
    const isChorus = key.length >= 8 ? count >= 2 : count >= 3;

    // Weight words by grapheme length + punctuation pause for natural line spread
    const weights = tokens.map((tok) => {
      const hasPausePunct = /[,.;:!?—–।॥-]$/.test(tok.raw);
      return Math.max(2, tok.cleaned.length) + (hasPausePunct ? 2.2 : 0);
    });
    const totalWeight = weights.reduce((sum, w) => sum + w, 0) || tokens.length;

    const lineStart = line.startMs;
    const lineDuration = Math.max(240 * tokens.length, line.durationMs);
    let cursorMs = lineStart;

    for (let i = 0; i < tokens.length; i++) {
      const shareMs =
        i === tokens.length - 1
          ? Math.max(160, lineStart + line.durationMs - cursorMs)
          : Math.max(160, (weights[i] / totalWeight) * lineDuration);

      const startMs = cursorMs;
      const endMs =
        i === tokens.length - 1
          ? Math.max(startMs + 180, lineStart + line.durationMs)
          : Math.min(lineStart + Math.max(line.durationMs, lineDuration), startMs + shareMs);

      const word = createWordTiming(
        {
          wordIndex: words.length,
          lineIndex: line.lineIndex,
          lineText: line.text,
          raw: tokens[i].raw,
          cleaned: tokens[i].cleaned,
          startMs,
          endMs,
          isChorus,
        },
        prevFloorMs
      );
      words.push(word);
      prevFloorMs = Math.max(prevFloorMs, word.startMs + 40);
      cursorMs = endMs;
    }
  }

  const lastEnd = words.length > 0 ? words[words.length - 1].endMs : 0;
  return {
    words,
    totalDurationMs: Math.max(trackDurationMs || 0, lastEnd + 1000),
    isStandby: false,
  };
}

export function evaluateNucleosynthesisTimeline(
  timeline: NucleosynthesisTimeline,
  effectiveMs: number
): NucleoEvaluation {
  const { words } = timeline;
  if (words.length === 0) {
    return {
      word: null,
      wordIndex: -1,
      nextWord: null,
      lineIndex: -1,
      lineText: '',
      phase: 'gap',
      forgeProgress: 0,
      liveProgress: 0,
      decayProgress: 0,
      isInstrumentalGap: true,
      isSongEnd: false,
    };
  }

  const first = words[0];
  const last = words[words.length - 1];

  if (effectiveMs < first.forgeStartMs) {
    return {
      word: null,
      wordIndex: -1,
      nextWord: first,
      lineIndex: -1,
      lineText: '',
      phase: 'gap',
      forgeProgress: 0,
      liveProgress: 0,
      decayProgress: 0,
      isInstrumentalGap: first.startMs - effectiveMs > 2200,
      isSongEnd: false,
    };
  }

  if (effectiveMs > last.endMs) {
    return {
      word: last,
      wordIndex: last.wordIndex,
      nextWord: null,
      lineIndex: last.lineIndex,
      lineText: last.lineText,
      phase: 'gap',
      forgeProgress: 1,
      liveProgress: 1,
      decayProgress: 1,
      isInstrumentalGap: false,
      isSongEnd: effectiveMs - last.endMs > 600,
    };
  }

  let lo = 0;
  let hi = words.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (words[mid].startMs <= effectiveMs) {
      idx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  const candidateNext = idx + 1 < words.length ? words[idx + 1] : null;
  if (idx === -1) {
    if (candidateNext && effectiveMs >= candidateNext.forgeStartMs) {
      const span = Math.max(1, candidateNext.startMs - candidateNext.forgeStartMs);
      return {
        word: candidateNext,
        wordIndex: candidateNext.wordIndex,
        nextWord: words[candidateNext.wordIndex + 1] ?? null,
        lineIndex: candidateNext.lineIndex,
        lineText: candidateNext.lineText,
        phase: 'forge',
        forgeProgress: clamp((effectiveMs - candidateNext.forgeStartMs) / span, 0, 1),
        liveProgress: 0,
        decayProgress: 0,
        isInstrumentalGap: false,
        isSongEnd: false,
      };
    }
    return {
      word: null,
      wordIndex: -1,
      nextWord: candidateNext,
      lineIndex: -1,
      lineText: '',
      phase: 'gap',
      forgeProgress: 0,
      liveProgress: 0,
      decayProgress: 0,
      isInstrumentalGap: true,
      isSongEnd: false,
    };
  }

  const current = words[idx];

  if (effectiveMs > current.endMs) {
    if (candidateNext && effectiveMs >= candidateNext.forgeStartMs) {
      const span = Math.max(1, candidateNext.startMs - candidateNext.forgeStartMs);
      return {
        word: candidateNext,
        wordIndex: candidateNext.wordIndex,
        nextWord: words[candidateNext.wordIndex + 1] ?? null,
        lineIndex: candidateNext.lineIndex,
        lineText: candidateNext.lineText,
        phase: 'forge',
        forgeProgress: clamp((effectiveMs - candidateNext.forgeStartMs) / span, 0, 1),
        liveProgress: 0,
        decayProgress: 0,
        isInstrumentalGap: false,
        isSongEnd: false,
      };
    }
    const gapLen = candidateNext ? candidateNext.startMs - current.endMs : 0;
    return {
      word: null,
      wordIndex: -1,
      nextWord: candidateNext,
      lineIndex: current.lineIndex,
      lineText: current.lineText,
      phase: 'gap',
      forgeProgress: 0,
      liveProgress: 0,
      decayProgress: 0,
      isInstrumentalGap: gapLen > 2400,
      isSongEnd: false,
    };
  }

  if (
    candidateNext &&
    effectiveMs >= candidateNext.forgeStartMs &&
    effectiveMs >= current.decayStartMs + current.decayDurationMs * 0.45
  ) {
    const span = Math.max(1, candidateNext.startMs - candidateNext.forgeStartMs);
    return {
      word: candidateNext,
      wordIndex: candidateNext.wordIndex,
      nextWord: words[candidateNext.wordIndex + 1] ?? null,
      lineIndex: candidateNext.lineIndex,
      lineText: candidateNext.lineText,
      phase: 'forge',
      forgeProgress: clamp((effectiveMs - candidateNext.forgeStartMs) / span, 0, 1),
      liveProgress: 0,
      decayProgress: 0,
      isInstrumentalGap: false,
      isSongEnd: false,
    };
  }

  if (effectiveMs >= current.decayStartMs) {
    const decayProgress = clamp(
      (effectiveMs - current.decayStartMs) / Math.max(1, current.decayDurationMs),
      0,
      1
    );
    return {
      word: current,
      wordIndex: current.wordIndex,
      nextWord: candidateNext,
      lineIndex: current.lineIndex,
      lineText: current.lineText,
      phase: 'decay',
      forgeProgress: 1,
      liveProgress: 1,
      decayProgress,
      isInstrumentalGap: false,
      isSongEnd: false,
    };
  }

  const liveSpan = Math.max(1, current.decayStartMs - current.startMs);
  return {
    word: current,
    wordIndex: current.wordIndex,
    nextWord: candidateNext,
    lineIndex: current.lineIndex,
    lineText: current.lineText,
    phase: 'live',
    forgeProgress: 1,
    liveProgress: clamp((effectiveMs - current.startMs) / liveSpan, 0, 1),
    decayProgress: 0,
    isInstrumentalGap: false,
    isSongEnd: false,
  };
}

function buildCuratedTimeline(
  specs: Array<{ raw: string; line: string; durationMs: number; gapAfterMs: number; isChorus?: boolean }>
): NucleosynthesisTimeline {
  const words: NucleoWord[] = [];
  let cursorMs = 360;
  let prevFloorMs = 0;

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    const cleaned = cleanDisplayToken(spec.raw);
    if (!cleaned) continue;
    const startMs = cursorMs;
    const endMs = startMs + spec.durationMs;
    const word = createWordTiming(
      {
        wordIndex: words.length,
        lineIndex: i,
        lineText: spec.line,
        raw: spec.raw,
        cleaned,
        startMs,
        endMs,
        isChorus: Boolean(spec.isChorus),
      },
      prevFloorMs
    );
    words.push(word);
    prevFloorMs = word.endMs;
    cursorMs = endMs + spec.gapAfterMs;
  }

  return {
    words,
    totalDurationMs: cursorMs,
    isStandby: true,
  };
}

/** Curated looping English standby sequence when no track is playing. */
export const STANDBY_NUCLEO_TIMELINE: NucleosynthesisTimeline = buildCuratedTimeline([
  { raw: 'Oxygen', line: 'Breathing Oxygen inside a dying star', durationMs: 1850, gapAfterMs: 320 },
  { raw: 'Neon', line: 'Neon discharge glows across the void', durationMs: 1550, gapAfterMs: 280 },
  { raw: 'Cobalt', line: 'Forged from Cobalt and silent dust', durationMs: 1650, gapAfterMs: 300 },
  { raw: 'Shine', line: 'Watch every atom Shine at dawn', durationMs: 1350, gapAfterMs: 260 },
  { raw: 'Uranium', line: 'Heavy Uranium echoes through space', durationMs: 1950, gapAfterMs: 320 },
  { raw: 'Stars', line: 'We are made of ancient Stars', durationMs: 1600, gapAfterMs: 420, isChorus: true },
]);

/** Dev-only Hindi / Devanagari preview timeline (`?nucleoPreview=hindi`). */
export const DEV_HINDI_PREVIEW_TIMELINE: NucleosynthesisTimeline = buildCuratedTimeline([
  { raw: '(भाई', line: 'भाई तू जो पास है मेरे, सब कुछ ठीक लगता है', durationMs: 1700, gapAfterMs: 260 },
  { raw: 'तू', line: 'भाई तू जो पास है मेरे, सब कुछ ठीक लगता है', durationMs: 1400, gapAfterMs: 240 },
  { raw: 'है', line: 'तू ही है मेरी आख़िरी बात को समझने वाला', durationMs: 1450, gapAfterMs: 240 },
  { raw: 'फोटो,', line: 'पुरानी फोटो रख दिल के किसी कोने में तूने', durationMs: 1650, gapAfterMs: 260 },
  { raw: 'रख', line: 'पुरानी फोटो रख दिल के किसी कोने में तूने', durationMs: 1350, gapAfterMs: 220 },
  { raw: 'तूने', line: 'यादों को संभाल के रखा है तूने', durationMs: 1550, gapAfterMs: 260 },
  { raw: 'को', line: 'उस आख़िरी बात को फिर से सुन ले', durationMs: 1400, gapAfterMs: 280 },
  { raw: 'आख़िरी', line: 'ये है हमारी आख़िरी बात तारों के नीचे', durationMs: 1750, gapAfterMs: 340, isChorus: true },
]);
