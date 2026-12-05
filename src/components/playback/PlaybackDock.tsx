import { motion } from 'framer-motion';
import {
  Maximize2,
  Minimize2,
  MicVocal,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import {
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
  GlassTabs,
} from '@/components/liquid-glass';
import { SmoothProgressBar } from '@/components/playback/SmoothProgressBar';
import { getElectronAPI } from '@/services/electronBridge';
import { useSonoraStore } from '@/store/useSonoraStore';
import { VisualizerMode } from '@/types/sonora';

interface PlaybackDockProps {
  onControl: (action: 'play' | 'pause' | 'next' | 'previous' | 'seek', value?: number) => void;
}

const VISUALIZER_OPTIONS: Array<{ value: VisualizerMode; label: string }> = [
  { value: 'ambient', label: 'Ambient' },
  { value: 'party', label: 'Party' },
  { value: 'lyrics', label: 'Lyrics' },
  { value: 'star', label: 'Star' },
  { value: 'universe', label: '3D' },
];

export function PlaybackDock({ onControl }: PlaybackDockProps) {
  const playback = useSonoraStore((s) => s.playback);
  const visualizer = useSonoraStore((s) => s.visualizer);
  const setVisualizer = useSonoraStore((s) => s.setVisualizer);
  const showLyricsPanel = useSonoraStore((s) => s.showLyricsPanel);
  const setShowLyricsPanel = useSonoraStore((s) => s.setShowLyricsPanel);
  const windowState = useSonoraStore((s) => s.windowState);
  const hudVisible = useSonoraStore((s) => s.hudVisible);
  const hideControlsInFullscreen = useSonoraStore((s) => s.settings.hideControlsInFullscreen);
  const api = getElectronAPI();

  const track = playback.track;
  const hideInFullscreen =
    windowState.isFullScreen && hideControlsInFullscreen && !hudVisible;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: hideInFullscreen ? 0 : 1, y: hideInFullscreen ? 24 : 0 }}
      exit={{ opacity: 0, y: 20 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-40 w-[min(92vw,900px)] will-change-[transform,opacity] ${
        hideInFullscreen ? 'pointer-events-none' : ''
      }`}
    >
      <div className="glass-surface rounded-[28px] px-5 py-3.5">
        {/* 60fps Smooth Progress Scrubber */}
        <SmoothProgressBar
          durationMs={track?.durationMs ?? 0}
          disabled={!track}
          compact
          showThumb={false}
          onSeek={(targetMs) => onControl('seek', targetMs)}
          fillGradient="linear-gradient(90deg, var(--sonora-primary), var(--sonora-accent))"
          glowShadow="0 0 14px var(--sonora-glow)"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Mini Track Info */}
          <div className="flex items-center gap-3 min-w-0 max-w-[220px]">
            {track?.albumArtUrl ? (
              <img
                src={track.albumArtUrl}
                alt={track.album}
                className="h-10 w-10 rounded-xl object-cover ring-1 ring-white/20 shadow-lg shrink-0"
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
          </div>

          {/* Liquid Glass Transport Controls (40px row) */}
          <GlassButtonGroup aria-label="Dock playback transport" size="md" disabled={!track}>
            <GlassButtonGroup size="md" material="tinted" className="bg-neutral-900 text-white">
              <GlassButtonGroupItem
                aria-label="Previous track"
                onClick={() => onControl('previous')}
                className="px-0"
              >
                <SkipBack className="fill-current" />
              </GlassButtonGroupItem>
            </GlassButtonGroup>
            <GlassButtonGroup size="md" material="tinted" className="bg-violet-600 text-white">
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
            </GlassButtonGroup>
          </GlassButtonGroup>

          {/* Liquid Glass Visualizer Switcher & Quick Toggles */}
          <div className="flex items-center gap-2">
            <div className="hidden sm:block">
              <GlassTabs
                aria-label="Dock visualizer mode"
                size="sm"
                value={visualizer}
                onValueChange={(v) => setVisualizer(v as VisualizerMode)}
                highlightClassName="bg-violet-500/85"
                options={VISUALIZER_OPTIONS}
              />
            </div>

            <GlassButtonGroup
              aria-label="Dock view toggles"
              size="sm"
              material="tinted"
              className="bg-neutral-900 text-white"
            >
              <GlassButtonGroupItem
                aria-label="Toggle Lyrics Panel"
                onClick={() => setShowLyricsPanel(!showLyricsPanel)}
                className={`px-0 ${showLyricsPanel ? 'text-violet-glow' : ''}`}
              >
                <MicVocal />
              </GlassButtonGroupItem>
              <GlassButtonGroupSeparator />
              <GlassButtonGroupItem
                aria-label={windowState.isFullScreen ? 'Exit Fullscreen' : 'Toggle Fullscreen'}
                onClick={() => api?.window.setFullScreen(!windowState.isFullScreen)}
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
