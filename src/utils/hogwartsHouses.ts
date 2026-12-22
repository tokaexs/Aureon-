import type { HogwartsHouseId, HogwartsHouseOverride, TrackMetadata } from '@/types/cleflyric';

export type HogwartsHouseThemeStyle =
  | 'great-hall-flame'
  | 'black-lake-serpent'
  | 'astronomy-orrery'
  | 'herbology-sunlight';

export interface HogwartsHouseProfile {
  id: HogwartsHouseId;
  name: string;
  motto: string;
  element: string;
  commonRoom: string;
  wandCore: string;
  signatureSpell: string;
  incantations: readonly string[];
  themeStyle: HogwartsHouseThemeStyle;
  primary: string;
  primaryBright: string;
  secondary: string;
  accent: string;
  spellCore: string;
  spellGlow: string;
  bgTop: string;
  bgMid: string;
  bgBottom: string;
  borderRgba: string;
  pillBg: string;
  playBtnClass: string;
  badgeClass: string;
  rgbPrimary: [number, number, number];
  rgbSecondary: [number, number, number];
  rgbAccent: [number, number, number];
  rgbMagic: [number, number, number];
  rgbFlame: [number, number, number];
}

export const HOGWARTS_HOUSES: Record<HogwartsHouseId, HogwartsHouseProfile> = {
  gryffindor: {
    id: 'gryffindor',
    name: 'Gryffindor',
    motto: 'Where dwell the brave at heart',
    element: 'Fire',
    commonRoom: 'Gryffindor Tower Hearth',
    wandCore: 'Phoenix Feather',
    signatureSpell: 'Expecto Patronum',
    incantations: [
      'Expecto Patronum',
      'Incendio',
      'Lumos Maxima',
      'Protego',
      'Expelliarmus',
      'Stupefy',
    ],
    themeStyle: 'great-hall-flame',
    primary: '#B91C1C',
    primaryBright: '#EF4444',
    secondary: '#D97706',
    accent: '#FCD34D',
    spellCore: '#FEF3C7',
    spellGlow: 'rgba(252, 211, 77, 0.58)',
    bgTop: '#1A0507',
    bgMid: '#0E0406',
    bgBottom: '#060204',
    borderRgba: 'rgba(252, 211, 77, 0.36)',
    pillBg: 'rgba(69, 10, 10, 0.72)',
    playBtnClass: 'bg-red-700 border-amber-400/50 text-amber-50',
    badgeClass: 'border-amber-400/45 bg-red-900/55 text-amber-200',
    rgbPrimary: [239, 68, 68],
    rgbSecondary: [217, 119, 6],
    rgbAccent: [252, 211, 77],
    rgbMagic: [254, 240, 138],
    rgbFlame: [251, 146, 60],
  },
  slytherin: {
    id: 'slytherin',
    name: 'Slytherin',
    motto: 'Those cunning folk use any means',
    element: 'Water',
    commonRoom: 'The Black Lake Dungeon',
    wandCore: 'Dragon Heartstring',
    signatureSpell: 'Serpensortia',
    incantations: [
      'Serpensortia',
      'Nox',
      'Morsmordre',
      'Protego Maxima',
      'Revelio',
      'Finite Incantatem',
    ],
    themeStyle: 'black-lake-serpent',
    primary: '#047857',
    primaryBright: '#10B981',
    secondary: '#94A3B8',
    accent: '#34D399',
    spellCore: '#D1FAE5',
    spellGlow: 'rgba(52, 211, 153, 0.54)',
    bgTop: '#03140E',
    bgMid: '#040D0B',
    bgBottom: '#020606',
    borderRgba: 'rgba(52, 211, 153, 0.36)',
    pillBg: 'rgba(6, 46, 34, 0.74)',
    playBtnClass: 'bg-emerald-700 border-emerald-300/45 text-emerald-50',
    badgeClass: 'border-emerald-300/45 bg-emerald-950/60 text-emerald-200',
    rgbPrimary: [16, 185, 129],
    rgbSecondary: [148, 163, 184],
    rgbAccent: [52, 211, 153],
    rgbMagic: [167, 243, 208],
    rgbFlame: [110, 231, 183],
  },
  ravenclaw: {
    id: 'ravenclaw',
    name: 'Ravenclaw',
    motto: 'Wit beyond measure is man’s greatest treasure',
    element: 'Air',
    commonRoom: 'Astronomy Tower Sanctuary',
    wandCore: 'Thunderbird Tail',
    signatureSpell: 'Lumos Solem',
    incantations: [
      'Lumos Solem',
      'Wingardium Leviosa',
      'Alohomora',
      'Riddikulus',
      'Accio',
      'Reparo',
    ],
    themeStyle: 'astronomy-orrery',
    primary: '#1D4ED8',
    primaryBright: '#3B82F6',
    secondary: '#B45309',
    accent: '#93C5FD',
    spellCore: '#E0F2FE',
    spellGlow: 'rgba(147, 197, 253, 0.56)',
    bgTop: '#060D24',
    bgMid: '#040818',
    bgBottom: '#02040C',
    borderRgba: 'rgba(147, 197, 253, 0.36)',
    pillBg: 'rgba(15, 29, 72, 0.74)',
    playBtnClass: 'bg-blue-700 border-sky-300/45 text-sky-50',
    badgeClass: 'border-sky-300/45 bg-blue-950/60 text-sky-200',
    rgbPrimary: [59, 130, 246],
    rgbSecondary: [180, 83, 9],
    rgbAccent: [147, 197, 253],
    rgbMagic: [224, 242, 254],
    rgbFlame: [125, 211, 252],
  },
  hufflepuff: {
    id: 'hufflepuff',
    name: 'Hufflepuff',
    motto: 'Just and loyal, true and unafraid of toil',
    element: 'Earth',
    commonRoom: 'Herbology Conservatory',
    wandCore: 'Unicorn Hair',
    signatureSpell: 'Orchideous',
    incantations: [
      'Orchideous',
      'Herbivicus',
      'Lumos',
      'Aguamenti',
      'Episkey',
      'Expecto Patronum',
    ],
    themeStyle: 'herbology-sunlight',
    primary: '#CA8A04',
    primaryBright: '#FACC15',
    secondary: '#78350F',
    accent: '#FDE047',
    spellCore: '#FEF9C3',
    spellGlow: 'rgba(253, 224, 71, 0.55)',
    bgTop: '#171104',
    bgMid: '#0E0A03',
    bgBottom: '#060502',
    borderRgba: 'rgba(253, 224, 71, 0.38)',
    pillBg: 'rgba(54, 38, 6, 0.76)',
    playBtnClass: 'bg-amber-500 border-yellow-200/50 text-neutral-950',
    badgeClass: 'border-yellow-300/45 bg-amber-950/60 text-amber-200',
    rgbPrimary: [250, 204, 21],
    rgbSecondary: [120, 53, 15],
    rgbAccent: [253, 224, 71],
    rgbMagic: [254, 249, 195],
    rgbFlame: [251, 191, 36],
  },
};

export const HOGWARTS_HOUSE_LIST: readonly HogwartsHouseProfile[] = [
  HOGWARTS_HOUSES.gryffindor,
  HOGWARTS_HOUSES.slytherin,
  HOGWARTS_HOUSES.ravenclaw,
  HOGWARTS_HOUSES.hufflepuff,
];

function fnv1aWithMurmurAvalanche(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Deterministically yet unpredictably sorts a song into one of the four Hogwarts houses,
 * with optional manual house override or Sorting Hat re-roll nonce.
 */
export function resolveHogwartsHouse(
  track: Pick<TrackMetadata, 'id' | 'title' | 'artist'> | null | undefined,
  override: HogwartsHouseOverride = 'auto',
  rerollNonce = 0
): HogwartsHouseProfile {
  if (override !== 'auto') {
    return HOGWARTS_HOUSES[override];
  }

  const key = `${track?.id || 'hogwarts-great-hall'}|${track?.title || ''}|${track?.artist || ''}`;
  const hash = fnv1aWithMurmurAvalanche(key);
  const baseIdx = hash % HOGWARTS_HOUSE_LIST.length;
  const step = Math.max(0, Math.floor(rerollNonce));
  const finalIdx = step > 0 ? (baseIdx + step) % HOGWARTS_HOUSE_LIST.length : baseIdx;
  return HOGWARTS_HOUSE_LIST[finalIdx];
}
