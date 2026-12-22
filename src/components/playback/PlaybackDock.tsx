import { useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import {
  GlassButtonGroup,
  GlassButtonGroupItem,
} from '@/components/liquid-glass/glass-button-group';
import { GlassTabs } from '@/components/liquid-glass/glass-tabs';
import { SmoothProgressBar } from '@/components/playback/SmoothProgressBar';
import { toggleAppFullscreen } from '@/hooks/useKeyboardShortcuts';
import { selectShouldHideFullscreenHud, useCleflyricStore } from '@/store/useCleflyricStore';
import { VisualizerMode } from '@/types/cleflyric';
import { THEME_BY_ID } from '@/utils/themeRegistry';
import { pageTransition } from '@/utils/motion';

interface PlaybackDockProps {
  onControl: (action: 'play' | 'pause' | 'next' | 'previous' | 'seek', value?: number) => void;
}

export function PlaybackDock({ onControl }: PlaybackDockProps) {
  const playback = useCleflyricStore((s) => s.playback);
  const visualizer = useCleflyricStore((s) => s.visualizer);
  const setVisualizer = useCleflyricStore((s) => s.setVisualizer);
  const setRoute = useCleflyricStore((s) => s.setRoute);
  const windowState = useCleflyricStore((s) => s.windowState);
  const topBarThemes = useCleflyricStore((s) => s.topBarThemes);
  const hideInFullscreen = useCleflyricStore(selectShouldHideFullscreenHud);

  const dockOptions = useMemo(
    () =>
      topBarThemes.slice(0, 5).map((id) => ({
        value: id,
        label: THEME_BY_ID[id].shortLabel,
      })),
    [topBarThemes]
  );

  const track = playback.track;

  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: hideInFullscreen ? 0 : 1, y: hideInFullscreen ? 24 : 0 }}
      exit={{ opacity: 0, y: 18 }}
      transition={pageTransition}
      className={`absolute bottom-4 left-1/2 -translate-x-1/2 z-30 w-[min(calc(100%-32px),860px)] will-change-[transform,opacity] ${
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
        {/* 60fps Smooth Progress Scrubber */}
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
          {/* Mini Track Info (clickable to jump back to Now Playing) */}
          <button
            type="button"
            onClick={() => setRoute('now-playing')}
            className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 max-w-[180px] sm:max-w-[220px] text-left rounded-xl hover:bg-white/[0.05] p-1 -m-1 transition-colors duration-150"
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
                {track ? track.artist : 'Start playback on Spotify'}
              </div>
            </div>
          </button>

          {/* Transport Controls */}
          <GlassButtonGroup aria-label="Dock playback transport" size="md" disabled={!track}>
            <GlassButtonGroup size="md" material="tinted" className="bg-neutral-900/90 text-white">
              <GlassButtonGroupItem
                aria-label="Previous track"
                title="Previous track"
                onClick={() => onControl('previous')}
                className="px-0"
              >
                <SkipBack className="fill-current" />
              </GlassButtonGroupItem>
            </GlassButtonGroup>
            <GlassButtonGroup size="md" material="tinted" className="bg-violet-600 text-white border-violet-400/40">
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
            </GlassButtonGroup>
          </GlassButtonGroup>

          {/* Visualizer Switcher & Fullscreen Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden xl:block">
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

            <GlassButtonGroup
              aria-label="Dock fullscreen control"
              size="sm"
              material="tinted"
              className="bg-neutral-900/90 text-white"
            >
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
      </div>
    </motion.div>
  );
}
