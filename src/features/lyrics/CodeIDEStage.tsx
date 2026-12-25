import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  Code2,
  Columns2,
  FileCode2,
  FileText,
  FolderOpen,
  Radio,
  Terminal,
} from 'lucide-react';
import { LyricMotifArt } from '@/features/lyrics/LyricMotifArt';
import { selectShouldHideFullscreenHud, useCleflyricStore } from '@/store/useCleflyricStore';
import { audioEngine } from '@/utils/audioAnalyser';
import {
  buildCodeFileHeader,
  type CodeLanguage,
  type CodeToken,
  type CodeTokenKind,
  formatLyricAsCode,
  getIntroAwaitComment,
  selectIdeLanguageForSong,
  selectTerminalLanguageForSong,
  splitGraphemes,
} from '@/utils/codeLyricFormatter';
import { formatDuration } from '@/utils/format';
import { analyzeLineSemantics, analyzeSongLyricIdentity } from '@/utils/lyricDirector';
import {
  computeExactLineProgress,
  LYRIC_LOOKAHEAD_MS,
  type TimedLine,
  useSyncedLyricProgress,
} from '@/utils/lyricTimeline';
import { getLiveProgressMs, subscribePlaybackClock } from '@/utils/playbackClock';
import { getBeatState, getSongBpm, getTapBeatOverride, hexToRgb } from '@/utils/starBeat';

type ViewMode = 'split' | 'ide' | 'crt';
type DevCodePreviewMode = 'darkside-intro' | 'darkside' | 'tuwafa' | null;

function getDevCodePreviewMode(): DevCodePreviewMode {
  if (typeof window === 'undefined') return null;
  const metaEnv = (import.meta as ImportMeta & { env?: { DEV?: boolean } }).env;
  if (!metaEnv?.DEV) return null;
  try {
    const val = new URLSearchParams(window.location.search).get('codePreview');
    if (val === 'darkside-intro' || val === 'darkside' || val === 'tuwafa') return val;
    return null;
  } catch {
    return null;
  }
}

const DEV_DARKSIDE_LINES: TimedLine[] = [
  'We’re not in love, we share no stories, just something in your eyes',
  'Don’t be afraid, the shadows know me, let’s leave the world behind',
  'Take me through the night, fall into the darkside',
  'We don’t need the light, we’ll live on the darkside',
  'I see it, let’s feel it, while we’re still young and fearless',
  'Let go of the light, fall into the darkside',
].map((text, idx) => ({
  lineIndex: idx,
  text,
  startMs: 23000 + idx * 4200,
  endMs: 23000 + (idx + 1) * 4200,
  durationMs: 4200,
  words: text.split(/\s+/),
}));

const DEV_TU_WAFA_LINES: TimedLine[] = [
  'तू वफ़ा की बात करता है, मैं ख़ामोश खड़ा रहा',
  'तेरी आँखों में जो देखा, वो दिल में कहीं समा गया',
  'हर शाम तेरा नाम लेके हमने ये गीत लिखा',
  'तू जो पास रहे मेरे, सब कुछ आसान लगा',
  'यादों के इस सफ़र में हम तेरे साथ चले',
].map((text, idx) => ({
  lineIndex: idx,
  text,
  startMs: 4000 + idx * 4200,
  endMs: 4000 + (idx + 1) * 4200,
  durationMs: 4200,
  words: text.split(/\s+/),
}));

const ALL_LANGUAGES: readonly CodeLanguage[] = [
  'typescript',
  'python',
  'rust',
  'go',
  'swift',
  'cpp',
  'js-noir',
  'bash',
  'c-kernel',
  'sql',
];

const CYBER_TOKENS = [
  '0xFF',
  '=>',
  '::',
  'λ',
  'async',
  'sync',
  'BPM',
  'DSP',
  'CRT',
  '01',
  '10',
  '∆',
  'void',
  'await',
  'emit',
] as const;

const STANDBY_LINES: readonly string[] = [
  'booting cleflyric visual kernel v4.2',
  'linking audio analyser & monotonic clock',
  'initializing phosphor crt matrix pipeline',
  'awaiting live stream from spotify / yt music',
  'press play on any track to compile lyrics',
  'standby telemetry nominal • 60fps locked',
];

interface MatrixColumn {
  xFrac: number;
  y: number;
  speed: number;
  size: number;
  seed: number;
  useAccent: boolean;
  length: number;
}

interface Shockwave {
  r: number;
  alpha: number;
  useAccent: boolean;
}

function getPhosphorColor(kind: CodeTokenKind, accentHex: string, secondaryHex: string): string {
  switch (kind) {
    case 'keyword':
      return '#c084fc';
    case 'fn':
      return '#60a5fa';
    case 'var':
      return '#f472b6';
    case 'prop':
      return accentHex;
    case 'type':
      return '#34d399';
    case 'str':
      return secondaryHex;
    case 'comment':
      return 'rgba(226, 232, 240, 0.38)';
    case 'error':
      return '#fb7185';
    case 'punct':
    default:
      return 'rgba(226, 232, 240, 0.78)';
  }
}

function renderSlicedTokens(
  tokens: CodeToken[],
  graphemeLimit: number,
  accentHex: string,
  secondaryHex: string,
  hasSquiggle: boolean
) {
  let remaining = graphemeLimit;
  const nodes: React.ReactNode[] = [];

  for (let i = 0; i < tokens.length; i++) {
    if (remaining <= 0) break;
    const tok = tokens[i];
    const clusters = splitGraphemes(tok.text);
    const slice = clusters.slice(0, remaining).join('');
    remaining -= Math.min(clusters.length, remaining);
    const isErr = hasSquiggle && tok.kind === 'error';
    const col = getPhosphorColor(tok.kind, accentHex, secondaryHex);
    nodes.push(
      <span
        key={i}
        style={{
          color: col,
          textDecoration: isErr ? 'underline wavy #ef4444' : undefined,
          textUnderlineOffset: isErr ? '4px' : undefined,
          textShadow: tok.kind === 'comment' ? undefined : `0 0 11px ${col}55`,
        }}
      >
        {slice}
      </span>
    );
  }
  return nodes;
}

function buildAsciiProgress(progress: number, width = 12): string {
  const clamped = Math.min(1, Math.max(0, progress));
  const filled = Math.round(clamped * width);
  return `${'█'.repeat(filled)}${'░'.repeat(Math.max(0, width - filled))}`;
}

export const CodeIDEStage = memo(function CodeIDEStage() {
  const {
    lyrics,
    isLoading,
    isSynced,
    lyricOffsetMs,
    track,
    lines,
    activeLineIndex,
    lineProgress,
    liveMs,
    seekToLine,
  } = useSyncedLyricProgress({ trackLiveMs: true });

  const devPreview = useMemo(() => getDevCodePreviewMode(), []);

  const palette = useCleflyricStore((s) => s.palette);
  const vibe = useCleflyricStore((s) => s.vibe);
  const isPlaying = useCleflyricStore((s) => s.playback.isPlaying);
  const beatSync = useCleflyricStore((s) => s.beatSync);
  const reducedMotion = useCleflyricStore((s) => s.settings.reducedMotion);
  const performanceMode = useCleflyricStore((s) => s.settings.performanceMode);
  const animationIntensity = useCleflyricStore((s) => s.settings.animationIntensity);
  const metadataReactivity = useCleflyricStore((s) => s.settings.metadataReactivity);
  const hideHud = useCleflyricStore(selectShouldHideFullscreenHud);
  const effectiveIntensity = reducedMotion ? 0 : animationIntensity * (metadataReactivity === 'calm' ? 0.6 : 1);

  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [languageOverride, setLanguageOverride] = useState<CodeLanguage | null>(null);
  const [dismissedCrashKey, setDismissedCrashKey] = useState<string | null>(null);
  const [isAwaitingIntro, setIsAwaitingIntro] = useState(false);
  const [introCountdownSec, setIntroCountdownSec] = useState(0);
  const [typedGraphemes, setTypedGraphemes] = useState(0);

  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const editorScrollRef = useRef<HTMLDivElement | null>(null);
  const activeRowRef = useRef<HTMLDivElement | null>(null);
  const dspBassRef = useRef<HTMLDivElement | null>(null);
  const dspMidRef = useRef<HTMLDivElement | null>(null);
  const dspHighRef = useRef<HTMLDivElement | null>(null);
  const dspPulseRef = useRef<HTMLDivElement | null>(null);
  const targetTiltRef = useRef({ rx: 0.8, ry: -2.2, ty: 0 });
  const glitchTimerRef = useRef(0);
  const lyricWordsRef = useRef<string[]>([...CYBER_TOKENS]);
  const colorsRef = useRef<{ primary: [number, number, number]; accent: [number, number, number] }>({
    primary: hexToRgb(palette.primary, [139, 92, 246]),
    accent: hexToRgb(palette.accent, [56, 189, 248]),
  });

  // Reset per-song manual language override when switching tracks
  useEffect(() => {
    setLanguageOverride(null);
    setDismissedCrashKey(null);
  }, [track?.id]);

  const effectiveIsSynced = devPreview ? true : isSynced;
  const effectiveLines = useMemo<TimedLine[]>(() => {
    if (devPreview === 'darkside-intro' || devPreview === 'darkside') return DEV_DARKSIDE_LINES;
    if (devPreview === 'tuwafa') return DEV_TU_WAFA_LINES;
    return lines;
  }, [devPreview, lines]);

  const effectiveTrackTitle =
    devPreview === 'darkside-intro' || devPreview === 'darkside'
      ? 'DARKSIDE'
      : devPreview === 'tuwafa'
        ? 'Tu Wafa'
        : track?.title;

  const displayLines = useMemo<TimedLine[]>(() => {
    if (effectiveLines.length > 0) return effectiveLines;
    const seedTexts = track
      ? [
          track.title.toLowerCase(),
          `performed by ${track.artist.toLowerCase()}`,
          `streaming album ${track.album.toLowerCase()}`,
          'linking phosphor terminal telemetry',
          'beat clock locked & synced',
          'press seek on any line to jump',
        ]
      : STANDBY_LINES;
    return seedTexts.map((text, idx) => ({
      lineIndex: idx,
      text,
      startMs: idx * 3400,
      endMs: (idx + 1) * 3400,
      durationMs: 3400,
      words: text.split(/\s+/).filter(Boolean),
    }));
  }, [effectiveLines, track]);

  useEffect(() => {
    const words: string[] = [];
    for (const ln of displayLines) {
      for (const w of ln.words) {
        const cleaned = w.replace(/[^\p{L}\p{N}_]/gu, '');
        if (cleaned.length >= 2 && cleaned.length <= 12) words.push(cleaned);
      }
    }
    lyricWordsRef.current = words.length > 0 ? [...words.slice(0, 64), ...CYBER_TOKENS] : [...CYBER_TOKENS];
  }, [displayLines]);

  const identity = useMemo(
    () => analyzeSongLyricIdentity(track, displayLines, palette, vibe),
    [track, displayLines, palette, vibe]
  );

  useEffect(() => {
    colorsRef.current = {
      primary: hexToRgb(identity.accentHex, [56, 189, 248]),
      accent: hexToRgb(identity.secondaryHex, [168, 85, 247]),
    };
  }, [identity.accentHex, identity.secondaryHex]);

  const autoLanguage = useMemo<CodeLanguage>(() => {
    if (devPreview) return 'go';
    return identity.seed % 2 === 0
      ? selectIdeLanguageForSong(identity)
      : selectTerminalLanguageForSong(identity);
  }, [devPreview, identity]);
  const language = languageOverride ?? autoLanguage;

  const fileHeader = useMemo(
    () =>
      buildCodeFileHeader(
        devPreview
          ? {
              id: `dev-${devPreview}`,
              uri: '',
              title: effectiveTrackTitle || 'preview',
              artist: devPreview === 'tuwafa' ? 'Preview' : 'Alan Walker',
              artists: [],
              album: '',
              albumArtUrl: '',
              durationMs: 180000,
              explicit: false,
            }
          : track,
        identity,
        language
      ),
    [devPreview, effectiveTrackTitle, track, identity, language]
  );

  const formattedLines = useMemo(
    () =>
      displayLines.map((ln, idx) =>
        formatLyricAsCode(
          ln,
          idx > 0 ? displayLines[idx - 1] : null,
          idx + 1 < displayLines.length ? displayLines[idx + 1] : null,
          idx,
          language,
          identity
        )
      ),
    [displayLines, language, identity]
  );

  const devActiveIdx = devPreview === 'darkside' ? 2 : devPreview === 'tuwafa' ? 1 : 0;
  const effectiveIdx =
    devPreview
      ? devActiveIdx
      : effectiveLines.length > 0
        ? activeLineIndex
        : Math.floor(liveMs / 3600) % Math.max(1, displayLines.length);
  const effectiveProgress =
    devPreview === 'darkside-intro'
      ? 0
      : devPreview
        ? 0.72
        : effectiveLines.length > 0
          ? lineProgress
          : (liveMs % 3600) / 3600;
  const activeLine = displayLines[effectiveIdx] ?? null;
  const activeFormatted = formattedLines[effectiveIdx] ?? null;
  const activeTotalGraphemes = useMemo(
    () => (activeFormatted ? splitGraphemes(activeFormatted.flatText).length : 0),
    [activeFormatted]
  );
  const showIntroAwait =
    devPreview === 'darkside-intro' ||
    isAwaitingIntro ||
    (effectiveLines.length > 0 && effectiveIsSynced && activeLineIndex < 0);

  // Exact intro-wait detection + grapheme-safe typing synced directly to playbackClock
  useEffect(() => {
    const devStartPerf = performance.now();
    const updateTypingAndIntro = () => {
      if (devPreview === 'darkside-intro') {
        const elapsed = ((performance.now() - devStartPerf) % 10000);
        const remainingSec = Math.max(1, Math.ceil((23000 - (12000 + elapsed * 0.5)) / 1000));
        setIsAwaitingIntro(true);
        setIntroCountdownSec((prev) => (prev === remainingSec ? prev : remainingSec));
        setTypedGraphemes(0);
        return;
      }
      if (devPreview === 'darkside' || devPreview === 'tuwafa') {
        setIsAwaitingIntro(false);
        setIntroCountdownSec(0);
        const cycleMs = (performance.now() - devStartPerf) % 4200;
        const p = Math.min(1, cycleMs / 2400);
        const nextCount = Math.min(
          activeTotalGraphemes,
          Math.max(1, Math.ceil(activeTotalGraphemes * Math.max(0.18, p)))
        );
        setTypedGraphemes((prev) => (prev === nextCount ? prev : nextCount));
        return;
      }

      const effectiveNowMs = Math.max(0, getLiveProgressMs() + lyricOffsetMs + LYRIC_LOOKAHEAD_MS);
      const firstStart = effectiveLines[0]?.startMs ?? 0;
      const awaiting =
        effectiveLines.length > 0 && effectiveIsSynced && firstStart > 0 && effectiveNowMs < firstStart;

      setIsAwaitingIntro((prev) => (prev === awaiting ? prev : awaiting));
      if (awaiting) {
        const sec = Math.max(1, Math.ceil((firstStart - effectiveNowMs) / 1000));
        setIntroCountdownSec((prev) => (prev === sec ? prev : sec));
        setTypedGraphemes((prev) => (prev === 0 ? prev : 0));
        return;
      }

      setIntroCountdownSec(0);
      if (!activeLine || activeTotalGraphemes <= 0) {
        setTypedGraphemes(0);
        return;
      }
      const exactP = computeExactLineProgress(
        activeLine,
        effectiveIsSynced,
        lyricOffsetMs,
        displayLines.length
      );
      const next = Math.min(
        activeTotalGraphemes,
        Math.max(1, Math.ceil(activeTotalGraphemes * Math.min(1, exactP / 0.78)))
      );
      setTypedGraphemes((prev) => (prev === next ? prev : next));
    };

    if (devPreview) {
      let raf = 0;
      const loop = () => {
        updateTypingAndIntro();
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
      return () => cancelAnimationFrame(raf);
    }

    return subscribePlaybackClock(updateTypingAndIntro);
  }, [
    devPreview,
    effectiveLines,
    effectiveIsSynced,
    lyricOffsetMs,
    activeLine,
    activeTotalGraphemes,
    displayLines.length,
  ]);

  const lineSem = useMemo(
    () => analyzeLineSemantics(activeLine, track, identity),
    [activeLine, track, identity]
  );

  const bpm = useMemo(() => {
    const tap = getTapBeatOverride(track?.id);
    return tap?.bpm ?? getSongBpm(vibe.energy, track?.id);
  }, [track?.id, vibe.energy]);

  const songSlug = useMemo(() => {
    const raw = (effectiveTrackTitle || 'cleflyric_standby')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    return raw.slice(0, 22) || 'cleflyric';
  }, [effectiveTrackTitle]);

  useEffect(() => {
    targetTiltRef.current = {
      rx: ((effectiveIdx % 3) - 1) * 1.1,
      ry: (effectiveIdx % 2 === 0 ? -1 : 1) * 1.8,
      ty: ((effectiveIdx % 2) - 0.5) * 2.5,
    };
  }, [effectiveIdx]);

  const cycleLanguage = useCallback(() => {
    const idx = ALL_LANGUAGES.indexOf(language);
    setLanguageOverride(ALL_LANGUAGES[(idx + 1) % ALL_LANGUAGES.length]);
  }, [language]);

  const crashKey = `${track?.id ?? devPreview ?? 'idle'}-${effectiveIdx}`;
  const showCrashModal = Boolean(
    !reducedMotion &&
      performanceMode !== 'low' &&
      !showIntroAwait &&
      (track || devPreview === 'darkside') &&
      (devPreview === 'darkside' || activeFormatted?.shouldShowCrashModal) &&
      effectiveProgress > 0.44 &&
      dismissedCrashKey !== crashKey
  );
  const crashName = `${(lineSem.heroWord || 'shadow').toLowerCase().replace(/[^a-z0-9]/g, '') || 'shadow'}.exe`;

  const handleForceQuitCrash = useCallback(() => {
    glitchTimerRef.current = 0.22;
    setDismissedCrashKey(crashKey);
  }, [crashKey]);

  // Single unified 60fps rAF loop: Matrix Rain + Wireframe Floor + Shockwaves + 3D Tilt + DSP Bars + CRT Scope
  useEffect(() => {
    const bgCanvas = bgCanvasRef.current;
    if (!bgCanvas) return;
    const bgCtx = bgCanvas.getContext('2d');
    if (!bgCtx) return;

    const colCount =
      performanceMode === 'low' ? 14 : performanceMode === 'balanced' ? 20 : 28;
    const columns: MatrixColumn[] = Array.from({ length: colCount }, (_, i) => ({
      xFrac: (i + 0.5) / colCount,
      y: Math.random(),
      speed: 0.055 + Math.random() * 0.11,
      size: 11 + (i % 3) * 1.5,
      seed: i * 17 + 3,
      useAccent: i % 3 === 0,
      length: 5 + (i % 5),
    }));

    const shockwaves: Shockwave[] = [];
    const scopeHistory = new Float32Array(72);

    let bgW = bgCanvas.clientWidth || 1280;
    let bgH = bgCanvas.clientHeight || 720;
    const dpr = performanceMode === 'low' ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);

    const resizeBg = () => {
      bgW = bgCanvas.clientWidth || 1280;
      bgH = bgCanvas.clientHeight || 720;
      bgCanvas.width = Math.round(bgW * dpr);
      bgCanvas.height = Math.round(bgH * dpr);
    };
    resizeBg();
    const roBg = new ResizeObserver(resizeBg);
    roBg.observe(bgCanvas);

    let rafId = 0;
    let lastNow = performance.now();
    let gridScroll = 0;
    let curRx = 0.6;
    let curRy = -1.4;
    let curTy = 0;
    let smoothBass = 0.1;
    let smoothMid = 0.08;
    let smoothHigh = 0.06;
    let smoothBp = 0;
    let t = 0;
    let lastBeatIdx = -999;
    let hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    const calmMode = reducedMotion || performanceMode === 'low';
    const liveActive = isPlaying || Boolean(devPreview);

    const tick = (now: number) => {
      rafId = 0;
      if (hidden) return;
      const rawDt = (now - lastNow) / 1000;
      lastNow = now;
      const dt = rawDt > 0.05 ? 0.016 : Math.max(0.001, rawDt);
      t += dt;

      const audio = beatSync ? audioEngine.sample(dt, vibe.energy, track?.id, liveActive) : null;
      const tapOverride = getTapBeatOverride(track?.id);
      const liveBpm = tapOverride?.bpm ?? getSongBpm(vibe.energy, track?.id);
      const starBeat = beatSync
        ? getBeatState(getLiveProgressMs(), liveBpm, liveActive, tapOverride?.phaseAnchorMs ?? 0)
        : null;

      const rawBass = audio ? audio.bass * Math.max(0.25, effectiveIntensity) : liveActive ? 0.25 : 0.08;
      const rawMid = audio ? audio.mid * Math.max(0.25, effectiveIntensity) : liveActive ? 0.2 : 0.07;
      const rawHigh = audio ? audio.high * Math.max(0.25, effectiveIntensity) : liveActive ? 0.16 : 0.06;
      const rawBp = calmMode
        ? 0
        : Math.max(
            audio ? audio.beatPulse : 0,
            starBeat ? starBeat.beatPulse * (starBeat.isBarDownbeat ? 1.0 : 0.78) : 0
          ) * Math.max(0.25, effectiveIntensity);

      // Frame-rate-independent dt exponential smoothing (zero per-frame React re-renders)
      const bandK = 1 - Math.exp(-dt * 11);
      const bpK = 1 - Math.exp(-dt * 14);
      smoothBass += (rawBass - smoothBass) * bandK;
      smoothMid += (rawMid - smoothMid) * bandK;
      smoothHigh += (rawHigh - smoothHigh) * bandK;
      smoothBp += (rawBp - smoothBp) * bpK;

      const bass = smoothBass;
      const mid = smoothMid;
      const high = smoothHigh;
      const bp = smoothBp;

      // Smooth damped auto-scroll to active editor row (eliminates jarring snaps on fast choruses)
      const scroller = editorScrollRef.current;
      const activeRow = activeRowRef.current;
      if (scroller && activeRow) {
        const targetScroll = Math.max(
          0,
          activeRow.offsetTop - scroller.clientHeight * 0.5 + activeRow.clientHeight * 0.5
        );
        if (reducedMotion) {
          scroller.scrollTop = targetScroll;
        } else {
          const scrollK = 1 - Math.exp(-dt * 9);
          scroller.scrollTop += (targetScroll - scroller.scrollTop) * scrollK;
        }
      }

      // Trigger shockwaves & subtle glitch slice flash on strong downbeats
      if (!calmMode && liveActive && starBeat && starBeat.beatIndex !== lastBeatIdx) {
        lastBeatIdx = starBeat.beatIndex;
        if (starBeat.isBarDownbeat || bp > 0.68) {
          shockwaves.push({ r: 24, alpha: starBeat.isBarDownbeat ? 0.36 : 0.22, useAccent: starBeat.isBarDownbeat });
          if (shockwaves.length > 4) shockwaves.shift();
          if (starBeat.isBarDownbeat && performanceMode === 'high') {
            glitchTimerRef.current = Math.max(glitchTimerRef.current, 0.10);
          }
        }
      }

      if (glitchTimerRef.current > 0) {
        glitchTimerRef.current = Math.max(0, glitchTimerRef.current - dt);
      }

      // Live DSP telemetry bars (direct DOM transform, zero React re-renders)
      if (dspBassRef.current) {
        dspBassRef.current.style.transform = `scaleX(${Math.min(1, 0.12 + bass * 0.92).toFixed(3)})`;
      }
      if (dspMidRef.current) {
        dspMidRef.current.style.transform = `scaleX(${Math.min(1, 0.1 + mid * 0.9).toFixed(3)})`;
      }
      if (dspHighRef.current) {
        dspHighRef.current.style.transform = `scaleX(${Math.min(1, 0.08 + high * 0.92).toFixed(3)})`;
      }
      if (dspPulseRef.current) {
        dspPulseRef.current.style.transform = `scaleX(${Math.min(1, 0.1 + bp * 0.95).toFixed(3)})`;
      }

      // Continuous 3D workstation float + subtle beat kick
      const el = editorRef.current;
      if (el) {
        if (calmMode) {
          el.style.transform = 'none';
        } else {
          const k = 1 - Math.exp(-3.5 * dt);
          const tgt = targetTiltRef.current;
          curRx += (tgt.rx + Math.sin(t * 0.65) * 0.6 - curRx) * k;
          curRy += (tgt.ry + Math.cos(t * 0.5) * 0.95 - curRy) * k;
          curTy += (tgt.ty + Math.sin(t * 0.85) * 2.2 - bp * 2.0 - curTy) * k;
          const glitchX = glitchTimerRef.current > 0 ? Math.sin(now * 0.18) * 3.0 : 0;
          el.style.transform = `perspective(1250px) translate3d(${glitchX.toFixed(1)}px, ${curTy.toFixed(2)}px, 0) rotateX(${curRx.toFixed(2)}deg) rotateY(${curRy.toFixed(2)}deg)`;
        }
      }

      // --- Draw Full-Bleed Background Canvas ---
      const { primary, accent } = colorsRef.current;
      const pRgb = `${primary[0]}, ${primary[1]}, ${primary[2]}`;
      const aRgb = `${accent[0]}, ${accent[1]}, ${accent[2]}`;

      bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      bgCtx.clearRect(0, 0, bgW, bgH);

      // Perspective neon wireframe floor grid scrolling below horizon (calm static in low/reducedMotion)
      const horizonY = bgH * 0.62;
      if (!calmMode) {
        gridScroll = (gridScroll + dt * (liveActive ? 0.5 + bp * 1.35 + bass * 0.55 : 0.14)) % 1;
      }
      bgCtx.save();
      bgCtx.lineWidth = 1;
      const floorFade = bgCtx.createLinearGradient(0, horizonY, 0, bgH);
      floorFade.addColorStop(0, `rgba(${pRgb}, 0)`);
      floorFade.addColorStop(0.28, `rgba(${pRgb}, ${(calmMode ? 0.14 : 0.18 + bp * 0.18).toFixed(3)})`);
      floorFade.addColorStop(1, `rgba(${aRgb}, ${(calmMode ? 0.18 : 0.24 + bass * 0.16).toFixed(3)})`);
      bgCtx.strokeStyle = floorFade;

      const vLines = performanceMode === 'low' ? 10 : 16;
      const vanishX = bgW * 0.5;
      for (let i = -vLines; i <= vLines; i++) {
        const bottomX = vanishX + (i / vLines) * bgW * 1.45;
        bgCtx.beginPath();
        bgCtx.moveTo(vanishX + (i / vLines) * bgW * 0.16, horizonY);
        bgCtx.lineTo(bottomX, bgH);
        bgCtx.stroke();
      }
      const hRows = 9;
      for (let r = 0; r < hRows; r++) {
        const p = (r + gridScroll) / hRows;
        const y = horizonY + Math.pow(p, 2.05) * (bgH - horizonY);
        bgCtx.beginPath();
        bgCtx.moveTo(0, y);
        bgCtx.lineTo(bgW, y);
        bgCtx.stroke();
      }
      bgCtx.restore();

      // Beat shockwave rings radiating from behind the workstation
      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.r += dt * (460 + bass * 220);
        sw.alpha *= Math.exp(-dt * 2.8);
        if (sw.alpha < 0.01 || sw.r > Math.hypot(bgW, bgH) * 0.75) {
          shockwaves.splice(i, 1);
          continue;
        }
        bgCtx.beginPath();
        bgCtx.arc(bgW * 0.5, bgH * 0.5, sw.r, 0, Math.PI * 2);
        bgCtx.strokeStyle = `rgba(${sw.useAccent ? aRgb : pRgb}, ${sw.alpha.toFixed(3)})`;
        bgCtx.lineWidth = 1.6;
        bgCtx.stroke();
      }

      // Falling song-lyric matrix rain (suppressed in calm/low mode for readability)
      const pool = lyricWordsRef.current;
      if (!calmMode) {
        const rainSpeedMult = liveActive ? 1 + bp * 1.2 + bass * 0.5 : 0.35;
        bgCtx.font = "500 12px 'JetBrains Mono', 'Noto Sans Devanagari', ui-monospace, monospace";
        bgCtx.textAlign = 'center';
        for (const col of columns) {
          col.y += col.speed * rainSpeedMult * dt;
          if (col.y > 1.28) {
            col.y = -0.18 - Math.random() * 0.25;
            col.seed = (col.seed + 7) % 997;
          }
          const x = col.xFrac * bgW;
          const colRgb = col.useAccent ? aRgb : pRgb;
          for (let k = 0; k < col.length; k++) {
            const y = col.y * bgH - k * 20;
            if (y < -20 || y > bgH + 20) continue;
            const fade = Math.pow(1 - k / col.length, 1.5);
            const alpha =
              k === 0
                ? Math.min(0.7, 0.26 + bp * 0.34)
                : Math.min(0.28, fade * (0.14 + bp * 0.14));
            if (alpha < 0.02) continue;
            const label = pool[(col.seed + k * 3) % pool.length];
            bgCtx.fillStyle =
              k === 0
                ? `rgba(255, 255, 255, ${alpha.toFixed(3)})`
                : `rgba(${colRgb}, ${alpha.toFixed(3)})`;
            bgCtx.fillText(label.slice(0, 7), x, y);
          }
        }
      }

      // Subtle glitch scan-slice flash on bar downbeat / force-quit
      if (glitchTimerRef.current > 0 && !reducedMotion) {
        const gAlpha = Math.min(0.28, glitchTimerRef.current * 1.6);
        for (let s = 0; s < 4; s++) {
          const sy = ((Math.sin(now * 0.03 + s * 2.1) * 0.5 + 0.5) * bgH) | 0;
          const sh = 2 + (s % 3) * 3;
          bgCtx.fillStyle = s % 2 === 0 ? `rgba(${aRgb}, ${gAlpha.toFixed(3)})` : `rgba(255,255,255,${(gAlpha * 0.5).toFixed(3)})`;
          bgCtx.fillRect(0, sy, bgW, sh);
        }
      }

      // --- Draw Real-Time CRT Oscilloscope + Spectrum Canvas ---
      const scopeCanvas = scopeCanvasRef.current;
      if (scopeCanvas) {
        const sw = scopeCanvas.clientWidth || 260;
        const sh = scopeCanvas.clientHeight || 110;
        const targetW = Math.round(sw * dpr);
        const targetH = Math.round(sh * dpr);
        if (scopeCanvas.width !== targetW || scopeCanvas.height !== targetH) {
          scopeCanvas.width = targetW;
          scopeCanvas.height = targetH;
        }
        const sCtx = scopeCanvas.getContext('2d');
        if (sCtx) {
          sCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
          sCtx.clearRect(0, 0, sw, sh);

          // Phosphor oscilloscope grid lines
          sCtx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
          sCtx.lineWidth = 1;
          sCtx.beginPath();
          sCtx.moveTo(0, sh * 0.5);
          sCtx.lineTo(sw, sh * 0.5);
          for (let gx = 1; gx < 6; gx++) {
            const x = (gx / 6) * sw;
            sCtx.moveTo(x, 0);
            sCtx.lineTo(x, sh);
          }
          sCtx.stroke();

          // 18-band reactive spectrum bars along bottom
          const bars = 18;
          const gap = 3;
          const barW = Math.max(2, (sw - gap * (bars - 1)) / bars);
          for (let b = 0; b < bars; b++) {
            const rawBand = audio?.bands?.[Math.floor((b / bars) * audio.bands.length)] ?? 0;
            const norm = audio
              ? rawBand / 255
              : (0.14 + 0.12 * Math.sin(t * 2.4 + b * 0.45)) * (liveActive ? 1.5 : 0.7);
            const hBar = Math.max(3, Math.min(sh * 0.48, norm * sh * 0.52 + bp * 10));
            const bx = b * (barW + gap);
            const useA = b > bars * 0.62;
            sCtx.fillStyle = `rgba(${useA ? aRgb : pRgb}, ${(0.28 + norm * 0.42).toFixed(3)})`;
            sCtx.fillRect(bx, sh - hBar, barW, hBar);
          }

          // Smooth glowing dual-color CRT waveform trace
          const amp = sh * (liveActive ? 0.28 + bp * 0.14 + bass * 0.12 : 0.12);
          for (let i = 0; i < scopeHistory.length; i++) {
            const phase = i * 0.26 - t * (liveActive ? 6.5 : 1.8);
            const env = Math.sin((i / (scopeHistory.length - 1)) * Math.PI);
            const wave =
              Math.sin(phase) * (0.55 + bass * 0.6) +
              Math.sin(phase * 2.3 + t * 2) * (0.28 + mid * 0.5) +
              Math.cos(phase * 4.1) * (0.12 + high * 0.4);
            scopeHistory[i] = wave * env * amp;
          }

          const waveGrad = sCtx.createLinearGradient(0, 0, sw, 0);
          waveGrad.addColorStop(0, `rgb(${pRgb})`);
          waveGrad.addColorStop(0.5, '#ffffff');
          waveGrad.addColorStop(1, `rgb(${aRgb})`);

          sCtx.save();
          sCtx.strokeStyle = waveGrad;
          sCtx.lineWidth = 2;
          sCtx.shadowColor = `rgb(${pRgb})`;
          sCtx.shadowBlur = performanceMode === 'low' ? 0 : 12;
          sCtx.beginPath();
          for (let i = 0; i < scopeHistory.length; i++) {
            const x = (i / (scopeHistory.length - 1)) * sw;
            const y = sh * 0.44 + scopeHistory[i];
            if (i === 0) sCtx.moveTo(x, y);
            else sCtx.lineTo(x, y);
          }
          sCtx.stroke();
          sCtx.restore();
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (!rafId && !hidden) {
        lastNow = performance.now();
        rafId = requestAnimationFrame(tick);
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
      roBg.disconnect();
    };
  }, [beatSync, devPreview, effectiveIntensity, isPlaying, performanceMode, reducedMotion, track?.id, vibe.energy]);

  const showIdePane = viewMode === 'split' || viewMode === 'ide';
  const showCrtPane = viewMode === 'split' || viewMode === 'crt';
  const visibleWindowStart = Math.max(0, effectiveIdx - (viewMode === 'ide' ? 12 : 8));
  const visibleSlice = showIntroAwait ? [] : formattedLines.slice(visibleWindowStart, effectiveIdx + 1);
  const terminalSlice = showIntroAwait
    ? []
    : displayLines.slice(Math.max(0, effectiveIdx - (viewMode === 'crt' ? 5 : 2)), effectiveIdx + 1);
  const safePadding = hideHud
    ? 'pt-8 pb-8'
    : 'pt-[4.75rem] pb-44 sm:pt-[5rem] sm:pb-[11.5rem]';
  const introAwaitText = getIntroAwaitComment(language);

  const songProgress =
    devPreview === 'darkside-intro'
      ? 12000 / 180000
      : track && track.durationMs > 0
        ? Math.min(1, liveMs / track.durationMs)
        : effectiveProgress;

  return (
    <div
      className={`relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-[#04040a] px-3 sm:px-6 text-white select-none ${safePadding}`}
    >
      {/* Ambient Radial Aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-700"
        style={{
          background: [
            `radial-gradient(ellipse 68% 54% at 50% 42%, ${identity.accentHex}2a 0%, transparent 66%)`,
            `radial-gradient(ellipse 52% 40% at 80% 78%, ${identity.secondaryHex}20 0%, transparent 62%)`,
            '#030308',
          ].join(', '),
        }}
      />

      {/* Full-Bleed Matrix Rain, Wireframe Floor, Shockwaves & Glitch Slices */}
      <canvas
        ref={bgCanvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 h-full w-full"
      />

      {/* Subtle Analog CRT Scanlines */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-30 opacity-[0.14]"
        style={{
          backgroundImage:
            'repeating-linear-gradient(0deg, rgba(0,0,0,0) 0px, rgba(0,0,0,0) 2px, rgba(0,0,0,0.6) 3px)',
        }}
      />

      {isLoading && lines.length === 0 && (
        <div className="pointer-events-none absolute top-16 left-1/2 z-40 -translate-x-1/2 rounded-full border border-white/15 bg-black/75 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.22em] text-white/80 backdrop-blur-md">
          compiling {lyrics?.providerName || 'lyrics'}...
        </div>
      )}

      {/* 3D-Tilted Dual-Pane OLED Cyber-IDE + CRT Terminal Workstation (cleanly framed above PlaybackDock) */}
      <div
        ref={editorRef}
        className={`pointer-events-auto relative z-20 flex h-full w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#080912]/90 shadow-[0_34px_100px_rgba(0,0,0,0.88)] backdrop-blur-2xl will-change-transform ${
          hideHud ? 'max-h-[min(720px,100%)]' : 'max-h-[min(540px,100%)]'
        }`}
        style={{
          boxShadow: `0 34px 100px rgba(0,0,0,0.88), 0 0 0 1px rgba(255,255,255,0.06), 0 0 56px -16px ${identity.accentHex}44`,
        }}
      >
        {/* Top Cyber Chrome Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0d0f1d]/95 px-3.5 py-2 text-xs">
          <div className="flex items-center gap-3 min-w-0">
            <div className="hidden sm:flex items-center gap-1.5 shrink-0">
              <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
            </div>
            <div className="flex items-center gap-1 font-mono text-[11px] min-w-0">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#080912] px-2.5 py-1 font-semibold text-white truncate">
                <span
                  className="h-2 w-2 rounded-full shrink-0 animate-pulse"
                  style={{
                    backgroundColor: identity.accentHex,
                    boxShadow: `0 0 10px ${identity.accentHex}`,
                  }}
                />
                {fileHeader.fileName}
              </span>
              <span className="hidden md:inline-block px-2 py-1 text-white/40 truncate">
                {fileHeader.secondaryTab}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Interactive View Switcher: SPLIT | IDE | CRT */}
            <div
              role="tablist"
              aria-label="Code Terminal layout"
              className="inline-flex items-center rounded-lg border border-white/12 bg-black/50 p-0.5 font-mono text-[10px]"
            >
              {(
                [
                  { id: 'split', label: 'SPLIT', icon: Columns2 },
                  { id: 'ide', label: 'IDE', icon: Code2 },
                  { id: 'crt', label: 'CRT', icon: Terminal },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const active = viewMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setViewMode(id)}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold transition-colors cursor-pointer ${
                      active ? 'text-white shadow-sm' : 'text-white/45 hover:text-white/80'
                    }`}
                    style={active ? { backgroundColor: `${identity.accentHex}44` } : undefined}
                  >
                    <Icon className="h-3 w-3" />
                    <span className="hidden sm:inline">{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Interactive Language Switcher */}
            <button
              type="button"
              onClick={cycleLanguage}
              title="Click to cycle language"
              className="rounded-lg border border-white/12 px-2.5 py-1 font-mono text-[10px] font-semibold text-white transition-colors hover:border-white/30 cursor-pointer"
              style={{ backgroundColor: `${identity.accentHex}26` }}
            >
              {fileHeader.langBadge}
            </button>

            <span className="hidden md:inline-flex items-center gap-1 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-2 py-1 font-mono text-[10px] font-semibold text-emerald-300 tabular-nums">
              <Radio className="h-2.5 w-2.5" />
              {bpm} BPM
            </span>

            <span className="hidden sm:inline font-mono text-[11px] text-white/50 tabular-nums px-1">
              {formatDuration(liveMs)}
            </span>

            <LyricMotifArt
              subject={lineSem.subject}
              accentHex={identity.accentHex}
              secondaryHex={identity.secondaryHex}
              variant="badge"
              seed={identity.seed + effectiveIdx}
              className="h-6 w-6 ring-1 ring-white/20"
            />
          </div>
        </div>

        {/* Main Workspace Body */}
        <div className="relative flex flex-1 min-h-0 overflow-hidden">
          {/* Left File Explorer + Live DSP Telemetry Sidebar (split & ide modes) */}
          {showIdePane && (
            <aside className="hidden lg:flex w-48 shrink-0 flex-col justify-between border-r border-white/10 bg-[#070810]/85 p-3 font-mono text-[11px]">
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.2em] text-white/40 px-1">
                  <FolderOpen className="h-3 w-3" />
                  <span className="truncate">{songSlug}</span>
                </div>
                <div className="space-y-0.5">
                  <div
                    className="flex items-center gap-2 rounded-md px-2 py-1 text-white"
                    style={{ backgroundColor: `${identity.accentHex}24` }}
                  >
                    <FileCode2 className="h-3 w-3 shrink-0" style={{ color: identity.accentHex }} />
                    <span className="truncate">{fileHeader.fileName}</span>
                  </div>
                  {[
                    { name: 'lyrics.lrc', icon: FileText },
                    { name: 'audio.dsp', icon: FileCode2 },
                    { name: 'beat_clock.rs', icon: FileCode2 },
                    { name: 'crash_dump.log', icon: AlertCircle },
                  ].map((f) => {
                    const FIcon = f.icon;
                    return (
                      <div
                        key={f.name}
                        className="flex items-center gap-2 rounded-md px-2 py-1 text-white/40"
                      >
                        <FIcon className="h-3 w-3 shrink-0 opacity-70" />
                        <span className="truncate">{f.name}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Live 60fps DSP Telemetry Bars */}
              <div className="space-y-2 border-t border-white/10 pt-3">
                <div className="text-[10px] uppercase tracking-[0.2em] text-white/40">
                  DSP Telemetry
                </div>
                {(
                  [
                    { label: 'BASS', ref: dspBassRef, color: identity.accentHex },
                    { label: 'MID', ref: dspMidRef, color: '#38bdf8' },
                    { label: 'HIGH', ref: dspHighRef, color: identity.secondaryHex },
                    { label: 'PULSE', ref: dspPulseRef, color: '#34d399' },
                  ] as const
                ).map((bar) => (
                  <div key={bar.label} className="space-y-1">
                    <div className="flex justify-between text-[9px] text-white/45">
                      <span>{bar.label}</span>
                      <span>LIVE</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        ref={bar.ref}
                        className="h-full w-full origin-left rounded-full will-change-transform"
                        style={{
                          backgroundColor: bar.color,
                          boxShadow: `0 0 8px ${bar.color}aa`,
                          transform: 'scaleX(0.2)',
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </aside>
          )}

          {/* Center Stacked Editor + CRT Terminal */}
          <div className="relative flex flex-1 min-w-0 flex-col overflow-hidden">
            {/* Upper Editor Pane (clean flex column separated from minimap — zero clipping!) */}
            {showIdePane && (
              <div className="relative flex flex-1 min-h-0 overflow-hidden">
                <div
                  ref={editorScrollRef}
                  style={{
                    fontFamily:
                      "'JetBrains Mono', 'Noto Sans Devanagari', 'Nirmala UI', ui-monospace, monospace",
                  }}
                  className="relative flex flex-1 min-w-0 flex-col gap-1.5 overflow-x-hidden overflow-y-auto pl-4 pr-6 sm:pl-6 sm:pr-8 py-4 text-sm sm:text-base md:text-[17px] leading-[1.7] [scrollbar-width:thin]"
                >
                  <div className="my-auto flex flex-col gap-1.5 min-w-0">
                    {/* Line 01 header */}
                    <div className="flex items-start gap-3 opacity-70 min-w-0">
                      <span className="w-6 shrink-0 text-right text-xs text-white/35 select-none leading-[1.9]">
                        01
                      </span>
                      <div className="min-w-0 flex-1 whitespace-pre-wrap break-words [overflow-wrap:anywhere] py-0.5">
                        {fileHeader.headerTokens.map((tok, i) => (
                          <span
                            key={i}
                            style={{
                              color: getPhosphorColor(
                                tok.kind,
                                identity.accentHex,
                                identity.secondaryHex
                              ),
                            }}
                          >
                            {tok.text}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Clean Intro Waiting Line (prevents stuck `02  g` token before line 0 starts) */}
                    {showIntroAwait && (
                      <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="relative flex items-start gap-3 rounded-lg bg-white/[0.04] px-1.5 py-1 min-w-0"
                      >
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-full"
                          style={{
                            backgroundColor: identity.accentHex,
                            boxShadow: `0 0 12px ${identity.accentHex}`,
                          }}
                        />
                        <span className="w-6 shrink-0 text-right text-xs text-white/40 select-none leading-[1.9]">
                          02
                        </span>
                        <div
                          className="min-w-0 flex-1 flex flex-wrap items-center gap-x-3 gap-y-1 whitespace-pre-wrap break-words [overflow-wrap:anywhere] py-0.5"
                          style={{ paddingLeft: '1.1rem' }}
                        >
                          <span className="text-white/45 italic">
                            {introAwaitText}
                            <motion.span
                              aria-hidden="true"
                              animate={{ opacity: [1, 0.2, 1] }}
                              transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut' }}
                              className="ml-1 inline-block h-[1.02em] w-[0.5em] align-baseline translate-y-[0.12em] rounded-[2px]"
                              style={{
                                backgroundColor: identity.accentHex,
                                boxShadow: `0 0 14px ${identity.accentHex}`,
                              }}
                            />
                          </span>
                          {introCountdownSec > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-black/45 px-2 py-0.5 text-[10px] font-mono not-italic text-white/60 tabular-nums">
                              vocals in 0:{String(introCountdownSec).padStart(2, '0')}
                            </span>
                          )}
                        </div>
                      </motion.div>
                    )}

                    {visibleSlice.map((item) => {
                      const isActive = item.lineNumber === activeFormatted?.lineNumber;
                      const lineNumStr = String(item.lineNumber).padStart(2, '0');
                      return (
                        <motion.div
                          key={item.lineNumber}
                          ref={isActive ? activeRowRef : undefined}
                          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                          animate={{ opacity: isActive ? 1 : 0.48, y: 0 }}
                          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                          onClick={() =>
                            seekToLine(displayLines[item.lineNumber - 2]?.startMs ?? null)
                          }
                          className={`relative flex items-start gap-3 rounded-lg px-1.5 py-0.5 cursor-pointer transition-colors min-w-0 ${
                            isActive ? 'bg-white/[0.06]' : 'hover:opacity-80'
                          }`}
                        >
                          {isActive && (
                            <span
                              aria-hidden="true"
                              className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-full"
                              style={{
                                backgroundColor: identity.accentHex,
                                boxShadow: `0 0 12px ${identity.accentHex}`,
                              }}
                            />
                          )}
                          <span className="w-6 shrink-0 text-right text-xs text-white/35 select-none leading-[1.95]">
                            {lineNumStr}
                          </span>
                          <div className="min-w-0 flex-1 flex flex-col gap-1">
                            <div
                              className="min-w-0 whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-[1.7] py-0.5"
                              style={{ paddingLeft: `${item.indent * 1.1}rem` }}
                            >
                              {isActive ? (
                                <>
                                  {renderSlicedTokens(
                                    item.tokens,
                                    typedGraphemes,
                                    identity.accentHex,
                                    identity.secondaryHex,
                                    item.hasErrorSquiggle && effectiveProgress > 0.5
                                  )}
                                  <motion.span
                                    aria-hidden="true"
                                    animate={{ opacity: [1, 0.2, 1] }}
                                    transition={{ duration: 0.65, repeat: Infinity, ease: 'linear' }}
                                    className="ml-0.5 inline-block h-[1.02em] w-[0.45em] align-baseline translate-y-[0.12em] rounded-[2px]"
                                    style={{
                                      backgroundColor: identity.accentHex,
                                      boxShadow: `0 0 16px ${identity.accentHex}, 0 0 5px #ffffff`,
                                    }}
                                  />
                                </>
                              ) : (
                                renderSlicedTokens(
                                  item.tokens,
                                  Number.MAX_SAFE_INTEGER,
                                  identity.accentHex,
                                  identity.secondaryHex,
                                  false
                                )
                              )}
                            </div>

                            {isActive && item.diagnosticTag && effectiveProgress > 0.48 && (
                              <motion.span
                                initial={{ opacity: 0, x: 6 }}
                                animate={{ opacity: 1, x: 0 }}
                                style={{ marginLeft: `${item.indent * 1.1}rem` }}
                                className="inline-flex max-w-full flex-wrap w-fit items-center gap-1 rounded-md border border-rose-500/45 bg-rose-500/15 px-2 py-0.5 text-[10px] font-medium text-rose-300"
                              >
                                <AlertCircle className="h-3 w-3 shrink-0" />
                                {item.diagnosticTag}
                              </motion.span>
                            )}

                            {isActive && !item.diagnosticTag && effectiveProgress > 0.55 && (
                              <motion.div
                                initial={{ opacity: 0, y: 4 }}
                                animate={{ opacity: 1, y: 0 }}
                                style={{ marginLeft: `${item.indent * 1.1}rem` }}
                                className="hidden sm:inline-flex max-w-full flex-wrap w-fit items-center gap-1 rounded-md border border-white/12 bg-[#121324]/92 px-1.5 py-0.5 text-[10px] shadow-lg"
                              >
                                {item.autocompleteOptions.map((opt, oi) => (
                                  <span
                                    key={`${oi}-${opt}`}
                                    className={`rounded px-1.5 py-0.5 ${
                                      oi === 0 ? 'font-semibold text-white' : 'text-white/50'
                                    }`}
                                    style={
                                      oi === 0
                                        ? { backgroundColor: identity.accentHex }
                                        : undefined
                                    }
                                  >
                                    {opt}
                                  </span>
                                ))}
                              </motion.div>
                            )}
                          </div>
                        </motion.div>
                      );
                    })}

                    {fileHeader.closingToken && (
                      <div className="flex items-baseline gap-3 opacity-45">
                        <span className="w-6 shrink-0 text-right text-xs text-white/35 select-none">
                          {String(
                            showIntroAwait ? 3 : (activeFormatted?.lineNumber ?? 2) + 1
                          ).padStart(2, '0')}
                        </span>
                        <span
                          style={{
                            color: getPhosphorColor(
                              'punct',
                              identity.accentHex,
                              identity.secondaryHex
                            ),
                          }}
                        >
                          {fileHeader.closingToken}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right-edge Interactive Code Minimap */}
                <div
                  aria-label="Song lyric minimap"
                  className="hidden md:flex w-12 shrink-0 flex-col justify-center gap-[3px] border-l border-white/[0.06] bg-black/25 px-2 py-3"
                >
                  {displayLines.slice(0, 26).map((ln, idx) => {
                    const active = idx === effectiveIdx % 26;
                    const widthPct = Math.min(100, Math.max(24, ln.text.length * 2.2));
                    return (
                      <button
                        key={ln.lineIndex}
                        type="button"
                        onClick={() => seekToLine(ln.startMs)}
                        title={ln.text}
                        className="h-[4px] w-full rounded-full bg-transparent text-left cursor-pointer"
                      >
                        <span
                          className="block h-full rounded-full transition-all duration-200"
                          style={{
                            width: `${widthPct}%`,
                            backgroundColor: active
                              ? identity.accentHex
                              : idx < effectiveIdx
                                ? `${identity.secondaryHex}88`
                                : 'rgba(255,255,255,0.16)',
                            boxShadow: active ? `0 0 8px ${identity.accentHex}` : undefined,
                          }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Non-Overlapping In-Flow Kernel Panic Alert Strip (never covers active lyrics) */}
            <AnimatePresence>
              {showCrashModal && (
                <motion.div
                  key={crashKey}
                  initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className="pointer-events-auto shrink-0 flex flex-wrap items-center justify-between gap-2 border-t border-rose-500/40 bg-[#140a11]/95 px-3.5 py-1.5 font-mono text-[10px] backdrop-blur-xl"
                >
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="shrink-0 font-semibold text-rose-400">
                      KERNEL PANIC • 0x00F4
                    </span>
                    <span className="truncate font-bold text-white">
                      {crashName} is not responding
                    </span>
                    <span className="hidden sm:inline shrink-0 rounded bg-black/50 px-1.5 py-0.5 text-[9px] text-white/50 tabular-nums">
                      PID {(identity.seed % 8999) + 1000}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDismissedCrashKey(crashKey)}
                      className="rounded border border-white/15 bg-white/[0.06] px-2 py-0.5 text-white/80 hover:bg-white/12 cursor-pointer"
                    >
                      wait
                    </button>
                    <button
                      type="button"
                      onClick={handleForceQuitCrash}
                      className="rounded bg-rose-500 px-2 py-0.5 font-semibold text-white shadow-[0_0_12px_rgba(244,63,94,0.45)] hover:bg-rose-400 cursor-pointer"
                    >
                      force quit
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Lower Split CRT Terminal Pane */}
            {showCrtPane && (
              <div
                className={`flex flex-col border-t border-white/10 bg-[#05060d]/95 font-mono text-[11px] ${
                  viewMode === 'crt' ? 'flex-1 min-h-0' : 'shrink-0'
                }`}
              >
                {/* Terminal Tab Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0a0b16]/90 px-4 py-1.5 text-[10px]">
                  <div className="flex items-center gap-3">
                    <span
                      className="inline-flex items-center gap-1.5 border-b-2 pb-0.5 font-semibold text-white"
                      style={{ borderColor: identity.accentHex }}
                    >
                      <Terminal className="h-3 w-3" />
                      TERMINAL • LIVE
                    </span>
                    <span className="hidden sm:inline text-white/40">STDOUT</span>
                    <span className="hidden sm:inline text-white/40">PROBLEMS</span>
                  </div>
                  <div className="flex items-center gap-2 text-white/55 truncate">
                    <span style={{ color: identity.accentHex }}>$</span>
                    <span className="truncate">
                      cleflyric run --track &quot;{songSlug}&quot; --bpm {bpm}
                    </span>
                    <span
                      className="hidden sm:inline tabular-nums"
                      style={{ color: identity.secondaryHex }}
                    >
                      [{buildAsciiProgress(songProgress)}]
                    </span>
                  </div>
                </div>

                {/* Terminal Logs + Real-Time Phosphor Oscilloscope (compact so full IDE clears PlaybackDock) */}
                <div className="grid flex-1 min-h-0 grid-cols-1 md:grid-cols-[1fr_230px] gap-2.5 p-2.5 sm:p-3">
                  <div className="flex flex-col justify-end gap-1 overflow-hidden text-white/75">
                    {showIntroAwait ? (
                      <div className="flex items-baseline gap-2 text-white/70 truncate">
                        <span className="shrink-0 tabular-nums text-white/35">[00:00]</span>
                        <span className="shrink-0 font-semibold" style={{ color: identity.accentHex }}>
                          WAIT •
                        </span>
                        <span className="truncate">
                          awaiting vocal stream
                          {introCountdownSec > 0
                            ? ` (0:${String(introCountdownSec).padStart(2, '0')})`
                            : '...'}
                        </span>
                      </div>
                    ) : (
                      terminalSlice.map((ln, idx) => {
                        const isCurrent = idx === terminalSlice.length - 1;
                        return (
                          <button
                            key={`${ln.lineIndex}-${idx}`}
                            type="button"
                            onClick={() => seekToLine(ln.startMs)}
                            className={`flex items-baseline gap-2 text-left transition-opacity cursor-pointer truncate ${
                              isCurrent ? 'opacity-100 text-white' : 'opacity-45 hover:opacity-75'
                            }`}
                          >
                            <span className="shrink-0 tabular-nums text-white/35">
                              [{formatDuration(ln.startMs)}]
                            </span>
                            <span
                              className="shrink-0 font-semibold"
                              style={{
                                color: isCurrent ? identity.accentHex : identity.secondaryHex,
                              }}
                            >
                              {isCurrent ? 'EXEC ▸' : 'OK   •'}
                            </span>
                            <span className="truncate leading-[1.5]">
                              {ln.text}
                              {isCurrent && (
                                <span
                                  aria-hidden="true"
                                  className="ml-1 inline-block h-[0.95em] w-[0.45em] align-middle animate-pulse"
                                  style={{
                                    backgroundColor: identity.accentHex,
                                    boxShadow: `0 0 10px ${identity.accentHex}`,
                                  }}
                                />
                              )}
                            </span>
                          </button>
                        );
                      })
                    )}
                    <div className="flex items-center gap-2 text-[10px] text-white/40 pt-0.5 truncate">
                      <span className="text-emerald-400">[DSP ]</span>
                      <span>
                        world={identity.worldLabel.toLowerCase().replace(/\s+/g, '_')} • lang={language} • mode={viewMode}
                      </span>
                      {!showIntroAwait && activeFormatted?.diagnosticTag && (
                        <span className="text-rose-400 truncate">
                          • WARN: {activeFormatted.diagnosticTag}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Real-Time Phosphor Oscilloscope & 18-Band Spectrum */}
                  <div className="relative flex flex-col justify-between overflow-hidden rounded-xl border border-white/10 bg-[#030308] p-2 min-h-[88px]">
                    <div className="flex items-center justify-between text-[9px] uppercase tracking-[0.18em] text-white/45 mb-0.5">
                      <span>Oscilloscope</span>
                      <span className="inline-flex items-center gap-1 text-emerald-400">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />
                        {isPlaying || devPreview ? 'signal' : 'idle'}
                      </span>
                    </div>
                    <canvas
                      ref={scopeCanvasRef}
                      aria-hidden="true"
                      className="h-[68px] w-full"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});
