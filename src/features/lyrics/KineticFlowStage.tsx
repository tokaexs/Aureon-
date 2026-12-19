import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useLyricsQuery } from '@/hooks/useLyricsQuery';
import { getElectronAPI } from '@/services/electronBridge';
import { useSonoraStore } from '@/store/useSonoraStore';
import { audioEngine } from '@/utils/audioAnalyser';
import {
  getLiveProgressMs,
  getPlaybackClockSnapshot,
  subscribePlaybackClock,
  syncPlaybackClock,
} from '@/utils/playbackClock';
import {
  extractYouTubeVideoId,
  YouTubeVideoBackdrop,
} from '@/components/visuals/YouTubeVideoBackdrop';
import { hexToRgb } from '@/utils/starBeat';

interface TimedWord {
  id: string;
  text: string;
  cleanKey: string;
  startMs: number;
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

interface LineTrajectory {
  inX: number;
  inY: number;
  inScale: number;
  inRotate: number;
  inSkewX: number;
  outX: number;
  outY: number;
  outScale: number;
  outRotate: number;
  biasX: number;
  biasY: number;
}

interface WordEmojiMatch {
  main: string;
  accents: [string, string];
}

const LINE_TRAJECTORIES: readonly LineTrajectory[] = [
  // 1. Upper-left diagonal swoop
  {
    inX: -155,
    inY: -105,
    inScale: 0.28,
    inRotate: -7,
    inSkewX: 0,
    outX: 145,
    outY: 95,
    outScale: 2.1,
    outRotate: 6,
    biasX: -0.06,
    biasY: -0.04,
  },
  // 2. Upper-right diagonal dive
  {
    inX: 155,
    inY: -105,
    inScale: 0.28,
    inRotate: 7,
    inSkewX: 0,
    outX: -145,
    outY: 95,
    outScale: 2.1,
    outRotate: -6,
    biasX: 0.06,
    biasY: -0.04,
  },
  // 3. Rising horizon ascent
  {
    inX: 0,
    inY: 135,
    inScale: 0.35,
    inRotate: 0,
    inSkewX: 0,
    outX: 0,
    outY: -125,
    outScale: 2.2,
    outRotate: 0,
    biasX: 0,
    biasY: 0.06,
  },
  // 4. Left-to-right kinetic whip
  {
    inX: -210,
    inY: -18,
    inScale: 0.52,
    inRotate: -4,
    inSkewX: -8,
    outX: 210,
    outY: 24,
    outScale: 2.1,
    outRotate: 4,
    biasX: -0.08,
    biasY: 0,
  },
  // 5. Right-to-left kinetic whip
  {
    inX: 210,
    inY: -18,
    inScale: 0.52,
    inRotate: 4,
    inSkewX: 8,
    outX: -210,
    outY: 24,
    outScale: 2.1,
    outRotate: -4,
    biasX: 0.08,
    biasY: 0,
  },
  // 6. Classic 3D center tunnel
  {
    inX: 0,
    inY: -135,
    inScale: 0.24,
    inRotate: 0,
    inSkewX: 0,
    outX: 0,
    outY: 108,
    outScale: 2.25,
    outRotate: 0,
    biasX: 0,
    biasY: -0.05,
  },
];

const EMOJI_MAP: Record<string, WordEmojiMatch> = {
  up: { main: '⬆️', accents: ['✨', '🚀'] },
  rise: { main: '⬆️', accents: ['✨', '🌤️'] },
  high: { main: '⬆️', accents: ['☁️', '✨'] },
  higher: { main: '⬆️', accents: ['✨', '🕊️'] },
  down: { main: '⬇️', accents: ['🌊', '💫'] },
  fall: { main: '⬇️', accents: ['🍂', '💫'] },
  low: { main: '⬇️', accents: ['🌙', '💧'] },
  home: { main: '🏠', accents: ['🕯️', '✨'] },
  house: { main: '🏠', accents: ['✨', '🌿'] },
  tonight: { main: '🌙', accents: ['✨', '🌌'] },
  night: { main: '🌙', accents: ['⭐', '🌃'] },
  midnight: { main: '🌙', accents: ['✨', '🕯️'] },
  moon: { main: '🌙', accents: ['⭐', '✨'] },
  sun: { main: '☀️', accents: ['✨', '🌻'] },
  light: { main: '☀️', accents: ['✨', '💫'] },
  shine: { main: '☀️', accents: ['✨', '🌟'] },
  bright: { main: '☀️', accents: ['⚡', '✨'] },
  love: { main: '❤️‍🔥', accents: ['✨', '💫'] },
  heart: { main: '❤️‍🔥', accents: ['💓', '✨'] },
  baby: { main: '💋', accents: ['❤️', '✨'] },
  kiss: { main: '💋', accents: ['💫', '❤️'] },
  broken: { main: '💔', accents: ['🥀', '💧'] },
  hurt: { main: '💔', accents: ['🌧️', '🕯️'] },
  pain: { main: '💔', accents: ['⚡', '🥀'] },
  fire: { main: '🔥', accents: ['⚡', '✨'] },
  burn: { main: '🔥', accents: ['💥', '✨'] },
  hot: { main: '🔥', accents: ['☀️', '🌶️'] },
  star: { main: '✨', accents: ['🌟', '🌌'] },
  stars: { main: '✨', accents: ['🌠', '🌙'] },
  sky: { main: '✨', accents: ['☁️', '🌌'] },
  magic: { main: '✨', accents: ['🪄', '💫'] },
  rain: { main: '🌧️', accents: ['💧', '☔'] },
  cry: { main: '🌧️', accents: ['💧', '💔'] },
  tears: { main: '🌧️', accents: ['💧', '🫧'] },
  ocean: { main: '🌊', accents: ['🐚', '💧'] },
  wave: { main: '🌊', accents: ['🌀', '💧'] },
  water: { main: '🌊', accents: ['💧', '✨'] },
  time: { main: '⏳', accents: ['⌛', '✨'] },
  wait: { main: '⏳', accents: ['🕰️', '💫'] },
  forever: { main: '⏳', accents: ['♾️', '✨'] },
  won: { main: '👑', accents: ['🏆', '✨'] },
  win: { main: '👑', accents: ['🏆', '🔥'] },
  crown: { main: '👑', accents: ['💎', '✨'] },
  king: { main: '👑', accents: ['⚡', '🦁'] },
  queen: { main: '👑', accents: ['💎', '🌹'] },
  gold: { main: '👑', accents: ['✨', '💛'] },
  think: { main: '💭', accents: ['🧠', '✨'] },
  thinking: { main: '💭', accents: ['💫', '🌙'] },
  thinkin: { main: '💭', accents: ['💫', '🌙'] },
  mind: { main: '💭', accents: ['🌀', '✨'] },
  dream: { main: '💭', accents: ['☁️', '✨'] },
  eyes: { main: '👀', accents: ['✨', '🔮'] },
  look: { main: '👀', accents: ['✨', '⚡'] },
  see: { main: '👀', accents: ['🌟', '💫'] },
  music: { main: '🎵', accents: ['🎶', '🎧'] },
  song: { main: '🎵', accents: ['🎶', '✨'] },
  beat: { main: '🎵', accents: ['🔊', '⚡'] },
  sing: { main: '🎵', accents: ['🎤', '🎶'] },
  dance: { main: '🪩', accents: ['💃', '✨'] },
  party: { main: '🪩', accents: ['🎉', '⚡'] },
  vibe: { main: '🪩', accents: ['🌊', '✨'] },
  fly: { main: '🕊️', accents: ['☁️', '✨'] },
  wings: { main: '🕊️', accents: ['🪽', '✨'] },
  away: { main: '🕊️', accents: ['💨', '🌌'] },
  free: { main: '🕊️', accents: ['✨', '🌊'] },
  diamond: { main: '💎', accents: ['✨', '❄️'] },
  money: { main: '💎', accents: ['💸', '✨'] },
  rich: { main: '💎', accents: ['👑', '✨'] },
  fast: { main: '⚡', accents: ['💨', '🔥'] },
  run: { main: '⚡', accents: ['💨', '🏃'] },
  drive: { main: '⚡', accents: ['🏎️', '🌃'] },
  ride: { main: '⚡', accents: ['🌙', '💨'] },
  world: { main: '🌍', accents: ['✨', '🌌'] },
  earth: { main: '🌍', accents: ['🌿', '🌊'] },
  rose: { main: '🌹', accents: ['🥀', '✨'] },
  flower: { main: '🌹', accents: ['🌸', '✨'] },
  bloom: { main: '🌹', accents: ['🌸', '💫'] },
  angel: { main: '🪽', accents: ['✨', '🤍'] },
  heaven: { main: '🪽', accents: ['☁️', '✨'] },
  devil: { main: '😈', accents: ['🔥', '⚡'] },
  wild: { main: '😈', accents: ['🔥', '🌪️'] },
  phone: { main: '📱', accents: ['💬', '⚡'] },
  call: { main: '📱', accents: ['📞', '💫'] },
  karma: { main: '🌀', accents: ['✨', '🔮'] },
  fate: { main: '🌀', accents: ['🌙', '✨'] },
  attention: { main: '🎯', accents: ['⚡', '✨'] },
  focus: { main: '🎯', accents: ['👀', '⚡'] },
  ghost: { main: '👻', accents: ['🌫️', '🌙'] },
  shadow: { main: '👻', accents: ['🖤', '🌙'] },
  smile: { main: '😊', accents: ['✨', '💛'] },
  happy: { main: '😊', accents: ['☀️', '✨'] },
};

function hashTextSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function getLineTrajectory(lineIndex: number, seed: number): LineTrajectory {
  return LINE_TRAJECTORIES[Math.abs(lineIndex + seed) % LINE_TRAJECTORIES.length];
}

function getWordEmoji(cleanKey: string): WordEmojiMatch | null {
  return EMOJI_MAP[cleanKey] ?? null;
}

function getTunnelStyle(offset: number, traj: LineTrajectory, wordIdx: number, reducedMotion: boolean) {
  const swayDir = wordIdx % 2 === 0 ? -1 : 1;
  if (reducedMotion) {
    if (offset === 0) {
      return { y: 0, x: 0, scale: 1, rotate: 0, skewX: 0, opacity: 1, filter: 'blur(0px)', zIndex: 30 };
    }
    if (offset === 1) {
      return { y: -56, x: 0, scale: 0.58, rotate: 0, skewX: 0, opacity: 0.6, filter: 'blur(0px)', zIndex: 20 };
    }
    return { y: 0, x: 0, scale: 1, rotate: 0, skewX: 0, opacity: 0, filter: 'blur(0px)', zIndex: 10 };
  }

  switch (offset) {
    case -1:
      return {
        y: traj.outY,
        x: traj.outX,
        scale: traj.outScale,
        rotate: traj.outRotate,
        skewX: 0,
        opacity: 0,
        filter: 'blur(14px)',
        zIndex: 40,
      };
    case 0:
      return { y: 0, x: 0, scale: 1, rotate: 0, skewX: 0, opacity: 1, filter: 'blur(0px)', zIndex: 30 };
    case 1:
      return {
        y: traj.inY * 0.48,
        x: traj.inX * 0.48 + swayDir * 16,
        scale: 0.56,
        rotate: traj.inRotate * 0.5,
        skewX: traj.inSkewX * 0.45,
        opacity: 0.72,
        filter: 'blur(0.4px)',
        zIndex: 20,
      };
    case 2:
      return {
        y: traj.inY * 0.82,
        x: traj.inX * 0.82 - swayDir * 14,
        scale: 0.36,
        rotate: traj.inRotate * 0.8,
        skewX: traj.inSkewX * 0.75,
        opacity: 0.4,
        filter: 'blur(1.4px)',
        zIndex: 12,
      };
    case 3:
    default:
      return {
        y: traj.inY * 1.08,
        x: traj.inX * 1.08 + swayDir * 8,
        scale: 0.24,
        rotate: traj.inRotate,
        skewX: traj.inSkewX,
        opacity: 0.16,
        filter: 'blur(2.6px)',
        zIndex: 6,
      };
  }
}

function pointOnPerimeter(dist: number, w: number, h: number, inset: number): { x: number; y: number } {
  const rw = Math.max(10, w - inset * 2);
  const rh = Math.max(10, h - inset * 2);
  const perim = 2 * (rw + rh);
  const d = ((dist % perim) + perim) % perim;

  if (d < rw) return { x: inset + d, y: inset };
  if (d < rw + rh) return { x: inset + rw, y: inset + (d - rw) };
  if (d < 2 * rw + rh) return { x: inset + rw - (d - rw - rh), y: inset + rh };
  return { x: inset, y: inset + rh - (d - 2 * rw - rh) };
}

function tracePerimeterSegment(
  ctx: CanvasRenderingContext2D,
  startDist: number,
  endDist: number,
  w: number,
  h: number,
  inset: number
) {
  const rw = Math.max(10, w - inset * 2);
  const rh = Math.max(10, h - inset * 2);
  const perim = 2 * (rw + rh);
  const corners = [0, rw, rw + rh, 2 * rw + rh, perim];

  const p0 = pointOnPerimeter(startDist, w, h, inset);
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);

  let cur = startDist;
  let guard = 0;
  while (cur < endDist && guard++ < 8) {
    const mod = ((cur % perim) + perim) % perim;
    let nextCornerOffset = perim;
    for (const c of corners) {
      if (c > mod + 0.01) {
        nextCornerOffset = c;
        break;
      }
    }
    const step = Math.min(endDist - cur, nextCornerOffset - mod);
    cur += step;
    const p = pointOnPerimeter(cur, w, h, inset);
    ctx.lineTo(p.x, p.y);
  }
}

export const KineticFlowStage = memo(function KineticFlowStage() {
  const { data: lyrics, isLoading } = useLyricsQuery();
  const track = useSonoraStore((s) => s.playback.track);
  const isPlaying = useSonoraStore((s) => s.playback.isPlaying);
  const activeProvider = useSonoraStore((s) => s.activeProvider);
  const lyricOffsetMs = useSonoraStore((s) => s.lyricOffsetMs);
  const palette = useSonoraStore((s) => s.palette);
  const vibeEnergy = useSonoraStore((s) => s.vibe.energy);
  const beatSync = useSonoraStore((s) => s.beatSync);
  const reducedMotion = useSonoraStore((s) => s.settings.reducedMotion);
  const api = getElectronAPI();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wordPulseRef = useRef(0);
  const originBiasRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const trackSeed = useMemo(() => hashTextSeed(track?.id || 'kinetic-flow'), [track?.id]);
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

      let nextLineTime: number | null = null;
      for (let j = li + 1; j < lyrics.lines.length; j++) {
        if (lyrics.lines[j].timeMs !== null) {
          nextLineTime = lyrics.lines[j].timeMs;
          break;
        }
      }

      const rawGap =
        nextLineTime !== null && nextLineTime > lineStartMs
          ? nextLineTime - lineStartMs
          : trackDuration > lineStartMs
            ? trackDuration - lineStartMs
            : 3200;
      const activeSpanMs = Math.min(4400, Math.max(850, rawGap * 0.92));

      const weights = tokens.map((tok) => {
        const stripped = tok.replace(/[^\p{L}\p{N}']/gu, '');
        const hasPunct = /[,.;:!?…।]$/.test(tok);
        return Math.max(2, stripped.length) + (hasPunct ? 2.4 : 0);
      });
      const totalWeight = Math.max(1, weights.reduce((a, b) => a + b, 0));

      let acc = 0;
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
          lineTimeMs: lineStartMs,
          lineIndex: li,
          wordIndex: runningIdx,
        });
        runningIdx++;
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
      const effectiveMs = getLiveProgressMs() + 250 + lyricOffsetMs;
      let idx = 0;
      for (let i = 0; i < wordTimeline.length; i++) {
        if (effectiveMs >= wordTimeline[i].startMs) {
          idx = i;
        } else {
          break;
        }
      }
      setActiveWordIdx((prev) => {
        if (prev !== idx) {
          wordPulseRef.current = 0.7;
          const activeLineIdx = wordTimeline[idx]?.lineIndex ?? 0;
          const t = getLineTrajectory(activeLineIdx, trackSeed);
          originBiasRef.current = { x: t.biasX, y: t.biasY };
          return idx;
        }
        return prev;
      });
    };

    computeWordIdx();
    let rafId = 0;
    let lastCheck = 0;

    const loop = (now: number) => {
      if (now - lastCheck >= 45) {
        lastCheck = now;
        computeWordIdx();
      }
      rafId = getPlaybackClockSnapshot().isPlaying ? requestAnimationFrame(loop) : 0;
    };

    const kick = () => {
      computeWordIdx();
      if (rafId) cancelAnimationFrame(rafId);
      if (getPlaybackClockSnapshot().isPlaying) {
        rafId = requestAnimationFrame(loop);
      }
    };

    kick();
    const unsub = subscribePlaybackClock(kick);
    return () => {
      unsub();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [wordTimeline, lyricOffsetMs, trackSeed]);

  const seekToLine = useCallback(
    (timeMs: number | null) => {
      if (timeMs === null || !api || !track) return;
      const clamped = Math.max(0, timeMs);
      syncPlaybackClock({
        progressMs: clamped,
        durationMs: track.durationMs,
        isPlaying: getPlaybackClockSnapshot().isPlaying,
        trackId: track.id,
        forceSnap: true,
      });
      const providerApi = activeProvider === 'ytmusic' ? api.ytmusic : api.spotify;
      void providerApi.controlPlayback('seek', clamped);
    },
    [api, activeProvider, track]
  );

  // Canvas loop: radial warp streaks + beat-flowing luminous perimeter comets
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let w = canvas.clientWidth || 1200;
    let h = canvas.clientHeight || 720;
    let dpr = 1;

    const resize = () => {
      w = canvas.clientWidth || 1200;
      h = canvas.clientHeight || 720;
      dpr = 1;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const maxR = Math.hypot(w, h) * 0.65;
    const streaks: WarpStreak[] = Array.from({ length: 55 }, (_, i) => ({
      angle: ((i * 137.508) % 360) * (Math.PI / 180) + (Math.random() - 0.5) * 0.08,
      dist: 40 + Math.random() * maxR,
      speed: 85 + Math.random() * 195,
      len: 10 + Math.random() * 34,
      alpha: 0.14 + Math.random() * 0.36,
      width: 0.7 + (i % 3) * 0.38,
    }));

    const primaryRgb = hexToRgb(palette.primary, [225, 29, 72]);
    const accentRgb = hexToRgb(palette.accent, [251, 146, 60]);

    let rafId = 0;
    let lastNow = performance.now();
    let edgePhase = 0;
    let smoothBiasX = 0;
    let smoothBiasY = 0;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;

      const audio = beatSync ? audioEngine.sample(dt, vibeEnergy, track?.id, isPlaying) : null;
      const bp = reducedMotion || !audio ? 0 : audio.beatPulse * 0.72 + audio.bass * 0.28;
      wordPulseRef.current = Math.max(0, wordPulseRef.current - dt * 2.4);

      if (!reducedMotion) {
        const flowSpeed = isPlaying
          ? 0.24 + bp * 1.45 + wordPulseRef.current * 0.7
          : 0.08 + bp * 0.25;
        edgePhase = (edgePhase + dt * flowSpeed) % 1;
      }

      smoothBiasX += (originBiasRef.current.x - smoothBiasX) * (1 - Math.exp(-5 * dt));
      smoothBiasY += (originBiasRef.current.y - smoothBiasY) * (1 - Math.exp(-5 * dt));

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // 1. Directional Radial Warp Speed Streaks
      const cx = w * (0.5 + smoothBiasX);
      const cy = h * (0.5 + smoothBiasY);
      const diagMax = Math.hypot(w, h) * 0.62;
      const speedMult = reducedMotion ? 0.08 : (isPlaying ? 0.9 + bp * 1.45 : 0.24) + wordPulseRef.current * 0.6;

      ctx.lineCap = 'round';
      for (const s of streaks) {
        s.dist += s.speed * speedMult * (0.45 + (s.dist / diagMax) * 1.45) * dt;
        if (s.dist > diagMax) {
          s.dist = 32 + Math.random() * 60;
        }

        const r1 = s.dist;
        const r2 = r1 + s.len * (0.65 + (r1 / diagMax) * 1.35) * (1 + bp * 0.45);
        const x1 = cx + Math.cos(s.angle) * r1;
        const y1 = cy + Math.sin(s.angle) * r1;
        const x2 = cx + Math.cos(s.angle) * r2;
        const y2 = cy + Math.sin(s.angle) * r2;

        const fadeIn = Math.min(1, r1 / 120);
        const fadeOut = Math.max(0, 1 - r1 / diagMax);
        const a = Math.min(0.54, s.alpha * fadeIn * (0.45 + fadeOut * 0.65) * (0.85 + bp * 0.5));
        if (a <= 0.01) continue;

        ctx.strokeStyle = `rgba(255, 255, 255, ${a.toFixed(3)})`;
        ctx.lineWidth = s.width;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      // 2. Soft Diffused Screen-Edge Ambilight Washes (zero hard lines)
      const offInset = -10;
      const rw = Math.max(10, w - offInset * 2);
      const rh = Math.max(10, h - offInset * 2);
      const perim = 2 * (rw + rh);

      ctx.save();
      ctx.globalCompositeOperation = 'screen';

      // Subtle continuous ambient edge glow spilling softly inward from off-screen
      const [pr, pg, pb] = primaryRgb;
      const [ar, ag, ab] = accentRgb;
      ctx.shadowColor = `rgba(${pr}, ${pg}, ${pb}, ${(0.42 + bp * 0.28).toFixed(3)})`;
      ctx.shadowBlur = 44 + bp * 34;
      ctx.strokeStyle = `rgba(${pr}, ${pg}, ${pb}, 0.24)`;
      ctx.lineWidth = 10;
      ctx.strokeRect(offInset, offInset, rw, rh);

      if (!reducedMotion) {
        const cometCount = 3;
        const tailLen = perim * (0.2 + bp * 0.08);

        for (let ci = 0; ci < cometCount; ci++) {
          const headDist = ((edgePhase + ci / cometCount) % 1) * perim;
          const tailDist = headDist - tailLen;
          const [cr, cg, cb] = ci % 2 === 0 ? [pr, pg, pb] : [ar, ag, ab];

          // Tapered multi-step radial glow pools gliding smoothly along the edge
          const washSteps = 5;
          for (let wi = 0; wi < washSteps; wi++) {
            const frac = wi / (washSteps - 1);
            const envelope = Math.sin(frac * Math.PI);
            const pt = pointOnPerimeter(tailDist + tailLen * frac, w, h, 0);
            const bloomR = (150 + envelope * 95) * (1 + bp * 0.35);
            const alpha = 0.04 + envelope * (0.14 + bp * 0.16);

            const grad = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, bloomR);
            grad.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, ${alpha.toFixed(3)})`);
            grad.addColorStop(0.45, `rgba(${cr}, ${cg}, ${cb}, ${(alpha * 0.42).toFixed(3)})`);
            grad.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, 0)`);
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, bloomR, 0, Math.PI * 2);
            ctx.fill();
          }

          // Off-screen soft Gaussian shadow surge spilling gently inward
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          tracePerimeterSegment(ctx, tailDist, headDist, w, h, offInset);
          ctx.shadowColor = `rgba(${cr}, ${cg}, ${cb}, ${(0.7 + bp * 0.3).toFixed(3)})`;
          ctx.shadowBlur = 48 + bp * 36;
          ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, 0.42)`;
          ctx.lineWidth = 12;
          ctx.stroke();

          // Warm luminous core aura (off-screen so only feathered light enters)
          tracePerimeterSegment(ctx, headDist - tailLen * 0.45, headDist, w, h, offInset);
          ctx.shadowColor = `rgba(255, 255, 255, ${(0.48 + bp * 0.28).toFixed(3)})`;
          ctx.shadowBlur = 28 + bp * 20;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
          ctx.lineWidth = 8;
          ctx.stroke();
          ctx.shadowBlur = 0;
        }
      }
      ctx.restore();

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [beatSync, vibeEnergy, track?.id, isPlaying, reducedMotion, palette.primary, palette.accent]);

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

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#06050a] select-none">
      {/* Layer 1: Live YouTube Video (when playing YT) or Atmospheric Album Art Backdrop */}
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
              style={{ filter: 'blur(7px) saturate(1.22) brightness(0.6) contrast(1.12)' }}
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

      {/* Deep cinematic spotlight vignette keeping center glowing behind text */}
      <div
        aria-hidden="true"
        style={{
          background:
            'radial-gradient(ellipse 68% 64% at 50% 48%, rgba(8,6,12,0.12) 0%, rgba(5,4,8,0.68) 68%, rgba(2,2,5,0.94) 100%)',
        }}
        className="pointer-events-none absolute inset-0"
      />

      {/* Layer 2: Directional Radial Warp Streaks & Beat-Flowing Edge Light Comets */}
      <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 z-20 h-full w-full" />

      {/* Layer 3: Multi-Directional Kinetic Word-by-Word Tunnel with Emoji Shapes */}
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
                {visibleTunnelWords.map(({ word, offset }) => {
                  const traj = getLineTrajectory(word.lineIndex, trackSeed);
                  const pose = getTunnelStyle(offset, traj, word.wordIndex, reducedMotion);
                  const emojiMatch = getWordEmoji(word.cleanKey);
                  const isActive = offset === 0;

                  return (
                    <motion.div
                      key={word.id}
                      initial={
                        reducedMotion
                          ? { opacity: 0 }
                          : {
                              y: traj.inY * 1.18,
                              x: traj.inX * 1.18,
                              scale: 0.18,
                              rotate: traj.inRotate,
                              skewX: traj.inSkewX,
                              opacity: 0,
                              filter: 'blur(4px)',
                            }
                      }
                      animate={{
                        y: pose.y,
                        x: pose.x,
                        scale: pose.scale,
                        rotate: pose.rotate,
                        skewX: pose.skewX,
                        opacity: pose.opacity,
                        filter: pose.filter,
                      }}
                      exit={
                        reducedMotion
                          ? { opacity: 0 }
                          : {
                              y: traj.outY,
                              x: traj.outX,
                              scale: traj.outScale,
                              rotate: traj.outRotate,
                              opacity: 0,
                              filter: 'blur(16px)',
                            }
                      }
                      transition={
                        reducedMotion
                          ? { duration: 0.18 }
                          : { duration: 0.36, ease: [0.22, 1, 0.36, 1] }
                      }
                      style={{ zIndex: pose.zIndex }}
                      className={`absolute flex items-center justify-center text-center whitespace-nowrap ${
                        isActive ? 'pointer-events-auto' : 'pointer-events-none'
                      }`}
                    >
                      {isActive ? (
                        <div className="relative flex items-center justify-center">
                          {/* Floating expressive accent emojis shaping an arc around matched words */}
                          {emojiMatch && !reducedMotion && (
                            <>
                              <motion.span
                                aria-hidden="true"
                                initial={{ opacity: 0, scale: 0.4, x: 12, y: 10 }}
                                animate={{ opacity: 0.85, scale: 1, x: -24, y: -26, rotate: -14 }}
                                transition={{ type: 'spring', stiffness: 320, damping: 18, delay: 0.04 }}
                                className="pointer-events-none absolute -top-4 -left-7 text-2xl sm:text-3xl drop-shadow-[0_4px_12px_rgba(0,0,0,0.65)]"
                              >
                                {emojiMatch.accents[0]}
                              </motion.span>
                              <motion.span
                                aria-hidden="true"
                                initial={{ opacity: 0, scale: 0.4, x: -12, y: -10 }}
                                animate={{ opacity: 0.78, scale: 1, x: 26, y: 20, rotate: 14 }}
                                transition={{ type: 'spring', stiffness: 320, damping: 18, delay: 0.08 }}
                                className="pointer-events-none absolute -bottom-3 -right-7 text-xl sm:text-2xl drop-shadow-[0_4px_12px_rgba(0,0,0,0.65)]"
                              >
                                {emojiMatch.accents[1]}
                              </motion.span>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => seekToLine(word.lineTimeMs)}
                            style={{ fontSize: 'clamp(3.1rem, 8.2vw, 6.2rem)' }}
                            className="cursor-pointer border-0 bg-transparent px-3 py-1 font-extrabold leading-none tracking-[-0.04em] text-white drop-shadow-[0_10px_32px_rgba(0,0,0,0.82)] transition-opacity hover:opacity-90 focus:outline-none"
                          >
                            <span>{word.text}</span>
                            {emojiMatch && (
                              <motion.span
                                aria-hidden="true"
                                initial={reducedMotion ? { opacity: 1 } : { scale: 0.5, rotate: -14 }}
                                animate={reducedMotion ? { opacity: 1 } : { scale: [0.5, 1.18, 1], rotate: [-14, 6, 0] }}
                                transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
                                className="ml-[0.18em] inline-block text-[0.76em] align-[-0.04em] drop-shadow-[0_4px_16px_rgba(255,255,255,0.4)]"
                              >
                                {emojiMatch.main}
                              </motion.span>
                            )}
                          </button>
                        </div>
                      ) : (
                        <span
                          style={{ fontSize: 'clamp(3.1rem, 8.2vw, 6.2rem)' }}
                          className="px-2 font-bold leading-none tracking-[-0.03em] text-white/90 drop-shadow-[0_6px_18px_rgba(0,0,0,0.65)]"
                        >
                          <span>{word.text}</span>
                          {emojiMatch && (
                            <span aria-hidden="true" className="ml-[0.16em] inline-block text-[0.72em] opacity-85">
                              {emojiMatch.main}
                            </span>
                          )}
                        </span>
                      )}
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
});
