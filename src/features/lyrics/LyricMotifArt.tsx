import { memo, useId } from 'react';
import type { LyricSubject } from '@/utils/lyricDirector';

interface LyricMotifArtProps {
  subject: LyricSubject;
  accentHex: string;
  secondaryHex: string;
  albumArtUrl?: string;
  variant?: 'hero' | 'editorial' | 'camera' | 'globe' | 'badge' | 'thumb';
  tileVariant?: 0 | 1 | 2;
  seed?: number;
  className?: string;
}

export const LyricMotifArt = memo(function LyricMotifArt({
  subject,
  accentHex,
  secondaryHex,
  albumArtUrl,
  variant = 'hero',
  tileVariant = 0,
  seed = 0,
  className = '',
}: LyricMotifArtProps) {
  const rawId = useId().replace(/:/g, '');
  const bgId = `art-bg-${rawId}`;
  const glowId = `art-glow-${rawId}`;
  const coreId = `art-core-${rawId}`;

  const primary = tileVariant === 2 ? secondaryHex : accentHex;
  const secondary = tileVariant === 2 ? accentHex : secondaryHex;
  const shift = ((seed + tileVariant) % 3) - 1;
  const viewBox = tileVariant === 1 ? '20 18 120 120' : '0 0 160 160';
  const groupTransform =
    tileVariant === 2 ? 'translate(80 80) rotate(-8) scale(1.06) translate(-80 -80)' : undefined;

  const isRoundedFull = variant === 'globe' || variant === 'badge';

  return (
    <div
      className={`relative overflow-hidden ${
        isRoundedFull ? 'rounded-full' : 'rounded-xl'
      } ${className}`}
    >
      {albumArtUrl && variant === 'hero' && (
        <img
          src={albumArtUrl}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-22 mix-blend-screen blur-xs scale-105"
        />
      )}

      <svg
        viewBox={viewBox}
        className="block h-full w-full"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={bgId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={variant === 'editorial' ? '#141118' : '#080911'} />
            <stop offset="55%" stopColor={primary} stopOpacity="0.32" />
            <stop offset="100%" stopColor={secondary} stopOpacity="0.38" />
          </linearGradient>
          <radialGradient id={glowId} cx="50%" cy="50%" r="54%">
            <stop offset="0%" stopColor={primary} stopOpacity="0.9" />
            <stop offset="55%" stopColor={secondary} stopOpacity="0.35" />
            <stop offset="100%" stopColor="#080911" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={coreId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
            <stop offset="50%" stopColor={primary} />
            <stop offset="100%" stopColor={secondary} />
          </linearGradient>
        </defs>

        <rect width="160" height="160" fill={`url(#${bgId})`} />

        <g transform={groupTransform}>
          {subject === 'blood-moon' && (
            <g>
              <circle cx="24" cy="26" r="1.4" fill="#fff" opacity="0.7" />
              <circle cx="134" cy="30" r="1.8" fill="#fff" opacity="0.85" />
              <circle cx="46" cy="48" r="1.1" fill="#fff" opacity="0.6" />
              <circle cx="80" cy="68" r="56" fill={`url(#${glowId})`} />
              <circle cx={80 + shift * 4} cy="66" r="34" fill={primary} />
              <circle cx={80 + shift * 4 + 12} cy="62" r="28" fill="#090a12" opacity="0.82" />
              <circle cx={80 + shift * 4} cy="66" r="34" fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="1.2" />
              {/* Mountain ridge foreground */}
              <polygon points="0,160 0,124 44,98 88,128 124,102 160,126 160,160" fill="#07080f" />
            </g>
          )}

          {subject === 'starry-cosmos' && (
            <g>
              <circle cx="80" cy="80" r="62" fill={`url(#${glowId})`} />
              <ellipse cx="80" cy="82" rx="54" ry="18" transform="rotate(-24 80 82)" fill="none" stroke={secondary} strokeOpacity="0.55" strokeWidth="2" />
              <circle cx="80" cy="82" r="18" fill={`url(#${coreId})`} />
              {/* Constellation lines & stars */}
              <polyline points="26,38 56,28 84,42 126,24" fill="none" stroke="#ffffff" strokeOpacity="0.4" strokeWidth="1.2" />
              <circle cx="26" cy="38" r="2.5" fill="#fff" />
              <circle cx="56" cy="28" r="3" fill={primary} />
              <circle cx="84" cy="42" r="2.2" fill="#fff" />
              <circle cx="126" cy="24" r="3.2" fill={secondary} />
              <line x1="112" y1="126" x2="144" y2="104" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
              <circle cx="112" cy="126" r="2.6" fill="#fff" />
            </g>
          )}

          {subject === 'sun-sunrise' && (
            <g>
              <circle cx="80" cy="86" r="62" fill={`url(#${glowId})`} />
              <g stroke={secondary} strokeWidth="2.2" strokeLinecap="round" opacity="0.65">
                <line x1="80" y1="22" x2="80" y2="38" />
                <line x1="36" y1="42" x2="48" y2="54" />
                <line x1="124" y1="42" x2="112" y2="54" />
                <line x1="20" y1="86" x2="36" y2="86" />
                <line x1="124" y1="86" x2="140" y2="86" />
              </g>
              <circle cx="80" cy="88" r="32" fill={`url(#${coreId})`} />
              <rect x="0" y="96" width="160" height="64" fill="#090b14" opacity="0.88" />
              <g stroke={primary} strokeWidth="2.5" strokeLinecap="round" opacity="0.75">
                <line x1="48" y1="108" x2="112" y2="108" />
                <line x1="58" y1="120" x2="102" y2="120" />
                <line x1="68" y1="132" x2="92" y2="132" />
              </g>
            </g>
          )}

          {subject === 'fire-inferno' && (
            <g>
              <circle cx="80" cy="96" r="58" fill={`url(#${glowId})`} />
              <path
                d="M80 20 C110 56 124 88 110 118 C102 134 92 142 80 142 C68 142 58 134 50 118 C36 88 50 56 80 20 Z"
                fill={primary}
              />
              <path
                d="M80 50 C98 76 104 98 94 120 C88 130 84 136 80 136 C76 136 72 130 66 120 C56 98 62 76 80 50 Z"
                fill={secondary}
              />
              <path
                d="M80 82 C89 98 91 112 85 124 C83 128 81 130 80 130 C79 130 77 128 75 124 C69 112 71 98 80 82 Z"
                fill="#ffffff"
                opacity="0.88"
              />
              <circle cx="48" cy="40" r="2.5" fill="#fde047" />
              <circle cx="114" cy="48" r="2" fill="#fff" />
              <circle cx="62" cy="26" r="1.8" fill={secondary} />
            </g>
          )}

          {subject === 'ocean-waves' && (
            <g>
              <circle cx="80" cy="54" r="52" fill={`url(#${glowId})`} />
              <circle cx="114" cy="44" r="16" fill="#fff" opacity="0.85" />
              <path d="M 0 108 Q 40 72 80 104 T 160 98 L 160 160 L 0 160 Z" fill={secondary} opacity="0.7" />
              <path d="M 0 120 Q 45 86 92 118 T 160 112 L 160 160 L 0 160 Z" fill={primary} opacity="0.92" />
              <path d="M 16 112 Q 46 92 78 112" fill="none" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" opacity="0.7" />
              <path d="M 88 124 Q 116 108 144 122" fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" opacity="0.65" />
            </g>
          )}

          {subject === 'rain-tears' && (
            <g>
              <circle cx="80" cy="52" r="54" fill={`url(#${glowId})`} opacity="0.6" />
              <path
                d="M42 74 C32 74 26 67 26 59 C26 50 34 44 43 44 C47 33 59 26 72 28 C82 20 100 24 106 37 C118 37 128 46 128 57 C128 67 119 74 108 74 Z"
                fill="#1e293b"
                stroke={primary}
                strokeWidth="2"
              />
              <g stroke={primary} strokeWidth="2.6" strokeLinecap="round">
                <line x1="46" y1="86" x2="36" y2="116" />
                <line x1="66" y1="90" x2="56" y2="124" />
                <line x1="88" y1="88" x2="78" y2="122" />
                <line x1="110" y1="86" x2="100" y2="118" />
              </g>
              <ellipse cx="64" cy="136" rx="22" ry="5" fill="none" stroke={secondary} strokeWidth="1.6" opacity="0.7" />
              <ellipse cx="104" cy="132" rx="14" ry="3.5" fill="none" stroke={primary} strokeWidth="1.4" opacity="0.6" />
            </g>
          )}

          {subject === 'storm-lightning' && (
            <g>
              <circle cx="80" cy="76" r="60" fill={`url(#${glowId})`} />
              <path
                d="M36 62 C26 62 20 55 20 47 C20 39 28 33 37 33 C42 22 56 16 70 19 C81 12 100 16 106 29 C119 29 128 38 128 49 C128 58 119 62 108 62 Z"
                fill="#172033"
                stroke={secondary}
                strokeWidth="1.8"
              />
              <polygon points="88,52 64,90 80,90 68,136 108,82 90,82" fill={`url(#${coreId})`} />
            </g>
          )}

          {subject === 'heart-passion' && (
            <g>
              <circle cx="80" cy="80" r="60" fill={`url(#${glowId})`} />
              <circle cx="80" cy="80" r="48" fill="none" stroke={primary} strokeOpacity="0.35" strokeWidth="1.5" />
              <circle cx="80" cy="80" r="36" fill="none" stroke={secondary} strokeOpacity="0.45" strokeWidth="1.5" />
              <path
                d="M80 122 C80 122 36 94 36 64 C36 49 48 38 62 38 C71 38 77 43 80 50 C83 43 89 38 98 38 C112 38 124 49 124 64 C124 94 80 122 80 122 Z"
                fill={`url(#${coreId})`}
              />
              <path d="M58 50 C50 50 45 56 45 64" fill="none" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" opacity="0.8" />
            </g>
          )}

          {subject === 'broken-heart' && (
            <g>
              <circle cx="80" cy="80" r="58" fill={`url(#${glowId})`} />
              {/* Left half */}
              <path
                d="M74 52 C70 43 63 38 55 38 C42 38 32 49 32 63 C32 90 73 118 73 118 L78 92 L67 78 L77 62 Z"
                fill={primary}
              />
              {/* Right half shifted */}
              <path
                d="M87 52 L83 63 L92 78 L82 94 L87 120 C87 120 128 92 128 65 C128 51 118 40 105 40 C97 40 90 45 87 52 Z"
                fill={secondary}
              />
              {/* Shards */}
              <polygon points="78,124 83,134 74,132" fill="#fff" opacity="0.85" />
              <polygon points="88,42 94,32 84,35" fill="#fff" opacity="0.7" />
            </g>
          )}

          {subject === 'rose-bloom' && (
            <g>
              <circle cx="80" cy="70" r="58" fill={`url(#${glowId})`} />
              <path d="M80 86 L80 142" stroke="#22c55e" strokeWidth="3.5" strokeLinecap="round" />
              <path d="M80 116 Q56 106 50 118 Q64 128 80 120" fill="#22c55e" opacity="0.85" />
              <path d="M80 108 Q104 98 110 110 Q96 120 80 112" fill="#16a34a" opacity="0.85" />
              {/* Layered rose petals */}
              <circle cx="80" cy="64" r="28" fill={secondary} opacity="0.85" />
              <circle cx="70" cy="60" r="18" fill={primary} />
              <circle cx="90" cy="60" r="18" fill={primary} />
              <circle cx="80" cy="72" r="18" fill={primary} />
              <path d="M72 60 Q80 50 88 60 Q84 72 74 66 Q70 60 80 58" fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
            </g>
          )}

          {subject === 'crown-royalty' && (
            <g>
              <circle cx="80" cy="80" r="60" fill={`url(#${glowId})`} />
              <polygon
                points="32,112 24,52 54,76 80,38 106,76 136,52 128,112"
                fill={`url(#${coreId})`}
                stroke="#ffffff"
                strokeOpacity="0.6"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              <rect x="32" y="114" width="96" height="10" rx="4" fill={secondary} />
              <circle cx="24" cy="48" r="4.5" fill="#fff" />
              <circle cx="80" cy="34" r="5.5" fill="#fff" />
              <circle cx="136" cy="48" r="4.5" fill="#fff" />
              <circle cx="80" cy="88" r="5" fill={secondary} stroke="#fff" strokeWidth="1.5" />
            </g>
          )}

          {subject === 'diamond-luxury' && (
            <g>
              <circle cx="80" cy="80" r="58" fill={`url(#${glowId})`} />
              <polygon points="48,44 112,44 134,70 80,132 26,70" fill={primary} />
              <polygon points="48,44 80,44 96,70 80,132 64,70" fill={secondary} opacity="0.72" />
              <line x1="26" y1="70" x2="134" y2="70" stroke="#ffffff" strokeOpacity="0.75" strokeWidth="1.6" />
              <polyline points="48,44 64,70 80,44 96,70 112,44" fill="none" stroke="#ffffff" strokeOpacity="0.65" strokeWidth="1.4" />
              {/* Sparkle flare */}
              <path d="M126 30 L128 38 L136 40 L128 42 L126 50 L124 42 L116 40 L124 38 Z" fill="#fff" />
            </g>
          )}

          {subject === 'city-skyline' && (
            <g>
              <circle cx="80" cy="60" r="56" fill={`url(#${glowId})`} />
              <rect x="16" y="72" width="24" height="88" fill="#131726" />
              <rect x="44" y="42" width="30" height="118" fill="#192038" stroke={primary} strokeOpacity="0.45" strokeWidth="1" />
              <rect x="78" y="28" width="28" height="132" fill="#0f1424" stroke={secondary} strokeOpacity="0.55" strokeWidth="1" />
              <rect x="110" y="58" width="34" height="102" fill="#171d30" />
              {/* Glowing windows */}
              <g fill={primary}>
                <rect x="50" y="52" width="5" height="6" />
                <rect x="61" y="52" width="5" height="6" />
                <rect x="50" y="66" width="5" height="6" />
                <rect x="61" y="80" width="5" height="6" />
                <rect x="85" y="40" width="5" height="6" fill={secondary} />
                <rect x="94" y="54" width="5" height="6" fill="#fff" />
                <rect x="85" y="68" width="5" height="6" fill={secondary} />
                <rect x="118" y="70" width="6" height="5" />
                <rect x="118" y="84" width="6" height="5" fill={secondary} />
              </g>
            </g>
          )}

          {subject === 'car-highway' && (
            <g>
              <circle cx="80" cy="64" r="56" fill={`url(#${glowId})`} />
              <line x1="0" y1="74" x2="160" y2="74" stroke={secondary} strokeOpacity="0.6" strokeWidth="1.5" />
              <polygon points="70,74 90,74 148,160 12,160" fill="#0f121f" stroke={primary} strokeWidth="2" />
              <line x1="80" y1="78" x2="80" y2="156" stroke="#ffffff" strokeWidth="2.5" strokeDasharray="8 8" />
              {/* Glowing twin taillight streaks */}
              <path d="M52 138 Q64 106 74 82" fill="none" stroke={primary} strokeWidth="4" strokeLinecap="round" />
              <path d="M108 138 Q96 106 86 82" fill="none" stroke={secondary} strokeWidth="4" strokeLinecap="round" />
            </g>
          )}

          {subject === 'wings-flight' && (
            <g>
              <circle cx="80" cy="76" r="60" fill={`url(#${glowId})`} />
              <path
                d="M76 92 C52 84 26 60 22 36 C44 44 62 56 76 74 C60 66 38 66 28 56 C46 74 62 84 76 92 Z"
                fill={`url(#${coreId})`}
              />
              <path
                d="M84 92 C108 84 134 60 138 36 C116 44 98 56 84 74 C100 66 122 66 132 56 C114 74 98 84 84 92 Z"
                fill={`url(#${coreId})`}
              />
              <circle cx="80" cy="84" r="6" fill="#fff" />
              <path d="M40 122 Q80 104 120 122" fill="none" stroke={secondary} strokeWidth="1.8" strokeOpacity="0.65" />
            </g>
          )}

          {subject === 'eye-gaze' && (
            <g>
              <circle cx="80" cy="80" r="56" fill={`url(#${glowId})`} />
              <path
                d="M18 80 Q80 34 142 80 Q80 126 18 80 Z"
                fill="#0b0d17"
                stroke="#ffffff"
                strokeWidth="2.6"
              />
              <circle cx="80" cy="80" r="24" fill={primary} />
              <circle cx="80" cy="80" r="16" fill={secondary} opacity="0.7" />
              <circle cx="80" cy="80" r="9" fill="#05060b" />
              <circle cx="72" cy="72" r="4" fill="#ffffff" />
            </g>
          )}

          {subject === 'clock-time' && (
            <g>
              <circle cx="80" cy="80" r="58" fill={`url(#${glowId})`} />
              <circle cx="80" cy="80" r="44" fill="#0b0d18" stroke={primary} strokeWidth="2.8" />
              <circle cx="80" cy="80" r="35" fill="none" stroke={secondary} strokeOpacity="0.6" strokeDasharray="3 6" strokeWidth="2.2" />
              <line x1="80" y1="80" x2="80" y2="48" stroke="#ffffff" strokeWidth="3.2" strokeLinecap="round" />
              <line x1="80" y1="80" x2={106 + shift * 4} y2={90 - shift * 6} stroke={primary} strokeWidth="3.2" strokeLinecap="round" />
              <circle cx="80" cy="80" r="4.5" fill="#ffffff" />
            </g>
          )}

          {subject === 'ghost-shadow' && (
            <g>
              <circle cx="80" cy="76" r="58" fill={`url(#${glowId})`} />
              <circle cx="80" cy="76" r="46" fill="none" stroke={secondary} strokeOpacity="0.3" strokeWidth="1.5" />
              <path
                d="M52 128 L52 72 C52 50 64 38 80 38 C96 38 108 50 108 72 L108 128 L96 118 L86 128 L74 118 L64 128 Z"
                fill={`url(#${coreId})`}
                opacity="0.88"
              />
              <circle cx="70" cy="70" r="4.5" fill="#090a12" />
              <circle cx="90" cy="70" r="4.5" fill="#090a12" />
            </g>
          )}

          {subject === 'music-sound' && (
            <g>
              <circle cx="80" cy="80" r="60" fill={`url(#${glowId})`} />
              <circle cx="80" cy="80" r="44" fill="#0f111c" stroke={primary} strokeWidth="2.2" />
              <circle cx="80" cy="80" r="33" fill="none" stroke="#ffffff" strokeOpacity="0.22" strokeWidth="1.2" />
              <circle cx="80" cy="80" r="22" fill="none" stroke={secondary} strokeOpacity="0.55" strokeWidth="1.5" />
              <circle cx="80" cy="80" r="14" fill={primary} />
              <circle cx="80" cy="80" r="4" fill="#090a12" />
            </g>
          )}

          {subject === 'phone-message' && (
            <g>
              <circle cx="80" cy="80" r="58" fill={`url(#${glowId})`} />
              {[38, 52, 66, 80, 94, 108, 122].map((bx, i) => {
                const bh = [26, 52, 76, 94, 70, 48, 28][i];
                return (
                  <rect
                    key={bx}
                    x={bx - 4}
                    y={80 - bh / 2}
                    width="8"
                    height={bh}
                    rx="4"
                    fill={i % 2 === 0 ? primary : secondary}
                  />
                );
              })}
            </g>
          )}

          {subject === 'world-earth' && (
            <g>
              <circle cx="80" cy="80" r="60" fill={`url(#${glowId})`} />
              <circle cx="80" cy="80" r="42" fill="#0a1628" stroke={primary} strokeWidth="2.4" />
              <ellipse cx="80" cy="80" rx="18" ry="42" fill="none" stroke={secondary} strokeOpacity="0.7" strokeWidth="1.5" />
              <ellipse cx="80" cy="80" rx="35" ry="42" fill="none" stroke={primary} strokeOpacity="0.45" strokeWidth="1.2" />
              <ellipse cx="80" cy="80" rx="42" ry="15" fill="none" stroke={primary} strokeOpacity="0.75" strokeWidth="1.5" />
              <line x1="38" y1="80" x2="122" y2="80" stroke="#fff" strokeOpacity="0.45" strokeWidth="1.2" />
            </g>
          )}

          {subject === 'sword-battle' && (
            <g>
              <circle cx="80" cy="80" r="58" fill={`url(#${glowId})`} />
              <circle cx="80" cy="80" r="36" fill="none" stroke={primary} strokeWidth="2" />
              <circle cx="80" cy="80" r="18" fill="none" stroke={secondary} strokeWidth="1.8" />
              <line x1="28" y1="80" x2="132" y2="80" stroke="#ffffff" strokeOpacity="0.65" strokeWidth="1.5" />
              <line x1="80" y1="28" x2="80" y2="132" stroke="#ffffff" strokeOpacity="0.65" strokeWidth="1.5" />
              <line x1="42" y1="118" x2="118" y2="42" stroke={primary} strokeWidth="4" strokeLinecap="round" />
              <line x1="42" y1="42" x2="118" y2="118" stroke={secondary} strokeWidth="4" strokeLinecap="round" />
            </g>
          )}

          {subject === 'butterfly-dream' && (
            <g>
              <circle cx="80" cy="80" r="58" fill={`url(#${glowId})`} />
              <path d="M78 78 C54 40 22 40 28 74 C32 92 56 90 78 82 Z" fill={primary} />
              <path d="M82 78 C106 40 138 40 132 74 C128 92 104 90 82 82 Z" fill={primary} />
              <path d="M78 84 C54 90 36 114 50 124 C64 132 74 106 78 88 Z" fill={secondary} />
              <path d="M82 84 C106 90 124 114 110 124 C96 132 86 106 82 88 Z" fill={secondary} />
              <line x1="80" y1="54" x2="80" y2="112" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" />
              <circle cx="44" cy="64" r="3" fill="#fff" opacity="0.8" />
              <circle cx="116" cy="64" r="3" fill="#fff" opacity="0.8" />
            </g>
          )}

          {subject === 'mountain-peak' && (
            <g>
              <circle cx="80" cy="66" r="56" fill={`url(#${glowId})`} />
              <polygon points="10,144 58,64 106,144" fill={secondary} opacity="0.8" />
              <polygon points="48,144 96,42 148,144" fill={primary} />
              <polygon points="96,42 82,72 96,66 110,72" fill="#ffffff" opacity="0.92" />
              <polygon points="58,64 49,82 58,78 67,82" fill="#ffffff" opacity="0.85" />
            </g>
          )}

          {subject === 'forest-night' && (
            <g>
              <circle cx="80" cy="52" r="54" fill={`url(#${glowId})`} />
              <circle cx="80" cy="46" r="18" fill="#ffffff" opacity="0.85" />
              <polygon points="24,146 44,72 64,146" fill="#0f172a" stroke={secondary} strokeWidth="1.2" />
              <polygon points="54,146 80,56 106,146" fill="#0b1220" stroke={primary} strokeWidth="1.5" />
              <polygon points="96,146 118,76 140,146" fill="#0f172a" stroke={secondary} strokeWidth="1.2" />
            </g>
          )}

          {subject === 'drink-party' && (
            <g>
              <circle cx="80" cy="72" r="56" fill={`url(#${glowId})`} />
              <polygon points="46,52 114,52 80,92" fill={primary} opacity="0.9" stroke="#fff" strokeOpacity="0.65" strokeWidth="1.5" />
              <line x1="80" y1="92" x2="80" y2="128" stroke="#ffffff" strokeWidth="3" />
              <line x1="58" y1="128" x2="102" y2="128" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" />
              <circle cx="70" cy="40" r="2.8" fill={secondary} />
              <circle cx="86" cy="34" r="3.4" fill="#ffffff" />
              <circle cx="96" cy="44" r="2.2" fill={secondary} />
            </g>
          )}

          {subject === 'key-lock' && (
            <g>
              <circle cx="80" cy="80" r="58" fill={`url(#${glowId})`} />
              <circle cx="56" cy="80" r="20" fill="none" stroke={primary} strokeWidth="6" />
              <line x1="76" y1="80" x2="128" y2="80" stroke={`url(#${coreId})`} strokeWidth="6" strokeLinecap="round" />
              <line x1="106" y1="80" x2="106" y2="96" stroke={secondary} strokeWidth="5" strokeLinecap="round" />
              <line x1="122" y1="80" x2="122" y2="100" stroke={primary} strokeWidth="5" strokeLinecap="round" />
            </g>
          )}

          {subject === 'hand-hold' && (
            <g>
              <circle cx="80" cy="80" r="58" fill={`url(#${glowId})`} />
              <path d="M22 96 Q54 78 76 80" fill="none" stroke={primary} strokeWidth="10" strokeLinecap="round" />
              <path d="M138 64 Q106 82 84 80" fill="none" stroke={secondary} strokeWidth="10" strokeLinecap="round" />
              <circle cx="80" cy="80" r="14" fill="#ffffff" opacity="0.25" />
              <circle cx="80" cy="80" r="6" fill="#ffffff" />
            </g>
          )}

          {subject === 'skull-rebel' && (
            <g>
              <circle cx="80" cy="80" r="58" fill={`url(#${glowId})`} />
              <path
                d="M48 76 C48 50 62 38 80 38 C98 38 112 50 112 76 C112 90 102 98 96 102 L96 118 L64 118 L64 102 C58 98 48 90 48 76 Z"
                fill={`url(#${coreId})`}
              />
              <circle cx="67" cy="76" r="8" fill="#090a12" />
              <circle cx="93" cy="76" r="8" fill="#090a12" />
              <polygon points="80,86 75,96 85,96" fill="#090a12" />
              <line x1="72" y1="108" x2="72" y2="118" stroke="#090a12" strokeWidth="2.5" />
              <line x1="80" y1="108" x2="80" y2="118" stroke="#090a12" strokeWidth="2.5" />
              <line x1="88" y1="108" x2="88" y2="118" stroke="#090a12" strokeWidth="2.5" />
            </g>
          )}

          {subject === 'paper-letter' && (
            <g>
              <circle cx="80" cy="80" r="58" fill={`url(#${glowId})`} />
              <rect x="34" y="46" width="92" height="68" rx="8" fill="#f8fafc" stroke={primary} strokeWidth="2.5" />
              <polyline points="36,50 80,84 124,50" fill="none" stroke={secondary} strokeWidth="2.6" strokeLinejoin="round" />
              <circle cx="80" cy="84" r="9" fill={primary} />
            </g>
          )}

          {subject === 'compass-search' && (
            <g>
              <circle cx="80" cy="80" r="58" fill={`url(#${glowId})`} />
              <circle cx="80" cy="80" r="44" fill="#0c101c" stroke={primary} strokeWidth="2.5" />
              <polygon points="80,42 90,80 80,74 70,80" fill={primary} />
              <polygon points="80,118 90,80 80,86 70,80" fill="#ffffff" opacity="0.85" />
              <circle cx="80" cy="80" r="4.5" fill={secondary} />
            </g>
          )}

          {subject === 'aurora-vibe' && (
            <g>
              <circle cx="80" cy="80" r="60" fill={`url(#${glowId})`} />
              <path d="M10 92 Q50 38 92 78 T152 54" fill="none" stroke={primary} strokeWidth="14" strokeOpacity="0.65" strokeLinecap="round" />
              <path d="M8 112 Q56 64 98 96 T154 78" fill="none" stroke={secondary} strokeWidth="12" strokeOpacity="0.6" strokeLinecap="round" />
              <circle cx="48" cy="40" r="1.8" fill="#fff" />
              <circle cx="118" cy="36" r="2" fill="#fff" />
            </g>
          )}
        </g>
      </svg>
    </div>
  );
});
