import { useCallback, useEffect, useId, useMemo, useRef } from 'react';
import { motion } from 'framer-motion';
import {
  CLEFLYRIC_LOWER_C_PATH,
  CLEFLYRIC_UPPER_C_PATH,
  CLEFLYRIC_WAVE_PATH,
} from '@/components/common/ClefLyricLogo';

const SPLASH_SESSION_KEY = 'cleflyric_splash_seen_v1';
let hasPlayedThisLaunch = false;

function isDevReplayEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  const metaEnv = (import.meta as ImportMeta & { env?: { DEV?: boolean } }).env;
  if (!metaEnv?.DEV) return false;
  try {
    return new URLSearchParams(window.location.search).get('replaySplash') === '1';
  } catch {
    return false;
  }
}

export function shouldShowStartupSplash(enabled: boolean): boolean {
  if (isDevReplayEnabled()) return true;
  if (!enabled) return false;
  if (hasPlayedThisLaunch) return false;
  try {
    if (window.sessionStorage.getItem(SPLASH_SESSION_KEY) === '1') {
      hasPlayedThisLaunch = true;
      return false;
    }
  } catch {
    // Ignore storage unavailability
  }
  return true;
}

function markSplashSeen(): void {
  hasPlayedThisLaunch = true;
  try {
    window.sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
  } catch {
    // Ignore storage unavailability
  }
}

interface StartupSplashProps {
  reducedMotion: boolean;
  onRevealStart: () => void;
}

const BRAND_LETTERS = ['C', 'L', 'E', 'F', 'L', 'Y', 'R', 'I', 'C'] as const;

export function StartupSplash({ reducedMotion, onRevealStart }: StartupSplashProps) {
  const rawId = useId();
  const uid = `splash-cwave-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const triggeredRef = useRef(false);

  const prefersSystemReduced = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  const calm = reducedMotion || prefersSystemReduced;

  const triggerReveal = useCallback(() => {
    if (triggeredRef.current) return;
    triggeredRef.current = true;
    markSplashSeen();
    onRevealStart();
  }, [onRevealStart]);

  useEffect(() => {
    const autoDelayMs = calm ? 500 : 1650;
    const timer = window.setTimeout(triggerReveal, autoDelayMs);

    const onSkip = () => triggerReveal();
    window.addEventListener('pointerdown', onSkip, { passive: true });
    window.addEventListener('keydown', onSkip, { passive: true });

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', onSkip);
      window.removeEventListener('keydown', onSkip);
    };
  }, [calm, triggerReveal]);

  return (
    <motion.div
      key="cleflyric-startup-splash"
      data-testid="startup-splash"
      role="presentation"
      onClick={triggerReveal}
      initial={{ opacity: 1, scale: 1 }}
      exit={{
        opacity: 0,
        scale: calm ? 1 : 1.06,
        pointerEvents: 'none',
        transition: { duration: calm ? 0.3 : 0.55, ease: [0.22, 1, 0.36, 1] },
      }}
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-[#05040a] text-white select-none cursor-pointer will-change-[transform,opacity]"
    >
      {/* Immediate Ambient Center Glow — zero blank black wait on open */}
      <motion.div
        aria-hidden="true"
        initial={{ opacity: calm ? 0.52 : 0.32, scale: calm ? 1 : 0.94 }}
        animate={{ opacity: calm ? 0.52 : 0.85, scale: 1 }}
        transition={{ duration: calm ? 0.25 : 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="pointer-events-none absolute inset-0"
        style={{
          background: [
            'radial-gradient(ellipse 46% 42% at 50% 45%, rgba(139, 92, 246, 0.26) 0%, transparent 66%)',
            'radial-gradient(ellipse 36% 32% at 40% 47%, rgba(34, 211, 238, 0.20) 0%, transparent 62%)',
            'radial-gradient(ellipse 34% 30% at 62% 47%, rgba(236, 72, 153, 0.16) 0%, transparent 62%)',
          ].join(', '),
        }}
      />

      {/* Subtle Flowing Perimeter Edge-Light Whisper */}
      {!calm && (
        <motion.div
          aria-hidden="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 0.88, 0.7, 0] }}
          transition={{ duration: 1.15, times: [0, 0.2, 0.72, 1], delay: 0.68, ease: 'easeInOut' }}
          className="pointer-events-none absolute inset-0"
        >
          <div className="cleflyric-splash-edge-ring absolute inset-0" />
          <div
            className="pointer-events-none absolute inset-0 opacity-65"
            style={{ filter: 'blur(12px)' }}
          >
            <div className="cleflyric-splash-edge-ring absolute inset-0" />
          </div>
        </motion.div>
      )}

      {/* Commanding Center Hero Composition */}
      <div className="relative z-10 flex flex-col items-center">
        {/* Official C-Wave Brand Mark Assembly (0.0s – 0.9s) */}
        <div className="relative flex h-40 w-40 sm:h-48 sm:w-48 items-center justify-center">
          {/* 2 Ultra-Thin Soft Gradient Pulse Rings on Lock */}
          {!calm &&
            [0, 1].map((ringIdx) => (
              <motion.span
                key={ringIdx}
                aria-hidden="true"
                initial={{ opacity: 0, scale: 0.72 }}
                animate={{ opacity: [0, 0.48, 0], scale: [0.72, 1.65] }}
                transition={{
                  duration: 0.88,
                  delay: 0.74 + ringIdx * 0.12,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="pointer-events-none absolute h-32 w-32 sm:h-36 sm:w-36 rounded-full will-change-[transform,opacity]"
                style={{
                  border:
                    ringIdx === 0
                      ? '1px solid rgba(34, 211, 238, 0.55)'
                      : '1px solid rgba(236, 72, 153, 0.42)',
                  boxShadow:
                    ringIdx === 0
                      ? '0 0 22px rgba(34, 211, 238, 0.25), inset 0 0 12px rgba(139, 92, 246, 0.18)'
                      : '0 0 20px rgba(236, 72, 153, 0.22)',
                }}
              />
            ))}

          <motion.svg
            viewBox="0 0 64 64"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            role="img"
            aria-label="CLEFLYRIC logo"
            initial={calm ? { opacity: 0 } : { opacity: 1, scale: 0.92 }}
            animate={
              calm
                ? { opacity: 1 }
                : { opacity: 1, scale: [0.92, 1.03, 1] }
            }
            transition={{
              duration: calm ? 0.35 : 0.85,
              times: calm ? undefined : [0, 0.76, 1],
              ease: [0.22, 1, 0.36, 1],
            }}
            className="relative z-10 h-36 w-36 sm:h-44 sm:w-44 overflow-visible will-change-[transform,opacity]"
            style={{
              filter:
                'drop-shadow(0 0 24px rgba(139, 92, 246, 0.48)) drop-shadow(0 0 10px rgba(34, 211, 238, 0.36))',
            }}
          >
            <defs>
              <linearGradient id={`${uid}-arc-grad`} x1="12" y1="20" x2="50" y2="44" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#22d3ee" />
                <stop offset="52%" stopColor="#8b5cf6" />
                <stop offset="100%" stopColor="#ec4899" />
              </linearGradient>
              <linearGradient id={`${uid}-wave-grad`} x1="8" y1="32" x2="56" y2="32" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#22d3ee" />
                <stop offset="50%" stopColor="#8b5cf6" />
                <stop offset="100%" stopColor="#ec4899" />
              </linearGradient>
              <mask id={`${uid}-cutout`}>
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

            {/* Upper & Lower C Arcs sweep open cleanly around the horizontal wave */}
            <g mask={`url(#${uid}-cutout)`}>
              <motion.path
                d={CLEFLYRIC_UPPER_C_PATH}
                stroke={`url(#${uid}-arc-grad)`}
                strokeWidth="5.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={calm ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0.45 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{
                  pathLength: {
                    duration: calm ? 0.01 : 0.78,
                    delay: calm ? 0 : 0.08,
                    ease: [0.22, 1, 0.36, 1],
                  },
                  opacity: { duration: 0.25, delay: calm ? 0 : 0.06 },
                }}
              />
              <motion.path
                d={CLEFLYRIC_LOWER_C_PATH}
                stroke={`url(#${uid}-arc-grad)`}
                strokeWidth="5.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={calm ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0.45 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{
                  pathLength: {
                    duration: calm ? 0.01 : 0.78,
                    delay: calm ? 0 : 0.08,
                    ease: [0.22, 1, 0.36, 1],
                  },
                  opacity: { duration: 0.25, delay: calm ? 0 : 0.06 },
                }}
              />
            </g>

            {/* Horizontal Cyan → Violet → Hot Pink Soundwave slicing through center */}
            <motion.path
              d={CLEFLYRIC_WAVE_PATH}
              stroke={`url(#${uid}-wave-grad)`}
              strokeWidth="4.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={calm ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0.5 }}
              animate={
                calm
                  ? { pathLength: 1, opacity: 1 }
                  : { pathLength: 1, opacity: [0.5, 1, 0.96, 1] }
              }
              transition={{
                pathLength: {
                  duration: calm ? 0.01 : 0.72,
                  delay: calm ? 0 : 0.04,
                  ease: [0.22, 1, 0.36, 1],
                },
                opacity: { duration: 0.75, delay: calm ? 0 : 0.04 },
              }}
            />
          </motion.svg>
        </div>

        {/* Larger Commanding CLEFLYRIC Wordmark Reveal (0.75s – 1.5s) */}
        <h1
          aria-label="CLEFLYRIC"
          className="mt-6 flex items-center justify-center font-display text-4xl sm:text-6xl font-bold tracking-[0.22em] pl-[0.22em]"
        >
          {BRAND_LETTERS.map((letter, idx) => (
            <motion.span
              key={`${letter}-${idx}`}
              initial={calm ? { opacity: 0 } : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: calm ? 0.3 : 0.44,
                delay: calm ? 0.04 : 0.68 + idx * 0.032,
                ease: [0.22, 1, 0.36, 1],
              }}
              className={
                calm
                  ? 'text-white'
                  : 'cleflyric-splash-wordmark inline-block will-change-[transform,opacity]'
              }
            >
              {letter}
            </motion.span>
          ))}
        </h1>

        {/* Hairline Divider */}
        <motion.div
          aria-hidden="true"
          initial={{ scaleX: calm ? 1 : 0, opacity: 0 }}
          animate={{ scaleX: 1, opacity: 1 }}
          transition={{
            duration: calm ? 0.28 : 0.46,
            delay: calm ? 0.08 : 0.98,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="mt-4 h-[1px] w-44 origin-center bg-gradient-to-r from-cyan-400/0 via-violet-300/65 to-pink-400/0 will-change-[transform,opacity]"
        />

        {/* Crisp Clean Tagline */}
        <motion.p
          initial={{ opacity: 0, y: calm ? 0 : 6 }}
          animate={{ opacity: 0.72, y: 0 }}
          transition={{
            duration: calm ? 0.28 : 0.42,
            delay: calm ? 0.1 : 1.06,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="mt-3 font-mono text-[10px] sm:text-xs uppercase tracking-[0.34em] text-white/75 pl-[0.34em]"
        >
          Live Lyric Visualizer
        </motion.p>
      </div>

      {/* Subtle Skip Hint */}
      {!calm && (
        <motion.span
          initial={{ opacity: 0 }}
          animate={{ opacity: 0.45 }}
          transition={{ duration: 0.35, delay: 0.35 }}
          className="pointer-events-none absolute bottom-7 font-mono text-[9px] uppercase tracking-[0.28em] text-white/50"
        >
          Click or press any key to skip
        </motion.span>
      )}
    </motion.div>
  );
}
