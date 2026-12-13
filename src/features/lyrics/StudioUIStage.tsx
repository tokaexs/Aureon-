import { memo, useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, ArrowUp, Camera, RefreshCw, Sparkles, X, Zap } from 'lucide-react';
import { LyricMotifArt } from '@/features/lyrics/LyricMotifArt';
import { getDestinationPointForTopology, MapTopologySvg } from '@/features/lyrics/MapTopologySvg';
import { selectShouldHideFullscreenHud, useSonoraStore } from '@/store/useSonoraStore';
import {
  analyzeLineSemantics,
  analyzeSongLyricIdentity,
  buildStudioSceneSequence,
  getDrumWheelNeighbors,
  type SongLyricIdentity,
  type StudioScene,
} from '@/utils/lyricDirector';
import { TimedLine, useSyncedLyricProgress } from '@/utils/lyricTimeline';

function isDarkStudioScene(scene: StudioScene, idx: number, surfaceStyle: SongLyricIdentity['surfaceStyle']): boolean {
  if (scene === 'gps-nav') return true;
  if (scene === 'figma-box') {
    if (surfaceStyle === 'noir') return idx % 3 !== 2;
    return idx % 2 === 1;
  }
  return false;
}

function getFreeformCanvasBg(surfaceStyle: SongLyricIdentity['surfaceStyle']): string {
  switch (surfaceStyle) {
    case 'warm-editorial':
      return '#F6F2EB';
    case 'cool-studio':
      return '#EEF2F7';
    case 'high-contrast':
      return '#F5F4F8';
    case 'noir':
    default:
      return '#F3F3F5';
  }
}

export const StudioUIStage = memo(function StudioUIStage() {
  const {
    lyrics,
    isLoading,
    track,
    lines,
    activeLineIndex,
    lineProgress,
    activeWordIndex,
    liveMs,
    seekToLine,
  } = useSyncedLyricProgress();

  const palette = useSonoraStore((s) => s.palette);
  const vibe = useSonoraStore((s) => s.vibe);
  const reducedMotion = useSonoraStore((s) => s.settings.reducedMotion);
  const hideHud = useSonoraStore(selectShouldHideFullscreenHud);

  const displayLines = useMemo<TimedLine[]>(() => {
    if (lines.length > 0) return lines;
    if (!track) return [];
    const fallbackTexts = [
      `i just wanna hear ${track.title}`,
      `right where ${track.artist} plays`,
      `in the end it's ${track.album || track.title}`,
      `studio session live now`,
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

  const sceneSeq = useMemo(
    () => buildStudioSceneSequence(displayLines, track, identity),
    [displayLines, track, identity]
  );

  const effectiveIdx =
    lines.length > 0 ? activeLineIndex : Math.floor(liveMs / 4000) % Math.max(1, displayLines.length);
  const effectiveProgress = lines.length > 0 ? lineProgress : (liveMs % 4000) / 4000;
  const activeLine = displayLines[effectiveIdx] ?? null;
  const prevLine = effectiveIdx > 0 ? displayLines[effectiveIdx - 1] : null;
  const nextLine = effectiveIdx + 1 < displayLines.length ? displayLines[effectiveIdx + 1] : null;

  const lineSem = useMemo(
    () => analyzeLineSemantics(activeLine, track, identity),
    [activeLine, track, identity]
  );

  const activeScene: StudioScene = sceneSeq[effectiveIdx] ?? 'figma-box';
  const darkMode = isDarkStudioScene(activeScene, effectiveIdx, identity.surfaceStyle);
  const safePadding = hideHud ? 'pt-8 pb-12' : 'pt-14 pb-34';

  if (!track) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#F4F4F6] px-6 text-center select-none">
        <p className="text-xs font-semibold uppercase tracking-[0.28em] text-neutral-500">
          Play any track to open Studio UI
        </p>
      </div>
    );
  }

  const words = activeLine?.words ?? [track.title];
  const clampedWordIdx = Math.min(words.length - 1, Math.max(0, activeWordIndex));
  const figmaSelectedIdx =
    effectiveProgress < 0.45 ? clampedWordIdx : Math.min(words.length - 1, lineSem.heroWordIndex);
  const figmaHeroWord = words[figmaSelectedIdx] || lineSem.heroWord;

  const prefixWords = words.slice(0, Math.max(1, Math.min(3, words.length - 1))).join(' ');
  const splitMid = Math.max(1, Math.ceil(words.length / 2));
  const handTop = words.slice(0, splitMid).join(' ').toUpperCase();
  const handBottom = words.slice(splitMid).join(' ').toUpperCase();

  const drumPrefix = words.slice(0, Math.max(1, words.length - 2)).join(' ') || track.artist;
  const drumCol1 = words[Math.max(0, words.length - 2)] || words[0] || track.title;
  const drumCol2 = words[words.length - 1] || words[0] || 'now';
  const prevWords = prevLine?.words ?? ['always', 'maybe'];
  const nextWords = nextLine?.words ?? ['forever', 'stay'];
  const [col1Top, col1Bot] = getDrumWheelNeighbors(drumCol1, prevWords, nextWords, identity.seed);
  const [col2Top, col2Bot] = getDrumWheelNeighbors(drumCol2, prevWords, nextWords, identity.seed + 1);

  const typedCount = activeLine
    ? Math.max(1, Math.ceil(activeLine.text.length * Math.min(1, effectiveProgress / 0.8)))
    : 1;
  const typedComposer = activeLine ? activeLine.text.slice(0, typedCount) : track.title;

  const gpsDest = getDestinationPointForTopology(identity.mapTopology);

  return (
    <div
      className={`relative h-full w-full overflow-hidden select-none transition-colors duration-300 ${
        darkMode ? 'bg-[#09090E] text-white' : 'bg-[#F4F4F6] text-[#111116]'
      }`}
    >
      {isLoading && lines.length === 0 && (
        <div className="pointer-events-none absolute top-16 left-1/2 z-30 -translate-x-1/2 rounded-full bg-black/75 px-3 py-1 text-[10px] font-medium uppercase tracking-[0.22em] text-white/75 backdrop-blur-md">
          Syncing {lyrics?.providerName || 'lyrics'}...
        </div>
      )}

      <AnimatePresence mode="wait">
        <motion.div
          key={`studio-${activeScene}-${effectiveIdx}`}
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.975, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 1.02, y: -10 }}
          transition={{ duration: reducedMotion ? 0.16 : 0.28, ease: [0.22, 1, 0.36, 1] }}
          onClick={() => activeLine && seekToLine(activeLine.startMs)}
          className={`relative flex h-full w-full cursor-pointer items-center justify-center px-6 sm:px-10 ${safePadding}`}
        >
          {/* SCENE 1: Figma Text Selection & Vector Layer Preview */}
          {activeScene === 'figma-box' && (
            <div className="flex max-w-4xl flex-col items-center justify-center gap-7 text-center">
              {/* Floating Figma Vector Layer Preview Chip */}
              <div
                className={`inline-flex items-center gap-2.5 rounded-2xl border px-3.5 py-2 shadow-lg ${
                  darkMode
                    ? 'border-white/15 bg-white/[0.06] text-white/85'
                    : 'border-black/10 bg-white text-neutral-800'
                }`}
              >
                <LyricMotifArt
                  subject={lineSem.subject}
                  accentHex={identity.accentHex}
                  secondaryHex={identity.secondaryHex}
                  variant="badge"
                  seed={identity.seed + effectiveIdx}
                  className="h-8 w-8 shrink-0"
                />
                <div className="text-left leading-tight">
                  <div className="font-mono text-[10px] uppercase tracking-wider opacity-60">
                    Vector / {identity.worldLabel}
                  </div>
                  <div className="text-xs font-bold">{lineSem.subjectLabel}</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-x-3.5 gap-y-2 text-4xl sm:text-6xl font-extrabold tracking-tight leading-tight">
                {words.map((word, wi) => {
                  const isSelected = wi === figmaSelectedIdx;
                  return (
                    <span
                      key={`${wi}-${word}`}
                      className={`relative inline-block px-2 py-0.5 transition-all duration-150 ${
                        isSelected
                          ? 'border-2'
                          : darkMode
                            ? 'text-white/90'
                            : 'text-[#111116]'
                      }`}
                      style={
                        isSelected
                          ? {
                              borderColor: identity.accentHex,
                              backgroundColor: `${identity.accentHex}2e`,
                              boxShadow: `0 0 28px ${identity.accentHex}38`,
                            }
                          : undefined
                      }
                    >
                      {isSelected && (
                        <>
                          <span
                            className="absolute -top-1.5 -left-1.5 h-2.5 w-2.5 rounded-full border-2 bg-white"
                            style={{ borderColor: identity.accentHex }}
                          />
                          <span
                            className="absolute -top-1.5 -right-1.5 h-2.5 w-2.5 rounded-full border-2 bg-white"
                            style={{ borderColor: identity.accentHex }}
                          />
                          <span
                            className="absolute -bottom-1.5 -left-1.5 h-2.5 w-2.5 rounded-full border-2 bg-white"
                            style={{ borderColor: identity.accentHex }}
                          />
                          <span
                            className="absolute -bottom-1.5 -right-1.5 h-2.5 w-2.5 rounded-full border-2 bg-white"
                            style={{ borderColor: identity.accentHex }}
                          />
                          <span
                            className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded px-2 py-0.5 font-mono text-[10px] font-semibold text-white shadow"
                            style={{ backgroundColor: identity.accentHex }}
                          >
                            {figmaHeroWord.length * 24} &times; 68 &bull; {lineSem.subjectLabel}
                          </span>
                        </>
                      )}
                      <span className={isSelected ? 'italic font-black' : ''}>{word}</span>
                    </span>
                  );
                })}
                <motion.span
                  initial={reducedMotion ? undefined : { scale: 0.8 }}
                  animate={{ scale: 1 }}
                  className="ml-1 inline-flex h-11 w-11 sm:h-13 sm:w-13 items-center justify-center rounded-full text-white shadow-lg"
                  style={{
                    backgroundColor: identity.accentHex,
                    boxShadow: `0 8px 26px ${identity.accentHex}66`,
                  }}
                >
                  <ArrowRight className="h-6 w-6 stroke-[2.6]" />
                </motion.span>
              </div>
            </div>
          )}

          {/* SCENE 2: Dark-Mode Live GPS Navigation Map with 6-Topology Route */}
          {activeScene === 'gps-nav' && (
            <div className="relative h-full max-h-[470px] w-full max-w-4xl overflow-hidden rounded-[28px] border border-white/12 bg-[#0b0c14] shadow-[0_32px_90px_rgba(0,0,0,0.85)]">
              <MapTopologySvg
                topology={identity.mapTopology}
                bgColor="#0b0c14"
                featureColor="#14192d"
                roadColor="#232842"
                secondaryRoadColor="#191d32"
                routeColor={identity.accentHex}
                routeProgress={effectiveProgress}
                variant="dark-gps"
                reducedMotion={reducedMotion}
                className="h-full w-full"
              />

              <div className="absolute top-4 left-4 rounded-2xl border border-white/12 bg-black/65 px-3.5 py-2 backdrop-blur-xl">
                <div className="text-[9px] font-bold uppercase tracking-[0.22em] text-white/45">
                  FINDING
                </div>
                <div className="text-xs font-semibold text-white">{lineSem.gpsTarget}</div>
              </div>

              <AnimatePresence>
                {effectiveProgress > 0.52 && (
                  <motion.div
                    initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -24, scale: 0.6 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 360, damping: 18 }}
                    style={{ left: `${gpsDest.xPercent}%`, top: `${gpsDest.yPercent}%` }}
                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-full"
                  >
                    <svg viewBox="0 0 36 46" className="h-11 w-9 drop-shadow-[0_8px_18px_rgba(239,68,68,0.65)]" aria-hidden="true">
                      <path
                        d="M18 2 C9.2 2 2 9.2 2 18 C2 30 18 44 18 44 C18 44 34 30 34 18 C34 9.2 26.8 2 18 2 Z"
                        fill="#ef4444"
                      />
                      <circle cx="18" cy="18" r="6" fill="#ffffff" />
                    </svg>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="absolute bottom-4 left-4 right-4 sm:right-auto sm:max-w-md flex items-center gap-3.5 rounded-2xl border border-white/12 bg-[#12131c]/90 p-3.5 backdrop-blur-xl">
                <LyricMotifArt
                  subject={lineSem.subject}
                  accentHex={identity.accentHex}
                  secondaryHex={identity.secondaryHex}
                  variant="badge"
                  seed={identity.seed + effectiveIdx}
                  className="h-12 w-12 shrink-0 ring-1 ring-white/20"
                />
                <div className="min-w-0 flex-1">
                  <div className="mb-0.5 flex items-center gap-2 text-[11px] font-mono text-white/80">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: identity.accentHex }}
                    />
                    <span className="truncate">
                      {effectiveProgress > 0.52
                        ? `0.0 km • arrived in ${identity.mapRegion.city}`
                        : `0.2 km • ${lineSem.subjectLabel}`}
                    </span>
                  </div>
                  <p className="text-lg sm:text-xl font-bold leading-snug tracking-tight text-white">
                    {activeLine?.text}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* SCENE 3: Tiled Typography Wall + iOS Camera Viewfinder */}
          {activeScene === 'camera-wall' && (
            <div className="relative flex h-full w-full items-center justify-center overflow-hidden">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex flex-col justify-center gap-2 overflow-hidden opacity-85"
              >
                {Array.from({ length: 5 }).map((_, rowIdx) => {
                  const rowPhrase = (rowIdx % 2 === 0 ? activeLine?.text : prevLine?.text) || track.title;
                  return (
                    <div
                      key={rowIdx}
                      className="whitespace-nowrap text-4xl sm:text-6xl font-extrabold tracking-tight leading-none"
                      style={{ transform: `translateX(${(rowIdx % 2 === 0 ? -1 : 1) * (rowIdx * 28)}px)` }}
                    >
                      {Array.from({ length: 5 }).map((__, rep) => (
                        <span
                          key={rep}
                          className={rep % 2 === 0 ? 'text-[#111116]' : 'text-neutral-400'}
                        >
                          {rowPhrase}
                          <span style={{ color: identity.accentHex }}>. </span>
                        </span>
                      ))}
                    </div>
                  );
                })}
              </div>

              <div className="relative z-10 flex w-full max-w-[340px] flex-col overflow-hidden rounded-[32px] border border-white/15 bg-[#0c0c10] p-4 text-white shadow-[0_32px_90px_rgba(0,0,0,0.65)]">
                <div className="mb-3 flex items-center justify-between text-xs text-white/80">
                  <X className="h-4 w-4" />
                  <span className="rounded-full bg-white/10 px-3 py-0.5 text-[11px] font-medium truncate max-w-[180px]">
                    {lineSem.subjectLabel}
                  </span>
                  <Camera className="h-4 w-4 text-white/60" />
                </div>

                <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-neutral-900">
                  <LyricMotifArt
                    subject={lineSem.subject}
                    accentHex={identity.accentHex}
                    secondaryHex={identity.secondaryHex}
                    variant="camera"
                    seed={identity.seed + effectiveIdx}
                    className="h-full w-full !rounded-none"
                  />
                  {track.albumArtUrl && (
                    <img
                      src={track.albumArtUrl}
                      alt={track.album}
                      className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20 grayscale contrast-125 mix-blend-screen"
                    />
                  )}

                  <motion.div
                    animate={reducedMotion ? undefined : { scale: [1.06, 1, 1.03] }}
                    transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
                    className="pointer-events-none absolute inset-12 border-2"
                    style={{
                      borderColor: identity.accentHex,
                      boxShadow: `0 0 22px ${identity.accentHex}88`,
                    }}
                  />

                  <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
                    <span
                      style={{ fontFamily: "'Caveat', cursive" }}
                      className="-rotate-3 text-4xl font-bold tracking-wide text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]"
                    >
                      {handTop}
                    </span>
                    {handBottom && (
                      <>
                        <span
                          className="my-0.5 text-xl font-black"
                          style={{ color: identity.secondaryHex }}
                        >
                          +
                        </span>
                        <span
                          style={{ fontFamily: "'Caveat', cursive" }}
                          className="rotate-2 text-3xl font-bold tracking-wide text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]"
                        >
                          {handBottom}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-around">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-amber-300">
                    <Zap className="h-4 w-4" />
                  </span>
                  <span className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-white p-1">
                    <span className="h-full w-full rounded-full bg-white" />
                  </span>
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white/80">
                    <RefreshCw className="h-4 w-4" />
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* SCENE 4: Apple Freeform Dotted Canvas + Song Top-Subject Stickers */}
          {activeScene === 'freeform-canvas' && (
            <div
              className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-3xl"
              style={{
                backgroundColor: getFreeformCanvasBg(identity.surfaceStyle),
                backgroundImage: 'radial-gradient(rgba(17,17,22,0.14) 1.15px, transparent 1.15px)',
                backgroundSize: '20px 20px',
              }}
            >
              <div className="pointer-events-none absolute top-4 left-5 right-5 flex items-center justify-between text-xs font-semibold text-neutral-600">
                <span>
                  {identity.worldLabel} &bull; {track.title}
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="h-6 w-6 rounded-full border border-black/10 bg-white shadow-sm" />
                  <span
                    className="flex h-6 w-6 items-center justify-center rounded-full text-white shadow-sm"
                    style={{ backgroundColor: identity.accentHex }}
                  >
                    <Sparkles className="h-3 w-3" />
                  </span>
                </div>
              </div>

              {/* 3 Floating Song-Unique Freeform Sticker Cards */}
              <div
                style={{ transform: 'rotate(-8deg)' }}
                className="pointer-events-none absolute top-14 left-6 hidden md:flex items-center gap-2 rounded-2xl border border-black/10 bg-white/95 p-2 shadow-lg"
              >
                <LyricMotifArt
                  subject={identity.songTopSubjects[0]}
                  accentHex={identity.accentHex}
                  secondaryHex={identity.secondaryHex}
                  variant="badge"
                  seed={identity.seed}
                  className="h-10 w-10"
                />
              </div>
              <div
                style={{ transform: 'rotate(7deg)' }}
                className="pointer-events-none absolute top-14 right-8 hidden md:flex items-center gap-2 rounded-2xl border border-black/10 bg-white/95 p-2 shadow-lg"
              >
                <LyricMotifArt
                  subject={identity.songTopSubjects[1]}
                  accentHex={identity.accentHex}
                  secondaryHex={identity.secondaryHex}
                  variant="badge"
                  seed={identity.seed + 1}
                  className="h-10 w-10"
                />
              </div>
              <div
                style={{ transform: 'rotate(-5deg)' }}
                className="pointer-events-none absolute bottom-5 right-8 hidden md:flex items-center gap-2 rounded-2xl border border-black/10 bg-white/95 p-2 shadow-lg"
              >
                <LyricMotifArt
                  subject={identity.songTopSubjects[2]}
                  accentHex={identity.accentHex}
                  secondaryHex={identity.secondaryHex}
                  variant="badge"
                  seed={identity.seed + 2}
                  className="h-10 w-10"
                />
              </div>

              <div className="relative z-10 flex w-full max-w-3xl flex-col sm:flex-row items-center justify-center gap-4 px-4">
                <motion.div
                  initial={reducedMotion ? undefined : { rotate: -3, y: 12 }}
                  animate={{ rotate: -2.2, y: 0 }}
                  className="w-full max-w-[340px] overflow-hidden rounded-2xl border border-black/10 bg-white shadow-[0_24px_60px_rgba(0,0,0,0.14)]"
                >
                  <div className="flex items-center gap-1.5 border-b border-black/[0.06] bg-neutral-50 px-3.5 py-2.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
                    <span className="ml-2 truncate text-xs font-semibold text-neutral-800">
                      {lineSem.subjectLabel} &bull; {prefixWords}
                    </span>
                  </div>
                  <div className="p-2.5">
                    <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl">
                      <LyricMotifArt
                        subject={lineSem.subject}
                        accentHex={identity.accentHex}
                        secondaryHex={identity.secondaryHex}
                        albumArtUrl={track.albumArtUrl}
                        variant="hero"
                        seed={identity.seed + effectiveIdx}
                        className="h-full w-full !rounded-none"
                      />
                    </div>
                  </div>
                </motion.div>

                <motion.div
                  initial={reducedMotion ? undefined : { rotate: 2.5, y: 18 }}
                  animate={{ rotate: 1.5, y: 8 }}
                  className="w-full max-w-[300px] overflow-hidden rounded-2xl border border-black/10 bg-white/95 p-5 shadow-[0_28px_70px_rgba(0,0,0,0.18)] backdrop-blur-xl sm:-ml-8"
                >
                  <div className="mb-3 flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
                    <span className="ml-2 truncate font-mono text-[10px] font-medium text-neutral-500">
                      {lineSem.fileName}
                    </span>
                  </div>
                  <p className="text-3xl sm:text-4xl font-black tracking-tight text-[#111116] break-words">
                    {lineSem.heroWord}
                  </p>
                  <div className="mt-3 space-y-1 border-t border-black/[0.08] pt-2.5 text-[10px] text-neutral-500">
                    <div className="flex justify-between gap-2">
                      <span>Profile</span>
                      <span className="truncate font-semibold text-neutral-700">{identity.fileProfile}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>Size</span>
                      <span className="font-mono text-neutral-700">{identity.fileSizeLabel}</span>
                    </div>
                    <div className="truncate text-neutral-400">
                      {track.album || track.title} &bull; {track.artist}
                    </div>
                  </div>
                </motion.div>
              </div>

              <div className="pointer-events-none absolute bottom-4 left-4 hidden sm:flex items-center gap-2.5 rounded-full border border-black/10 bg-white/95 px-4 py-2 shadow-lg">
                <svg viewBox="0 0 92 24" className="h-5 w-20" aria-hidden="true">
                  <rect x="2" y="4" width="8" height="16" rx="2" fill="#111116" />
                  <polygon points="6,0 2,4 10,4" fill="#111116" />
                  <rect x="18" y="4" width="8" height="16" rx="2" fill={identity.accentHex} />
                  <polygon points="22,0 18,4 26,4" fill={identity.accentHex} />
                  <rect x="34" y="4" width="8" height="16" rx="2" fill={identity.secondaryHex} />
                  <polygon points="38,0 34,4 42,4" fill={identity.secondaryHex} />
                  <rect x="50" y="4" width="8" height="16" rx="2" fill="#64748b" />
                  <polygon points="54,0 50,4 58,4" fill="#64748b" />
                </svg>
                <div className="flex items-center gap-1.5 border-l border-black/10 pl-2.5">
                  <span className="h-3.5 w-3.5 rounded-full bg-[#111116]" />
                  <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: identity.accentHex }} />
                  <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: identity.secondaryHex }} />
                  <span className="h-3.5 w-3.5 rounded-full bg-slate-500" />
                </div>
              </div>
            </div>
          )}

          {/* SCENE 5: Semantic iOS Drum Word Wheel Picker with Visual Emblem */}
          {activeScene === 'drum-picker' && (
            <div className="flex w-full max-w-3xl flex-col items-center justify-center gap-6">
              <div className="inline-flex items-center gap-2.5 rounded-full border border-black/10 bg-white px-3.5 py-1.5 shadow-sm">
                <LyricMotifArt
                  subject={lineSem.subject}
                  accentHex={identity.accentHex}
                  secondaryHex={identity.secondaryHex}
                  variant="badge"
                  seed={identity.seed + effectiveIdx}
                  className="h-7 w-7"
                />
                <span className="text-xs font-semibold text-neutral-700">
                  {lineSem.subjectLabel}
                </span>
              </div>

              <div className="flex w-full items-center justify-center gap-4 sm:gap-6">
                <div className="text-right text-2xl sm:text-4xl font-bold tracking-tight text-neutral-800 max-w-[38%] truncate">
                  {drumPrefix}
                </div>

                <div className="relative grid grid-cols-2 gap-3 sm:gap-5 px-4 py-3">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-1/2 h-14 sm:h-16 -translate-y-1/2 rounded-2xl border"
                    style={{
                      backgroundColor: `${identity.accentHex}29`,
                      borderColor: `${identity.accentHex}55`,
                    }}
                  />

                  {[
                    { top: col1Top, center: drumCol1, bottom: col1Bot },
                    { top: col2Top, center: drumCol2, bottom: col2Bot },
                  ].map((col, colIdx) => (
                    <div
                      key={colIdx}
                      className="relative z-10 flex flex-col items-center justify-center gap-2.5 text-center"
                    >
                      <span className="text-lg sm:text-2xl font-semibold text-neutral-400/70">
                        {col.top}
                      </span>
                      <motion.span
                        key={`${effectiveIdx}-${col.center}`}
                        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 18 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                        className="py-1.5 text-2xl sm:text-4xl font-extrabold tracking-tight text-[#111116]"
                      >
                        {col.center}
                      </motion.span>
                      <span className="text-lg sm:text-2xl font-semibold text-neutral-400/70">
                        {col.bottom}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* SCENE 6: Light-Mode iMessage Chat + Visual Sticker Bubble + Live Composer */}
          {activeScene === 'imessage-composer' && (
            <div className="flex w-full max-w-xl flex-col gap-3.5">
              <div className="text-center text-[11px] font-medium text-neutral-400">
                {identity.worldLabel} &bull; {track.artist}
              </div>

              <div className="flex flex-col gap-2.5">
                {prevLine && (
                  <div
                    className="self-end max-w-[78%] rounded-[20px] rounded-br-[6px] px-4 py-2 text-sm sm:text-base font-medium text-white shadow-sm"
                    style={{ backgroundColor: identity.accentHex }}
                  >
                    {prevLine.text}
                  </div>
                )}

                {/* Visual Photo/Sticker Media Bubble */}
                <div className="self-start max-w-[230px] overflow-hidden rounded-2xl border border-black/10 bg-white p-1.5 shadow-md">
                  <LyricMotifArt
                    subject={lineSem.subject}
                    accentHex={identity.accentHex}
                    secondaryHex={identity.secondaryHex}
                    variant="thumb"
                    tileVariant={0}
                    seed={identity.seed + effectiveIdx}
                    className="h-24 w-48 !rounded-xl"
                  />
                  <div className="flex items-center justify-between px-1.5 pt-1 text-[10px] font-semibold text-neutral-600">
                    <span>{lineSem.subjectLabel}</span>
                    {nextLine && <span className="truncate max-w-[95px] text-neutral-400">{nextLine.text}</span>}
                  </div>
                </div>
              </div>

              <div className="mt-1 flex items-center justify-between gap-3 rounded-full border border-black/10 bg-white px-5 py-3 shadow-[0_14px_40px_rgba(0,0,0,0.08)]">
                <p className="min-w-0 flex-1 text-xl sm:text-2xl font-semibold tracking-tight text-[#111116]">
                  <span>{typedComposer}</span>
                  <motion.span
                    aria-hidden="true"
                    animate={{ opacity: [1, 0, 1] }}
                    transition={{ duration: 0.85, repeat: Infinity, ease: 'linear' }}
                    className="ml-0.5 inline-block h-[0.95em] w-[2px] align-middle"
                    style={{ backgroundColor: identity.accentHex }}
                  />
                </p>
                <motion.span
                  animate={reducedMotion ? undefined : { scale: [1, 1.08, 1] }}
                  transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white shadow-md"
                  style={{
                    backgroundColor: identity.accentHex,
                    boxShadow: `0 4px 14px ${identity.accentHex}66`,
                  }}
                >
                  <ArrowUp className="h-5 w-5 stroke-[2.6]" />
                </motion.span>
              </div>
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      {activeLine && (
        <div
          className={`pointer-events-none absolute left-1/2 z-30 -translate-x-1/2 max-w-lg px-4 text-center transition-[bottom] duration-300 ${
            hideHud ? 'bottom-4' : 'bottom-28'
          }`}
        >
          <span
            className={`inline-block rounded-full px-3 py-0.5 text-[11px] font-medium tracking-wide backdrop-blur-md ${
              darkMode
                ? 'bg-white/10 text-white/75'
                : 'bg-black/[0.06] text-neutral-700'
            }`}
          >
            {activeLine.text}
          </span>
        </div>
      )}
    </div>
  );
});
