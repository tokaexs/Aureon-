import { CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import { useSonoraStore } from '@/store/useSonoraStore';
import { audioEngine } from '@/utils/audioAnalyser';
import { resolveHogwartsHouse } from '@/utils/hogwartsHouses';

/**
 * Configurable ambient perimeter edge lighting supporting soft Mist Glow,
 * sharp addressable LED Line strips, or Hybrid (LED + Mist) modes.
 */
export function FullscreenAura() {
  const isFullScreen = useSonoraStore((s) => s.windowState.isFullScreen);
  const visualizer = useSonoraStore((s) => s.visualizer);
  const palette = useSonoraStore((s) => s.palette);
  const isPlaying = useSonoraStore((s) => s.playback.isPlaying);
  const track = useSonoraStore((s) => s.playback.track);
  const trackId = track?.id;
  const hogwartsHouseOverride = useSonoraStore((s) => s.hogwartsHouseOverride);
  const hogwartsSortNonce = useSonoraStore((s) => s.hogwartsSortNonce);
  const vibeEnergy = useSonoraStore((s) => s.vibe.energy);
  const beatSync = useSonoraStore((s) => s.beatSync);
  const reducedMotion = useSonoraStore((s) => s.settings.reducedMotion);
  const [documentVisible, setDocumentVisible] = useState(
    () => typeof document === 'undefined' || document.visibilityState !== 'hidden'
  );

  const visibility = useSonoraStore((s) => s.settings.ambientLineVisibility ?? 'fullscreen');
  const style = useSonoraStore((s) => s.settings.ambientLineStyle ?? 'mist');
  const thickness = useSonoraStore((s) => s.settings.ambientLineThickness ?? 4);
  const intensity = useSonoraStore((s) => s.settings.ambientLineIntensity ?? 1.0);
  const glow = useSonoraStore((s) => s.settings.ambientLineGlow ?? 0.85);
  const flow = useSonoraStore((s) => s.settings.ambientLineFlow ?? true);

  const auraPalette = useMemo(() => {
    if (visualizer === 'hogwarts') {
      const h = resolveHogwartsHouse(track, hogwartsHouseOverride, hogwartsSortNonce);
      return {
        primary: h.primaryBright,
        secondary: h.secondary,
        accent: h.accent,
      };
    }
    return palette;
  }, [visualizer, track, hogwartsHouseOverride, hogwartsSortNonce, palette]);

  const isActive =
    visibility === 'always' || (visibility === 'fullscreen' && isFullScreen);

  const auraRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onVisibilityChange = () => setDocumentVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  useEffect(() => {
    const el = auraRef.current;
    if (!el) return;

    if (!isActive || !documentVisible || reducedMotion) {
      el.style.setProperty('--aura-boost', '0');
      el.style.setProperty('--aura-angle', '125deg');
      return;
    }

    if (!beatSync && !flow) {
      el.style.setProperty('--aura-boost', '0');
      return;
    }

    let rafId = 0;
    let lastNow = performance.now();
    let smooth = 0;
    let angle = 125;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;
      const frame = audioEngine.sample(dt, vibeEnergy, trackId, isPlaying);

      if (beatSync) {
        const target = isPlaying ? frame.beatPulse * 0.68 + frame.bass * 0.32 : 0.08;
        smooth += (target - smooth) * (1 - Math.exp(-8 * dt));
        el.style.setProperty('--aura-boost', smooth.toFixed(3));
      } else {
        el.style.setProperty('--aura-boost', '0');
      }

      if (flow) {
        const degPerSec = isPlaying ? 32 + smooth * 42 + vibeEnergy * 18 : 16;
        angle = (angle + degPerSec * dt) % 360;
        el.style.setProperty('--aura-angle', `${angle.toFixed(1)}deg`);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isActive, documentVisible, reducedMotion, beatSync, flow, isPlaying, trackId, vibeEnergy]);

  const showMist = style === 'mist' || style === 'hybrid';
  const showLed = style === 'led' || style === 'hybrid';
  const safeThick = Math.min(24, Math.max(1, thickness));
  const safeGlow = Math.max(0, glow);
  const safeInt = Math.min(1.5, Math.max(0.25, intensity));

  const ledMaskStyle: CSSProperties = {
    padding: `${safeThick}px`,
    WebkitMask:
      'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
    WebkitMaskComposite: 'xor',
    mask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
    maskComposite: 'exclude',
  };

  const innerCoreThick = safeThick >= 6 ? 2 : 1;
  const innerCoreMaskStyle: CSSProperties = {
    padding: `${innerCoreThick}px`,
    WebkitMask:
      'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
    WebkitMaskComposite: 'xor',
    mask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
    maskComposite: 'exclude',
  };

  const mistCornerScale = 1 + (safeThick - 4) * 0.02;
  const bloomPrimaryPx = Math.round((14 + safeGlow * 54 + safeThick * 1.4));
  const bloomAccentPx = Math.round((28 + safeGlow * 92 + safeThick * 2.1));

  return (
    <div
      ref={auraRef}
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-[5] overflow-hidden transition-opacity duration-500 ease-out ${
        isActive ? 'opacity-100' : 'opacity-0'
      }`}
      style={{
        ['--aura-boost' as string]: '0',
        ['--aura-angle' as string]: '125deg',
      }}
    >
      {/* Mist Glow Layer */}
      {showMist && (
        <div
          className="absolute -inset-6 will-change-[opacity,transform]"
          style={{
            opacity: `calc(${(0.38 * safeInt * (style === 'hybrid' ? 0.65 : 1)).toFixed(3)} + var(--aura-boost) * ${(0.34 * safeInt).toFixed(3)})`,
            transform: `scale(calc(${mistCornerScale.toFixed(3)} + var(--aura-boost) * 0.025))`,
            background: [
              `radial-gradient(ellipse 46% 24% at 15% 0%, ${auraPalette.primary}70 0%, transparent 72%)`,
              `radial-gradient(ellipse 46% 24% at 85% 100%, ${auraPalette.accent}66 0%, transparent 72%)`,
              `radial-gradient(ellipse 26% 48% at 0% 72%, ${auraPalette.secondary}55 0%, transparent 72%)`,
              `radial-gradient(ellipse 26% 48% at 100% 28%, ${auraPalette.primary}55 0%, transparent 72%)`,
            ].join(', '),
            mixBlendMode: 'screen',
          }}
        />
      )}

      {/* Outer Neon Bloom Halo */}
      {safeGlow > 0.01 && (
        <div
          className="absolute inset-0"
          style={{
            opacity: `calc(${(Math.min(1, 0.34 * safeInt * Math.min(1.25, safeGlow))).toFixed(3)} + var(--aura-boost) * ${(0.38 * safeInt).toFixed(3)})`,
            boxShadow: `inset 0 0 ${bloomPrimaryPx}px ${auraPalette.primary}66, inset 0 0 ${bloomAccentPx}px ${auraPalette.accent}44`,
          }}
        />
      )}

      {/* Sharp Addressable LED Perimeter Line */}
      {showLed && (
        <>
          <div
            className="absolute inset-0 will-change-[opacity]"
            style={{
              ...ledMaskStyle,
              opacity: `calc(${Math.min(1, 0.72 * safeInt).toFixed(3)} + var(--aura-boost) * 0.28)`,
              background: `conic-gradient(from var(--aura-angle), ${auraPalette.primary}, ${auraPalette.accent}, ${auraPalette.secondary}, ${auraPalette.primary})`,
            }}
          />
          {safeThick >= 3 && (
            <div
              className="absolute inset-0"
              style={{
                ...innerCoreMaskStyle,
                opacity: `calc(${Math.min(0.85, 0.48 * safeInt).toFixed(3)} + var(--aura-boost) * 0.28)`,
                background: 'linear-gradient(135deg, rgba(255,255,255,0.92), rgba(255,255,255,0.45), rgba(255,255,255,0.92))',
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
