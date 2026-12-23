import { useId } from 'react';

/**
 * Shared vector geometry matching `assets/logo.svg` & `assets/icon.png` (viewBox 0 0 64 64):
 * thick rounded-cap `C` arc (center 32,32, r=18) cleanly split on the left by the center wave.
 */
export const CLEFLYRIC_FULL_C_PATH = 'M 46.4 20.0 A 18 18 0 1 0 46.4 44.0';
export const CLEFLYRIC_UPPER_C_PATH = 'M 14 32 A 18 18 0 0 1 46.4 20.0';
export const CLEFLYRIC_LOWER_C_PATH = 'M 14 32 A 18 18 0 0 0 46.4 44.0';
export const CLEFLYRIC_WAVE_PATH =
  'M 8 32 H 19 C 23 32, 25.5 26.5, 29 26.5 C 31.2 26.5, 32 29.25, 33 32 C 34 34.75, 34.8 37.5, 37 37.5 C 40.5 37.5, 43 32, 47 32 H 56';

export interface ClefLyricLogoProps {
  className?: string;
  monochrome?: boolean;
  glow?: boolean;
  label?: string;
}

/**
 * Official CLEFLYRIC "C-Wave" Brand Mark — cyan (#22d3ee) → violet (#8b5cf6) → hot pink (#ec4899).
 */
export function ClefLyricLogo({
  className = 'h-6 w-6',
  monochrome = false,
  glow = true,
  label,
}: ClefLyricLogoProps) {
  const rawId = useId();
  const uid = `cleflyric-cwave-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const arcGradId = `${uid}-arc`;
  const waveGradId = `${uid}-wave`;
  const maskId = `${uid}-cutout`;

  const arcStroke = monochrome ? 'currentColor' : `url(#${arcGradId})`;
  const waveStroke = monochrome ? 'currentColor' : `url(#${waveGradId})`;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={
        !monochrome && glow
          ? {
              filter:
                'drop-shadow(0 0 8px rgba(139, 92, 246, 0.38)) drop-shadow(0 0 4px rgba(34, 211, 238, 0.25))',
            }
          : undefined
      }
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <defs>
        {!monochrome && (
          <>
            <linearGradient id={arcGradId} x1="12" y1="20" x2="50" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#22d3ee" />
              <stop offset="52%" stopColor="#8b5cf6" />
              <stop offset="100%" stopColor="#ec4899" />
            </linearGradient>
            <linearGradient id={waveGradId} x1="8" y1="32" x2="56" y2="32" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#22d3ee" />
              <stop offset="50%" stopColor="#8b5cf6" />
              <stop offset="100%" stopColor="#ec4899" />
            </linearGradient>
          </>
        )}
        <mask id={maskId}>
          <rect width="64" height="64" fill="white" />
          <path
            d={CLEFLYRIC_WAVE_PATH}
            fill="none"
            stroke="black"
            strokeWidth="9.4"
            strokeLinecap="round"
          />
        </mask>
      </defs>

      <path
        d={CLEFLYRIC_FULL_C_PATH}
        stroke={arcStroke}
        strokeWidth="5.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        mask={`url(#${maskId})`}
      />
      <path
        d={CLEFLYRIC_WAVE_PATH}
        stroke={waveStroke}
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Backward-compatible alias matching existing imports. */
export const CleflyricLogo = ClefLyricLogo;
