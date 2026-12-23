import { memo, useEffect, useMemo, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { LyricMotifArt } from '@/features/lyrics/LyricMotifArt';
import { selectShouldHideFullscreenHud, useCleflyricStore } from '@/store/useCleflyricStore';
import { analyzeLineSemantics, analyzeSongLyricIdentity } from '@/utils/lyricDirector';
import {
  computeExactLineProgress,
  TimedLine,
  useSyncedLyricProgress,
} from '@/utils/lyricTimeline';
import { getLiveProgressMs, getPlaybackClockSnapshot } from '@/utils/playbackClock';

type OrbitFormation = 'poster-stack' | 'banner-pop' | 'orbital-rings' | 'metro-track';

const FORMATIONS: readonly OrbitFormation[] = [
  'poster-stack',
  'banner-pop',
  'orbital-rings',
  'metro-track',
];

const STATION_STEP_PX = 156;
const UNSYNCED_WINDOW_MS = 3400;

interface SpiralWordItem {
  id: string;
  text: string;
  lineIndex: number;
  startMs: number;
  endMs: number;
  lineStartMs: number;
}

function buildOrbitSequence(lines: TimedLine[], seed: number): OrbitFormation[] {
  const out: OrbitFormation[] = [];
  let prev: OrbitFormation | null = null;
  for (let i = 0; i < lines.length; i++) {
    const wc = lines[i].words.length;
    let pool: readonly OrbitFormation[];
    if (wc <= 2) {
      pool = ['banner-pop', 'poster-stack', 'orbital-rings'];
    } else if (wc >= 6) {
      pool = ['metro-track', 'orbital-rings', 'poster-stack'];
    } else {
      pool = FORMATIONS;
    }
    let chosen: OrbitFormation = pool[(i + seed) % pool.length];
    if (chosen === prev) {
      chosen = pool.find((p) => p !== prev) ?? pool[0];
    }
    out.push(chosen);
    prev = chosen;
  }
  return out;
}

function buildGlobalSpiralWords(lines: TimedLine[]): SpiralWordItem[] {
  const out: SpiralWordItem[] = [];
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const words = line.words;
    if (words.length === 0) continue;

    const weights = words.map((tok) => {
      const stripped = tok.replace(/[^a-zA-Z0-9']/g, '');
      const hasPunct = /[,.;:!?…]$/.test(tok);
      return Math.max(2, stripped.length) + (hasPunct ? 2.2 : 0);
    });
    const totalW = Math.max(1, weights.reduce((a, b) => a + b, 0));

    let acc = 0;
    for (let wi = 0; wi < words.length; wi++) {
      const wStart = line.startMs + (acc / totalW) * line.durationMs;
      acc += weights[wi];
      const wEnd = line.startMs + (acc / totalW) * line.durationMs;
      out.push({
        id: `sw-${li}-${wi}-${words[wi]}`,
        text: words[wi],
        lineIndex: li,
        startMs: wStart,
        endMs: Math.max(wStart + 120, wEnd),
        lineStartMs: line.startMs,
      });
    }
  }
  return out;
}

function computeContinuousWordPos(
  allWords: SpiralWordItem[],
  isSynced: boolean,
  lyricOffsetMs: number,
  lineCount: number
): number {
  if (allWords.length === 0) return 0;
  const rawLiveMs = Math.max(0, getLiveProgressMs());
  const effectiveMs = Math.max(0, rawLiveMs + lyricOffsetMs);

  const queryMs = !isSynced && lineCount > 0
    ? effectiveMs % (lineCount * UNSYNCED_WINDOW_MS)
    : effectiveMs;

  for (let i = 0; i < allWords.length; i++) {
    const w = allWords[i];
    if (queryMs < w.startMs) {
      if (i === 0) return 0;
      const prev = allWords[i - 1];
      const gap = Math.max(1, w.startMs - prev.startMs);
      return i - 1 + Math.min(1, Math.max(0, (queryMs - prev.startMs) / gap));
    }
    if (queryMs <= w.endMs) {
      const span = Math.max(1, w.endMs - w.startMs);
      return i + (queryMs - w.startMs) / span;
    }
  }
  return allWords.length - 1;
}

function buildSpiralSvgPath(
  cx: number,
  cy: number,
  minRx: number,
  maxRx: number,
  minRy: number,
  maxRy: number,
  turns: number
): string {
  const steps = 180;
  const pts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = t * turns * Math.PI * 2;
    const rx = minRx + (maxRx - minRx) * t;
    const ry = minRy + (maxRy - minRy) * t;
    const x = cx + Math.cos(angle) * rx;
    const y = cy + Math.sin(angle) * ry;
    pts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return pts.join(' ');
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / Math.max(0.0001, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export const OrbitKineticStage = memo(function OrbitKineticStage() {
  const {
    lyrics,
    isLoading,
    isSynced,
    lyricOffsetMs,
    track,
    lines,
    activeLineIndex,
    activeWordIndex,
    liveMs,
    seekToLine,
  } = useSyncedLyricProgress({ trackLineProgress: false });

  const palette = useCleflyricStore((s) => s.palette);
  const vibe = useCleflyricStore((s) => s.vibe);
  const reducedMotion = useCleflyricStore((s) => s.settings.reducedMotion);
  const performanceMode = useCleflyricStore((s) => s.settings.performanceMode);
  const effectiveReducedMotion = reducedMotion || performanceMode === 'low';
  const hideHud = useCleflyricStore(selectShouldHideFullscreenHud);

  const watermarkRef = useRef<HTMLDivElement | null>(null);
  const spiralGroupRef = useRef<SVGGElement | null>(null);
  const spiralWordRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const metroRowRef = useRef<HTMLDivElement | null>(null);
  const metroFillRef = useRef<HTMLDivElement | null>(null);

  const displayLines = useMemo<TimedLine[]>(() => {
    if (lines.length > 0) return lines;
    if (!track) return [];
    const fallbackTexts = [
      `pedal to the floor like you`,
      `running from the lights now`,
      `you picked a dance with the devil`,
      `the water's getting colder let me in your ocean swim`,
    ];
    return fallbackTexts.map((text, idx) => ({
      lineIndex: idx,
      text,
      startMs: idx * 3400,
      endMs: (idx + 1) * 3400,
      durationMs: 3400,
      words: text.split(/\s+/).filter(Boolean),
    }));
  }, [lines, track]);

  const identity = useMemo(
    () => analyzeSongLyricIdentity(track, displayLines, palette, vibe),
    [track, displayLines, palette, vibe]
  );

  const formationSeq = useMemo(
    () => buildOrbitSequence(displayLines, identity.seed),
    [displayLines, identity.seed]
  );

  const allSpiralWords = useMemo(
    () => buildGlobalSpiralWords(displayLines),
    [displayLines]
  );

  const effectiveIdx =
    lines.length > 0 ? activeLineIndex : Math.floor(liveMs / 4000) % Math.max(1, displayLines.length);
  const activeLine = displayLines[effectiveIdx] ?? null;
  const prevLine = effectiveIdx > 0 ? displayLines[effectiveIdx - 1] : null;
  const nextLine = effectiveIdx + 1 < displayLines.length ? displayLines[effectiveIdx + 1] : null;

  const lineSem = useMemo(
    () => analyzeLineSemantics(activeLine, track, identity),
    [activeLine, track, identity]
  );

  const formation: OrbitFormation = formationSeq[effectiveIdx] ?? 'poster-stack';
  const words = activeLine?.words ?? [track?.title || 'Live'];
  const clampedWordIdx = Math.min(words.length - 1, Math.max(0, activeWordIndex));
  const stationCount = Math.min(10, Math.max(1, words.length));
  const totalTrackSpan = Math.max(0, (stationCount - 1) * STATION_STEP_PX);

  // Global active word index for slicing visible spiral window cleanly
  const globalActiveWordIdx = useMemo(() => {
    if (allSpiralWords.length === 0) return 0;
    let base = 0;
    for (let i = 0; i < effectiveIdx; i++) {
      base += displayLines[i]?.words.length ?? 0;
    }
    return Math.min(allSpiralWords.length - 1, base + clampedWordIdx);
  }, [allSpiralWords.length, effectiveIdx, displayLines, clampedWordIdx]);

  const spiralWindowStart = Math.max(0, globalActiveWordIdx - 2);
  const spiralWindowEnd = Math.min(allSpiralWords.length, globalActiveWordIdx + 9);
  const visibleSpiralWords = useMemo(
    () => allSpiralWords.slice(spiralWindowStart, spiralWindowEnd),
    [allSpiralWords, spiralWindowStart, spiralWindowEnd]
  );

  const spiralSvgPath = useMemo(
    () => buildSpiralSvgPath(340, 190, 56, 315, 28, 162, 2.8),
    []
  );

  // 60fps DOM-ref loop driving smooth spiral orbit, metro camera pan & watermark sway
  const liveLoopRef = useRef({
    activeLine,
    allSpiralWords,
    spiralWindowStart,
    spiralWindowEnd,
    isSynced,
    lyricOffsetMs,
    displayLinesLength: displayLines.length,
    hasLyrics: lines.length > 0,
    totalTrackSpan,
    reducedMotion: effectiveReducedMotion,
    formation,
  });
  liveLoopRef.current = {
    activeLine,
    allSpiralWords,
    spiralWindowStart,
    spiralWindowEnd,
    isSynced,
    lyricOffsetMs,
    displayLinesLength: displayLines.length,
    hasLyrics: lines.length > 0,
    totalTrackSpan,
    reducedMotion: effectiveReducedMotion,
    formation,
  };

  useEffect(() => {
    let rafId = 0;
    let last = performance.now();
    let elapsed = 0;
    let hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    const initial = liveLoopRef.current;
    let smoothProgress = computeExactLineProgress(
      initial.activeLine,
      initial.isSynced,
      initial.lyricOffsetMs,
      initial.displayLinesLength
    );
    let smoothWordPos = computeContinuousWordPos(
      initial.allSpiralWords,
      initial.isSynced,
      initial.lyricOffsetMs,
      initial.displayLinesLength
    );

    const tick = (now: number) => {
      rafId = 0;
      if (hidden) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const cur = liveLoopRef.current;
      if (getPlaybackClockSnapshot().isPlaying || !cur.hasLyrics) {
        elapsed += dt;
      }

      const targetP = computeExactLineProgress(
        cur.activeLine,
        cur.isSynced,
        cur.lyricOffsetMs,
        cur.displayLinesLength
      );
      if (Math.abs(targetP - smoothProgress) > 0.6) {
        smoothProgress = targetP;
      } else {
        smoothProgress += (targetP - smoothProgress) * (1 - Math.exp(-16 * dt));
      }

      const targetWordPos = computeContinuousWordPos(
        cur.allSpiralWords,
        cur.isSynced,
        cur.lyricOffsetMs,
        cur.displayLinesLength
      );
      if (Math.abs(targetWordPos - smoothWordPos) > 2.8) {
        smoothWordPos = targetWordPos;
      } else {
        smoothWordPos += (targetWordPos - smoothWordPos) * (1 - Math.exp(-12 * dt));
      }

      if (watermarkRef.current && !cur.reducedMotion) {
        const sx = Math.sin(elapsed * 0.42) * 16;
        watermarkRef.current.style.transform = `translate3d(${sx.toFixed(2)}px, 0, 0)`;
      }

      if (spiralGroupRef.current && !cur.reducedMotion) {
        const tilt = Math.sin(elapsed * 0.5) * 3.5 - 5;
        const rot = (elapsed * 9) % 360;
        spiralGroupRef.current.style.transform = `rotate(${tilt.toFixed(2)}deg)`;
        spiralGroupRef.current.dataset.rot = rot.toFixed(1);
      }

      if (cur.formation === 'orbital-rings') {
        const tiltRad = -0.087; // ~ -5 deg
        const cosT = Math.cos(tiltRad);
        const sinT = Math.sin(tiltRad);

        for (let idx = cur.spiralWindowStart; idx < cur.spiralWindowEnd; idx++) {
          const item = cur.allSpiralWords[idx];
          if (!item) continue;
          const el = spiralWordRefs.current.get(item.id);
          if (!el) continue;

          const offset = idx - smoothWordPos;

          if (offset < 0) {
            const past = Math.min(1, -offset / 1.1);
            const scale = 1.2 + past * 0.35;
            const y = -past * 24;
            const opacity = Math.max(0, 1 - past * 1.45);
            el.style.transform = `translate3d(-50%, calc(-50% + ${y.toFixed(1)}px), 0) scale(${scale.toFixed(3)})`;
            el.style.opacity = opacity.toFixed(3);
            el.style.zIndex = '35';
            el.style.color = '#ffffff';
          } else {
            const enterEase = smoothstep(0, 0.85, offset);
            const angle = offset * 1.18 - elapsed * 0.34;
            const rx = enterEase * (56 + offset * 39);
            const ry = enterEase * (28 + offset * 19);

            const ox = Math.cos(angle) * rx;
            const oy = Math.sin(angle) * ry;
            const x = ox * cosT - oy * sinT;
            const y = ox * sinT + oy * cosT;

            const scale = Math.max(0.38, 1.2 - offset * 0.115);
            const fadeOutTail = offset > 6.2 ? Math.max(0, 1 - (offset - 6.2) * 0.45) : 1;
            const opacity = Math.max(0, (1 - offset * 0.095) * fadeOutTail);
            const isHeroSpot = offset < 0.42;

            el.style.transform = `translate3d(calc(-50% + ${x.toFixed(1)}px), calc(-50% + ${y.toFixed(1)}px), 0) scale(${scale.toFixed(3)})`;
            el.style.opacity = opacity.toFixed(3);
            el.style.zIndex = String(Math.max(1, Math.round(30 - offset * 3)));
            el.style.color = isHeroSpot ? '#ffffff' : 'rgba(255,255,255,0.78)';
          }
        }
      }

      if (metroRowRef.current) {
        const panX = -smoothProgress * cur.totalTrackSpan;
        metroRowRef.current.style.transform = `translate3d(${panX.toFixed(2)}px, -50%, 0)`;
      }

      if (metroFillRef.current) {
        metroFillRef.current.style.transform = `scaleX(${Math.min(1, Math.max(0, smoothProgress)).toFixed(4)})`;
      }

      rafId = requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (!rafId && !hidden) {
        last = performance.now();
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
    };
  }, []);

  const safePadding = hideHud ? 'pt-8 pb-8' : 'pt-14 pb-32';

  if (!track) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#060408] px-6 text-center select-none">
        <p className="text-xs font-medium uppercase tracking-[0.28em] text-white/45">
          Play any track to open Orbit Kinetic
        </p>
      </div>
    );
  }

  const cleanArtist = (track.artist || track.title)
    .replace(/\s*[([].*?[)\]]/g, '')
    .trim()
    .toUpperCase();
  const stationWords = words.slice(0, stationCount);
  const prevTailWord = prevLine?.words[prevLine.words.length - 1] || null;
  const nextHeadWord = nextLine?.words[0] || null;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#060408] text-white select-none">
      {/* Full-Bleed Blurred Album Art Backdrop */}
      {track.albumArtUrl ? (
        <motion.img
          key={track.albumArtUrl}
          src={track.albumArtUrl}
          alt=""
          aria-hidden="true"
          animate={reducedMotion ? { opacity: 0.52 } : { opacity: 0.58, scale: [1.08, 1.14, 1.08] }}
          transition={
            reducedMotion
              ? { duration: 0.4 }
              : { scale: { duration: 18, repeat: Infinity, ease: 'easeInOut' } }
          }
          style={{ filter: 'blur(16px) saturate(1.3) brightness(0.55)' }}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        />
      ) : null}

      {/* Song-Matched Deep Radial Spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: [
            `radial-gradient(ellipse 75% 65% at 50% 48%, ${identity.accentHex}44 0%, transparent 66%)`,
            'radial-gradient(ellipse 90% 90% at 50% 50%, rgba(5,4,8,0.18) 0%, rgba(4,3,6,0.9) 100%)',
          ].join(', '),
        }}
      />

      {/* Clean Lower-Edge Artist Watermark (never overlaps center lyric) */}
      <div
        ref={watermarkRef}
        aria-hidden="true"
        className={`pointer-events-none absolute left-0 right-0 flex items-center justify-center overflow-hidden opacity-[0.11] will-change-transform ${
          hideHud ? 'bottom-6' : 'bottom-24'
        }`}
      >
        <span
          style={{ fontFamily: "'Oswald', sans-serif" }}
          className="whitespace-nowrap text-[11vw] font-bold uppercase tracking-tight text-white leading-none"
        >
          {cleanArtist}
        </span>
      </div>

      {isLoading && lines.length === 0 && (
        <div className="pointer-events-none absolute top-16 left-1/2 z-30 -translate-x-1/2 rounded-full bg-black/65 px-3 py-1 text-[10px] font-medium uppercase tracking-[0.22em] text-white/65 backdrop-blur-md">
          Syncing {lyrics?.providerName || 'lyrics'}...
        </div>
      )}

      {/* Main Kinetic Stage */}
      <div
        className={`relative z-20 flex h-full w-full items-center justify-center px-6 sm:px-10 ${safePadding}`}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          {formation === 'orbital-rings' ? (
            /* Continuous 60fps 3D Spiral Formation — stays mounted smoothly across spiral lines */
            <motion.div
              key="orbit-spiral-stage"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.04 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="relative flex h-[380px] sm:h-[430px] w-full max-w-4xl items-center justify-center"
            >
              {/* Crisp Concentric Spiral Rings SVG */}
              <svg
                viewBox="0 0 680 380"
                className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
                aria-hidden="true"
              >
                <g ref={spiralGroupRef} style={{ transformOrigin: '340px 190px' }}>
                  <ellipse
                    cx="340"
                    cy="190"
                    rx="315"
                    ry="162"
                    fill="none"
                    stroke="rgba(255,255,255,0.14)"
                    strokeWidth="1.1"
                  />
                  <ellipse
                    cx="340"
                    cy="190"
                    rx="224"
                    ry="116"
                    fill="none"
                    stroke={identity.accentHex}
                    strokeOpacity="0.45"
                    strokeWidth="1.4"
                  />
                  <ellipse
                    cx="340"
                    cy="190"
                    rx="132"
                    ry="68"
                    fill="none"
                    stroke="rgba(255,255,255,0.18)"
                    strokeWidth="1.1"
                  />
                  <path
                    d={spiralSvgPath}
                    fill="none"
                    stroke="rgba(255,255,255,0.22)"
                    strokeWidth="1.1"
                    strokeDasharray="6 8"
                  />
                </g>
              </svg>

              {/* 60fps Inward-Spiraling Lyric Words */}
              <div className="relative h-full w-full">
                {visibleSpiralWords.map((wordItem) => (
                  <button
                    key={wordItem.id}
                    type="button"
                    ref={(node) => {
                      if (node) spiralWordRefs.current.set(wordItem.id, node);
                      else spiralWordRefs.current.delete(wordItem.id);
                    }}
                    onClick={() => seekToLine(wordItem.lineStartMs)}
                    style={{
                      left: '50%',
                      top: '50%',
                      textShadow: `0 0 28px ${identity.accentHex}aa, 0 4px 18px rgba(0,0,0,0.85)`,
                    }}
                    className="absolute whitespace-nowrap font-sans text-3xl sm:text-4xl font-bold tracking-tight text-white will-change-[transform,opacity] cursor-pointer focus:outline-none"
                  >
                    {wordItem.text}
                  </button>
                ))}
              </div>
            </motion.div>
          ) : (
            <motion.div
              key={`orbit-${formation}-${effectiveIdx}`}
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 1.04, y: -10 }}
              transition={{ duration: reducedMotion ? 0.14 : 0.22, ease: [0.22, 1, 0.36, 1] }}
              onClick={() => activeLine && seekToLine(activeLine.startMs)}
              className="flex w-full max-w-5xl cursor-pointer flex-col items-center justify-center text-center"
            >
              {/* FORMATION 1: Bold Mixed-Scale Poster Stack */}
              {formation === 'poster-stack' && (
                <div className="flex max-w-4xl flex-wrap items-baseline justify-center gap-x-4 gap-y-2">
                  {words.map((word, wi) => {
                    const isCurrent = wi === clampedWordIdx;
                    const isPast = wi < clampedWordIdx;
                    const isHero = wi === lineSem.heroWordIndex;
                    return (
                      <motion.span
                        key={`${wi}-${word}`}
                        animate={
                          isCurrent && !reducedMotion
                            ? { scale: 1.07, y: -3 }
                            : { scale: 1, y: 0 }
                        }
                        transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                        style={{
                          fontFamily:
                            isHero || isCurrent ? "'Oswald', sans-serif" : "'Plus Jakarta Sans', sans-serif",
                          textShadow: isCurrent ? `0 0 28px ${identity.accentHex}` : undefined,
                        }}
                        className={`transition-colors duration-150 ${
                          isCurrent
                            ? 'text-5xl sm:text-7xl font-bold uppercase tracking-tight text-white'
                            : isHero
                              ? 'text-4xl sm:text-6xl font-bold uppercase tracking-tight text-white/88'
                              : isPast
                                ? 'text-2xl sm:text-4xl font-semibold text-white/75'
                                : 'text-xl sm:text-3xl italic font-medium text-white/35'
                        }`}
                      >
                        {word}
                      </motion.span>
                    );
                  })}
                </div>
              )}

              {/* FORMATION 2: Glowing Accent Banner Bar */}
              {formation === 'banner-pop' && (
                <div className="flex w-full max-w-3xl items-center justify-center gap-4 sm:gap-5">
                  <span
                    style={{ fontFamily: "'Oswald', sans-serif" }}
                    className="shrink-0 text-4xl sm:text-6xl font-bold uppercase tracking-tight text-white drop-shadow-[0_6px_24px_rgba(0,0,0,0.65)]"
                  >
                    {words[0]}
                  </span>
                  <motion.div
                    initial={reducedMotion ? undefined : { scaleX: 0.25 }}
                    animate={{ scaleX: 1 }}
                    transition={{ type: 'spring', stiffness: 260, damping: 24 }}
                    style={{
                      transformOrigin: 'left center',
                      background: `linear-gradient(90deg, ${identity.accentHex}, ${identity.secondaryHex})`,
                      boxShadow: `0 16px 50px ${identity.accentHex}66`,
                    }}
                    className="flex min-h-[54px] flex-1 items-center justify-between gap-3 rounded-xl px-5 py-3 shadow-2xl"
                  >
                    <span
                      style={{ fontFamily: "'Oswald', sans-serif" }}
                      className="truncate text-2xl sm:text-4xl font-bold uppercase tracking-tight text-white"
                    >
                      {words.length > 1 ? words.slice(1).join(' ') : lineSem.subjectLabel}
                    </span>
                    <LyricMotifArt
                      subject={lineSem.subject}
                      accentHex={identity.accentHex}
                      secondaryHex={identity.secondaryHex}
                      variant="badge"
                      seed={identity.seed + effectiveIdx}
                      className="h-8 w-8 shrink-0 ring-1 ring-white/40"
                    />
                  </motion.div>
                </div>
              )}

              {/* FORMATION 4: Smooth Camera-Panning Horizontal Metro Line */}
              {formation === 'metro-track' && (
                <div className="relative h-56 w-full overflow-hidden">
                  <div
                    ref={metroRowRef}
                    className="absolute top-1/2 left-1/2 flex items-center will-change-transform"
                    style={{ transform: 'translate3d(0px, -50%, 0)' }}
                  >
                    <div
                      className="relative h-[3px] rounded-full bg-white/22"
                      style={{ width: `${Math.max(24, totalTrackSpan)}px` }}
                    >
                      <div
                        ref={metroFillRef}
                        className="h-full w-full origin-left rounded-full will-change-transform"
                        style={{
                          background: `linear-gradient(90deg, ${identity.accentHex}, #ffffff)`,
                          boxShadow: `0 0 18px ${identity.accentHex}, 0 0 8px #ffffff`,
                        }}
                      />
                    </div>

                    {prevTailWord && (
                      <div
                        style={{ left: `${-STATION_STEP_PX}px` }}
                        className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 text-center opacity-25"
                      >
                        <span className="block whitespace-nowrap text-sm font-medium text-white">
                          {prevTailWord}
                        </span>
                      </div>
                    )}

                    {stationWords.map((word, wi) => {
                      const isCurr = wi === Math.min(stationCount - 1, clampedWordIdx);
                      const reached = wi <= clampedWordIdx;
                      const isLast = wi === stationCount - 1;
                      return (
                        <div
                          key={`${wi}-${word}`}
                          style={{ left: `${wi * STATION_STEP_PX}px` }}
                          className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                        >
                          <span
                            className={`h-4 w-4 rounded-full border-2 transition-transform duration-150 ${
                              isCurr ? 'scale-125' : ''
                            }`}
                            style={{
                              backgroundColor: isCurr
                                ? '#ffffff'
                                : reached
                                  ? identity.accentHex
                                  : '#100e16',
                              borderColor: reached ? '#ffffff' : 'rgba(255,255,255,0.48)',
                              boxShadow: isCurr
                                ? `0 0 22px #ffffff, 0 0 36px ${identity.accentHex}`
                                : undefined,
                            }}
                          />

                          <span
                            className={`mt-4 inline-flex items-center gap-2 whitespace-nowrap transition-[transform,opacity,color,background-color,border-color] duration-150 ${
                              isCurr
                                ? 'text-2xl sm:text-4xl font-extrabold text-white'
                                : reached
                                  ? 'text-base sm:text-xl font-semibold text-white/85'
                                  : 'text-sm sm:text-lg font-normal text-white/40'
                            }`}
                            style={
                              isCurr
                                ? { textShadow: `0 0 24px ${identity.accentHex}` }
                                : undefined
                            }
                          >
                            <span>{word}</span>
                            {isLast && (
                              <LyricMotifArt
                                subject={lineSem.subject}
                                accentHex={identity.accentHex}
                                secondaryHex={identity.secondaryHex}
                                variant="badge"
                                seed={identity.seed + effectiveIdx}
                                className="h-6 w-6 ring-1 ring-white/30"
                              />
                            )}
                          </span>
                        </div>
                      );
                    })}

                    {nextHeadWord && (
                      <div
                        style={{ left: `${totalTrackSpan + STATION_STEP_PX}px` }}
                        className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 text-center opacity-25"
                      >
                        <span className="block whitespace-nowrap text-sm font-medium text-white">
                          {nextHeadWord}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
});
