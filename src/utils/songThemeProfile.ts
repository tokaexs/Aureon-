export type ParticleVariant = 'vortex' | 'nebula-stream' | 'aurora-burst' | 'supernova';
export type WatercolorVariant = 'blossom' | 'midnight-ink' | 'prism-wash' | 'sunset-bleed';
export type ScrapbookVariant = 'parchment-journal' | 'midnight-zine' | 'botanical-letters' | 'vinyl-archive';

export interface SongThemeProfile {
  seed: number;
  particleVariant: ParticleVariant;
  watercolorVariant: WatercolorVariant;
  scrapbookVariant: ScrapbookVariant;
  /** Deterministic angle/drift offset in radians */
  flowAngle: number;
  /** Whether Watercolor / Scrapbook uses a dark atmospheric canvas for this song */
  isDarkCanvas: boolean;
}

function hashId(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const PARTICLE_VARIANTS: readonly ParticleVariant[] = [
  'vortex',
  'nebula-stream',
  'aurora-burst',
  'supernova',
];
const WATERCOLOR_VARIANTS: readonly WatercolorVariant[] = [
  'blossom',
  'midnight-ink',
  'prism-wash',
  'sunset-bleed',
];
const SCRAPBOOK_VARIANTS: readonly ScrapbookVariant[] = [
  'parchment-journal',
  'midnight-zine',
  'botanical-letters',
  'vinyl-archive',
];

export function getSongThemeProfile(trackId: string | undefined, energy: number): SongThemeProfile {
  const h = hashId(trackId || 'cleflyric-default');

  const particleVariant =
    energy >= 1.08 && h % 2 === 0
      ? 'supernova'
      : PARTICLE_VARIANTS[h % PARTICLE_VARIANTS.length];

  const watercolorVariant =
    energy <= 0.72 && (h >>> 3) % 2 === 1
      ? 'midnight-ink'
      : WATERCOLOR_VARIANTS[(h >>> 2) % WATERCOLOR_VARIANTS.length];

  const scrapbookVariant =
    energy >= 1.05 && (h >>> 5) % 2 === 1
      ? 'midnight-zine'
      : SCRAPBOOK_VARIANTS[(h >>> 4) % SCRAPBOOK_VARIANTS.length];

  const flowAngle = ((h % 360) * Math.PI) / 180;
  const isDarkCanvas = watercolorVariant === 'midnight-ink' || scrapbookVariant === 'midnight-zine';

  return {
    seed: h,
    particleVariant,
    watercolorVariant,
    scrapbookVariant,
    flowAngle,
    isDarkCanvas,
  };
}
