import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { audioEngine } from '@/utils/audioAnalyser';
import {
  EDGE_BEAM_GRADIENT,
  HOLLOW_RING_MASK,
  resolveEdgeColors,
  resolveEdgeLightParams,
  type Rgb,
} from '@/utils/edgeLight';
import { resolveHogwartsHouse } from '@/utils/hogwartsHouses';
import { getLiveProgressMs } from '@/utils/playbackClock';
import { getBeatState, getSongBpm, getTapBeatOverride } from '@/utils/starBeat';

const GLYPH_EDGE_RED_COLORS: { primary: Rgb; accent: Rgb } = {
  primary: [255, 36, 66],
  accent: [255, 68, 92],
};

/**
 * Shared app-wide ambient perimeter edge light rendered with the same
 * 2-layer GPU-composited conic-gradient engine as KineticFlowStage.
 * Automatically suppressed when KineticFlowStage owns the edge light on
 * Now Playing / Lyrics routes so there is never a double border.
 */
export function FullscreenAura() {
  const route = useCleflyricStore((s) => s.route);
  const isFullScreen = useCleflyricStore((s) => s.windowState.isFullScreen);
  const isMaximized = useCleflyricStore((s) => s.windowState.isMaximized);
  const visualizer = useCleflyricStore((s) => s.visualizer);
  const palette = useCleflyricStore((s) => s.palette);
  const isPlaying = useCleflyricStore((s) => s.playback.isPlaying);
  const track = useCleflyricStore((s) => s.playback.track);
  const trackId = track?.id;
  const hogwartsHouseOverride = useCleflyricStore((s) => s.hogwartsHouseOverride);
  const hogwartsSortNonce = useCleflyricStore((s) => s.hogwartsSortNonce);
  const vibeEnergy = useCleflyricStore((s) => s.vibe.energy);
  const beatSync = useCleflyricStore((s) => s.beatSync);
  const reducedMotion = useCleflyricStore((s) => s.settings.reducedMotion);
  const performanceMode = useCleflyricStore((s) => s.settings.performanceMode);
  const themePreset = useCleflyricStore((s) => s.settings.themePreset);

  const [documentVisible, setDocumentVisible] = useState(
    () => typeof document === 'undefined' || document.visibilityState !== 'hidden'
  );

  const visibility = useCleflyricStore((s) => s.settings.ambientLineVisibility ?? 'fullscreen');
  const style = useCleflyricStore((s) => s.settings.ambientLineStyle ?? 'hybrid');
  const thickness = useCleflyricStore((s) => s.settings.ambientLineThickness ?? 3);
  const intensity = useCleflyricStore((s) => s.settings.ambientLineIntensity ?? 1.0);
  const glow = useCleflyricStore((s) => s.settings.ambientLineGlow ?? 0.8);
  const flow = useCleflyricStore((s) => s.settings.ambientLineFlow ?? true);
  const colorMode = useCleflyricStore((s) => s.settings.ambientLineColorMode ?? 'song');
  const flowSpeed = useCleflyricStore((s) => s.settings.ambientLineFlowSpeed ?? 1.0);
  const ambientBeatSync = useCleflyricStore((s) => s.settings.ambientLineBeatSync ?? true);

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

  const suppressedByKinetic =
    visualizer === 'kinetic-flow' && (route === 'now-playing' || route === 'lyrics');
  const isActive =
    !suppressedByKinetic &&
    (visibility === 'always' || (visibility === 'fullscreen' && isFullScreen));

  const edgeParams = resolveEdgeLightParams({
    style,
    thickness,
    intensity,
    glow,
    performanceMode,
  });

  const resolvedEdgeColors = useMemo(
    () =>
      visualizer === 'glyph-motion'
        ? GLYPH_EDGE_RED_COLORS
        : resolveEdgeColors({
            colorMode,
            palette: auraPalette,
            themePreset,
          }),
    [visualizer, colorMode, auraPalette, themePreset]
  );

  const auraRef = useRef<HTMLDivElement | null>(null);
  const targetColorsRef = useRef<{ primary: Rgb; accent: Rgb }>(resolvedEdgeColors);
  useEffect(() => {
    targetColorsRef.current = resolvedEdgeColors;
  }, [resolvedEdgeColors]);

  const configRef = useRef({ flow, flowSpeed, beatSync: ambientBeatSync, intensity });
  useEffect(() => {
    configRef.current = { flow, flowSpeed, beatSync: ambientBeatSync, intensity };
  }, [flow, flowSpeed, ambientBeatSync, intensity]);

  useEffect(() => {
    const onVisibilityChange = () => setDocumentVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  useEffect(() => {
    const el = auraRef.current;
    if (!el || !isActive || !documentVisible) return;

    let rafId = 0;
    let lastNow = performance.now();
    let angleDeg = 24;
    let bloomEnv = 0;
    let playFactor = isPlaying ? 1 : 0;
    const curPrimary: Rgb = [...targetColorsRef.current.primary];
    const curAccent: Rgb = [...targetColorsRef.current.accent];

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      const cLerp = 1 - Math.exp(-dt * 5.0);
      const tgtP = targetColorsRef.current.primary;
      const tgtA = targetColorsRef.current.accent;
      curPrimary[0] += (tgtP[0] - curPrimary[0]) * cLerp;
      curPrimary[1] += (tgtP[1] - curPrimary[1]) * cLerp;
      curPrimary[2] += (tgtP[2] - curPrimary[2]) * cLerp;
      curAccent[0] += (tgtA[0] - curAccent[0]) * cLerp;
      curAccent[1] += (tgtA[1] - curAccent[1]) * cLerp;
      curAccent[2] += (tgtA[2] - curAccent[2]) * cLerp;

      const cfg = configRef.current;
      const safeInt = Math.min(1.5, Math.max(0.25, cfg.intensity));
      const speedMult = Math.min(2.5, Math.max(0.2, cfg.flowSpeed));
      const edgeBeatOn = beatSync && cfg.beatSync;

      const audio = edgeBeatOn ? audioEngine.sample(dt, vibeEnergy, trackId, isPlaying) : null;
      const tapOverride = edgeBeatOn ? getTapBeatOverride(trackId) : null;
      const bpm = tapOverride?.bpm ?? getSongBpm(vibeEnergy, trackId);
      const starBeat = edgeBeatOn
        ? getBeatState(getLiveProgressMs(), bpm, isPlaying, tapOverride?.phaseAnchorMs ?? 0)
        : null;

      const rawBass = audio ? audio.bass : 0;
      const rawBeat = Math.max(
        audio ? audio.beatPulse : 0,
        starBeat ? starBeat.beatPulse * (starBeat.isBarDownbeat ? 1.0 : 0.86) : 0
      );

      playFactor += ((isPlaying ? 1 : 0) - playFactor) * (1 - Math.exp(-dt * 3.0));

      const beatHit = edgeBeatOn && isPlaying ? Math.min(1, rawBeat * 0.85 + rawBass * 0.3) : 0;
      const bloomRate = beatHit > bloomEnv ? 28 : 3.57;
      bloomEnv += (beatHit - bloomEnv) * (1 - Math.exp(-dt * bloomRate));

      if (!reducedMotion && cfg.flow) {
        const beatEnergy = edgeBeatOn ? Math.min(1.15, bloomEnv * 0.85 + rawBass * 0.3) : 0;
        const baseDegPerSec = (14 + playFactor * (55.4 - 14)) * speedMult;
        const surgeDegPerSec = edgeBeatOn ? playFactor * 95 * speedMult : 0;
        angleDeg = (angleDeg + (baseDegPerSec + beatEnergy * surgeDegPerSec) * dt) % 360;
      }

      const baseInt = Math.min(1, (0.56 + playFactor * 0.19) * safeInt);
      const edgeIntensity = reducedMotion
        ? Math.min(1, 0.75 * safeInt)
        : Math.min(1, baseInt + (edgeBeatOn ? bloomEnv * 0.28 * safeInt : 0));

      el.style.setProperty('--edge-angle', `${angleDeg.toFixed(2)}deg`);
      el.style.setProperty(
        '--edge-c1',
        `rgb(${Math.round(curPrimary[0])}, ${Math.round(curPrimary[1])}, ${Math.round(curPrimary[2])})`
      );
      el.style.setProperty(
        '--edge-c2',
        `rgb(${Math.round(curAccent[0])}, ${Math.round(curAccent[1])}, ${Math.round(curAccent[2])})`
      );
      el.style.setProperty('--edge-intensity', edgeIntensity.toFixed(3));

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isActive, documentVisible, reducedMotion, beatSync, isPlaying, trackId, vibeEnergy]);

  const cornerRadius = isFullScreen || isMaximized ? 0 : 8;

  return (
    <div
      ref={auraRef}
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-[5] overflow-hidden transition-opacity duration-500 ease-out ${
        isActive ? 'opacity-100' : 'opacity-0'
      }`}
      style={
        {
          borderRadius: cornerRadius ? `${cornerRadius}px` : 0,
          '--edge-angle': '24deg',
          '--edge-c1': `rgb(${resolvedEdgeColors.primary.join(', ')})`,
          '--edge-c2': `rgb(${resolvedEdgeColors.accent.join(', ')})`,
          '--edge-intensity': Math.min(1, edgeParams.baseIntensity).toFixed(3),
        } as CSSProperties
      }
    >
      {/* Layer 1 — Wide soft inward colored glow ring (blur wrapper outside mask) */}
      {isActive && edgeParams.showMist && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: 'inherit',
            filter: `blur(${edgeParams.mistBlurPx}px)`,
            opacity: `calc(var(--edge-intensity) * ${edgeParams.mistOpacityFactor.toFixed(3)})`,
            mixBlendMode: 'screen',
          }}
        >
          <div
            style={{
              position: 'absolute',
              inset: `${edgeParams.mistInsetPx}px`,
              padding: `${edgeParams.mistPaddingPx}px`,
              borderRadius: 'inherit',
              background: EDGE_BEAM_GRADIENT,
              ...HOLLOW_RING_MASK,
            }}
          />
        </div>
      )}

      {/* Layer 2 — Crisp LED perimeter filament */}
      {isActive && edgeParams.showLed && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            padding: `${edgeParams.ledPaddingPx}px`,
            borderRadius: 'inherit',
            background: EDGE_BEAM_GRADIENT,
            ...HOLLOW_RING_MASK,
            opacity: 'var(--edge-intensity)',
          }}
        />
      )}
    </div>
  );
}
