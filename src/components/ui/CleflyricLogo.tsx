import { useId } from 'react';

interface CleflyricLogoProps {
  className?: string;
  monochrome?: boolean;
  label?: string;
}

/**
 * Cleflyric Monogram — minimalist geometric C-mark.
 * Combines a circular architectural C-arc with a symmetric harmonic wave crossbar.
 */
export function CleflyricLogo({
  className = 'h-6 w-6',
  monochrome = false,
  label,
}: CleflyricLogoProps) {
  const rawId = useId();
  const uid = `cleflyric-logo-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const frameGradId = `${uid}-frame`;
  const waveGradId = `${uid}-wave`;
  const maskId = `${uid}-cutout`;

  const frameStroke = monochrome ? 'currentColor' : `url(#${frameGradId})`;
  const waveStroke = monochrome ? 'currentColor' : `url(#${waveGradId})`;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <defs>
        {!monochrome && (
          <>
            <linearGradient id={frameGradId} x1="12" y1="12" x2="52" y2="52" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="52%" stopColor="#8B5CF6" />
              <stop offset="100%" stopColor="#C084FC" />
            </linearGradient>
            <linearGradient id={waveGradId} x1="8" y1="26" x2="56" y2="38" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="50%" stopColor="#A78BFA" />
              <stop offset="100%" stopColor="#EC4899" />
            </linearGradient>
          </>
        )}
        <mask id={maskId}>
          <rect width="64" height="64" fill="white" />
          <path
            d="M 8 32 H 19 C 23 32, 25.5 26.5, 29 26.5 C 31.2 26.5, 32 29.25, 33 32 C 34 34.75, 34.8 37.5, 37 37.5 C 40.5 37.5, 43 32, 47 32 H 56"
            fill="none"
            stroke="black"
            strokeWidth="9.4"
            strokeLinecap="round"
          />
        </mask>
      </defs>

      <path
        d="M 46.4 20.0 A 18 18 0 1 0 46.4 44.0"
        stroke={frameStroke}
        strokeWidth="5.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        mask={`url(#${maskId})`}
      />
      <path
        d="M 8 32 H 19 C 23 32, 25.5 26.5, 29 26.5 C 31.2 26.5, 32 29.25, 33 32 C 34 34.75, 34.8 37.5, 37 37.5 C 40.5 37.5, 43 32, 47 32 H 56"
        stroke={waveStroke}
        strokeWidth="4.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
