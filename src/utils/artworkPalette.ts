import { getElectronAPI } from '@/services/electronBridge';
import { ArtworkPalette, ThemePreset } from '@/types/cleflyric';
import { SongVibeProfile } from '@/utils/songVibe';

export const PRESET_PALETTES: Record<Exclude<ThemePreset, 'dynamic' | 'auto'>, ArtworkPalette> = {
  'red-black': {
    primary: '#EF4444',
    secondary: '#18050A',
    accent: '#FF1E42',
    background: '#050103',
    glow: 'rgba(239, 68, 68, 0.58)',
  },
  'party-prism': {
    primary: '#38BDF8',
    secondary: '#EC4899',
    accent: '#A855F7',
    background: '#06030D',
    glow: 'rgba(236, 72, 153, 0.52)',
  },
  'crimson-noir': {
    primary: '#E11D48',
    secondary: '#7C3AED',
    accent: '#FB7185',
    background: '#090307',
    glow: 'rgba(225, 29, 72, 0.48)',
  },
  'watercolor-classic': {
    primary: '#4F46E5',
    secondary: '#BA2680',
    accent: '#12A4C6',
    background: '#080614',
    glow: 'rgba(186, 38, 128, 0.45)',
  },
  'midnight-violet': {
    primary: '#8B5CF6',
    secondary: '#4F46E5',
    accent: '#3B82F6',
    background: '#07060F',
    glow: 'rgba(139, 92, 246, 0.45)',
  },
  'deep-obsidian': {
    primary: '#A78BFA',
    secondary: '#312E81',
    accent: '#38BDF8',
    background: '#040407',
    glow: 'rgba(167, 139, 250, 0.38)',
  },
  'aurora-blue': {
    primary: '#3B82F6',
    secondary: '#6366F1',
    accent: '#22D3EE',
    background: '#050914',
    glow: 'rgba(59, 130, 246, 0.45)',
  },
};

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
  );
}

function colorSaturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

function relativeLuminance(r: number, g: number, b: number): number {
  const linear = (value: number) => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const normalized = clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean;
  const value = Number.parseInt(normalized, 16);
  return {
    r: (value >> 16) & 255,
    g: (value >> 8) & 255,
    b: value & 255,
  };
}

function clampBackgroundLuminance(hex: string): string {
  const color = hexToRgb(hex);
  const current = relativeLuminance(color.r, color.g, color.b);
  if (current <= 0.045) return rgbToHex(color.r, color.g, color.b);
  let low = 0;
  let high = 1;
  for (let i = 0; i < 16; i++) {
    const scale = (low + high) / 2;
    if (relativeLuminance(color.r * scale, color.g * scale, color.b * scale) <= 0.045) low = scale;
    else high = scale;
  }
  return rgbToHex(color.r * low, color.g * low, color.b * low);
}

function clampColorSaturation(hex: string, maxSaturation = 0.88): string {
  const color = hexToRgb(hex);
  const maxChannel = Math.max(color.r, color.g, color.b);
  const saturation = colorSaturation(color.r, color.g, color.b);
  if (saturation <= maxSaturation || maxChannel === 0) return hex;
  const amount = maxSaturation / saturation;
  const clampChannel = (value: number) => maxChannel - (maxChannel - value) * amount;
  return rgbToHex(clampChannel(color.r), clampChannel(color.g), clampChannel(color.b));
}

function ensureAccentContrast(hex: string, minimumLuminance = 0.16): string {
  const color = hexToRgb(clampColorSaturation(hex));
  if (relativeLuminance(color.r, color.g, color.b) >= minimumLuminance) {
    return rgbToHex(color.r, color.g, color.b);
  }
  let low = 0;
  let high = 1;
  for (let i = 0; i < 16; i++) {
    const amount = (low + high) / 2;
    const r = color.r + (255 - color.r) * amount;
    const g = color.g + (255 - color.g) * amount;
    const b = color.b + (255 - color.b) * amount;
    if (relativeLuminance(r, g, b) >= minimumLuminance) high = amount;
    else low = amount;
  }
  return rgbToHex(
    color.r + (255 - color.r) * high,
    color.g + (255 - color.g) * high,
    color.b + (255 - color.b) * high
  );
}

function ensureReadablePalette(palette: ArtworkPalette): ArtworkPalette {
  return {
    ...palette,
    primary: ensureAccentContrast(palette.primary, 0.16),
    secondary: clampColorSaturation(palette.secondary, 0.9),
    accent: ensureAccentContrast(palette.accent, 0.18),
    background: clampBackgroundLuminance(palette.background),
  };
}

const paletteCache = new Map<string, ArtworkPalette>();

function extractFromImageSource(src: string): Promise<ArtworkPalette | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (!src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const size = 36;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        const buckets: Array<{ r: number; g: number; b: number; score: number }> = [];
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          if (lum < 28 || lum > 238) continue;
          const sat = colorSaturation(r, g, b);
          const score = sat * 2.2 + (lum > 70 && lum < 200 ? 0.6 : 0.1);
          buckets.push({ r, g, b, score });
        }

        if (buckets.length < 3) {
          resolve(null);
          return;
        }

        buckets.sort((a, b) => b.score - a.score);
        const primary = buckets[0];
        const secondary =
          buckets.find(
            (c) =>
              Math.abs(c.r - primary.r) + Math.abs(c.g - primary.g) + Math.abs(c.b - primary.b) > 95
          ) || buckets[Math.floor(buckets.length * 0.35)];
        const accent =
          buckets.find(
            (c) =>
              Math.abs(c.r - primary.r) + Math.abs(c.g - primary.g) + Math.abs(c.b - primary.b) > 150 &&
              Math.abs(c.r - secondary.r) + Math.abs(c.g - secondary.g) + Math.abs(c.b - secondary.b) > 70
          ) || buckets[Math.floor(buckets.length * 0.65)];

        const result = ensureReadablePalette({
          primary: rgbToHex(primary.r, primary.g, primary.b),
          secondary: rgbToHex(secondary.r, secondary.g, secondary.b),
          accent: rgbToHex(accent.r, accent.g, accent.b),
          background: rgbToHex(primary.r * 0.08, primary.g * 0.08, primary.b * 0.12),
          glow: `rgba(${primary.r}, ${primary.g}, ${primary.b}, 0.45)`,
        });
        resolve(result);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function extractPaletteFromArtwork(
  imageUrl: string,
  preset: ThemePreset = 'dynamic'
): Promise<ArtworkPalette> {
  if (preset !== 'dynamic' && preset !== 'auto') {
    return ensureReadablePalette(PRESET_PALETTES[preset]);
  }

  if (!imageUrl) {
    return PRESET_PALETTES['midnight-violet'];
  }

  const cached = paletteCache.get(imageUrl);
  if (cached) {
    return cached;
  }

  let result = await extractFromImageSource(imageUrl);
  if (!result && imageUrl.startsWith('https://')) {
    try {
      const res = await getElectronAPI()?.system.fetchImageDataUrl(imageUrl);
      if (res?.ok && res.dataUrl) {
        result = await extractFromImageSource(res.dataUrl);
      }
    } catch {
      // Fall through to default preset below
    }
  }

  if (!result) {
    return PRESET_PALETTES['midnight-violet'];
  }

  if (paletteCache.size > 60) {
    const oldest = paletteCache.keys().next().value;
    if (oldest !== undefined) paletteCache.delete(oldest);
  }
  paletteCache.set(imageUrl, result);
  return result;
}

export function applyPaletteCssVars(
  palette: ArtworkPalette,
  vibe?: SongVibeProfile
): void {
  const root = document.documentElement;
  const safePalette = ensureReadablePalette(palette);
  root.style.setProperty('--cleflyric-primary', safePalette.primary);
  root.style.setProperty('--cleflyric-secondary', safePalette.secondary);
  root.style.setProperty('--cleflyric-accent', safePalette.accent);
  root.style.setProperty('--cleflyric-background', safePalette.background);
  root.style.setProperty('--cleflyric-glow', safePalette.glow);
  if (vibe) {
    root.style.setProperty('--cleflyric-glass-tint', vibe.glassTintRgba);
    root.style.setProperty('--cleflyric-glass-border', vibe.glassBorderRgba);
  }
}
