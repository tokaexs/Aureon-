import { memo, useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Calendar, Check, Globe, MapPin, Mic, Play, Search } from 'lucide-react';
import { LyricMotifArt } from '@/features/lyrics/LyricMotifArt';
import { getRoutePointForTopology, MapTopologySvg } from '@/features/lyrics/MapTopologySvg';
import { selectShouldHideFullscreenHud, useCleflyricStore } from '@/store/useCleflyricStore';
import { formatDuration } from '@/utils/format';
import {
  analyzeLineSemantics,
  analyzeSongLyricIdentity,
  buildEditorialSceneSequence,
  type EditorialScene,
  type MapPaletteTheme,
} from '@/utils/lyricDirector';
import { TimedLine, useSyncedLyricProgress } from '@/utils/lyricTimeline';

const CAMERA_MOTIONS = [
  { inX: 90, inY: 0, inScale: 0.94, inRotY: 8, inRotX: 0, outX: -90, outY: 0, outRotY: -8, outRotX: 0 },
  { inX: 0, inY: 50, inScale: 1.07, inRotY: -5, inRotX: 4, outX: 0, outY: -50, outRotY: 5, outRotX: -4 },
  { inX: -90, inY: 16, inScale: 0.95, inRotY: -7, inRotX: 0, outX: 90, outY: -16, outRotY: 7, outRotX: 0 },
  { inX: 30, inY: 40, inScale: 0.9, inRotY: 4, inRotX: -6, outX: -30, outY: -40, outRotY: -4, outRotX: 6 },
] as const;

interface MapColors {
  bg: string;
  park: string;
  road: string;
  secondaryRoad: string;
  route: string;
  shieldBg: string;
  shieldText: string;
  labelText: string;
  pinText: string;
  bannerBg: string;
  bannerText: string;
}

const MAP_PALETTES: Record<MapPaletteTheme, MapColors> = {
  'daylight-mint': {
    bg: '#ebe9e2',
    park: '#c9ecd5',
    road: '#ffffff',
    secondaryRoad: '#f7f6f2',
    route: '#3b82f6',
    shieldBg: '#facc15',
    shieldText: '#111111',
    labelText: '#334155',
    pinText: '#db2777',
    bannerBg: '#facc15',
    bannerText: '#111111',
  },
  'midnight-navy': {
    bg: '#0c1222',
    park: '#132238',
    road: '#233148',
    secondaryRoad: '#182438',
    route: '#38bdf8',
    shieldBg: '#38bdf8',
    shieldText: '#08101c',
    labelText: '#cbd5e1',
    pinText: '#f472b6',
    bannerBg: '#0f172a',
    bannerText: '#f8fafc',
  },
  'desert-amber': {
    bg: '#f2e8d5',
    park: '#e2cea9',
    road: '#fffaf0',
    secondaryRoad: '#f7eedc',
    route: '#ea580c',
    shieldBg: '#f59e0b',
    shieldText: '#1a1206',
    labelText: '#443322',
    pinText: '#dc2626',
    bannerBg: '#ea580c',
    bannerText: '#ffffff',
  },
  'cyber-slate': {
    bg: '#13161f',
    park: '#1b2232',
    road: '#2a3347',
    secondaryRoad: '#1f2636',
    route: '#a855f7',
    shieldBg: '#a855f7',
    shieldText: '#ffffff',
    labelText: '#94a3b8',
    pinText: '#22d3ee',
    bannerBg: '#1e1b2e',
    bannerText: '#f8fafc',
  },
  'rose-dusk': {
    bg: '#24141d',
    park: '#361c2a',
    road: '#4a283b',
    secondaryRoad: '#381e2d',
    route: '#fb7185',
    shieldBg: '#fb7185',
    shieldText: '#1f0b13',
    labelText: '#f5d0de',
    pinText: '#fde047',
    bannerBg: '#be185d',
    bannerText: '#ffffff',
  },
};

function BlinkingCursor({ className = 'bg-current' }: { className?: string }) {
  return (
    <motion.span
      aria-hidden="true"
      animate={{ opacity: [1, 0, 1] }}
      transition={{ duration: 0.85, repeat: Infinity, ease: 'linear' }}
      className={`ml-0.5 inline-block h-[0.95em] w-[2px] align-middle ${className}`}
    />
  );
}

function getTypedSlice(text: string, progress: number, startOffset = 0.08, endOffset = 0.82): string {
  if (!text) return '';
  const span = Math.max(0.15, endOffset - startOffset);
  const norm = Math.min(1, Math.max(0, (progress - startOffset) / span));
  const count = Math.max(1, Math.ceil(text.length * norm));
  return text.slice(0, count);
}

function HighlightedHeadline({
  typed,
  heroWord,
  accentHex,
}: {
  typed: string;
  heroWord: string;
  accentHex: string;
}) {
  const tokens = typed.split(/(\s+)/);
  const targetClean = heroWord.toLowerCase().replace(/[^a-z0-9]/g, '');
  return (
    <>
      {tokens.map((part, idx) => {
        const clean = part.toLowerCase().replace(/[^a-z0-9]/g, '');
        const isHero = Boolean(targetClean) && clean === targetClean;
        return isHero ? (
          <span
            key={`${idx}-${part}`}
            style={{
              textDecoration: 'underline',
              textDecorationColor: accentHex,
              textDecorationThickness: '4px',
              textUnderlineOffset: '4px',
            }}
          >
            {part}
          </span>
        ) : (
          <span key={`${idx}-${part}`}>{part}</span>
        );
      })}
    </>
  );
}

const THUMB_LABELS = ['Wide', 'Close-up', 'Study'] as const;

export const EditorialOSStage = memo(function EditorialOSStage() {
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
  } = useSyncedLyricProgress({ progressSteps: 25 });

  const palette = useCleflyricStore((s) => s.palette);
  const vibe = useCleflyricStore((s) => s.vibe);
  const reducedMotion = useCleflyricStore((s) => s.settings.reducedMotion);
  const performanceMode = useCleflyricStore((s) => s.settings.performanceMode);
  const animationIntensity = useCleflyricStore((s) => s.settings.animationIntensity);
  const metadataReactivity = useCleflyricStore((s) => s.settings.metadataReactivity);
  const hideHud = useCleflyricStore(selectShouldHideFullscreenHud);
  const effectiveIntensity = reducedMotion ? 0 : animationIntensity * (metadataReactivity === 'calm' ? 0.6 : 1);

  const displayLines = useMemo<TimedLine[]>(() => {
    if (lines.length > 0) return lines;
    if (!track) return [];
    const fallbackTexts = [
      `${track.title} — ${track.artist}`,
      `Now Streaming From ${track.album || 'Studio Session'}`,
      `${track.artist.toUpperCase()} LIVE DROP`,
      `On Rotation • ${track.title}`,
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
    () => buildEditorialSceneSequence(displayLines, track, identity),
    [displayLines, track, identity]
  );

  const effectiveIdx =
    lines.length > 0 ? activeLineIndex : Math.floor(liveMs / 4000) % Math.max(1, displayLines.length);
  const effectiveProgress = lines.length > 0 ? lineProgress : (liveMs % 4000) / 4000;
  const activeLine = displayLines[effectiveIdx] ?? null;

  const lineSem = useMemo(
    () => analyzeLineSemantics(activeLine, track, identity),
    [activeLine, track, identity]
  );

  const activeScene: EditorialScene = sceneSeq[effectiveIdx] ?? 'desktop-browser';
  const cam = CAMERA_MOTIONS[(effectiveIdx + identity.seed) % CAMERA_MOTIONS.length];

  const safePadding = hideHud ? 'pt-8 pb-8' : 'pt-14 pb-32';

  const surroundingLines = useMemo(() => {
    if (displayLines.length === 0) return [];
    const start = Math.max(0, effectiveIdx - 2);
    const end = Math.min(displayLines.length, start + 5);
    return displayLines.slice(start, end);
  }, [displayLines, effectiveIdx]);

  if (!track) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#0d0e13] px-6 text-center select-none">
        <p className="text-xs font-medium uppercase tracking-[0.28em] text-white/45">
          Play any track to launch Editorial OS
        </p>
      </div>
    );
  }

  const typedText = activeLine ? getTypedSlice(activeLine.text, effectiveProgress, 0.04, 0.78) : track.title;
  const mapColors = MAP_PALETTES[identity.mapPalette];
  const mapPos = getRoutePointForTopology(identity.mapTopology, effectiveProgress);

  return (
    <div
      style={{ perspective: '1200px' }}
      className="relative h-full w-full overflow-hidden bg-[#0b0c11] select-none"
    >
      {isLoading && lines.length === 0 && (
        <div className="pointer-events-none absolute top-16 left-1/2 z-30 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1 text-[10px] font-medium uppercase tracking-[0.22em] text-white/60 backdrop-blur-md">
          Syncing {lyrics?.providerName || 'lyrics'}...
        </div>
      )}

      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={`editorial-${activeScene}-${effectiveIdx}`}
          initial={
            reducedMotion || performanceMode === 'low'
              ? { opacity: 0 }
              : {
                  opacity: 0,
                  x: cam.inX * Math.max(0.25, effectiveIntensity),
                  y: cam.inY * Math.max(0.25, effectiveIntensity),
                  scale: 1 + (cam.inScale - 1) * Math.max(0.25, effectiveIntensity),
                  rotateY: cam.inRotY * Math.max(0.25, effectiveIntensity),
                  rotateX: cam.inRotX * Math.max(0.25, effectiveIntensity),
                }
          }
          animate={{ opacity: 1, x: 0, y: 0, scale: 1, rotateY: 0, rotateX: 0 }}
          exit={
            reducedMotion
              ? { opacity: 0 }
              : {
                  opacity: 0,
                  x: cam.outX,
                  y: cam.outY,
                  scale: 0.96,
                  rotateY: cam.outRotY,
                  rotateX: cam.outRotX,
                }
          }
          transition={{ duration: reducedMotion ? 0.2 : 0.38, ease: [0.22, 1, 0.36, 1] }}
          onClick={() => activeLine && seekToLine(activeLine.startMs)}
          className="relative h-full w-full cursor-pointer"
        >
          {/* SCENE 1: Calendar Task Event Popup with Illustrated Subject Banner */}
          {activeScene === 'calendar-popup' && (
            <div className={`relative flex h-full w-full items-center justify-center bg-[#121318] px-6 ${safePadding}`}>
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-30">
                <div className="grid h-full grid-cols-5 border-t border-white/10">
                  {['THU 1', 'FRI 2', 'SAT 3', 'SUN 4', 'MON 5'].map((day, i) => (
                    <div key={day} className="border-r border-white/10 p-3">
                      <span
                        className="inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-semibold"
                        style={
                          i === 2
                            ? { backgroundColor: identity.accentHex, color: '#ffffff' }
                            : { color: 'rgba(255,255,255,0.4)' }
                        }
                      >
                        {day}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="absolute inset-0 grid grid-rows-6">
                  {Array.from({ length: 6 }).map((_, r) => (
                    <div key={r} className="border-b border-white/[0.06]" />
                  ))}
                </div>
                <div className="absolute top-[42%] left-0 right-0 flex items-center">
                  <span
                    className="h-2.5 w-2.5 -translate-x-1 rounded-full"
                    style={{ backgroundColor: identity.accentHex }}
                  />
                  <div
                    className="h-[1.5px] flex-1 opacity-80"
                    style={{ backgroundColor: identity.accentHex }}
                  />
                </div>
              </div>

              <div className="relative z-10 w-full max-w-[490px] overflow-hidden rounded-3xl border border-white/12 bg-[#1f2128]/95 shadow-[0_32px_90px_rgba(0,0,0,0.85)] backdrop-blur-xl">
                {/* Illustrated Visual Banner */}
                <div className="relative h-24 w-full overflow-hidden border-b border-white/10">
                  <LyricMotifArt
                    subject={lineSem.subject}
                    accentHex={identity.accentHex}
                    secondaryHex={identity.secondaryHex}
                    variant="thumb"
                    tileVariant={0}
                    seed={identity.seed + effectiveIdx}
                    className="h-full w-full !rounded-none"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#1f2128] via-transparent to-black/30" />
                  <div className="absolute bottom-2 left-5 right-5 flex items-center justify-between text-xs text-white/85">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <Calendar className="h-3.5 w-3.5" style={{ color: identity.accentHex }} />
                      <span>{identity.calendarTag}</span>
                    </span>
                    <span className="rounded-full bg-black/55 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider backdrop-blur-sm">
                      {lineSem.subjectLabel}
                    </span>
                  </div>
                </div>

                <div className="p-6 pt-4">
                  <div
                    className="mb-5 flex items-start gap-3.5 rounded-2xl px-5 py-4 text-white shadow-lg"
                    style={{
                      background: `linear-gradient(135deg, ${identity.accentHex}, ${identity.secondaryHex})`,
                    }}
                  >
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-white/80 bg-black/15">
                      {effectiveProgress > 0.72 && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-sans text-xl sm:text-2xl font-bold leading-snug tracking-tight text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.35)]">
                        {typedText}
                        <BlinkingCursor className="bg-white" />
                      </p>
                      <p className="mt-1 font-mono text-xs font-semibold text-white/85">
                        {identity.calendarSlot}
                      </p>
                    </div>
                  </div>

                  <div className="mb-5 space-y-2 text-xs text-white/70">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: identity.accentHex }}
                      />
                      <span>{identity.worldLabel}</span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: identity.secondaryHex }}
                      />
                      <span className="truncate">
                        {track.artist} &bull; {track.album || track.title}
                      </span>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <span
                      className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-white shadow-md"
                      style={{ backgroundColor: identity.accentHex }}
                    >
                      <Check className="h-3.5 w-3.5" />
                      Mark completed
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SCENE 2: Desktop Browser & Highlighted Lyrics Window */}
          {activeScene === 'desktop-browser' && (
            <div className={`relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-[#0e1017] px-6 ${safePadding}`}>
              {track.albumArtUrl && (
                <img
                  src={track.albumArtUrl}
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-35 blur-2xl"
                />
              )}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-black/30 to-black/75" />

              <div className="relative z-10 grid w-full max-w-4xl grid-cols-1 md:grid-cols-12 gap-5 items-center">
                <div
                  style={{ transform: reducedMotion ? undefined : 'rotateY(5deg)' }}
                  className="md:col-span-5 overflow-hidden rounded-2xl border border-white/15 bg-[#161822]/90 shadow-[0_24px_70px_rgba(0,0,0,0.8)] backdrop-blur-xl"
                >
                  <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.04] px-3.5 py-2">
                    <div className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
                      <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
                      <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
                    </div>
                    <span className="truncate text-[10px] font-medium text-white/55">
                      {lineSem.subjectLabel} &mdash; {track.artist}
                    </span>
                    <Globe className="h-3 w-3 text-white/45" />
                  </div>

                  <div className="relative flex flex-col items-center justify-center p-6">
                    <div className="relative flex h-44 w-44 items-center justify-center">
                      <motion.svg
                        viewBox="0 0 180 180"
                        className="absolute inset-0 h-full w-full"
                        animate={reducedMotion ? undefined : { rotate: 360 }}
                        transition={{ duration: 18, repeat: Infinity, ease: 'linear' }}
                        aria-hidden="true"
                      >
                        <defs>
                          <path
                            id="orbitalSubjectPath"
                            d="M 90, 90 m -72, 0 a 72,72 0 1,1 144,0 a 72,72 0 1,1 -144,0"
                          />
                        </defs>
                        <text fill="rgba(255,255,255,0.82)" fontSize="9.2" fontWeight="700" letterSpacing="3">
                          <textPath href="#orbitalSubjectPath">
                            {`${lineSem.subjectLabel.toUpperCase()} • ${lineSem.heroWord.toUpperCase()} • ${track.title.toUpperCase()} • `}
                          </textPath>
                        </text>
                      </motion.svg>

                      <LyricMotifArt
                        subject={lineSem.subject}
                        accentHex={identity.accentHex}
                        secondaryHex={identity.secondaryHex}
                        albumArtUrl={track.albumArtUrl}
                        variant="globe"
                        seed={identity.seed + effectiveIdx}
                        className="h-28 w-28 ring-2 ring-white/25 shadow-2xl"
                      />
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    transform: reducedMotion ? undefined : 'rotateY(-4deg)',
                    background: `linear-gradient(135deg, ${identity.accentHex}38 0%, #101628ee 55%, ${identity.secondaryHex}28 100%)`,
                  }}
                  className="md:col-span-7 overflow-hidden rounded-2xl border border-white/18 shadow-[0_28px_80px_rgba(0,0,0,0.85)] backdrop-blur-2xl"
                >
                  <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.04] px-4 py-2.5">
                    <span className="text-[11px] font-semibold tracking-wide text-white/85">
                      {lineSem.actionBadge} &bull; {lineSem.subjectLabel}
                    </span>
                    <span className="font-mono text-[10px] text-white/45">
                      {formatDuration(liveMs)}
                    </span>
                  </div>
                  <div className="space-y-3 p-6">
                    {surroundingLines.map((ln) => {
                      const isCurrent = ln.lineIndex === effectiveIdx;
                      return (
                        <p
                          key={ln.lineIndex}
                          className={`font-sans transition-[transform,opacity,color,background-color,border-color] duration-200 ${
                            isCurrent
                              ? 'text-xl sm:text-2xl font-bold text-white drop-shadow-[0_2px_18px_rgba(255,255,255,0.28)]'
                              : 'text-sm sm:text-base font-medium text-white/40'
                          }`}
                        >
                          {isCurrent
                            ? ln.words.map((w, wi) => (
                                <span
                                  key={`${wi}-${w}`}
                                  className={wi <= activeWordIndex ? 'text-white' : 'text-white/55'}
                                >
                                  {w}
                                  {wi < ln.words.length - 1 ? ' ' : ''}
                                </span>
                              ))
                            : ln.text}
                        </p>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="pointer-events-none mt-6 flex items-center gap-2.5 rounded-2xl border border-white/15 bg-black/50 px-3.5 py-2 backdrop-blur-xl">
                {[identity.accentHex, identity.secondaryHex, '#22C55E', '#F59E0B', '#EC4899'].map(
                  (dot, idx) => (
                    <span
                      key={`${idx}-${dot}`}
                      className={`h-7 w-7 rounded-xl border border-white/20 ${
                        idx === 0 ? 'scale-110 ring-2 ring-white/50' : 'opacity-80'
                      }`}
                      style={{ backgroundColor: dot }}
                    />
                  )
                )}
              </div>
            </div>
          )}

          {/* SCENE 3: Instagram Notes Avatar Row with Per-Note Subject Artwork */}
          {activeScene === 'notes-row' && (
            <div className={`relative flex h-full w-full flex-col items-center justify-center bg-[#0c0d11] px-6 ${safePadding}`}>
              <div className="w-full max-w-4xl">
                <div className="mb-8 flex items-center justify-between px-2">
                  <span className="text-xs font-semibold uppercase tracking-[0.22em] text-white/45">
                    Notes &bull; {track.artist}
                  </span>
                  <span
                    className="rounded-full border border-white/12 px-3 py-1 text-[11px] font-medium text-white/85"
                    style={{ backgroundColor: `${identity.accentHex}26` }}
                  >
                    {lineSem.subjectLabel}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-5 items-end">
                  {[-1, 0, 1, 2].map((offset, slotIdx) => {
                    const targetIdx =
                      (effectiveIdx + offset + displayLines.length) % Math.max(1, displayLines.length);
                    const noteLine = displayLines[targetIdx] ?? null;
                    const slotSem = analyzeLineSemantics(noteLine, track, identity);
                    const isCenter = offset === 0;
                    const handleText = isCenter
                      ? track.artist.toLowerCase().replace(/\s+/g, '')
                      : slotSem.subjectLabel.toLowerCase().replace(/\s+/g, '.');
                    return (
                      <motion.div
                        key={`note-${slotIdx}-${targetIdx}`}
                        animate={{
                          scale: isCenter ? 1.06 : 0.9,
                          opacity: isCenter ? 1 : 0.55,
                        }}
                        transition={{ type: 'spring', stiffness: 280, damping: 24 }}
                        className="flex flex-col items-center text-center"
                      >
                        <div
                          className={`relative mb-3 w-full rounded-2xl border px-3.5 py-2.5 text-center shadow-xl ${
                            isCenter
                              ? 'border-white/25 bg-[#232530] text-white'
                              : 'border-white/10 bg-[#17181f] text-white/70'
                          }`}
                          style={
                            isCenter
                              ? { boxShadow: `0 14px 38px ${identity.accentHex}44` }
                              : undefined
                          }
                        >
                          <p
                            className={`${
                              isCenter ? 'text-sm sm:text-base font-bold' : 'text-xs font-medium'
                            } line-clamp-3 leading-snug`}
                          >
                            {noteLine?.text || track.title}
                          </p>
                          <span
                            aria-hidden="true"
                            className={`absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-r border-b ${
                              isCenter
                                ? 'border-white/25 bg-[#232530]'
                                : 'border-white/10 bg-[#17181f]'
                            }`}
                          />
                        </div>

                        {isCenter && track.albumArtUrl ? (
                          <div className="relative">
                            <img
                              src={track.albumArtUrl}
                              alt={track.album}
                              className="h-20 w-20 rounded-full object-cover ring-2"
                              style={{
                                borderColor: identity.accentHex,
                                boxShadow: `0 0 32px ${identity.accentHex}77`,
                              }}
                            />
                            <div className="absolute -bottom-1 -right-1 h-8 w-8 rounded-full ring-2 ring-[#0c0d11] shadow-lg">
                              <LyricMotifArt
                                subject={slotSem.subject}
                                accentHex={identity.accentHex}
                                secondaryHex={identity.secondaryHex}
                                variant="badge"
                                seed={identity.seed + targetIdx}
                                className="h-full w-full"
                              />
                            </div>
                          </div>
                        ) : (
                          <LyricMotifArt
                            subject={slotSem.subject}
                            accentHex={identity.accentHex}
                            secondaryHex={identity.secondaryHex}
                            variant="badge"
                            seed={identity.seed + targetIdx}
                            className="h-16 w-16 ring-1 ring-white/20"
                          />
                        )}
                        <span className="mt-2 max-w-full truncate text-[11px] font-medium text-white/55">
                          @{handleText}
                        </span>
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* SCENE 4: Broadsheet Newspaper Spread with Bespoke Lyric Feature Illustration */}
          {activeScene === 'daily-drop' && (
            <div
              className={`relative flex h-full w-full items-center justify-center px-5 sm:px-10 ${safePadding}`}
              style={{ background: identity.newspaperDeskBg }}
            >
              <div
                style={{
                  transform: reducedMotion ? undefined : 'rotate(-1.2deg)',
                  backgroundColor: identity.newspaperPaperBg,
                  color: identity.newspaperInk,
                }}
                className="relative w-full max-w-4xl overflow-hidden rounded-lg border border-black/15 p-6 sm:p-8 shadow-[0_32px_90px_rgba(0,0,0,0.75)]"
              >
                <div className="border-b-2 border-current pb-2.5">
                  <div className="mb-1 flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.22em] opacity-70">
                    <span>
                      {identity.worldLabel} &bull; {track.artist}
                    </span>
                    <span>{formatDuration(liveMs)}</span>
                  </div>
                  <h2
                    style={{ fontFamily: "'Playfair Display', Georgia, serif" }}
                    className="text-center text-3xl sm:text-5xl font-bold tracking-tight"
                  >
                    {identity.newspaperMasthead}
                  </h2>
                </div>

                <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
                  <div className="md:col-span-7 space-y-3">
                    <span
                      className="inline-block px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-white"
                      style={{ backgroundColor: identity.accentHex }}
                    >
                      {lineSem.actionBadge}
                    </span>

                    <h3
                      style={{ fontFamily: identity.displayFont }}
                      className="text-3xl sm:text-4xl font-bold uppercase leading-[1.08] tracking-tight"
                    >
                      <HighlightedHeadline
                        typed={typedText}
                        heroWord={lineSem.heroWord}
                        accentHex={identity.accentHex}
                      />
                      <BlinkingCursor className="bg-current" />
                    </h3>

                    <div className="grid grid-cols-2 gap-3 pt-1 text-[11px] leading-relaxed opacity-85">
                      <p>
                        {displayLines[effectiveIdx + 1]?.text ||
                          `Listeners tuned into ${track.title} across ${identity.mapRegion.city}.`}
                      </p>
                      <p
                        className="border-l-2 pl-3 italic font-semibold"
                        style={{ borderColor: identity.accentHex, color: identity.accentHex }}
                      >
                        &ldquo;{activeLine?.text || track.title}&rdquo;
                      </p>
                    </div>
                  </div>

                  <div className="md:col-span-5 space-y-2">
                    <div className="relative overflow-hidden border border-black/25 bg-black/10 p-1.5">
                      <LyricMotifArt
                        subject={lineSem.subject}
                        accentHex={identity.accentHex}
                        secondaryHex={identity.secondaryHex}
                        variant="editorial"
                        seed={identity.seed + effectiveIdx}
                        className="aspect-[4/3] w-full !rounded-none"
                      />
                      {track.albumArtUrl && (
                        <img
                          src={track.albumArtUrl}
                          alt={track.album}
                          className="absolute bottom-3 right-3 h-12 w-12 rounded-md border-2 border-white/80 object-cover shadow-lg"
                        />
                      )}
                    </div>
                    <p className="font-mono text-[10px] uppercase tracking-wider opacity-75">
                      FIG 1. {lineSem.subjectLabel.toUpperCase()} &mdash; {identity.mapRegion.city}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SCENE 5: Dark Search Bar + 3-Tile Distinct Subject Image Grid */}
          {activeScene === 'dark-search' && (
            <div className={`relative flex h-full w-full items-center justify-center bg-[#17181b] px-6 ${safePadding}`}>
              <div className="w-full max-w-2xl space-y-4">
                <div className="flex items-center gap-3 rounded-full border border-white/15 bg-[#26282e] px-5 py-3 shadow-[0_18px_50px_rgba(0,0,0,0.55)]">
                  <Search className="h-5 w-5 text-white/55 shrink-0" />
                  <p className="flex-1 truncate font-sans text-lg sm:text-xl font-medium text-white">
                    {typedText}
                    <BlinkingCursor className="bg-white" />
                  </p>
                  <Mic className="h-4 w-4 shrink-0" style={{ color: identity.accentHex }} />
                </div>

                <div className="flex items-center gap-4 border-b border-white/10 px-2 pb-1.5 text-xs font-medium">
                  <span
                    className="border-b-2 pb-1"
                    style={{ borderColor: identity.accentHex, color: identity.accentHex }}
                  >
                    Images &amp; Lyrics
                  </span>
                  <span className="pb-1 text-white/50">All</span>
                  <span className="pb-1 text-white/50">Videos</span>
                  <span className="pb-1 text-white/50">{lineSem.subjectLabel}</span>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  {([0, 1, 2] as const).map((tileIdx) => (
                    <div
                      key={tileIdx}
                      className="group relative overflow-hidden rounded-xl border border-white/12 bg-[#202228]"
                    >
                      <LyricMotifArt
                        subject={lineSem.subject}
                        accentHex={identity.accentHex}
                        secondaryHex={identity.secondaryHex}
                        variant="thumb"
                        tileVariant={tileIdx}
                        seed={identity.seed + effectiveIdx + tileIdx}
                        className="h-24 w-full !rounded-none"
                      />
                      <span className="absolute bottom-1.5 left-1.5 rounded bg-black/65 px-1.5 py-0.5 text-[9px] font-medium text-white/85 backdrop-blur-sm">
                        {lineSem.subjectLabel} &bull; {THUMB_LABELS[tileIdx]}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row gap-4 rounded-2xl border border-white/10 bg-[#202228] p-4 shadow-2xl">
                  {track.albumArtUrl && (
                    <img
                      src={track.albumArtUrl}
                      alt={track.album}
                      className="h-20 w-20 shrink-0 rounded-xl object-cover ring-1 ring-white/15"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="text-[11px] text-white/50 truncate">
                      {track.artist} &rsaquo; {identity.worldLabel}
                    </div>
                    <h3
                      className="text-sm font-semibold truncate"
                      style={{ color: identity.accentHex }}
                    >
                      {track.title} &mdash; {lineSem.subjectLabel}
                    </h3>
                    <p className="text-sm leading-relaxed text-white/85">
                      <span
                        className="rounded px-1.5 py-0.5 font-semibold text-white"
                        style={{ backgroundColor: `${identity.accentHex}44` }}
                      >
                        {activeLine?.text}
                      </span>{' '}
                      {displayLines[effectiveIdx + 1]?.text || `by ${track.artist}.`}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SCENE 6: 6-Topology Song-Matched Street Map & Moving Avatar Route */}
          {activeScene === 'vector-map' && (
            <div
              className={`relative flex h-full w-full items-center justify-center overflow-hidden ${safePadding}`}
              style={{ backgroundColor: mapColors.bg }}
            >
              <MapTopologySvg
                topology={identity.mapTopology}
                bgColor={mapColors.bg}
                featureColor={mapColors.park}
                roadColor={mapColors.road}
                secondaryRoadColor={mapColors.secondaryRoad}
                routeColor={mapColors.route}
                variant="daylight"
                reducedMotion={reducedMotion}
                className="pointer-events-none absolute inset-0 h-full w-full"
              />

              <div className="pointer-events-none absolute top-16 left-10 flex items-center gap-2">
                <span
                  className="rounded px-2 py-0.5 font-mono text-xs font-bold shadow"
                  style={{ backgroundColor: mapColors.shieldBg, color: mapColors.shieldText }}
                >
                  {identity.mapRegion.routeCodeA}
                </span>
                <span className="text-xs font-semibold" style={{ color: mapColors.labelText }}>
                  {identity.mapRegion.streetA}
                </span>
              </div>
              <div className="pointer-events-none absolute bottom-32 right-12 flex items-center gap-2">
                <span
                  className="rounded px-2 py-0.5 font-mono text-xs font-bold shadow"
                  style={{ backgroundColor: mapColors.shieldBg, color: mapColors.shieldText }}
                >
                  {identity.mapRegion.routeCodeB}
                </span>
                <span
                  className="inline-flex items-center gap-1 text-xs font-semibold"
                  style={{ color: mapColors.pinText }}
                >
                  <MapPin className="h-3.5 w-3.5" />
                  {identity.mapRegion.landmark}
                </span>
              </div>

              <div className="relative z-10 h-full w-full">
                <motion.div
                  animate={{
                    left: `${Math.min(76, Math.max(12, mapPos.xPercent))}%`,
                    top: `${Math.min(72, Math.max(20, mapPos.yPercent))}%`,
                  }}
                  transition={{ type: 'spring', stiffness: 120, damping: 20 }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-3"
                >
                  <div className="relative shrink-0">
                    {track.albumArtUrl ? (
                      <img
                        src={track.albumArtUrl}
                        alt={track.album}
                        className="h-14 w-14 rounded-full border-4 object-cover shadow-xl"
                        style={{ borderColor: mapColors.route }}
                      />
                    ) : (
                      <LyricMotifArt
                        subject={lineSem.subject}
                        accentHex={identity.accentHex}
                        secondaryHex={identity.secondaryHex}
                        variant="badge"
                        seed={identity.seed + effectiveIdx}
                        className="h-14 w-14 border-4 shadow-xl"
                      />
                    )}
                    <div className="absolute -top-2 -left-2 h-7 w-7 rounded-full ring-2 ring-white shadow-md">
                      <LyricMotifArt
                        subject={lineSem.subject}
                        accentHex={identity.accentHex}
                        secondaryHex={identity.secondaryHex}
                        variant="badge"
                        seed={identity.seed + effectiveIdx}
                        className="h-full w-full"
                      />
                    </div>
                    <span
                      className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full text-white shadow"
                      style={{ backgroundColor: mapColors.route }}
                    >
                      <Play className="h-2.5 w-2.5 fill-current" />
                    </span>
                  </div>

                  <div
                    className="max-w-[300px] sm:max-w-[380px] rounded-2xl border border-black/15 px-4 py-2.5 shadow-[0_14px_34px_rgba(0,0,0,0.28)]"
                    style={{ backgroundColor: mapColors.bannerBg, color: mapColors.bannerText }}
                  >
                    <p className="font-sans text-base sm:text-lg font-extrabold leading-snug tracking-tight">
                      {activeLine?.text}
                    </p>
                  </div>
                </motion.div>
              </div>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
});
