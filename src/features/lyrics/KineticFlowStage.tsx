import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDown,
  ArrowUp,
  Brain,
  Clock,
  Eye,
  Home,
  Music,
  Phone,
  Shirt,
  type LucideIcon,
} from 'lucide-react';
import {
  extractYouTubeVideoId,
  YouTubeVideoBackdrop,
} from '@/components/visuals/YouTubeVideoBackdrop';
import { useSyncedLyricIndex } from '@/hooks/useSyncedLyricIndex';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { audioEngine } from '@/utils/audioAnalyser';
import {
  EDGE_BEAM_GRADIENT,
  HOLLOW_RING_MASK,
  resolveEdgeColors,
  resolveEdgeLightParams,
  type Rgb,
} from '@/utils/edgeLight';
import { LYRIC_LOOKAHEAD_MS } from '@/utils/lyricTimeline';
import { getLiveProgressMs, subscribePlaybackClock } from '@/utils/playbackClock';
import { getBeatState, getSongBpm, getTapBeatOverride } from '@/utils/starBeat';

interface TimedWord {
  id: string;
  text: string;
  cleanKey: string;
  startMs: number;
  durationSec: number;
  lineTimeMs: number;
  lineIndex: number;
  wordIndex: number;
}

interface WarpStreak {
  angle: number;
  dist: number;
  speed: number;
  len: number;
  alpha: number;
  width: number;
}

interface TunnelPose {
  x: number;
  y: number;
  scale: number;
  opacity: number;
  filter: string;
  zIndex: number;
}

const STAGGER_PATTERN = [-1, 0.85, -0.55, 1, -0.75, 0.45] as const;

type WordVisual = { kind: 'icon'; icon: LucideIcon } | { kind: 'emoji'; emoji: string };

const KEYWORD_VISUAL_MAP: Record<string, WordVisual> = {
  // Minimal monochrome white icons for directional / structural words
  up: { kind: 'icon', icon: ArrowUp },
  rise: { kind: 'icon', icon: ArrowUp },
  high: { kind: 'icon', icon: ArrowUp },
  higher: { kind: 'icon', icon: ArrowUp },
  down: { kind: 'icon', icon: ArrowDown },
  fall: { kind: 'icon', icon: ArrowDown },
  low: { kind: 'icon', icon: ArrowDown },
  home: { kind: 'icon', icon: Home },
  house: { kind: 'icon', icon: Home },
  dress: { kind: 'icon', icon: Shirt },
  shirt: { kind: 'icon', icon: Shirt },
  coat: { kind: 'icon', icon: Shirt },
  music: { kind: 'icon', icon: Music },
  song: { kind: 'icon', icon: Music },
  beat: { kind: 'icon', icon: Music },
  sing: { kind: 'icon', icon: Music },
  eyes: { kind: 'icon', icon: Eye },
  look: { kind: 'icon', icon: Eye },
  see: { kind: 'icon', icon: Eye },
  time: { kind: 'icon', icon: Clock },
  wait: { kind: 'icon', icon: Clock },
  forever: { kind: 'icon', icon: Clock },
  phone: { kind: 'icon', icon: Phone },
  call: { kind: 'icon', icon: Phone },
  think: { kind: 'icon', icon: Brain },
  thinking: { kind: 'icon', icon: Brain },
  thinkin: { kind: 'icon', icon: Brain },
  mind: { kind: 'icon', icon: Brain },
  dream: { kind: 'icon', icon: Brain },

  // Expressive inline emojis for imagery / emotional words
  love: { kind: 'emoji', emoji: '❤️‍🔥' },
  heart: { kind: 'emoji', emoji: '❤️‍🔥' },
  baby: { kind: 'emoji', emoji: '💋' },
  kiss: { kind: 'emoji', emoji: '💋' },
  broken: { kind: 'emoji', emoji: '💔' },
  hurt: { kind: 'emoji', emoji: '💔' },
  pain: { kind: 'emoji', emoji: '💔' },
  fire: { kind: 'emoji', emoji: '🔥' },
  burn: { kind: 'emoji', emoji: '🔥' },
  hot: { kind: 'emoji', emoji: '🔥' },
  tonight: { kind: 'emoji', emoji: '🌙' },
  night: { kind: 'emoji', emoji: '🌙' },
  midnight: { kind: 'emoji', emoji: '🌙' },
  moon: { kind: 'emoji', emoji: '🌙' },
  sun: { kind: 'emoji', emoji: '☀️' },
  light: { kind: 'emoji', emoji: '☀️' },
  shine: { kind: 'emoji', emoji: '☀️' },
  bright: { kind: 'emoji', emoji: '☀️' },
  star: { kind: 'emoji', emoji: '✨' },
  stars: { kind: 'emoji', emoji: '✨' },
  sky: { kind: 'emoji', emoji: '✨' },
  magic: { kind: 'emoji', emoji: '✨' },
  karma: { kind: 'emoji', emoji: '✨' },
  fate: { kind: 'emoji', emoji: '✨' },
  rain: { kind: 'emoji', emoji: '🌧️' },
  cry: { kind: 'emoji', emoji: '🌧️' },
  tears: { kind: 'emoji', emoji: '🌧️' },
  ocean: { kind: 'emoji', emoji: '🌊' },
  wave: { kind: 'emoji', emoji: '🌊' },
  water: { kind: 'emoji', emoji: '🌊' },
  won: { kind: 'emoji', emoji: '🏆' },
  win: { kind: 'emoji', emoji: '🏆' },
  crown: { kind: 'emoji', emoji: '👑' },
  king: { kind: 'emoji', emoji: '👑' },
  queen: { kind: 'emoji', emoji: '👑' },
  gold: { kind: 'emoji', emoji: '👑' },
  dance: { kind: 'emoji', emoji: '🪩' },
  party: { kind: 'emoji', emoji: '🪩' },
  vibe: { kind: 'emoji', emoji: '🪩' },
  fly: { kind: 'emoji', emoji: '🕊️' },
  wings: { kind: 'emoji', emoji: '🕊️' },
  away: { kind: 'emoji', emoji: '🕊️' },
  free: { kind: 'emoji', emoji: '🕊️' },
  angel: { kind: 'emoji', emoji: '🪽' },
  heaven: { kind: 'emoji', emoji: '🪽' },
  devil: { kind: 'emoji', emoji: '😈' },
  wild: { kind: 'emoji', emoji: '😈' },
  diamond: { kind: 'emoji', emoji: '💎' },
  money: { kind: 'emoji', emoji: '💎' },
  rich: { kind: 'emoji', emoji: '💎' },
  fast: { kind: 'emoji', emoji: '⚡' },
  run: { kind: 'emoji', emoji: '⚡' },
  drive: { kind: 'emoji', emoji: '⚡' },
  ride: { kind: 'emoji', emoji: '⚡' },
  world: { kind: 'emoji', emoji: '🌍' },
  earth: { kind: 'emoji', emoji: '🌍' },
  rose: { kind: 'emoji', emoji: '🌹' },
  flower: { kind: 'emoji', emoji: '🌹' },
  bloom: { kind: 'emoji', emoji: '🌹' },
  ghost: { kind: 'emoji', emoji: '👻' },
  shadow: { kind: 'emoji', emoji: '👻' },
  smile: { kind: 'emoji', emoji: '😊' },
  happy: { kind: 'emoji', emoji: '😊' },
};

function getWordVisual(cleanKey: string): WordVisual | null {
  return KEYWORD_VISUAL_MAP[cleanKey] ?? null;
}

function getWordStagger(wordIdx: number): number {
  return STAGGER_PATTERN[Math.abs(wordIdx) % STAGGER_PATTERN.length];
}

function getTunnelStyle(
  offset: number,
  wordIdx: number,
  reducedMotion: boolean,
  performanceMode: 'high' | 'balanced' | 'low'
): TunnelPose {
  if (reducedMotion) {
    if (offset === 0) {
      return { x: 0, y: 0, scale: 1, opacity: 1, filter: 'none', zIndex: 40 };
    }
    if (offset === 1) {
      return { x: 0, y: -54, scale: 0.58, opacity: 0.56, filter: 'none', zIndex: 20 };
    }
    return { x: 0, y: 0, scale: 1, opacity: 0, filter: 'none', zIndex: 10 };
  }

  const stagger = getWordStagger(wordIdx);
  const useExitBlur = performanceMode !== 'low';
  const noBlur = useExitBlur ? 'blur(0px)' : 'none';
  const exitBlur =
    performanceMode === 'high' ? 'blur(6px)' : performanceMode === 'balanced' ? 'blur(3.5px)' : 'none';

  switch (offset) {
    case -1:
      return {
        x: stagger * 48,
        y: 108,
        scale: 1.92,
        opacity: 0,
        filter: exitBlur,
        zIndex: 26,
      };
    case 0:
      return { x: 0, y: 0, scale: 1, opacity: 1, filter: noBlur, zIndex: 40 };
    case 1:
      return { x: stagger * 38, y: -64, scale: 0.56, opacity: 0.66, filter: noBlur, zIndex: 20 };
    case 2:
      return { x: stagger * 30, y: -114, scale: 0.36, opacity: 0.34, filter: noBlur, zIndex: 12 };
    case 3:
    default:
      return { x: stagger * 18, y: -160, scale: 0.22, opacity: 0.14, filter: noBlur, zIndex: 6 };
  }
}

export const KineticFlowStage = memo(function KineticFlowStage() {
  const { lyrics, isLoading, track, seekToLine: seekSyncedLine } = useSyncedLyricIndex();
  const isPlaying = useCleflyricStore((s) => s.playback.isPlaying);
  const lyricOffsetMs = useCleflyricStore((s) => s.lyricOffsetMs);
  const palette = useCleflyricStore((s) => s.palette);
  const vibeEnergy = useCleflyricStore((s) => s.vibe.energy);
  const beatSync = useCleflyricStore((s) => s.beatSync);
  const reducedMotion = useCleflyricStore((s) => s.settings.reducedMotion);
  const performanceMode = useCleflyricStore((s) => s.settings.performanceMode);
  const animationIntensity = useCleflyricStore((s) => s.settings.animationIntensity);
  const metadataReactivity = useCleflyricStore((s) => s.settings.metadataReactivity);
  const effectiveIntensity = reducedMotion ? 0 : animationIntensity * (metadataReactivity === 'calm' ? 0.6 : 1);
  const isFullScreen = useCleflyricStore((s) => s.windowState.isFullScreen);
  const isMaximized = useCleflyricStore((s) => s.windowState.isMaximized);
  const route = useCleflyricStore((s) => s.route);
  const ambientVisibility = useCleflyricStore((s) => s.settings.ambientLineVisibility ?? 'fullscreen');
  const ambientStyle = useCleflyricStore((s) => s.settings.ambientLineStyle ?? 'hybrid');
  const ambientThickness = useCleflyricStore((s) => s.settings.ambientLineThickness ?? 3);
  const ambientIntensity = useCleflyricStore((s) => s.settings.ambientLineIntensity ?? 1.0);
  const ambientGlow = useCleflyricStore((s) => s.settings.ambientLineGlow ?? 0.8);
  const ambientFlow = useCleflyricStore((s) => s.settings.ambientLineFlow ?? true);
  const ambientColorMode = useCleflyricStore((s) => s.settings.ambientLineColorMode ?? 'song');
  const ambientFlowSpeed = useCleflyricStore((s) => s.settings.ambientLineFlowSpeed ?? 1.0);
  const ambientBeatSync = useCleflyricStore((s) => s.settings.ambientLineBeatSync ?? true);
  const themePreset = useCleflyricStore((s) => s.settings.themePreset);

  const cornerRadius = isFullScreen || isMaximized ? 0 : 8;
  const ownsEdgeLight = route === 'now-playing' || route === 'lyrics';
  const edgeActive =
    ownsEdgeLight &&
    (ambientVisibility === 'always' || (ambientVisibility === 'fullscreen' && isFullScreen));
  const edgeParams = resolveEdgeLightParams({
    style: ambientStyle,
    thickness: ambientThickness,
    intensity: ambientIntensity,
    glow: ambientGlow,
    performanceMode,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const edgeOverlayRef = useRef<HTMLDivElement | null>(null);
  const wordPulseRef = useRef(0);
  const vanishDriftRef = useRef(0);
  const edgeConfigRef = useRef({
    flow: ambientFlow,
    flowSpeed: ambientFlowSpeed,
    beatSync: ambientBeatSync,
    intensity: ambientIntensity,
    active: edgeActive,
  });
  useEffect(() => {
    edgeConfigRef.current = {
      flow: ambientFlow,
      flowSpeed: ambientFlowSpeed,
      beatSync: ambientBeatSync,
      intensity: ambientIntensity,
      active: edgeActive,
    };
  }, [ambientFlow, ambientFlowSpeed, ambientBeatSync, ambientIntensity, edgeActive]);
  const targetColorsRef = useRef<{ primary: Rgb; accent: Rgb }>(
    resolveEdgeColors({ colorMode: ambientColorMode, palette, themePreset })
  );
  useEffect(() => {
    targetColorsRef.current = resolveEdgeColors({
      colorMode: ambientColorMode,
      palette,
      themePreset,
    });
  }, [ambientColorMode, palette, themePreset]);
  const ytVideoId = useMemo(
    () => extractYouTubeVideoId(track?.externalUrl || track?.uri, track?.albumArtUrl),
    [track?.externalUrl, track?.uri, track?.albumArtUrl]
  );
  const [ytEmbedReady, setYtEmbedReady] = useState(false);

  // Build weighted word-by-word timeline across all synced lyric lines
  const wordTimeline = useMemo<TimedWord[]>(() => {
    if (!lyrics || !lyrics.isSynced || lyrics.lines.length === 0) return [];
    const items: TimedWord[] = [];
    const trackDuration = track?.durationMs || 0;
    let runningIdx = 0;

    for (let li = 0; li < lyrics.lines.length; li++) {
      const line = lyrics.lines[li];
      if (line.timeMs === null) continue;
      const lineStartMs = line.timeMs;
      const tokens = line.text.split(/\s+/).filter(Boolean);
      if (tokens.length === 0) continue;

      const nextLineTime = lyrics.lines[li + 1]?.timeMs ?? null;

      const rawGap =
        nextLineTime !== null && nextLineTime > lineStartMs
          ? nextLineTime - lineStartMs
          : trackDuration > lineStartMs
            ? trackDuration - lineStartMs
            : 3200;
      const activeSpanMs = Math.min(4400, Math.max(1, rawGap * 0.92));

      const weights = tokens.map((tok) => {
        const stripped = tok.replace(/[^\p{L}\p{N}']/gu, '');
        const hasPunct = /[,.;:!?…।]$/.test(tok);
        return Math.max(2, stripped.length) + (hasPunct ? 2.4 : 0);
      });
      const totalWeight = Math.max(1, weights.reduce((a, b) => a + b, 0));

      let acc = 0;
      const lineStartIdx = items.length;
      for (let wi = 0; wi < tokens.length; wi++) {
        const tok = tokens[wi];
        const wordStart = Math.round(lineStartMs + (acc / totalWeight) * activeSpanMs);
        acc += weights[wi];
        const cleanKey = tok.toLowerCase().replace(/[^a-z0-9]/g, '');
        items.push({
          id: `${track?.id || 'trk'}-${li}-${wi}-${runningIdx}`,
          text: tok,
          cleanKey,
          startMs: wordStart,
          durationSec: 0.36,
          lineTimeMs: lineStartMs,
          lineIndex: li,
          wordIndex: runningIdx,
        });
        runningIdx++;
      }

      const lineEndMs = lineStartMs + activeSpanMs;
      for (let k = lineStartIdx; k < items.length; k++) {
        const nextStartMs = k + 1 < items.length ? items[k + 1].startMs : lineEndMs;
        const durSec = (nextStartMs - items[k].startMs) / 1000;
        items[k].durationSec = Math.min(1.5, Math.max(0.12, durSec));
      }
    }
    return items;
  }, [lyrics, track?.id, track?.durationMs]);

  const [activeWordIdx, setActiveWordIdx] = useState(0);

  useEffect(() => {
    if (wordTimeline.length === 0) {
      setActiveWordIdx(0);
      return;
    }

    const computeWordIdx = () => {
      const effectiveMs = getLiveProgressMs() + lyricOffsetMs + LYRIC_LOOKAHEAD_MS;
      let lo = 0;
      let hi = wordTimeline.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (wordTimeline[mid].startMs <= effectiveMs) lo = mid + 1;
        else hi = mid;
      }
      const idx = Math.max(0, lo - 1);
      setActiveWordIdx((prev) => {
        if (prev !== idx) {
          wordPulseRef.current = 0.72;
          vanishDriftRef.current = getWordStagger(idx) * 0.015;
          return idx;
        }
        return prev;
      });
    };

    return subscribePlaybackClock(computeWordIdx);
  }, [wordTimeline, lyricOffsetMs]);

  const seekToLine = useCallback(
    (timeMs: number | null) => {
      seekSyncedLine(timeMs);
    },
    [seekSyncedLine]
  );

  // Layer 2 canvas: calm upper-center radial warp streaks + rAF driver for CSS edge-glow variables
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let w = canvas.clientWidth || 1200;
    let h = canvas.clientHeight || 720;
    const dpr = 1;

    const resize = () => {
      w = canvas.clientWidth || 1200;
      h = canvas.clientHeight || 720;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const maxR = Math.hypot(w, h) * 0.65;
    const streaks: WarpStreak[] = Array.from({ length: 55 }, (_, i) => ({
      angle: ((i * 137.508) % 360) * (Math.PI / 180) + (Math.random() - 0.5) * 0.08,
      dist: 36 + Math.random() * maxR,
      speed: 78 + Math.random() * 175,
      len: 10 + Math.random() * 28,
      alpha: 0.12 + Math.random() * 0.28,
      width: 0.55 + (i % 3) * 0.3,
    }));

    let rafId = 0;
    let lastNow = performance.now();
    let edgeAngleDeg = 24;
    let bloomEnv = 0;
    let playFactor = isPlaying ? 1 : 0;
    let smoothDriftX = 0;
    const curPrimary: Rgb = [...targetColorsRef.current.primary];
    const curAccent: Rgb = [...targetColorsRef.current.accent];
    let hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';

    const frame = (now: number) => {
      rafId = 0;
      if (hidden) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      // Smooth ~600ms color transition on song/theme change without restarting rAF loop
      const cLerp = 1 - Math.exp(-dt * 5.0);
      const tgtP = targetColorsRef.current.primary;
      const tgtA = targetColorsRef.current.accent;
      curPrimary[0] += (tgtP[0] - curPrimary[0]) * cLerp;
      curPrimary[1] += (tgtP[1] - curPrimary[1]) * cLerp;
      curPrimary[2] += (tgtP[2] - curPrimary[2]) * cLerp;
      curAccent[0] += (tgtA[0] - curAccent[0]) * cLerp;
      curAccent[1] += (tgtA[1] - curAccent[1]) * cLerp;
      curAccent[2] += (tgtA[2] - curAccent[2]) * cLerp;

      const audio = beatSync ? audioEngine.sample(dt, vibeEnergy, track?.id, isPlaying) : null;
      const tapOverride = getTapBeatOverride(track?.id);
      const bpm = tapOverride?.bpm ?? getSongBpm(vibeEnergy, track?.id);
      const starBeat = beatSync
        ? getBeatState(getLiveProgressMs(), bpm, isPlaying, tapOverride?.phaseAnchorMs ?? 0)
        : null;

      const rawBass = audio ? audio.bass : 0;
      const rawBeat = Math.max(
        audio ? audio.beatPulse : 0,
        starBeat ? starBeat.beatPulse * (starBeat.isBarDownbeat ? 1.0 : 0.86) : 0
      );
      const bp = reducedMotion || !beatSync ? 0 : Math.min(1.5, (rawBeat * 0.72 + rawBass * 0.28) * effectiveIntensity);

      wordPulseRef.current = Math.max(0, wordPulseRef.current * Math.exp(-dt * 4.5));
      if (wordPulseRef.current < 0.01) wordPulseRef.current = 0;

      playFactor += ((isPlaying ? 1 : 0) - playFactor) * (1 - Math.exp(-dt * 3.0));

      const edgeCfg = edgeConfigRef.current;
      const safeInt = Math.min(1.5, Math.max(0.25, edgeCfg.intensity));
      const edgeSpeedMult = Math.min(2.5, Math.max(0.2, edgeCfg.flowSpeed));
      const edgeBeatOn = beatSync && edgeCfg.beatSync;

      const edgeBeatHit =
        edgeBeatOn && isPlaying
          ? Math.min(1, rawBeat * 0.85 + rawBass * 0.3 + wordPulseRef.current * 0.35)
          : 0;
      const bloomRate = edgeBeatHit > bloomEnv ? 28 : 3.57;
      bloomEnv += (edgeBeatHit - bloomEnv) * (1 - Math.exp(-dt * bloomRate));

      if (!reducedMotion && edgeCfg.flow) {
        const beatEnergy = edgeBeatOn
          ? Math.min(1.15, bloomEnv * 0.85 + rawBass * 0.3 + wordPulseRef.current * 0.2)
          : 0;
        const baseDegPerSec = (14 + playFactor * (55.4 - 14)) * edgeSpeedMult;
        const surgeDegPerSec = edgeBeatOn ? playFactor * 95 * edgeSpeedMult : 0;
        edgeAngleDeg = (edgeAngleDeg + (baseDegPerSec + beatEnergy * surgeDegPerSec) * dt) % 360;
      }

      if (edgeCfg.active) {
        const baseInt = Math.min(1, (0.56 + playFactor * 0.19) * safeInt);
        const edgeIntensity = reducedMotion
          ? Math.min(1, 0.75 * safeInt)
          : Math.min(1, baseInt + (edgeBeatOn ? bloomEnv * 0.28 * safeInt : 0));

        const overlay = edgeOverlayRef.current;
        if (overlay) {
          overlay.style.setProperty('--edge-angle', `${edgeAngleDeg.toFixed(2)}deg`);
          overlay.style.setProperty(
            '--edge-c1',
            `rgb(${Math.round(curPrimary[0])}, ${Math.round(curPrimary[1])}, ${Math.round(curPrimary[2])})`
          );
          overlay.style.setProperty(
            '--edge-c2',
            `rgb(${Math.round(curAccent[0])}, ${Math.round(curAccent[1])}, ${Math.round(curAccent[2])})`
          );
          overlay.style.setProperty('--edge-intensity', edgeIntensity.toFixed(3));
        }
      }

      smoothDriftX += (vanishDriftRef.current - smoothDriftX) * (1 - Math.exp(-dt * 4.5));

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Subtle radial warp speed streaks from upper-center vanishing point
      const cx = w * (0.5 + smoothDriftX);
      const cy = h * 0.36;
      const diagMax = Math.hypot(w, h) * 0.68;
      const speedMult = reducedMotion
        ? 0.06
        : (isPlaying ? 0.72 + bp * 1.15 : 0.2) + wordPulseRef.current * 0.55;

      ctx.lineCap = 'round';
      for (const s of streaks) {
        s.dist += s.speed * speedMult * (0.42 + (s.dist / diagMax) * 1.4) * dt;
        if (s.dist > diagMax) {
          s.dist = 28 + Math.random() * 52;
        }

        const r1 = s.dist;
        const r2 = r1 + s.len * (0.62 + (r1 / diagMax) * 1.25) * (1 + bp * 0.32);
        const x1 = cx + Math.cos(s.angle) * r1;
        const y1 = cy + Math.sin(s.angle) * r1;
        const x2 = cx + Math.cos(s.angle) * r2;
        const y2 = cy + Math.sin(s.angle) * r2;

        const fadeIn = Math.min(1, r1 / 120);
        const fadeOut = Math.max(0, 1 - r1 / diagMax);
        const a = Math.min(0.42, s.alpha * fadeIn * (0.45 + fadeOut * 0.55) * (0.78 + bp * 0.42));
        if (a <= 0.01) continue;

        ctx.strokeStyle = `rgba(255, 250, 244, ${a.toFixed(3)})`;
        ctx.lineWidth = s.width;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      rafId = requestAnimationFrame(frame);
    };

    const startLoop = () => {
      if (!rafId && !hidden) {
        lastNow = performance.now();
        rafId = requestAnimationFrame(frame);
      }
    };
    const onVisibility = () => {
      hidden = document.visibilityState === 'hidden';
      if (hidden && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      } else {
        startLoop();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    startLoop();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
      ro.disconnect();
    };
  }, [beatSync, vibeEnergy, track?.id, isPlaying, reducedMotion, effectiveIntensity]);

  // Sliding depth window (-1..3) around activeWordIdx
  const visibleTunnelWords = useMemo(() => {
    if (!track || wordTimeline.length === 0) return [];
    const out: Array<{ word: TimedWord; offset: number }> = [];
    for (let offset = 3; offset >= -1; offset--) {
      const idx = activeWordIdx + offset;
      if (idx >= 0 && idx < wordTimeline.length) {
        out.push({ word: wordTimeline[idx], offset });
      }
    }
    return out;
  }, [track, wordTimeline, activeWordIdx]);

  const artFilter =
    performanceMode === 'low'
      ? 'blur(8px) saturate(1.18) brightness(0.5) contrast(1.06)'
      : 'blur(16px) saturate(1.28) brightness(0.54) contrast(1.08)';

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#06050a] select-none">
      {/* Layer 1: Live YouTube Video (when playing YT) or Soft Atmospheric Album Art Backdrop */}
      {!(ytVideoId && ytEmbedReady) && (
        <AnimatePresence mode="sync">
          {track?.albumArtUrl ? (
            <motion.img
              key={track.albumArtUrl}
              src={track.albumArtUrl}
              alt=""
              aria-hidden="true"
              initial={{ opacity: 0 }}
              animate={
                reducedMotion
                  ? { opacity: 0.72, scale: 1.08 }
                  : { opacity: 0.78, scale: [1.14, 1.2, 1.14] }
              }
              exit={{ opacity: 0 }}
              transition={
                reducedMotion
                  ? { duration: 0.6 }
                  : {
                      opacity: { duration: 0.9 },
                      scale: { duration: 16, repeat: Infinity, ease: 'easeInOut' },
                    }
              }
              style={{ filter: artFilter }}
              className="pointer-events-none absolute inset-0 h-full w-full object-cover"
            />
          ) : (
            <div
              aria-hidden="true"
              style={{
                background: [
                  `radial-gradient(circle at 46% 36%, ${palette.primary}68 0%, transparent 54%)`,
                  `radial-gradient(circle at 58% 64%, ${palette.secondary}54 0%, transparent 56%)`,
                  `radial-gradient(circle at 30% 72%, ${palette.accent}36 0%, transparent 52%)`,
                  '#06050a',
                ].join(', '),
              }}
              className="pointer-events-none absolute inset-0"
            />
          )}
        </AnimatePresence>
      )}

      <YouTubeVideoBackdrop
        videoId={ytVideoId}
        isPlaying={isPlaying}
        appearance="kinetic"
        onReadyChange={setYtEmbedReady}
      />

      {/* Deep cinematic spotlight vignette keeping center crisp behind text */}
      <div
        aria-hidden="true"
        style={{
          background:
            'radial-gradient(ellipse 68% 64% at 50% 48%, rgba(8,6,12,0.14) 0%, rgba(5,4,8,0.68) 68%, rgba(2,2,5,0.92) 100%)',
        }}
        className="pointer-events-none absolute inset-0 z-10"
      />

      {/* Layer 2: Upper-Center Radial Warp Streaks */}
      <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 z-20 h-full w-full" />

      {/* 2-Layer GPU-Composited Conic-Gradient Flowing Edge Glow (linked to Settings → Ambient Edge Light) */}
      <div
        ref={edgeOverlayRef}
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 z-40 overflow-hidden transition-opacity duration-500 ease-out ${
          edgeActive ? 'opacity-100' : 'opacity-0'
        }`}
        style={
          {
            borderRadius: cornerRadius ? `${cornerRadius}px` : 'inherit',
            '--edge-angle': '24deg',
            '--edge-c1': `rgb(${targetColorsRef.current.primary.join(', ')})`,
            '--edge-c2': `rgb(${targetColorsRef.current.accent.join(', ')})`,
            '--edge-intensity': Math.min(1, edgeParams.baseIntensity).toFixed(3),
          } as CSSProperties
        }
      >
        {/* Layer 1 — Wide soft inward colored glow ring (blur wrapper outside mask so inner edge feathers smoothly) */}
        {edgeActive && edgeParams.showMist && (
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
        {edgeActive && edgeParams.showLed && (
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

      {/* Layer 3: Cohesive 3D Z-Tunnel Word-by-Word Stage with Hybrid Inline Icons & Emojis */}
      {track && (
        <div
          style={{ perspective: '900px' }}
          className="pointer-events-none relative z-20 flex h-full w-full items-center justify-center px-6"
        >
          {isLoading ? (
            <p className="text-xs uppercase tracking-[0.28em] text-white/60">Syncing kinetic lyrics...</p>
          ) : visibleTunnelWords.length > 0 ? (
            <div className="relative flex h-56 w-full max-w-4xl items-center justify-center">
              <AnimatePresence initial={false}>
                {(() => {
                  const activeWordDurationSec = wordTimeline[activeWordIdx]?.durationSec ?? 0.36;
                  return visibleTunnelWords.map(({ word, offset }) => {
                    const pose = getTunnelStyle(offset, word.wordIndex, reducedMotion, performanceMode);
                    const exitPose = getTunnelStyle(-1, word.wordIndex, reducedMotion, performanceMode);
                    const visual = getWordVisual(word.cleanKey);
                    const isActive = offset === 0;
                    const isExiting = offset === -1;
                    const exitDuration = reducedMotion
                      ? 0.12
                      : Math.min(
                          0.24,
                          Math.max(0.08, Math.min(word.durationSec, activeWordDurationSec) * 0.68)
                        );
                    const transitionDuration = reducedMotion
                      ? 0.14
                      : isExiting
                        ? exitDuration
                        : Math.min(
                            0.3,
                            Math.max(
                              0.1,
                              Math.min(word.durationSec, activeWordDurationSec * 1.15) * 0.82
                            )
                          );
                    const enterStagger = getWordStagger(word.wordIndex);
                    const initialFilter =
                      !reducedMotion && performanceMode !== 'low' ? 'blur(0px)' : 'none';

                    const renderWordContent = (isGhost: boolean) => (
                      <>
                        <span>{word.text}</span>
                        {visual?.kind === 'icon' && (
                          <visual.icon
                            aria-hidden="true"
                            strokeWidth={2.2}
                            className={`ml-[0.18em] inline-block h-[0.68em] w-[0.68em] shrink-0 text-current ${
                              isGhost
                                ? ''
                                : isActive
                                  ? 'drop-shadow-[0_0_16px_rgba(255,255,255,0.52)]'
                                  : 'drop-shadow-[0_0_10px_rgba(255,255,255,0.28)]'
                            }`}
                          />
                        )}
                        {visual?.kind === 'emoji' && (
                          <span
                            aria-hidden="true"
                            className={`ml-[0.18em] inline-block text-[0.72em] leading-none align-[-0.04em] ${
                              isGhost
                                ? 'opacity-45'
                                : 'drop-shadow-[0_0_14px_rgba(255,255,255,0.35)]'
                            }`}
                          >
                            {visual.emoji}
                          </span>
                        )}
                      </>
                    );

                    return (
                      <motion.div
                        key={word.id}
                        initial={
                          reducedMotion
                            ? { opacity: 0 }
                            : {
                                x: enterStagger * 12,
                                y: -186,
                                scale: 0.16,
                                opacity: 0,
                                filter: initialFilter,
                              }
                        }
                        animate={{
                          x: pose.x,
                          y: pose.y,
                          scale: pose.scale,
                          opacity: pose.opacity,
                          filter: pose.filter,
                        }}
                        exit={
                          reducedMotion
                            ? { opacity: 0, transition: { duration: 0.1 } }
                            : {
                                x: exitPose.x,
                                y: exitPose.y,
                                scale: exitPose.scale,
                                opacity: 0,
                                filter: exitPose.filter,
                                transition: {
                                  duration: Math.max(0.06, exitDuration * 0.72),
                                  ease: [0.16, 1, 0.3, 1],
                                },
                              }
                        }
                        transition={{
                          duration: transitionDuration,
                          ease: isExiting ? [0.16, 1, 0.3, 1] : [0.22, 1, 0.36, 1],
                        }}
                        style={{ zIndex: pose.zIndex }}
                        className={`absolute flex items-center justify-center text-center whitespace-nowrap will-change-[transform,opacity] ${
                          isActive ? 'pointer-events-auto' : 'pointer-events-none'
                        }`}
                      >
                        {isActive ? (
                          <button
                            type="button"
                            onClick={() => seekToLine(word.lineTimeMs)}
                            style={{
                              fontSize: 'clamp(3.1rem, 8.2vw, 6.2rem)',
                              color: '#FFFFFF',
                              textShadow:
                                '0 0 28px rgba(255,255,255,0.42), 0 0 10px rgba(255,255,255,0.28), 0 10px 30px rgba(0,0,0,0.88), 0 2px 8px rgba(0,0,0,0.9)',
                            }}
                            className="inline-flex cursor-pointer items-center justify-center border-0 bg-transparent px-3 py-1 font-extrabold leading-none tracking-[-0.04em] text-white transition-opacity hover:opacity-90 focus:outline-none"
                          >
                            {renderWordContent(false)}
                          </button>
                        ) : (
                          <div className="relative flex items-center justify-center">
                            {/* Lightweight directional zoom-blur echo trails on exit */}
                            {isExiting && !reducedMotion && performanceMode !== 'low' && (
                              <>
                                <span
                                  aria-hidden="true"
                                  style={{
                                    fontSize: 'clamp(3.1rem, 8.2vw, 6.2rem)',
                                    transform: `translate3d(${(-exitPose.x * 0.18).toFixed(1)}px, -14px, 0) scale(0.92)`,
                                  }}
                                  className="pointer-events-none absolute inline-flex items-center justify-center px-2 font-bold leading-none tracking-[-0.03em] text-white/18"
                                >
                                  {renderWordContent(true)}
                                </span>
                                <span
                                  aria-hidden="true"
                                  style={{
                                    fontSize: 'clamp(3.1rem, 8.2vw, 6.2rem)',
                                    transform: `translate3d(${(-exitPose.x * 0.34).toFixed(1)}px, -28px, 0) scale(0.84)`,
                                  }}
                                  className="pointer-events-none absolute inline-flex items-center justify-center px-2 font-bold leading-none tracking-[-0.03em] text-white/9"
                                >
                                  {renderWordContent(true)}
                                </span>
                              </>
                            )}

                            <span
                              style={{ fontSize: 'clamp(3.1rem, 8.2vw, 6.2rem)' }}
                              className="inline-flex items-center justify-center px-2 font-bold leading-none tracking-[-0.03em] text-white/88 drop-shadow-[0_6px_18px_rgba(0,0,0,0.65)]"
                            >
                              {renderWordContent(false)}
                            </span>
                          </div>
                        )}
                      </motion.div>
                    );
                  });
                })()}
              </AnimatePresence>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
});
