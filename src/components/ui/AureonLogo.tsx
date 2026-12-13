import { useId } from 'react';

interface AureonLogoProps {
  className?: string;
  monochrome?: boolean;
  label?: string;
}

/**
 * Resonance Apex — AUREON's minimalist geometric monogram.
 * Combines an architectural A-chevron with a symmetric harmonic wave crossbar.
 */
export function AureonLogo({
  className = 'h-6 w-6',
  monochrome = false,
  label,
}: AureonLogoProps) {
  const rawId = useId();
  const uid = `aureon-logo-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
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
            <linearGradient id={frameGradId} x1="10" y1="10" x2="54" y2="54" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="52%" stopColor="#8B5CF6" />
              <stop offset="100%" stopColor="#C084FC" />
            </linearGradient>
            <linearGradient id={waveGradId} x1="12" y1="32" x2="52" y2="42" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="50%" stopColor="#A78BFA" />
              <stop offset="100%" stopColor="#EC4899" />
            </linearGradient>
          </>
        )}
        <mask id={maskId}>
          <rect width="64" height="64" fill="white" />
          <path
            d="M 12 37 H 19 C 23 37, 25.5 30.5, 28.8 30.5 C 30.8 30.5, 31.3 34, 32 37 C 32.7 40, 33.2 43.5, 35.2 43.5 C 38.5 43.5, 41 37, 45 37 H 52"
            fill="none"
            stroke="black"
            strokeWidth="9.5"
            strokeLinecap="round"
          />
        </mask>
      </defs>

      <path
        d="M 16 50 L 32 13 L 48 50"
        stroke={frameStroke}
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        mask={`url(#${maskId})`}
      />
      <path
        d="M 12 37 H 19 C 23 37, 25.5 30.5, 28.8 30.5 C 30.8 30.5, 31.3 34, 32 37 C 32.7 40, 33.2 43.5, 35.2 43.5 C 38.5 43.5, 41 37, 45 37 H 52"
        stroke={waveStroke}
        strokeWidth="4.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
