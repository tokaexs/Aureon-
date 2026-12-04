import { useMemo, useState } from 'react';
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
  Volume2,
} from 'lucide-react';
import { LyricsStage } from '@/features/lyrics/LyricsStage';
import { getElectronAPI } from '@/services/electronBridge';
import { useSonoraStore } from '@/store/useSonoraStore';
import { formatDuration } from '@/utils/format';

interface NowPlayingPageProps {
  progressMs: number;
  onControl: (
    action: 'play' | 'pause' | 'next' | 'previous' | 'seek' | 'volume',
    value?: number
  ) => void;
  controlError?: string | null;
}

export function NowPlayingPage({ progressMs, onControl, controlError }: NowPlayingPageProps) {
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
  const settings = useSonoraStore((s) => s.settings);
  const api = getElectronAPI();

  const [pure3D, setPure3D] = useState(false);
  const [liked, setLiked] = useState(false);
  const [rightTab, setRightTab] = useState<'lyrics' | 'details'>('lyrics');
  const [volume, setVolume] = useState(playback.device?.volumePercent ?? 78);

  const waveformHeights = useMemo(
    () =>
      Array.from({ length: 44 }, (_, i) => {
        const center = 1 - Math.abs(i - 22) / 22;
        return Math.round(14 + center * 72 * (0.45 + 0.55 * Math.abs(Math.sin(i * 0.7))));
      }),
    []
  );

  const track = playback.track;
  const duration = track?.durationMs || 1;
  const pct = Math.min(100, Math.max(0, (progressMs / duration) * 100));
  const hideHud = windowState.isFullScreen && settings.hideControlsInFullscreen && !hudVisible;

  if (!track) {
    return (
      <section className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 text-center">
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.45 }}
          className="liquid-glass-card max-w-md rounded-3xl p-8"
        >
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-white/5 border border-white/10">
            <Headphones className="h-8 w-8 text-violet-glow" />
          </div>
          <h2 className="font-display text-2xl font-bold text-white mb-2">
            No Active Playback
          </h2>
          <p className="text-sm text-white/60 leading-relaxed mb-6">
            {playback.error
              ? playback.error
              : 'Start playing a song on any Spotify app or device. SONORA will automatically transform into its visual universe.'}
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <button
              type="button"
              onClick={enterDemoMode}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-white px-6 py-2.5 text-sm font-semibold text-void hover:scale-[1.02] transition"
            >
              <Play className="h-4 w-4 fill-current" />
              Launch Demo Preview
            </button>
            <button
              type="button"
              onClick={() => setRoute('connect')}
              className="rounded-full border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-medium text-white/80 hover:bg-white/10 transition"
            >
              Spotify Status
            </button>
          </div>
        </motion.div>
      </section>
    );
  }

  return (
    <section className="relative z-10 flex flex-1 flex-col justify-between px-6 lg:px-10 pb-5 pt-2 overflow-hidden">
      {/* Main Stage: Center-Left Tilted Artwork inside 3D Portal + Right Lyrics/Details Card */}
      <div className="relative flex-1 flex items-center justify-center min-h-0 pb-3">
        {visualizer === 'lyrics' && !pure3D ? (
          <div className="w-full max-w-3xl h-full max-h-[480px] rounded-[26px] sonora-glass-panel p-8 flex flex-col">
            <LyricsStage progressMs={progressMs} align="center" hideHeader />
          </div>
        ) : (
          <div className="relative w-full h-full flex items-center justify-between gap-6 min-h-0">
            {/* Tilted Floating Album Artwork framed by the 3D Glass Ribbon Portal */}
            <div className="flex-1 flex items-center justify-center min-w-0">
              <AnimatePresence mode="wait">
                <motion.div
                  key={track.id}
                  initial={{ opacity: 0, scale: 0.92, rotate: -6 }}
                  animate={{ opacity: 1, scale: 1, rotate: -6 }}
                  exit={{ opacity: 0, scale: 0.92, rotate: -6 }}
                  transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                  className="relative z-10"
                >
                  <div
                    className="pointer-events-none absolute -inset-6 rounded-3xl blur-2xl opacity-60 transition-colors duration-1000"
                    style={{
                      background: `radial-gradient(circle, ${palette.primary}99, ${palette.accent}44, transparent 70%)`,
                    }}
                  />
                  {track.albumArtUrl ? (
                    <img
                      src={track.albumArtUrl}
                      alt={track.album}
                      className="relative h-44 w-44 sm:h-52 sm:w-52 xl:h-60 xl:w-60 rounded-2xl object-cover shadow-[0_28px_72px_rgba(0,0,0,0.88)] ring-1 ring-white/30"
                    />
                  ) : (
                    <div className="relative flex h-52 w-52 items-center justify-center rounded-2xl bg-white/5 ring-1 ring-white/15">
                      <Disc3 className="h-14 w-14 text-white/30 animate-spin" />
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Right Floating Lyrics & Details Card (in flex flow so it never overlaps bottom bar) */}
            {!pure3D && (
              <div className="hidden lg:flex flex-col justify-between w-[320px] xl:w-[365px] h-full max-h-[450px] shrink-0 rounded-[26px] sonora-glass-panel p-5">
                {/* Top Tabs: Lyrics | Details + Heart */}
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
                  <div className="flex items-center gap-1 rounded-full bg-white/[0.04] p-1 border border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => setRightTab('lyrics')}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
                        rightTab === 'lyrics'
                          ? 'bg-gradient-to-r from-violet-electric/45 to-indigo-deep/35 text-white border border-violet-glow/40 shadow-[0_0_16px_var(--sonora-glow)]'
                          : 'text-white/55 hover:text-white'
                      }`}
                    >
                      <Quote className="h-3 w-3" />
                      Lyrics
                    </button>
                    <button
                      type="button"
                      onClick={() => setRightTab('details')}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
                        rightTab === 'details'
                          ? 'bg-gradient-to-r from-violet-electric/45 to-indigo-deep/35 text-white border border-violet-glow/40 shadow-[0_0_16px_var(--sonora-glow)]'
                          : 'text-white/55 hover:text-white'
                      }`}
                    >
                      <Info className="h-3 w-3" />
                      Details
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setLiked(!liked)}
                    title="Favorite"
                    className={`rounded-full p-1.5 transition ${
                      liked ? 'text-emerald-400' : 'text-white/50 hover:text-white'
                    }`}
                  >
                    <Heart className={`h-4 w-4 ${liked ? 'fill-current' : ''}`} />
                  </button>
                </div>

                {/* Card Body */}
                <div className="flex-1 min-h-0 flex flex-col overflow-hidden py-2">
                  {rightTab === 'lyrics' ? (
                    <LyricsStage progressMs={progressMs} align="left" hideHeader />
                  ) : (
                    <div className="space-y-3 pt-2 text-xs">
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
                        <button
                          type="button"
                          onClick={() => api?.system.openExternal(track.externalUrl!)}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.05] py-2.5 text-xs font-medium text-violet-glow hover:bg-white/10 transition"
                        >
                          Open Track in Spotify <ExternalLink className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Subtle Mode-Matched Waveform Strip at Bottom of Lyrics Card */}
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
                    {waveformHeights.map((h, i) => (
                      <span
                        key={i}
                        className="w-[2px] rounded-full transition-all duration-700"
                        style={{
                          height: `${playback.isPlaying ? h : Math.max(12, h * 0.35)}%`,
                          background:
                            visualizer === 'party'
                              ? 'linear-gradient(to top, rgba(236,72,153,0.3), rgba(34,211,238,0.95))'
                              : 'linear-gradient(to top, rgba(139,92,246,0.25), rgba(167,139,250,0.9))',
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Control Error Toast */}
      {controlError && (
        <div className="mb-2 mx-auto w-fit rounded-full border border-amber-400/30 bg-amber-500/15 px-4 py-1 text-xs text-amber-200">
          {controlError}
        </div>
      )}

      {/* Bottom Floating Player Card + Separate Volume/Fullscreen Pill */}
      <div
        className={`relative z-20 mx-auto w-full max-w-[1160px] flex items-end justify-between gap-4 pt-2 transition-all duration-500 ${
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
                      const nextDynamic = settings.themePreset !== 'dynamic';
                      void updateSettings({
                        themePreset: nextDynamic ? 'dynamic' : 'crimson-noir',
                      });
                      setAutoMatchVisualizer(nextDynamic);
                    }}
                    title="Toggle Song-Adaptive Vibe"
                    className={`hidden sm:inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-medium border transition ${
                      settings.themePreset === 'dynamic'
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

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLiked(!liked)}
                title="Favorite"
                className={`rounded-full p-1.5 transition ${
                  liked ? 'text-emerald-400' : 'text-white/55 hover:text-white'
                }`}
              >
                <Heart className={`h-4 w-4 ${liked ? 'fill-current' : ''}`} />
              </button>
              {track.externalUrl ? (
                <button
                  type="button"
                  onClick={() => api?.system.openExternal(track.externalUrl!)}
                  title="Open in Spotify"
                  className="rounded-full p-1.5 text-white/55 hover:text-white transition"
                >
                  <ExternalLink className="h-4 w-4" />
                </button>
              ) : (
                <MoreHorizontal className="h-4 w-4 text-white/45" />
              )}
            </div>
          </div>

          {/* Row 2: Sleek Glowing Progress Bar */}
          <div className="flex items-center gap-3 mb-2.5">
            <span className="w-10 text-right font-mono text-[11px] text-white/55 tabular-nums">
              {formatDuration(progressMs)}
            </span>
            <div
              className="group relative h-1 flex-1 cursor-pointer rounded-full bg-white/15 hover:h-1.5 transition-all"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
                onControl('seek', Math.round(ratio * track.durationMs));
              }}
            >
              <div
                className="h-full w-full origin-left rounded-full transition-transform duration-200 ease-linear"
                style={{
                  transform: `scaleX(${pct / 100})`,
                  background:
                    visualizer === 'party'
                      ? 'linear-gradient(90deg, #EC4899, #22D3EE, #ffffff)'
                      : visualizer === 'ambient'
                        ? 'linear-gradient(90deg, #FDBA74, #A78BFA, #ffffff)'
                        : 'linear-gradient(90deg, var(--sonora-primary), var(--sonora-accent), #ffffff)',
                  boxShadow:
                    visualizer === 'party'
                      ? '0 0 14px rgba(236,72,153,0.75)'
                      : visualizer === 'ambient'
                        ? '0 0 14px rgba(253,186,116,0.65)'
                        : '0 0 12px var(--sonora-glow)',
                }}
              />
              <div
                className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-3 w-3 rounded-full bg-white shadow-[0_0_12px_#ffffff] transition-all duration-200 ease-linear"
                style={{ left: `${pct}%` }}
              />
            </div>
            <span className="w-10 font-mono text-[11px] text-white/55 tabular-nums">
              {formatDuration(track.durationMs)}
            </span>
          </div>

          {/* Row 3: Centered Transport Controls */}
          <div className="flex items-center justify-center gap-5">
            <button type="button" title="Shuffle" className="text-white/45 hover:text-white transition">
              <Shuffle className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onControl('previous')}
              title="Previous"
              className="text-white/75 hover:text-white active:scale-95 transition"
            >
              <SkipBack className="h-5 w-5 fill-current" />
            </button>

            <button
              type="button"
              onClick={() => onControl(playback.isPlaying ? 'pause' : 'play')}
              title={playback.isPlaying ? 'Pause' : 'Play'}
              style={
                visualizer === 'party'
                  ? {
                      background: 'linear-gradient(135deg, rgba(236,72,153,0.9), rgba(6,182,212,0.82))',
                      borderColor: 'rgba(244,114,182,0.85)',
                      boxShadow: '0 0 32px rgba(236,72,153,0.75)',
                    }
                  : visualizer === 'ambient'
                    ? {
                        background: 'linear-gradient(135deg, rgba(253,186,116,0.88), rgba(167,139,250,0.8))',
                        borderColor: 'rgba(253,186,116,0.8)',
                        boxShadow: '0 0 28px rgba(253,186,116,0.55)',
                      }
                    : undefined
              }
              className="flex h-11 w-11 items-center justify-center rounded-full border border-violet-glow/65 bg-gradient-to-br from-violet-electric/85 to-indigo-deep/85 text-white hover:scale-105 active:scale-95 transition shadow-[0_0_28px_var(--sonora-glow)]"
            >
              {playback.isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current translate-x-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onControl('next')}
              title="Next"
              className="text-white/75 hover:text-white active:scale-95 transition"
            >
              <SkipForward className="h-5 w-5 fill-current" />
            </button>
            <button type="button" title="Repeat" className="text-white/45 hover:text-white transition">
              <Repeat className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Separate Bottom-Right Volume & Fullscreen Floating Glass Pill */}
        <div className="hidden sm:flex items-center gap-3 rounded-[22px] sonora-glass-panel px-4 py-3.5 shrink-0">
          <button
            type="button"
            onClick={() => setPure3D(!pure3D)}
            title={pure3D ? 'Show Lyrics & Details' : 'Pure 3D Focus'}
            className="rounded-lg p-1 text-white/60 hover:text-white transition"
          >
            {pure3D ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          </button>

          <Volume2 className="h-4 w-4 text-white/60" />
          <input
            type="range"
            min={0}
            max={100}
            value={volume}
            onChange={(e) => {
              const val = Number(e.target.value);
              setVolume(val);
              onControl('volume', val);
            }}
            aria-label="Volume"
            className="w-20 accent-pink-400 cursor-pointer h-1"
          />

          <button
            type="button"
            onClick={() => api?.window.setFullScreen(!windowState.isFullScreen)}
            title="Toggle Fullscreen (F)"
            className="rounded-lg p-1 text-white/60 hover:text-white transition"
          >
            {windowState.isFullScreen ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
