import { useEffect, useRef } from 'react';
import { useSonoraStore } from '@/store/useSonoraStore';
import { audioEngine } from '@/utils/audioAnalyser';

/**
 * Soft perimeter aura lighting that illuminates the screen edges exclusively
 * while the app is in fullscreen mode, gently breathing with the track's
 * palette and beat when Beat Sync is enabled.
 */
export function FullscreenAura() {
  const isFullScreen = useSonoraStore((s) => s.windowState.isFullScreen);
  const palette = useSonoraStore((s) => s.palette);
  const isPlaying = useSonoraStore((s) => s.playback.isPlaying);
  const trackId = useSonoraStore((s) => s.playback.track?.id);
  const vibeEnergy = useSonoraStore((s) => s.vibe.energy);
  const beatSync = useSonoraStore((s) => s.beatSync);
  const reducedMotion = useSonoraStore((s) => s.settings.reducedMotion);

  const auraRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = auraRef.current;
    if (!el) return;

    if (!isFullScreen || reducedMotion || !beatSync) {
      el.style.setProperty('--aura-boost', '0');
      return;
    }

    let rafId = 0;
    let lastNow = performance.now();
    let smooth = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;
      const frame = audioEngine.sample(dt, vibeEnergy, trackId, isPlaying);
      const target = isPlaying ? frame.beatPulse * 0.65 + frame.bass * 0.35 : 0.08;
      smooth += (target - smooth) * (1 - Math.exp(-8 * dt));
      el.style.setProperty('--aura-boost', smooth.toFixed(3));
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isFullScreen, reducedMotion, beatSync, isPlaying, trackId, vibeEnergy]);

  return (
    <div
      ref={auraRef}
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-[5] overflow-hidden transition-opacity duration-700 ease-out ${
        isFullScreen ? 'opacity-100' : 'opacity-0'
      }`}
      style={{
        ['--aura-boost' as string]: '0',
      }}
    >
      {/* Top-left & bottom-right primary/accent corner blooms */}
      <div
        className="absolute -inset-6 will-change-[opacity,transform]"
        style={{
          opacity: 'calc(0.42 + var(--aura-boost) * 0.38)',
          transform: 'scale(calc(1 + var(--aura-boost) * 0.025))',
          background: [
            `radial-gradient(ellipse 46% 24% at 15% 0%, ${palette.primary}66 0%, transparent 72%)`,
            `radial-gradient(ellipse 46% 24% at 85% 100%, ${palette.accent}5c 0%, transparent 72%)`,
            `radial-gradient(ellipse 26% 48% at 0% 72%, ${palette.secondary}4d 0%, transparent 72%)`,
            `radial-gradient(ellipse 26% 48% at 100% 28%, ${palette.primary}4d 0%, transparent 72%)`,
          ].join(', '),
          mixBlendMode: 'screen',
        }}
      />

      {/* Crisp inner edge halo frame */}
      <div
        className="absolute inset-0"
        style={{
          opacity: 'calc(0.3 + var(--aura-boost) * 0.45)',
          boxShadow: `inset 0 0 72px ${palette.primary}44, inset 0 0 130px ${palette.accent}28`,
        }}
      />
    </div>
  );
}
