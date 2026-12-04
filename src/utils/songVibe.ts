import { ArtworkPalette, TrackMetadata, VisualizerMode } from '@/types/sonora';

export interface SongVibeProfile {
  vibeLabel: string;
  energy: number; // 0.55 (chill) to 1.35 (high energy)
  suggestedVisualizer: VisualizerMode;
  glassTintRgba: string;
  glassBorderRgba: string;
}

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

export function deriveSongVibe(
  track: TrackMetadata | null,
  palette: ArtworkPalette
): SongVibeProfile {
  if (!track) {
    return {
      vibeLabel: 'Crimson Nocturne',
      energy: 0.75,
      suggestedVisualizer: 'ambient',
      glassTintRgba: 'rgba(36, 18, 30, 0.56)',
      glassBorderRgba: 'rgba(255, 255, 255, 0.22)',
    };
  }

  // Infer energy from permitted track metadata (never audio scraping)
  const text = `${track.title} ${track.album} ${track.artist}`.toLowerCase();
  let energy = track.visualEnergyHint ?? 0.85;

  if (/(remix|club|party|pulse|rush|fire|burn|dance|hyper|neon|bass|riot)/.test(text)) {
    energy = Math.max(energy, 1.2);
  } else if (/(acoustic|piano|lullaby|ambient|sleep|rain|slow|acoustic|unplugged|ballad|horizon)/.test(text)) {
    energy = Math.min(energy, 0.65);
  } else if (track.durationMs > 0) {
    // Shorter upbeat tracks tend toward higher energy; longer tracks toward atmospheric
    const mins = track.durationMs / 60_000;
    energy = mins < 3.2 ? 1.08 : mins > 5.0 ? 0.72 : 0.88;
  }

  if (track.explicit) {
    energy = Math.min(1.3, energy + 0.08);
  }

  const { r, g, b } = hexToRgb(palette.primary);
  const vibeLabel = classifyHueVibe(r, g, b, energy);

  const suggestedVisualizer: VisualizerMode =
    energy >= 1.12 ? 'party' : energy <= 0.72 ? 'ambient' : 'universe';

  // Build rich dark liquid-glass tint harmonized with the track's primary color
  const tintR = Math.round(12 + r * 0.14);
  const tintG = Math.round(10 + g * 0.12);
  const tintB = Math.round(16 + b * 0.14);

  return {
    vibeLabel,
    energy,
    suggestedVisualizer,
    glassTintRgba: `rgba(${tintR}, ${tintG}, ${tintB}, 0.56)`,
    glassBorderRgba: `rgba(${Math.min(255, r + 140)}, ${Math.min(255, g + 140)}, ${Math.min(255, b + 140)}, 0.26)`,
  };
}
