import type { CSSProperties } from 'react';
import type {
  AmbientLineColorMode,
  AmbientLineStyle,
  PerformanceMode,
  ThemePreset,
} from '@/types/cleflyric';
import { PRESET_PALETTES } from '@/utils/artworkPalette';
import { hexToRgb } from '@/utils/starBeat';

export type Rgb = [number, number, number];

export const RECOMMENDED_EDGE_LIGHT_DEFAULTS = {
  ambientLineVisibility: 'fullscreen' as const,
  ambientLineStyle: 'hybrid' as const,
  ambientLineThickness: 3,
  ambientLineIntensity: 1.0,
  ambientLineGlow: 0.8,
  ambientLineFlow: true,
  ambientLineColorMode: 'song' as const,
  ambientLineFlowSpeed: 1.0,
  ambientLineBeatSync: true,
};

/**
 * Ensures extracted album/theme colors remain saturated and luminous
 * so dark covers still glow vibrantly without turning muddy gray or white.
 */
export function ensureVibrantRgb([r, g, b]: Rgb): Rgb {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;

  let h = 0;
  let l = (max + min) * 0.5;
  let s = 0;

  if (d > 1e-5) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }

  s = Math.max(s, 0.72);
  l = Math.min(0.6, Math.max(0.46, l));

  const hue2rgb = (p: number, q: number, t: number): number => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };

  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

export function resolveEdgeColors(opts: {
  colorMode: AmbientLineColorMode;
  palette: { primary: string; accent: string };
  themePreset: ThemePreset;
}): { primary: Rgb; accent: Rgb } {
  const { colorMode, palette, themePreset } = opts;

  if (colorMode === 'white') {
    return {
      primary: [255, 255, 255],
      accent: [244, 247, 255],
    };
  }

  if (colorMode === 'theme') {
    if (themePreset !== 'auto' && themePreset !== 'dynamic') {
      const preset = PRESET_PALETTES[themePreset];
      if (preset) {
        return {
          primary: ensureVibrantRgb(hexToRgb(preset.primary, [139, 92, 246])),
          accent: ensureVibrantRgb(hexToRgb(preset.accent, [59, 130, 246])),
        };
      }
    }
    return {
      primary: ensureVibrantRgb([139, 92, 246]),
      accent: ensureVibrantRgb([59, 130, 246]),
    };
  }

  return {
    primary: ensureVibrantRgb(hexToRgb(palette.primary, [225, 29, 72])),
    accent: ensureVibrantRgb(hexToRgb(palette.accent, [245, 158, 11])),
  };
}

export const EDGE_BEAM_GRADIENT = `conic-gradient(
  from var(--edge-angle) at 50% 50%,
  transparent 0deg,
  transparent 55deg,
  var(--edge-c1) 115deg,
  color-mix(in srgb, var(--edge-c1) 65%, white) 138deg,
  transparent 165deg,
  transparent 235deg,
  var(--edge-c2) 295deg,
  color-mix(in srgb, var(--edge-c2) 65%, white) 318deg,
  transparent 345deg,
  transparent 360deg
)`;

export const HOLLOW_RING_MASK: CSSProperties = {
  WebkitMask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
  WebkitMaskComposite: 'xor',
  mask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
  maskComposite: 'exclude',
};

export interface EdgeLightRenderParams {
  safeThick: number;
  safeInt: number;
  safeGlow: number;
  showLed: boolean;
  showMist: boolean;
  mistBlurPx: number;
  mistInsetPx: number;
  mistPaddingPx: number;
  mistOpacityFactor: number;
  ledPaddingPx: number;
  ledOpacityFactor: number;
  baseIntensity: number;
}

export function resolveEdgeLightParams(opts: {
  style: AmbientLineStyle;
  thickness: number;
  intensity: number;
  glow: number;
  performanceMode: PerformanceMode;
}): EdgeLightRenderParams {
  const { style, thickness, intensity, glow, performanceMode } = opts;
  const safeThick = Math.min(24, Math.max(1, thickness));
  const safeInt = Math.min(1.5, Math.max(0.25, intensity));
  const safeGlow = Math.min(1.5, Math.max(0, glow));

  const showLed = style === 'led' || style === 'hybrid';
  const showMist =
    (style === 'mist' || style === 'hybrid' || (style === 'led' && safeGlow > 0.01)) &&
    safeGlow > 0.01;

  const perfBlurScale =
    performanceMode === 'low' ? 0.62 : performanceMode === 'balanced' ? 0.8 : 1;

  const mistBlurPx = Math.round(
    (10 + safeGlow * 28) * perfBlurScale * (style === 'led' ? 0.58 : 1)
  );
  const mistInsetPx = -Math.round(6 + safeThick * 0.45);
  const mistPaddingPx =
    style === 'mist'
      ? Math.round(16 + safeThick * 1.45 + safeGlow * 8)
      : Math.round(22 + Math.min(10, safeThick) * 1.15 + safeGlow * 8);
  const mistOpacityFactor = Math.min(
    1,
    (0.36 + safeGlow * 0.56) * (style === 'led' ? 0.55 : style === 'hybrid' ? 0.88 : 1)
  );
  const ledPaddingPx = showLed ? Math.min(10, Math.max(1, safeThick)) : safeThick;
  const ledOpacityFactor = Math.min(1, 0.78 * safeInt);
  const baseIntensity = Math.min(1.15, 0.72 * safeInt);

  return {
    safeThick,
    safeInt,
    safeGlow,
    showLed,
    showMist,
    mistBlurPx,
    mistInsetPx,
    mistPaddingPx,
    mistOpacityFactor,
    ledPaddingPx,
    ledOpacityFactor,
    baseIntensity,
  };
}
