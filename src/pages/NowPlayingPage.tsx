import { setGlyphViewport } from '@/features/lyrics/glyphViewport';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Copy,
  Disc3,
  ExternalLink,
  Eye,
  EyeOff,
  Headphones,
  Heart,
  Info,
  ListMusic,
  Maximize2,
  MicVocal,
  Minimize2,
  MoreHorizontal,
  Pause,
  Play,
  Quote,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { PlaybackAction } from '@/App';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import {
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
} from '@/components/liquid-glass/glass-button-group';
import { GlassCard } from '@/components/liquid-glass/glass-card';
import { GlassTabs } from '@/components/liquid-glass/glass-tabs';
import { toast } from '@/components/liquid-glass/glass-toast';
import { SmoothProgressBar } from '@/components/playback/SmoothProgressBar';
import { HogwartsLyricsOverlay } from '@/features/lyrics/HogwartsLyricsOverlay';
import { LyricsStage } from '@/features/lyrics/LyricsStage';
import { PartyLyricsStage } from '@/features/lyrics/PartyLyricsStage';
import { StarLyricsStage } from '@/features/lyrics/StarLyricsStage';
import { toggleAppFullscreen } from '@/hooks/useKeyboardShortcuts';
import { getElectronAPI } from '@/services/electronBridge';
import { selectShouldHideFullscreenHud, useCleflyricStore } from '@/store/useCleflyricStore';
import { formatDuration } from '@/utils/format';
import { resolveHogwartsHouse } from '@/utils/hogwartsHouses';

interface NowPlayingPageProps {
  onControl: (action: PlaybackAction, value?: number) => void;
}

const PANEL_TAB_OPTIONS = [
  { value: 'lyrics', label: 'Lyrics', icon: <Quote /> },
  { value: 'details', label: 'Details', icon: <Info /> },
];

export function NowPlayingPage({ onControl }: NowPlayingPageProps) {
  const playback = useCleflyricStore((s) => s.playback);
  const visualizer = useCleflyricStore((s) => s.visualizer);
  const palette = useCleflyricStore((s) => s.palette);
  const vibe = useCleflyricStore((s) => s.vibe);
  const shuffleOn = useCleflyricStore((s) => s.shuffleOn);
  const repeatState = useCleflyricStore((s) => s.repeatState);
  const updateSettings = useCleflyricStore((s) => s.updateSettings);
  const setRoute = useCleflyricStore((s) => s.setRoute);
  const windowState = useCleflyricStore((s) => s.windowState);
  const hideHud = useCleflyricStore(selectShouldHideFullscreenHud);
  const miniPlayer = useCleflyricStore((s) => s.miniPlayer);
  const themePreset = useCleflyricStore((s) => s.settings.themePreset);
  const likedTrackIds = useCleflyricStore((s) => s.likedTrackIds);
  const toggleLikeTrack = useCleflyricStore((s) => s.toggleLikeTrack);
  const hogwartsHouseOverride = useCleflyricStore((s) => s.hogwartsHouseOverride);
  const hogwartsSortNonce = useCleflyricStore((s) => s.hogwartsSortNonce);
  const api = getElectronAPI();

  const [pure3D, setPure3D] = useState(false);
  const [rightTab, setRightTab] = useState<'lyrics' | 'details'>('lyrics');
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  useEffect(() => {
    if (hideHud) setMoreMenuOpen(false);
  }, [hideHud]);
  const [volume, setVolume] = useState(playback.device?.volumePercent ?? 85);
  const lastNonZeroVolumeRef = useRef(85);
  const volumeDraggingRef = useRef(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  const remoteVolume = playback.device?.volumePercent;
  useEffect(() => {
    if (typeof remoteVolume === 'number' && !volumeDraggingRef.current) {
      setVolume(remoteVolume);
      if (remoteVolume > 0) lastNonZeroVolumeRef.current = remoteVolume;
    }
  }, [remoteVolume]);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [moreMenuOpen]);

  const track = playback.track;
  const liked = track ? Boolean(likedTrackIds[track.id]) : false;
  const hogwartsHouse = useMemo(
    () => resolveHogwartsHouse(track, hogwartsHouseOverride, hogwartsSortNonce),
    [track, hogwartsHouseOverride, hogwartsSortNonce]
  );

  const handleToggleMute = () => {
    if (volume > 0) {
      lastNonZeroVolumeRef.current = volume;
      setVolume(0);
      onControl('volume', 0);
    } else {
      const restored = lastNonZeroVolumeRef.current > 0 ? lastNonZeroVolumeRef.current : 70;
      setVolume(restored);
      onControl('volume', restored);
    }
  };

  const handleCopyTrackInfo = async () => {
    if (!track) return;
    const text = `${track.title} — ${track.artist}`;
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Copied track info', { description: text });
    } catch {
      toast.info(text);
    }
    setMoreMenuOpen(false);
  };

  const waveformScales = useMemo(
    () =>
      Array.from({ length: 40 }, (_, i) => {
        const center = 1 - Math.abs(i - 20) / 20;
        return Number((0.18 + center * 0.82 * (0.45 + 0.55 * Math.abs(Math.sin(i * 0.7)))).toFixed(3));
      }),
    []
  );

  const progressGradient =
    visualizer === 'hogwarts'
      ? `linear-gradient(90deg, ${hogwartsHouse.primaryBright}, ${hogwartsHouse.accent})`
      : visualizer === 'party'
        ? 'linear-gradient(90deg, #EC4899, #22D3EE)'
        : visualizer === 'ambient'
          ? 'linear-gradient(90deg, #FDBA74, #A78BFA)'
          : visualizer === 'star'
            ? 'linear-gradient(90deg, #9F1239, #FB7185)'
            : 'linear-gradient(90deg, var(--cleflyric-primary), var(--cleflyric-accent))';

  const sliderAccentHex =
    visualizer === 'hogwarts'
      ? hogwartsHouse.accent
      : visualizer === 'party'
        ? '#EC4899'
        : visualizer === 'ambient'
          ? '#FDBA74'
          : visualizer === 'star'
            ? '#FB7185'
            : palette.primary || '#8B5CF6';

  const playButtonBg =
    visualizer === 'hogwarts'
      ? hogwartsHouse.playBtnClass
      : visualizer === 'party'
        ? 'bg-pink-500 border-pink-400/40 text-white'
        : visualizer === 'ambient'
          ? 'bg-amber-400 border-amber-300/50 text-neutral-950'
          : visualizer === 'star'
            ? 'bg-rose-600 border-rose-400/40 text-white'
            : 'bg-violet-600 border-violet-400/40 text-white';

  const repeatLabel =
    repeatState === 'track' ? 'Repeat: One Track' : repeatState === 'context' ? 'Repeat: All' : 'Repeat: Off';

  if (!track) {
    return (
      <section className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 text-center">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-md"
        >
          <GlassCard className="p-8 text-center">
            <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-white/[0.06] border border-white/10">
              <Headphones className="h-8 w-8 text-violet-glow" />
            </div>
            <h1 className="font-display text-2xl font-bold text-white mb-2">
              No Active Playback
            </h1>
            <p className="text-sm text-white/65 leading-relaxed mb-6">
              {playback.error
                ? playback.error
                : 'Start playing a song on any Spotify app or device. CLEFLYRIC will automatically transform into its visual universe.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <GlassButton
                size="md"
                material="tinted"
                className="bg-violet-600 border-violet-400/40 text-white"
                onClick={() => setRoute('connect')}
              >
                Connect Spotify or YouTube Music
              </GlassButton>
              <GlassButton size="md" material="clear" onClick={() => setRoute('playlists')}>
                Browse Playlists
              </GlassButton>
            </div>
          </GlassCard>
        </motion.div>
      </section>
    );
  }

  return (
    <section
      className={`relative z-10 flex flex-1 flex-col justify-between px-6 lg:px-10 pb-5 pt-2 overflow-hidden ${
        visualizer === 'universe' || visualizer === 'dj' ? 'pointer-events-none' : ''
      }`}
    >
      {/* Main Stage */}
      <div
        className={`relative flex-1 flex items-center justify-center min-h-0 pb-3 ${
          visualizer === 'universe' || visualizer === 'dj' ? 'pointer-events-none' : ''
        }`}
      >
        <AnimatePresence mode="wait">
          {pure3D ? (
            <motion.div
              key="pure-3d"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="pointer-events-none flex h-full w-full items-end justify-center pb-4"
            >
              <span className="rounded-full border border-white/10 bg-black/45 px-3.5 py-1 text-[11px] font-medium text-white/65 backdrop-blur-md">
                Pure 3D Focus Active
              </span>
            </motion.div>
          ) : visualizer === 'party' ? (
            <motion.div
              key="party-center"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 flex h-full w-full flex-col min-h-0"
            >
              <PartyLyricsStage />
            </motion.div>
          ) : visualizer === 'star' ? (
            <motion.div
              key="star-center"
              initial={{ opacity: 0, scale: 0.985 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.985 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 flex h-full w-full flex-col min-h-0"
            >
              <StarLyricsStage withBackdrop={false} />
            </motion.div>
          ) : visualizer === 'hogwarts' ? (
            <motion.div
              key="hogwarts-center"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 flex h-full w-full flex-col min-h-0"
            >
              <HogwartsLyricsOverlay />
            </motion.div>
          ) : (visualizer === 'glyph-motion' || visualizer === 'constellation-wave') ? (
            <div ref={setGlyphViewport} className="relative h-full w-full pointer-events-none" />
          ) : visualizer === 'particle-dissolve' ||
            visualizer === 'universe' ||
            visualizer === 'watercolor' ||
            visualizer === 'scrapbook' ||
            visualizer === 'kinetic-flow' ||
            visualizer === 'neon-cards' ||
            visualizer === 'dj' ||
            visualizer === 'plasma-wave' ||
            visualizer === 'doom' ||
            visualizer === 'lyric-cover' ||
            visualizer === 'desktop-editorial' ||
            visualizer === 'studio-ui' ||
            visualizer === 'code-ide' ||
            visualizer === 'orbit-kinetic' ||
            visualizer === 'periodic-table' ||
            visualizer === 'nucleosynthesis' ? (
            <div key="custom-theme-stage" className="h-full w-full pointer-events-none" />
          ) : (
            <motion.div
              key="stage-split"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22 }}
              className="relative w-full h-full flex items-center justify-between gap-6 min-h-0"
            >
              {/* Floating Album Artwork (clean matte framing, zero diagonal white glare) */}
              <div className="flex-1 flex items-center justify-center min-w-0">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={track.id}
                    initial={{ opacity: 0, scale: 0.92, rotate: -7 }}
                    animate={{ opacity: 1, scale: 1, rotate: -4 }}
                    exit={{ opacity: 0, scale: 0.94, rotate: -2 }}
                    transition={{ type: 'spring', stiffness: 260, damping: 26, mass: 0.9 }}
                    className="relative z-10 will-change-[transform,opacity]"
                  >
                    <div className={`relative ${playback.isPlaying ? 'cleflyric-art-float will-change-transform' : ''}`}>
                      {track.albumArtUrl ? (
                        <div className="relative overflow-hidden rounded-2xl shadow-[0_28px_72px_rgba(0,0,0,0.88)] ring-1 ring-white/15">
                          <img
                            src={track.albumArtUrl}
                            alt={track.album}
                            className="relative h-44 w-44 sm:h-52 sm:w-52 xl:h-60 xl:w-60 object-cover"
                          />
                        </div>
                      ) : (
                        <div className="relative flex h-52 w-52 items-center justify-center rounded-2xl bg-white/5 ring-1 ring-white/12">
                          <Disc3 className="h-14 w-14 text-white/30 animate-spin" />
                        </div>
                      )}
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>

              {/* Right Floating Lyrics & Details Card */}
              <motion.div
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                className="hidden lg:flex flex-col justify-between w-[340px] xl:w-[380px] h-full max-h-[456px] shrink-0 rounded-[24px] cleflyric-glass-panel p-5 will-change-[transform,opacity]"
              >
                {/* Top Tabs: Lyrics | Details + Open Full Lyrics */}
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
                  <GlassTabs
                    aria-label="Track panel view"
                    size="sm"
                    value={rightTab}
                    onValueChange={(v) => setRightTab(v as 'lyrics' | 'details')}
                    highlightClassName="bg-violet-600"
                    options={PANEL_TAB_OPTIONS}
                  />

                  <GlassButton
                    size="sm"
                    material="clear"
                    aria-label="Open Full Lyrics Page"
                    title="Open Full Lyrics Page"
                    onClick={() => setRoute('lyrics')}
                    className="!px-2.5 text-white/75 hover:text-white"
                  >
                    <MicVocal />
                  </GlassButton>
                </div>

                {/* Card Body */}
                <div className="flex-1 min-h-0 flex flex-col overflow-hidden py-2">
                  <AnimatePresence mode="wait" initial={false}>
                    {rightTab === 'lyrics' ? (
                      <motion.div
                        key="tab-lyrics"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                        className="flex flex-1 min-h-0 flex-col"
                      >
                        <LyricsStage align="left" hideHeader />
                      </motion.div>
                    ) : (
                      <motion.div
                        key="tab-details"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                        className="space-y-3 pt-2 text-xs overflow-y-auto no-scrollbar"
                      >
                        <div className="rounded-xl bg-white/[0.04] border border-white/[0.07] p-3">
                          <div className="text-[10px] uppercase tracking-wider text-white/45">Album</div>
                          <div className="mt-0.5 font-medium text-white truncate">{track.album}</div>
                        </div>
                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="rounded-xl bg-white/[0.04] border border-white/[0.07] p-3">
                            <div className="text-[10px] uppercase tracking-wider text-white/45">Duration</div>
                            <div className="mt-0.5 font-mono tabular-nums text-white">{formatDuration(track.durationMs)}</div>
                          </div>
                          <div className="rounded-xl bg-white/[0.04] border border-white/[0.07] p-3">
                            <div className="text-[10px] uppercase tracking-wider text-white/45">Release</div>
                            <div className="mt-0.5 font-mono text-white">{track.releaseDate || '—'}</div>
                          </div>
                        </div>
                        <div className="rounded-xl bg-white/[0.04] border border-white/[0.07] p-3 flex items-center justify-between">
                          <div>
                            <div className="text-[10px] uppercase tracking-wider text-white/45">Palette &amp; Vibe</div>
                            <div className="mt-1.5 flex items-center gap-1.5">
                              {[palette.primary, palette.secondary, palette.accent].map((hex, idx) => (
                                <span
                                  key={idx}
                                  className="h-3.5 w-3.5 rounded-full ring-1 ring-white/20"
                                  style={{ backgroundColor: hex }}
                                />
                              ))}
                              <span className="ml-1 text-[11px] text-white/80">{vibe.vibeLabel}</span>
                            </div>
                          </div>
                        </div>
                        {track.externalUrl && (
                          <GlassButton
                            size="sm"
                            material="tinted"
                            className="w-full bg-violet-600 text-white"
                            icon={<ExternalLink />}
                            onClick={() => api?.system.openExternal(track.externalUrl!)}
                          >
                            Open Track in Spotify
                          </GlassButton>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Subtle Mode-Matched Waveform Strip */}
                {visualizer === 'ambient' ? (
                  <div aria-hidden="true" className="pt-2 h-8 w-full overflow-hidden opacity-75">
                    <svg viewBox="0 0 320 40" className="w-full h-full" preserveAspectRatio="none">
                      <defs>
                        <linearGradient id="ambientWaveGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#FDBA74" stopOpacity="0.45" />
                          <stop offset="100%" stopColor="#A78BFA" stopOpacity="0.04" />
                        </linearGradient>
                      </defs>
                      <path
                        d="M0 38 Q45 10 95 26 T195 18 T320 34 L320 40 L0 40 Z"
                        fill="url(#ambientWaveGrad)"
                      />
                      <path
                        d="M0 38 Q45 10 95 26 T195 18 T320 34"
                        fill="none"
                        stroke="#FDBA74"
                        strokeWidth="1.2"
                        strokeOpacity="0.65"
                      />
                    </svg>
                  </div>
                ) : (
                  <div
                    aria-hidden="true"
                    className="pt-2 flex items-end justify-between gap-[3px] h-7 opacity-75"
                  >
                    {waveformScales.map((scale, i) => (
                      <span
                        key={i}
                        className={`h-full w-[2px] origin-bottom rounded-full transition-transform duration-500 ease-out will-change-transform ${
                          playback.isPlaying ? 'cleflyric-eq-bar' : ''
                        }`}
                        style={
                          {
                            '--eq-scale': scale,
                            transform: `scaleY(${playback.isPlaying ? scale : Math.max(0.14, scale * 0.35)})`,
                            animationDelay: `${(i % 12) * 85}ms`,
                            background: 'linear-gradient(to top, rgba(139,92,246,0.25), rgba(167,139,250,0.85))',
                          } as React.CSSProperties
                        }
                      />
                    ))}
                  </div>
                )}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Bottom Floating Player Card + Separate Volume/Stage Pill */}
      {visualizer !== 'dj' && visualizer !== 'universe' && (
      <div
        className={`relative z-20 mx-auto w-full max-w-[1160px] flex items-end justify-between gap-4 pt-2 transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          hideHud || miniPlayer ? 'translate-y-8 opacity-0 pointer-events-none' : 'translate-y-0 opacity-100 pointer-events-auto'
        }`}
      >
        <div className="flex-1 min-w-0 rounded-[24px] cleflyric-glass-panel px-5 py-3.5">
          {/* Row 1: Track Thumb + Title + Vibe + Heart/More */}
          <div className="flex items-center justify-between gap-3 mb-2.5">
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              {track.albumArtUrl ? (
                <img
                  src={track.albumArtUrl}
                  alt={track.album}
                  className="h-11 w-11 rounded-xl object-cover ring-1 ring-white/15 shrink-0"
                />
              ) : (
                <div className="h-11 w-11 rounded-xl bg-white/5 ring-1 ring-white/12 shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2.5 min-w-0">
                  <h1 className="font-display text-base font-bold text-white truncate">
                    {track.title}
                  </h1>
                  <button
                    type="button"
                    onClick={() => {
                      const nextPreset = themePreset === 'auto' ? 'dynamic' : 'auto';
                      void updateSettings({
                        themePreset: nextPreset,
                      });
                    }}
                    title="Toggle Genre Auto / Artwork Dynamic Theme"
                    className={`hidden sm:inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-medium border transition-colors duration-150 ${
                      themePreset === 'auto' || themePreset === 'dynamic'
                        ? 'border-violet-400/40 bg-violet-600/25 text-white'
                        : 'border-white/12 bg-white/[0.05] text-white/70 hover:text-white'
                    }`}
                  >
                    <Sparkles className="h-2.5 w-2.5 text-violet-glow shrink-0" />
                    <span>{vibe.vibeLabel}</span>
                    {themePreset === 'auto' ? <span>&bull; Auto</span> : null}
                  </button>
                </div>
                <p className="text-xs text-white/60 truncate">
                  {track.artist} &bull; {track.album}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const nowLiked = toggleLikeTrack(track.id);
                  toast.info(nowLiked ? 'Added to Liked Tracks' : 'Removed from Liked Tracks', {
                    description: track.title,
                  });
                }}
                aria-label={liked ? 'Remove from favorites' : 'Add to favorites'}
                title={liked ? 'Remove from favorites' : 'Add to favorites'}
                className={`rounded-full p-2 transition-colors duration-150 hover:bg-white/10 ${
                  liked ? 'text-emerald-400' : 'text-white/60 hover:text-white'
                }`}
              >
                <Heart className={`h-4 w-4 ${liked ? 'fill-current' : ''}`} />
              </button>

              {track.externalUrl ? (
                <button
                  type="button"
                  onClick={() => api?.system.openExternal(track.externalUrl!)}
                  aria-label="Open in Spotify"
                  title="Open in Spotify"
                  className="rounded-full p-2 text-white/60 hover:bg-white/10 hover:text-white transition-colors duration-150"
                >
                  <ExternalLink className="h-4 w-4" />
                </button>
              ) : (
                <div ref={moreMenuRef} className="relative">
                  <button
                    type="button"
                    aria-label="Track options"
                    aria-expanded={moreMenuOpen}
                    title="Track options"
                    onClick={() => setMoreMenuOpen((v) => !v)}
                    className="rounded-full p-2 text-white/60 hover:bg-white/10 hover:text-white transition-colors duration-150"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>

                  {moreMenuOpen && (
                    <div className="absolute right-0 bottom-11 z-50 w-52 rounded-2xl border border-white/12 bg-[#12121d]/95 p-1.5 shadow-2xl backdrop-blur-xl">
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          setRoute('lyrics');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-white/85 hover:bg-white/10 hover:text-white"
                      >
                        <MicVocal className="h-3.5 w-3.5" />
                        <span>Open Lyrics Page</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          setRoute('playlists');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-white/85 hover:bg-white/10 hover:text-white"
                      >
                        <ListMusic className="h-3.5 w-3.5" />
                        <span>Browse Playlists</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyTrackInfo()}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-white/85 hover:bg-white/10 hover:text-white"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy Track &amp; Artist</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPure3D((v) => !v);
                          setMoreMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-white/85 hover:bg-white/10 hover:text-white"
                      >
                        {pure3D ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                        <span>{pure3D ? 'Show Stage Overlays' : 'Pure 3D Focus'}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Row 2: 60fps GPU-Composited Scrubber */}
          <SmoothProgressBar
            durationMs={track.durationMs}
            onSeek={(targetMs) => onControl('seek', targetMs)}
            fillGradient={progressGradient}
            glowShadow="none"
          />

          {/* Row 3: Clean Transport Controls */}
          <div className="flex items-center justify-center pt-0.5">
            <GlassButtonGroup aria-label="Playback transport" size="md">
              <GlassButtonGroup size="md" material="tinted" className="bg-neutral-900/90 text-white">
                <GlassButtonGroupItem
                  aria-label={shuffleOn ? 'Shuffle: On' : 'Shuffle: Off'}
                  aria-pressed={shuffleOn}
                  title={shuffleOn ? 'Shuffle: On' : 'Shuffle: Off'}
                  onClick={() => onControl('shuffle')}
                  className={`px-0 ${shuffleOn ? 'bg-violet-600/30 text-violet-300' : 'text-white/65'}`}
                >
                  <Shuffle />
                </GlassButtonGroupItem>
                <GlassButtonGroupItem
                  aria-label="Previous track"
                  title="Previous track"
                  onClick={() => onControl('previous')}
                  className="px-0"
                >
                  <SkipBack className="fill-current" />
                </GlassButtonGroupItem>
              </GlassButtonGroup>

              <GlassButtonGroup size="md" material="tinted" className={playButtonBg}>
                <GlassButtonGroupItem
                  aria-label={playback.isPlaying ? 'Pause' : 'Play'}
                  title={playback.isPlaying ? 'Pause (Space)' : 'Play (Space)'}
                  onClick={() => onControl(playback.isPlaying ? 'pause' : 'play')}
                  className="px-0"
                >
                  {playback.isPlaying ? (
                    <Pause className="fill-current" />
                  ) : (
                    <Play className="fill-current translate-x-0.5" />
                  )}
                </GlassButtonGroupItem>
              </GlassButtonGroup>

              <GlassButtonGroup size="md" material="tinted" className="bg-neutral-900/90 text-white">
                <GlassButtonGroupItem
                  aria-label="Next track"
                  title="Next track"
                  onClick={() => onControl('next')}
                  className="px-0"
                >
                  <SkipForward className="fill-current" />
                </GlassButtonGroupItem>
                <GlassButtonGroupItem
                  aria-label={repeatLabel}
                  aria-pressed={repeatState !== 'off'}
                  title={repeatLabel}
                  onClick={() => onControl('repeat')}
                  className={`px-0 ${
                    repeatState !== 'off' ? 'bg-violet-600/30 text-violet-300' : 'text-white/65'
                  }`}
                >
                  {repeatState === 'track' ? <Repeat1 /> : <Repeat />}
                </GlassButtonGroupItem>
              </GlassButtonGroup>
            </GlassButtonGroup>
          </div>
        </div>

        {/* Bottom-Right Volume & Stage View Pill */}
        <div className="hidden sm:flex items-center gap-3 rounded-[22px] cleflyric-glass-panel px-4 py-3 shrink-0">
          <div className="flex items-center gap-2.5 w-32 lg:w-36">
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={volume === 0 ? 'Unmute' : 'Mute'}
              title={volume === 0 ? 'Unmute' : `Mute (${volume}%)`}
              className="text-white/65 hover:text-white transition-colors duration-150 shrink-0"
            >
              {volume === 0 ? (
                <VolumeX className="h-4 w-4" />
              ) : volume < 50 ? (
                <Volume1 className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>
            <div className="group relative flex-1 min-w-0 flex items-center h-6">
              <div className="relative h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full w-full origin-left rounded-full will-change-transform"
                  style={{
                    transform: `scaleX(${volume / 100})`,
                    backgroundColor: sliderAccentHex,
                  }}
                />
              </div>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 right-2.5 will-change-transform"
                style={{ transform: `translate3d(${volume}%, 0, 0)` }}
              >
                <span className="absolute top-1/2 left-0 -translate-y-1/2 block h-2.5 w-2.5 rounded-full bg-white shadow-sm opacity-85 group-hover:opacity-100 group-hover:scale-110 transition-[opacity,transform] duration-150" />
              </div>
              <input
                type="range"
                aria-label="Volume"
                min={0}
                max={100}
                step={1}
                value={volume}
                onPointerDown={() => {
                  volumeDraggingRef.current = true;
                }}
                onPointerUp={() => {
                  volumeDraggingRef.current = false;
                }}
                onBlur={() => {
                  volumeDraggingRef.current = false;
                }}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setVolume(val);
                  if (val > 0) lastNonZeroVolumeRef.current = val;
                  onControl('volume', val);
                }}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </div>
          </div>

          <GlassButtonGroup
            aria-label="Stage view controls"
            size="sm"
            material="tinted"
            className="bg-neutral-900/90 text-white"
          >
            <GlassButtonGroupItem
              aria-label={pure3D ? 'Show Stage Overlays' : 'Pure 3D Focus'}
              aria-pressed={pure3D}
              title={pure3D ? 'Show Stage Overlays' : 'Pure 3D Focus'}
              onClick={() => setPure3D((v) => !v)}
              className={`px-0 ${pure3D ? 'bg-violet-600/30 text-violet-300' : ''}`}
            >
              {pure3D ? <Eye /> : <EyeOff />}
            </GlassButtonGroupItem>
            <GlassButtonGroupSeparator />
            <GlassButtonGroupItem
              aria-label={windowState.isFullScreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              title={windowState.isFullScreen ? 'Exit Fullscreen (F)' : 'Enter Fullscreen (F)'}
              onClick={() => void toggleAppFullscreen()}
              className="px-0"
            >
              {windowState.isFullScreen ? <Minimize2 /> : <Maximize2 />}
            </GlassButtonGroupItem>
          </GlassButtonGroup>
        </div>
      </div>
      )}
    </section>
  );
}
