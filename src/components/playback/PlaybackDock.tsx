import { useMemo, useRef } from 'react';
import { motion } from 'framer-motion';
import {
  Heart,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { PlaybackAction } from '@/App';
import { GlassTabs } from '@/components/liquid-glass/glass-tabs';
import { SmoothProgressBar } from '@/components/playback/SmoothProgressBar';
import { toggleAppFullscreen } from '@/hooks/useKeyboardShortcuts';
import { selectShouldHideFullscreenHud, useCleflyricStore } from '@/store/useCleflyricStore';
import { VisualizerMode } from '@/types/cleflyric';
import { THEME_BY_ID } from '@/utils/themeRegistry';
import { pageTransition } from '@/utils/motion';

interface PlaybackDockProps {
  onControl: (action: PlaybackAction, value?: number) => void;
}

export function PlaybackDock({ onControl }: PlaybackDockProps) {
  const playback = useCleflyricStore((s) => s.playback);
  const visualizer = useCleflyricStore((s) => s.visualizer);
  const setVisualizer = useCleflyricStore((s) => s.setVisualizer);
  const setRoute = useCleflyricStore((s) => s.setRoute);
  const windowState = useCleflyricStore((s) => s.windowState);
  const topBarThemes = useCleflyricStore((s) => s.topBarThemes);
  const shuffleOn = useCleflyricStore((s) => s.shuffleOn);
  const repeatState = useCleflyricStore((s) => s.repeatState);
  const likedTrackIds = useCleflyricStore((s) => s.likedTrackIds);
  const toggleLikeTrack = useCleflyricStore((s) => s.toggleLikeTrack);
  const hideInFullscreen = useCleflyricStore(selectShouldHideFullscreenHud);
  const lastVolumeRef = useRef(80);

  const dockOptions = useMemo(
    () =>
      topBarThemes.map((id) => ({
        value: id,
        label: THEME_BY_ID[id].shortLabel,
      })),
    [topBarThemes]
  );

  const track = playback.track;
  const liked = track ? Boolean(likedTrackIds[track.id]) : false;
  const volumePercent = playback.device?.volumePercent ?? 80;
  const isMuted = volumePercent === 0;

  const handleToggleMute = () => {
    if (!track) return;
    if (volumePercent > 0) {
      lastVolumeRef.current = volumePercent;
      onControl('volume', 0);
    } else {
      onControl('volume', lastVolumeRef.current > 0 ? lastVolumeRef.current : 70);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: hideInFullscreen ? 0 : 1, y: hideInFullscreen ? 24 : 0 }}
      exit={{ opacity: 0, y: 18 }}
      transition={pageTransition}
      className={`absolute bottom-4 left-1/2 -translate-x-1/2 z-30 w-[min(calc(100%-32px),920px)] will-change-[transform,opacity] ${
        hideInFullscreen ? 'pointer-events-none' : ''
      }`}
    >
      <div
        className="glass-surface rounded-[24px] px-4 sm:px-5 py-3"
        style={{
          background:
            'color-mix(in srgb, var(--cleflyric-glass-tint, rgba(10, 9, 16, 0.94)) 55%, rgba(8, 7, 14, 0.96))',
          backdropFilter: 'blur(28px) saturate(1.35)',
          WebkitBackdropFilter: 'blur(28px) saturate(1.35)',
          borderColor: 'rgba(255, 255, 255, 0.12)',
          boxShadow: '0 24px 60px -14px rgba(0, 0, 0, 0.9)',
        }}
      >
        {/* 60fps Smooth Progress Scrubber (timestamps use tabular-nums) */}
        <SmoothProgressBar
          durationMs={track?.durationMs ?? 0}
          disabled={!track}
          compact
          showThumb={false}
          onSeek={(targetMs) => onControl('seek', targetMs)}
          fillGradient="linear-gradient(90deg, var(--cleflyric-primary), var(--cleflyric-accent))"
          glowShadow="none"
        />

        <div className="flex items-center justify-between gap-2 sm:gap-3 min-w-0">
          {/* Mini Track Info + Like */}
          <div className="flex items-center gap-2 min-w-0 flex-1 max-w-[200px] sm:max-w-[240px]">
            <button
              type="button"
              onClick={() => setRoute('now-playing')}
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left rounded-xl hover:bg-white/[0.05] p-1 -m-1 transition-colors duration-150"
            >
              {track?.albumArtUrl ? (
                <img
                  src={track.albumArtUrl}
                  alt={track.album}
                  className="h-10 w-10 rounded-xl object-cover ring-1 ring-white/15 shrink-0"
                />
              ) : (
                <div className="h-10 w-10 rounded-xl bg-white/5 ring-1 ring-white/10 shrink-0" />
              )}
              <div className="min-w-0">
                <div className="truncate text-[13px] font-semibold text-white leading-tight">
                  {track ? track.title : 'No active track'}
                </div>
                <div className="truncate text-[11px] text-white/55 mt-0.5">
                  {track ? track.artist : 'Start playback on Spotify or YouTube Music'}
                </div>
              </div>
            </button>
            {track && (
              <button
                type="button"
                aria-label={liked ? 'Remove from liked songs' : 'Save to liked songs'}
                title={liked ? 'Unlike' : 'Like'}
                onClick={() => toggleLikeTrack(track.id)}
                className={`hidden sm:flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors ${
                  liked ? 'text-rose-400 hover:bg-rose-500/15' : 'text-white/50 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Heart className={`h-4 w-4 ${liked ? 'fill-current' : ''}`} />
              </button>
            )}
          </div>

          {/* Flat Single-Level Transport Controls (zero nested GlassButtonGroup) */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0" aria-label="Dock playback transport">
            <button
              type="button"
              disabled={!track}
              aria-label="Toggle shuffle"
              title={shuffleOn ? 'Shuffle: On' : 'Shuffle: Off'}
              onClick={() => onControl('shuffle')}
              className={`hidden sm:flex h-8 w-8 items-center justify-center rounded-full transition-colors disabled:opacity-35 ${
                shuffleOn ? 'text-violet-glow bg-violet-500/15' : 'text-white/55 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Shuffle className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={!track}
              aria-label="Previous track"
              title="Previous track"
              onClick={() => onControl('previous')}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-neutral-900/90 text-white hover:bg-white/12 transition-colors disabled:opacity-35"
            >
              <SkipBack className="h-4 w-4 fill-current" />
            </button>
            <button
              type="button"
              disabled={!track}
              aria-label={playback.isPlaying ? 'Pause' : 'Play'}
              title={playback.isPlaying ? 'Pause (Space)' : 'Play (Space)'}
              onClick={() => onControl(playback.isPlaying ? 'pause' : 'play')}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-violet-400/40 bg-violet-600 text-white shadow-lg hover:bg-violet-500 transition-colors disabled:opacity-35"
            >
              {playback.isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current translate-x-0.5" />
              )}
            </button>
            <button
              type="button"
              disabled={!track}
              aria-label="Next track"
              title="Next track"
              onClick={() => onControl('next')}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-neutral-900/90 text-white hover:bg-white/12 transition-colors disabled:opacity-35"
            >
              <SkipForward className="h-4 w-4 fill-current" />
            </button>
            <button
              type="button"
              disabled={!track}
              aria-label="Cycle repeat mode"
              title={`Repeat: ${repeatState}`}
              onClick={() => onControl('repeat')}
              className={`hidden sm:flex h-8 w-8 items-center justify-center rounded-full transition-colors disabled:opacity-35 ${
                repeatState !== 'off' ? 'text-violet-glow bg-violet-500/15' : 'text-white/55 hover:bg-white/10 hover:text-white'
              }`}
            >
              {repeatState === 'track' ? (
                <Repeat1 className="h-3.5 w-3.5" />
              ) : (
                <Repeat className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {/* All Pinned Theme Pills + Volume Mute + Fullscreen */}
          <div className="flex items-center gap-2 shrink-0 min-w-0">
            <div className="hidden xl:block max-w-[300px] overflow-x-auto no-scrollbar rounded-full">
              <GlassTabs
                aria-label="Dock visualizer mode"
                size="sm"
                value={visualizer}
                onValueChange={(v) => {
                  const mode = v as VisualizerMode;
                  setVisualizer(mode);
                  setRoute(mode === 'lyrics' ? 'lyrics' : 'now-playing');
                }}
                highlightClassName="bg-violet-600"
                options={dockOptions}
              />
            </div>

            <button
              type="button"
              disabled={!track}
              aria-label={isMuted ? 'Unmute' : 'Mute'}
              title={isMuted ? 'Unmute' : `Mute (${volumePercent}%)`}
              onClick={handleToggleMute}
              className="hidden sm:flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-neutral-900/90 text-white/75 hover:bg-white/12 hover:text-white transition-colors disabled:opacity-35"
            >
              {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              aria-label={windowState.isFullScreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              title={windowState.isFullScreen ? 'Exit Fullscreen (F)' : 'Enter Fullscreen (F)'}
              onClick={() => void toggleAppFullscreen()}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-neutral-900/90 text-white hover:bg-white/12 transition-colors"
            >
              {windowState.isFullScreen ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
