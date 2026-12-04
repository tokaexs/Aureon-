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
import { getElectronAPI } from '@/services/electronBridge';
import { useSonoraStore } from '@/store/useSonoraStore';
import { VisualizerMode } from '@/types/sonora';
import { formatDuration } from '@/utils/format';

interface PlaybackDockProps {
  progressMs: number;
  onControl: (action: 'play' | 'pause' | 'next' | 'previous' | 'seek', value?: number) => void;
  controlError?: string | null;
}

const VISUALIZER_PILLS: Array<{ id: VisualizerMode; label: string }> = [
  { id: 'ambient', label: 'Ambient' },
  { id: 'party', label: 'Party' },
  { id: 'lyrics', label: 'Lyrics' },
  { id: 'universe', label: '3D Universe' },
];

export function PlaybackDock({ progressMs, onControl, controlError }: PlaybackDockProps) {
  const playback = useSonoraStore((s) => s.playback);
  const visualizer = useSonoraStore((s) => s.visualizer);
  const setVisualizer = useSonoraStore((s) => s.setVisualizer);
  const showLyricsPanel = useSonoraStore((s) => s.showLyricsPanel);
  const setShowLyricsPanel = useSonoraStore((s) => s.setShowLyricsPanel);
  const windowState = useSonoraStore((s) => s.windowState);
  const hudVisible = useSonoraStore((s) => s.hudVisible);
  const settings = useSonoraStore((s) => s.settings);
  const api = getElectronAPI();

  const track = playback.track;
  const duration = track?.durationMs || 1;
  const pct = Math.min(100, Math.max(0, (progressMs / duration) * 100));

  const hideInFullscreen =
    windowState.isFullScreen && settings.hideControlsInFullscreen && !hudVisible;

  return (
    <div
      className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-40 w-[min(92vw,880px)] transition-all duration-500 ease-out ${
        hideInFullscreen ? 'translate-y-8 opacity-0 pointer-events-none' : 'translate-y-0 opacity-100'
      }`}
    >
      {controlError && (
        <div className="mb-2.5 mx-auto w-fit rounded-full border border-amber-400/30 bg-amber-500/15 px-4 py-1 text-xs text-amber-200 backdrop-blur-md">
          {controlError}
        </div>
      )}

      <div className="glass-surface rounded-[28px] px-5 py-3.5">
        {/* Progress Scrubber */}
        <div className="mb-3 flex items-center gap-3 text-[11px] font-mono text-white/50">
          <span className="w-10 text-right tabular-nums">{formatDuration(progressMs)}</span>
          <div
            className="group relative h-1.5 flex-1 cursor-pointer rounded-full bg-white/10 overflow-hidden transition-all hover:h-2"
            onClick={(e) => {
              if (!track) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
              onControl('seek', Math.round(ratio * track.durationMs));
            }}
          >
            <div
              className="h-full rounded-full transition-[width] duration-200 ease-linear"
              style={{
                width: `${pct}%`,
                background:
                  'linear-gradient(90deg, var(--sonora-primary), var(--sonora-accent))',
                boxShadow: '0 0 14px var(--sonora-glow)',
              }}
            />
          </div>
          <span className="w-10 tabular-nums">{formatDuration(track?.durationMs ?? 0)}</span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Mini Track Info */}
          <div className="flex items-center gap-3 min-w-0 max-w-[240px]">
            {track?.albumArtUrl ? (
              <img
                src={track.albumArtUrl}
                alt={track.album}
                className="h-10 w-10 rounded-xl object-cover ring-1 ring-white/20 shadow-lg"
              />
            ) : (
              <div className="h-10 w-10 rounded-xl bg-white/5 ring-1 ring-white/10" />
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

          {/* Transport Controls */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onControl('previous')}
              disabled={!track}
              title="Previous"
              className="rounded-full p-2 text-white/65 hover:bg-white/10 hover:text-white active:scale-95 disabled:opacity-30 transition"
            >
              <SkipBack className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onControl(playback.isPlaying ? 'pause' : 'play')}
              disabled={!track}
              title={playback.isPlaying ? 'Pause' : 'Play'}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-void hover:scale-105 active:scale-95 disabled:opacity-30 transition shadow-[0_0_28px_rgba(255,255,255,0.3)]"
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
              disabled={!track}
              title="Next"
              className="rounded-full p-2 text-white/65 hover:bg-white/10 hover:text-white active:scale-95 disabled:opacity-30 transition"
            >
              <SkipForward className="h-4 w-4" />
            </button>
          </div>

          {/* Visualizer Switcher & Quick Toggles */}
          <div className="flex items-center gap-1.5">
            <div className="hidden sm:flex items-center rounded-full bg-white/[0.04] p-1 border border-white/10">
              {VISUALIZER_PILLS.map((pill) => {
                const active = visualizer === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setVisualizer(pill.id)}
                    className={`relative rounded-full px-3.5 py-1 text-xs font-medium transition-colors ${
                      active ? 'text-white' : 'text-white/50 hover:text-white/90'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="viz-active-pill"
                        transition={{ type: 'spring', stiffness: 350, damping: 30 }}
                        className="absolute inset-0 rounded-full bg-white/14 border border-white/15 shadow-[0_0_16px_var(--sonora-glow)]"
                      />
                    )}
                    <span className="relative z-10">{pill.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setShowLyricsPanel(!showLyricsPanel)}
              title="Toggle Lyrics & Info Panel"
              className={`rounded-full p-2 transition ${
                showLyricsPanel
                  ? 'bg-violet-electric/25 text-violet-glow ring-1 ring-violet-electric/40'
                  : 'text-white/60 hover:bg-white/10 hover:text-white'
              }`}
            >
              <MicVocal className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => api?.window.setFullScreen(!windowState.isFullScreen)}
              title="Toggle Fullscreen (F)"
              className="rounded-full p-2 text-white/60 hover:bg-white/10 hover:text-white transition"
            >
              {windowState.isFullScreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
