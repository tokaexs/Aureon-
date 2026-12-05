import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Disc3,
  ExternalLink,
  Eye,
  EyeOff,
  Headphones,
  Heart,
  Info,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Pause,
  Play,
  Quote,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import {
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
} from '@/components/liquid-glass/glass-button-group';
import { GlassCard } from '@/components/liquid-glass/glass-card';
import { GlassTabs } from '@/components/liquid-glass/glass-tabs';
import { SmoothProgressBar } from '@/components/playback/SmoothProgressBar';
import { LyricsStage } from '@/features/lyrics/LyricsStage';
import { StarLyricsStage } from '@/features/lyrics/StarLyricsStage';
import { getElectronAPI } from '@/services/electronBridge';
import { useSonoraStore } from '@/store/useSonoraStore';
import { formatDuration } from '@/utils/format';

interface NowPlayingPageProps {
  onControl: (
    action: 'play' | 'pause' | 'next' | 'previous' | 'seek' | 'volume',
    value?: number
  ) => void;
}

const PANEL_TAB_OPTIONS = [
  { value: 'lyrics', label: 'Lyrics', icon: <Quote /> },
  { value: 'details', label: 'Details', icon: <Info /> },
];

export function NowPlayingPage({ onControl }: NowPlayingPageProps) {
  const playback = useSonoraStore((s) => s.playback);
  const visualizer = useSonoraStore((s) => s.visualizer);
  const palette = useSonoraStore((s) => s.palette);
  const vibe = useSonoraStore((s) => s.vibe);
  const autoMatchVisualizer = useSonoraStore((s) => s.autoMatchVisualizer);
  const setAutoMatchVisualizer = useSonoraStore((s) => s.setAutoMatchVisualizer);
  const updateSettings = useSonoraStore((s) => s.updateSettings);
  const enterDemoMode = useSonoraStore((s) => s.enterDemoMode);
  const setRoute = useSonoraStore((s) => s.setRoute);
  const windowState = useSonoraStore((s) => s.windowState);
  const hudVisible = useSonoraStore((s) => s.hudVisible);
  const themePreset = useSonoraStore((s) => s.settings.themePreset);
  const hideControlsInFullscreen = useSonoraStore((s) => s.settings.hideControlsInFullscreen);
  const likedTrackIds = useSonoraStore((s) => s.likedTrackIds);
  const toggleLikeTrack = useSonoraStore((s) => s.toggleLikeTrack);
  const api = getElectronAPI();

  const [pure3D, setPure3D] = useState(false);
  const [shuffleOn, setShuffleOn] = useState(false);
  const [repeatOn, setRepeatOn] = useState(false);
  const [rightTab, setRightTab] = useState<'lyrics' | 'details'>('lyrics');
  const [volume, setVolume] = useState(playback.device?.volumePercent ?? 78);
  const lastNonZeroVolumeRef = useRef(78);
  const volumeDraggingRef = useRef(false);

  const remoteVolume = playback.device?.volumePercent;
  useEffect(() => {
    if (typeof remoteVolume === 'number' && !volumeDraggingRef.current) {
      setVolume(remoteVolume);
      if (remoteVolume > 0) lastNonZeroVolumeRef.current = remoteVolume;
    }
  }, [remoteVolume]);

  const track = playback.track;
  const liked = track ? Boolean(likedTrackIds[track.id]) : false;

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

  const waveformScales = useMemo(
    () =>
      Array.from({ length: 44 }, (_, i) => {
        const center = 1 - Math.abs(i - 22) / 22;
        return Number((0.18 + center * 0.82 * (0.45 + 0.55 * Math.abs(Math.sin(i * 0.7)))).toFixed(3));
      }),
    []
  );

  const hideHud = windowState.isFullScreen && hideControlsInFullscreen && !hudVisible;

  const progressGradient =
    visualizer === 'party'
      ? 'linear-gradient(90deg, #EC4899, #22D3EE, #ffffff)'
      : visualizer === 'ambient'
        ? 'linear-gradient(90deg, #FDBA74, #A78BFA, #ffffff)'
        : visualizer === 'star'
          ? 'linear-gradient(90deg, #9F1239, #FB7185, #FFE4E6)'
          : 'linear-gradient(90deg, var(--sonora-primary), var(--sonora-accent), #ffffff)';

  const progressGlow =
    visualizer === 'party'
      ? '0 0 14px rgba(236,72,153,0.75)'
      : visualizer === 'ambient'
        ? '0 0 14px rgba(253,186,116,0.65)'
        : visualizer === 'star'
          ? '0 0 14px rgba(225,29,72,0.75)'
          : '0 0 12px var(--sonora-glow)';

  const sliderAccentHex =
    visualizer === 'party'
      ? '#EC4899'
      : visualizer === 'ambient'
        ? '#FDBA74'
        : visualizer === 'star'
          ? '#FB7185'
          : palette.primary || '#8B5CF6';

  const playButtonBg =
    visualizer === 'party'
      ? 'bg-pink-500 text-white'
      : visualizer === 'ambient'
        ? 'bg-amber-400 text-neutral-950'
        : visualizer === 'star'
          ? 'bg-rose-600 text-white'
          : 'bg-violet-600 text-white';

  if (!track) {
    return (
      <section className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 text-center">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-md"
        >
          <GlassCard blur={6} tint={0.68} className="p-8 text-center">
            <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-white/8 border border-white/12">
              <Headphones className="h-8 w-8 text-violet-glow" />
            </div>
            <h2 className="font-display text-2xl font-bold text-white mb-2">
              No Active Playback
            </h2>
            <p className="text-sm text-white/65 leading-relaxed mb-6">
              {playback.error
                ? playback.error
                : 'Start playing a song on any Spotify app or device. SONORA will automatically transform into its visual universe.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <GlassButton
                size="md"
                material="tinted"
                className="bg-violet-600 text-white"
                icon={<Play />}
                iconPosition="start"
                onClick={enterDemoMode}
              >
                Launch Demo Preview
              </GlassButton>
              <GlassButton
                size="md"
                material="clear"
                tint={0.35}
                onClick={() => setRoute('connect')}
              >
                Spotify Status
              </GlassButton>
            </div>
          </GlassCard>
        </motion.div>
      </section>
    );
  }

  return (
    <section className="relative z-10 flex flex-1 flex-col justify-between px-6 lg:px-10 pb-5 pt-2 overflow-hidden">
      {/* Main Stage: Center-Left Tilted Artwork inside 3D Portal + Right Lyrics/Details Card */}
      <div className="relative flex-1 flex items-center justify-center min-h-0 pb-3">
        <AnimatePresence mode="wait">
          {visualizer === 'lyrics' && !pure3D ? (
            <motion.div
              key="lyrics-center"
              initial={{ opacity: 0, scale: 0.98, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: -8 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-3xl h-full max-h-[480px] rounded-[26px] sonora-glass-panel p-8 flex flex-col"
            >
              <LyricsStage align="center" hideHeader />
            </motion.div>
          ) : visualizer === 'star' && !pure3D ? (
            <motion.div
              key="star-center"
              initial={{ opacity: 0, scale: 0.985 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.985 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 flex h-full w-full flex-col min-h-0"
            >
              <StarLyricsStage withBackdrop={false} />
            </motion.div>
          ) : (
            <motion.div
              key="stage-split"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="relative w-full h-full flex items-center justify-between gap-6 min-h-0"
            >
              {/* Tilted Floating Album Artwork framed by the 3D Glass Ribbon Portal */}
              <div className="flex-1 flex items-center justify-center min-w-0">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={track.id}
                    initial={{ opacity: 0, scale: 0.9, rotate: -9 }}
                    animate={{ opacity: 1, scale: 1, rotate: -6 }}
                    exit={{ opacity: 0, scale: 0.92, rotate: -3 }}
                    transition={{ type: 'spring', stiffness: 260, damping: 26, mass: 0.9 }}
                    className="relative z-10 will-change-[transform,opacity]"
                  >
                    <div
                      className="pointer-events-none absolute -inset-10 rounded-full opacity-65 transition-[background] duration-1000"
                      style={{
                        background:
                          visualizer === 'party'
                            ? 'radial-gradient(circle, rgba(236,72,153,0.48), rgba(6,182,212,0.22) 48%, transparent 74%)'
                            : visualizer === 'ambient'
                              ? 'radial-gradient(circle, rgba(253,186,116,0.42), rgba(167,139,250,0.2) 48%, transparent 74%)'
                              : `radial-gradient(circle, ${palette.primary}88, ${palette.accent}38 48%, transparent 74%)`,
                      }}
                    />
                    <div className={`relative ${playback.isPlaying ? 'sonora-art-float will-change-transform' : ''}`}>
                      {track.albumArtUrl ? (
                        <div className="relative overflow-hidden rounded-2xl shadow-[0_32px_80px_rgba(0,0,0,0.92)] ring-1 ring-white/30">
                          <img
                            src={track.albumArtUrl}
                            alt={track.album}
                            className="relative h-44 w-44 sm:h-52 sm:w-52 xl:h-60 xl:w-60 object-cover"
                          />
                          {/* Specular glass reflection sheen */}
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/20 via-transparent to-black/25"
                          />
                        </div>
                      ) : (
                        <div className="relative flex h-52 w-52 items-center justify-center rounded-2xl bg-white/5 ring-1 ring-white/15">
                          <Disc3 className="h-14 w-14 text-white/30 animate-spin" />
                        </div>
                      )}
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>

              {/* Right Floating Lyrics & Details Card */}
              <AnimatePresence>
                {!pure3D && (
                  <motion.div
                    initial={{ opacity: 0, x: 24, scale: 0.97 }}
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    exit={{ opacity: 0, x: 24, scale: 0.97 }}
                    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                    className="hidden lg:flex flex-col justify-between w-[328px] xl:w-[372px] h-full max-h-[456px] shrink-0 rounded-[26px] sonora-glass-panel p-5 will-change-[transform,opacity]"
                  >
                    {/* Top Tabs: Liquid Glass Lyrics | Details + Heart */}
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
                      <GlassTabs
                        aria-label="Track panel view"
                        size="sm"
                        value={rightTab}
                        onValueChange={(v) => setRightTab(v as 'lyrics' | 'details')}
                        highlightClassName="bg-violet-500/85"
                        options={PANEL_TAB_OPTIONS}
                      />

                      <GlassButton
                        size="sm"
                        material="tinted"
                        aria-label={liked ? 'Remove from favorites' : 'Add to favorites'}
                        title={liked ? 'Remove from favorites' : 'Add to favorites'}
                        onClick={() => toggleLikeTrack(track.id)}
                        className={`w-8 !px-0 ${
                          liked ? 'bg-emerald-500 text-neutral-950' : 'bg-neutral-900 text-white'
                        }`}
                      >
                        <Heart className={liked ? 'fill-current' : ''} />
                      </GlassButton>
                    </div>

                    {/* Card Body with Smooth Tab Transition */}
                    <div className="flex-1 min-h-0 flex flex-col overflow-hidden py-2">
                      <AnimatePresence mode="wait" initial={false}>
                        {rightTab === 'lyrics' ? (
                          <motion.div
                            key="tab-lyrics"
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -6 }}
                            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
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
                            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                            className="space-y-3 pt-2 text-xs overflow-y-auto no-scrollbar"
                          >
                            <div className="rounded-xl bg-white/[0.04] border border-white/[0.06] p-3">
                              <div className="text-[10px] uppercase tracking-wider text-white/40">Album</div>
                              <div className="mt-0.5 font-medium text-white truncate">{track.album}</div>
                            </div>
                            <div className="grid grid-cols-2 gap-2.5">
                              <div className="rounded-xl bg-white/[0.04] border border-white/[0.06] p-3">
                                <div className="text-[10px] uppercase tracking-wider text-white/40">Duration</div>
                                <div className="mt-0.5 font-mono text-white">{formatDuration(track.durationMs)}</div>
                              </div>
                              <div className="rounded-xl bg-white/[0.04] border border-white/[0.06] p-3">
                                <div className="text-[10px] uppercase tracking-wider text-white/40">Release</div>
                                <div className="mt-0.5 font-mono text-white">{track.releaseDate || '—'}</div>
                              </div>
                            </div>
                            <div className="rounded-xl bg-white/[0.04] border border-white/[0.06] p-3 flex items-center justify-between">
                              <div>
                                <div className="text-[10px] uppercase tracking-wider text-white/40">Palette &amp; Vibe</div>
                                <div className="mt-1.5 flex items-center gap-1.5">
                                  {[palette.primary, palette.secondary, palette.accent].map((hex, idx) => (
                                    <span
                                      key={idx}
                                      className="h-3.5 w-3.5 rounded-full ring-1 ring-white/25"
                                      style={{ backgroundColor: hex }}
                                    />
                                  ))}
                                  <span className="ml-1 text-[11px] text-white/75">{vibe.vibeLabel}</span>
                                </div>
                              </div>
                            </div>
                            {track.externalUrl && (
                              <GlassButton
                                size="sm"
                                material="tinted"
                                className="w-full bg-violet-600/90 text-white"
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

                    {/* Subtle GPU-Composited Mode-Matched Waveform Strip */}
                    {visualizer === 'ambient' ? (
                      <div aria-hidden="true" className="pt-2 h-9 w-full overflow-hidden opacity-80">
                        <svg viewBox="0 0 320 40" className="w-full h-full" preserveAspectRatio="none">
                          <defs>
                            <linearGradient id="ambientWaveGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#FDBA74" stopOpacity="0.55" />
                              <stop offset="100%" stopColor="#A78BFA" stopOpacity="0.05" />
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
                            strokeOpacity="0.7"
                          />
                        </svg>
                      </div>
                    ) : (
                      <div
                        aria-hidden="true"
                        className="pt-2 flex items-end justify-between gap-[3px] h-8 opacity-80"
                      >
                        {waveformScales.map((scale, i) => (
                          <span
                            key={i}
                            className={`h-full w-[2px] origin-bottom rounded-full transition-transform duration-500 ease-out will-change-transform ${
                              playback.isPlaying ? 'sonora-eq-bar' : ''
                            }`}
                            style={
                              {
                                '--eq-scale': scale,
                                transform: `scaleY(${playback.isPlaying ? scale : Math.max(0.14, scale * 0.35)})`,
                                animationDelay: `${(i % 12) * 85}ms`,
                                background:
                                  visualizer === 'party'
                                    ? 'linear-gradient(to top, rgba(236,72,153,0.35), rgba(34,211,238,0.95))'
                                    : 'linear-gradient(to top, rgba(139,92,246,0.25), rgba(167,139,250,0.9))',
                              } as React.CSSProperties
                            }
                          />
                        ))}
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Bottom Floating Player Card + Separate Volume/Fullscreen Pill */}
      <div
        className={`relative z-20 mx-auto w-full max-w-[1160px] flex items-end justify-between gap-4 pt-2 transition-[transform,opacity] duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          hideHud ? 'translate-y-8 opacity-0 pointer-events-none' : 'translate-y-0 opacity-100'
        }`}
      >
        <div className="flex-1 min-w-0 rounded-[26px] sonora-glass-panel px-5 py-3.5">
          {/* Row 1: Track Thumb + Title + Artist • Album + Vibe + Heart/More */}
          <div className="flex items-center justify-between gap-4 mb-2.5">
            <div className="flex items-center gap-3.5 min-w-0">
              {track.albumArtUrl ? (
                <img
                  src={track.albumArtUrl}
                  alt={track.album}
                  className="h-11 w-11 rounded-xl object-cover ring-1 ring-white/25 shadow-lg shrink-0"
                />
              ) : (
                <div className="h-11 w-11 rounded-xl bg-white/5 ring-1 ring-white/15 shrink-0" />
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-2.5">
                  <h1 className="font-display text-base font-bold text-white truncate">
                    {track.title}
                  </h1>
                  <button
                    type="button"
                    onClick={() => {
                      const nextDynamic = themePreset !== 'dynamic';
                      void updateSettings({
                        themePreset: nextDynamic ? 'dynamic' : 'crimson-noir',
                      });
                      setAutoMatchVisualizer(nextDynamic);
                    }}
                    title="Toggle Song-Adaptive Vibe"
                    className={`hidden sm:inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-medium border transition-colors duration-200 ${
                      themePreset === 'dynamic'
                        ? 'border-violet-glow/40 bg-violet-electric/20 text-white'
                        : 'border-white/10 bg-white/[0.04] text-white/60 hover:text-white'
                    }`}
                  >
                    <Sparkles className="h-2.5 w-2.5 text-violet-glow" />
                    {vibe.vibeLabel}
                    {autoMatchVisualizer ? ' • Auto' : ''}
                  </button>
                </div>
                <p className="text-xs text-white/60 truncate">
                  {track.artist} &bull; {track.album}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => toggleLikeTrack(track.id)}
                aria-label={liked ? 'Remove from favorites' : 'Add to favorites'}
                title={liked ? 'Remove from favorites' : 'Add to favorites'}
                className={`rounded-full p-1.5 transition-colors duration-200 ${
                  liked ? 'text-emerald-400' : 'text-white/55 hover:text-white'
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
                  className="rounded-full p-1.5 text-white/55 hover:text-white transition-colors duration-200"
                >
                  <ExternalLink className="h-4 w-4" />
                </button>
              ) : (
                <MoreHorizontal className="h-4 w-4 text-white/45" />
              )}
            </div>
          </div>

          {/* Row 2: 60/120fps GPU-Composited Scrubber */}
          <SmoothProgressBar
            durationMs={track.durationMs}
            onSeek={(targetMs) => onControl('seek', targetMs)}
            fillGradient={progressGradient}
            glowShadow={progressGlow}
          />

          {/* Row 3: Liquid Glass Transport Controls (one 40px row) */}
          <div className="flex items-center justify-center pt-0.5">
            <GlassButtonGroup aria-label="Playback transport" size="md">
              <GlassButtonGroup size="md" material="tinted" className="bg-neutral-900 text-white">
                <GlassButtonGroupItem
                  aria-label="Shuffle"
                  onClick={() => setShuffleOn((v) => !v)}
                  className={`px-0 ${shuffleOn ? 'text-violet-glow' : 'text-white/65'}`}
                >
                  <Shuffle />
                </GlassButtonGroupItem>
                <GlassButtonGroupItem
                  aria-label="Previous track"
                  onClick={() => onControl('previous')}
                  className="px-0"
                >
                  <SkipBack className="fill-current" />
                </GlassButtonGroupItem>
              </GlassButtonGroup>

              <GlassButtonGroup size="md" material="tinted" className={playButtonBg}>
                <GlassButtonGroupItem
                  aria-label={playback.isPlaying ? 'Pause' : 'Play'}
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

              <GlassButtonGroup size="md" material="tinted" className="bg-neutral-900 text-white">
                <GlassButtonGroupItem
                  aria-label="Next track"
                  onClick={() => onControl('next')}
                  className="px-0"
                >
                  <SkipForward className="fill-current" />
                </GlassButtonGroupItem>
                <GlassButtonGroupItem
                  aria-label="Repeat"
                  onClick={() => setRepeatOn((v) => !v)}
                  className={`px-0 ${repeatOn ? 'text-violet-glow' : 'text-white/65'}`}
                >
                  <Repeat />
                </GlassButtonGroupItem>
              </GlassButtonGroup>
            </GlassButtonGroup>
          </div>
        </div>

        {/* Separate Bottom-Right Liquid Glass Volume & Stage View Pill */}
        <div className="hidden sm:flex items-center gap-3 rounded-[22px] sonora-glass-panel px-4 py-3 shrink-0">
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
                <span className="absolute top-1/2 left-0 -translate-y-1/2 block h-2.5 w-2.5 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.8)] opacity-80 group-hover:opacity-100 group-hover:scale-110 transition-all duration-150" />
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
            className="bg-neutral-900 text-white"
          >
            <GlassButtonGroupItem
              aria-label={pure3D ? 'Show Lyrics and Details' : 'Pure 3D Focus'}
              title={pure3D ? 'Show Lyrics & Details' : 'Pure 3D Focus'}
              onClick={() => setPure3D(!pure3D)}
              className="px-0"
            >
              {pure3D ? <Eye /> : <EyeOff />}
            </GlassButtonGroupItem>
            <GlassButtonGroupSeparator />
            <GlassButtonGroupItem
              aria-label={windowState.isFullScreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              title={windowState.isFullScreen ? 'Exit Fullscreen (F)' : 'Enter Fullscreen (F)'}
              onClick={() => api?.window.setFullScreen(!windowState.isFullScreen)}
              className="px-0"
            >
              {windowState.isFullScreen ? <Minimize2 /> : <Maximize2 />}
            </GlassButtonGroupItem>
          </GlassButtonGroup>
        </div>
      </div>
    </section>
  );
}
