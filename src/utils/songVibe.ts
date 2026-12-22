import { ArtworkPalette, ThemePreset, TrackMetadata, VisualizerMode } from '@/types/cleflyric';

export type SongMood = 'pop-party' | 'romantic' | 'sad' | 'default';

export interface SongVibeProfile {
  vibeLabel: string;
  mood: SongMood;
  energy: number; // 0.55 (chill) to 1.35 (high energy)
  suggestedVisualizer: VisualizerMode;
  moodPalette?: ArtworkPalette;
  glassTintRgba: string;
  glassBorderRgba: string;
}

const MOOD_PALETTES: Record<Exclude<SongMood, 'default'>, ArtworkPalette> = {
  // Shiny Red & Black for Pop / Party
  'pop-party': {
    primary: '#EF4444',
    secondary: '#18050A',
    accent: '#FF1E42',
    background: '#050103',
    glow: 'rgba(239, 68, 68, 0.58)',
  },
  // Current Red-Wine / Rose-Merlot for Romantic
  romantic: {
    primary: '#E11D48',
    secondary: '#7C3AED',
    accent: '#FB7185',
    background: '#090307',
    glow: 'rgba(225, 29, 72, 0.48)',
  },
  // Custom Midnight-Sapphire / Slate-Indigo for Sad
  sad: {
    primary: '#38BDF8',
    secondary: '#1E293B',
    accent: '#818CF8',
    background: '#030712',
    glow: 'rgba(56, 189, 248, 0.42)',
  },
};

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function classifyHueVibe(r: number, g: number, b: number, energy: number): string {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d < 22) return energy > 0.95 ? 'Obsidian Voltage' : 'Monochrome Velvet';

  let h = 0;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h = Math.round(h * 60);
  if (h < 0) h += 360;

  if (h >= 330 || h < 20) return energy > 0.95 ? 'Crimson Pulse' : 'Velvet Ruby';
  if (h >= 20 && h < 55) return energy > 0.95 ? 'Solar Flare' : 'Amber Dusk';
  if (h >= 55 && h < 160) return energy > 0.95 ? 'Emerald Neon' : 'Jade Mist';
  if (h >= 160 && h < 245) return energy > 0.95 ? 'Cyber Cobalt' : 'Midnight Tide';
  if (h >= 245 && h < 300) return energy > 0.95 ? 'Ultraviolet Rush' : 'Astral Indigo';
  return energy > 0.95 ? 'Electric Magenta' : 'Rose Mirage';
}

function detectSongMood(text: string, visualEnergyHint?: number): SongMood {
  if (
    /\b(sad|cry|tears|broken|alone|lonely|hurt|pain|miss|lost|empty|rain|goodbye|sorry|cold|melancholy|grief|sorrow|dard|judai|tanha|tanhai|udaas|gham|aansu|alvida|bewafa|yaad|khamoshi|faded|numb|acoustic|unplugged|ballad|lullaby)\b/.test(
      text
    )
  ) {
    return 'sad';
  }
  if (
    /\b(love|pyaar|pyar|ishq|dil|mohabbat|jaan|romance|romantic|heart|kiss|darling|forever|tum|tera|tere|mera|meri|humsafar|sanam|ashiq|aashiqui|khwab|naina|raabta|mehboob|saathiya|moonlight|velvet|sweet)\b/.test(
      text
    )
  ) {
    return 'romantic';
  }
  if (
    /\b(pop|party|dance|club|remix|dj|disco|pulse|rush|fire|burn|hyper|neon|bass|riot|groove|funk|banger|hype|edm|house|techno|trap|hip\s*hop|nach|nacho|bhangra|swag|patola|badshah|diljit|honey\s*singh|raftaar|krsna|divine|karan\s*aujla|ap\s*dhillon|shubh|talwiinder|beats|beat|vibe|bounce|jump|rock|lit|turnt|shot|tequila|vodka|daaru|peg|saturday|weekend|thunder|electric|laser|phonk|afro|reggaeton|rap|drill)\b/.test(
      text
    ) ||
    (typeof visualEnergyHint === 'number' && visualEnergyHint >= 1.15)
  ) {
    return 'pop-party';
  }
  return 'default';
}

export function deriveSongVibe(
  track: TrackMetadata | null,
  palette: ArtworkPalette,
  themePreset: ThemePreset = 'auto'
): SongVibeProfile {
  if (!track) {
    return {
      vibeLabel: 'Crimson Nocturne',
      mood: 'default',
      energy: 0.75,
      suggestedVisualizer: 'ambient',
      glassTintRgba: 'rgba(14, 13, 22, 0.84)',
      glassBorderRgba: 'rgba(255, 255, 255, 0.22)',
    };
  }

  // Infer energy & mood from permitted track metadata (never audio scraping)
  const text = `${track.title} ${track.album} ${track.artist}`.toLowerCase();
  let energy = track.visualEnergyHint ?? 0.85;

  if (
    /(remix|club|party|pulse|rush|fire|burn|dance|hyper|neon|bass|riot|pop|disco|edm|bhangra|nach|badshah|diljit|rap|drill|phonk|beat|groove|funk|hype)/.test(
      text
    )
  ) {
    energy = Math.max(energy, 1.2);
  } else if (/(acoustic|piano|lullaby|ambient|sleep|rain|slow|unplugged|ballad|horizon|sad|dard|tanha)/.test(text)) {
    energy = Math.min(energy, 0.65);
  } else if (track.durationMs > 0) {
    // Shorter upbeat tracks tend toward higher energy; longer tracks toward atmospheric
    const mins = track.durationMs / 60_000;
    energy = mins < 3.0 ? 1.02 : mins < 3.85 ? 0.95 : mins > 5.0 ? 0.74 : 0.88;
  }

  if (track.explicit) {
    energy = Math.min(1.3, energy + 0.08);
  }

  const mood = detectSongMood(text, track.visualEnergyHint);
  const moodPalette = mood !== 'default' ? MOOD_PALETTES[mood] : undefined;
  const useMoodPalette = themePreset === 'auto' && Boolean(moodPalette);
  const activePalette = useMoodPalette && moodPalette ? moodPalette : palette;

  const { r, g, b } = hexToRgb(activePalette.primary);
  const vibeLabel = useMoodPalette
    ? mood === 'pop-party'
      ? 'Pop • Red & Black'
      : mood === 'romantic'
        ? 'Romantic • Velvet Wine'
        : 'Sad • Midnight Rain'
    : classifyHueVibe(r, g, b, energy);

  const suggestedVisualizer: VisualizerMode =
    mood === 'pop-party' || energy >= 1.12
      ? 'party'
      : mood === 'sad' || energy <= 0.72
        ? 'ambient'
        : mood === 'romantic'
          ? 'star'
          : 'universe';

  // Build rich dark liquid-glass tint harmonized with the track's primary color
  const tintR = Math.round(12 + r * 0.14);
  const tintG = Math.round(10 + g * 0.12);
  const tintB = Math.round(16 + b * 0.14);

  return {
    vibeLabel,
    mood,
    energy,
    suggestedVisualizer,
    moodPalette,
    glassTintRgba: `rgba(${tintR}, ${tintG}, ${tintB}, 0.82)`,
    glassBorderRgba: `rgba(${Math.min(255, r + 140)}, ${Math.min(255, g + 140)}, ${Math.min(255, b + 140)}, 0.28)`,
  };
}
