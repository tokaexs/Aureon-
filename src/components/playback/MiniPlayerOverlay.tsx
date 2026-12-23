import { AnimatePresence, motion } from 'framer-motion';
import { Maximize2, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { GlassCard } from '@/components/liquid-glass/glass-card';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import type { PlaybackAction } from '@/App';
import { modalVariants, pageTransition } from '@/utils/motion';

interface MiniPlayerOverlayProps {
  onControl: (action: PlaybackAction, value?: number) => void;
}

export function MiniPlayerOverlay({ onControl }: MiniPlayerOverlayProps) {
  const miniPlayer = useCleflyricStore((s) => s.miniPlayer);
  const setMiniPlayer = useCleflyricStore((s) => s.setMiniPlayer);
  const track = useCleflyricStore((s) => s.playback.track);
  const isPlaying = useCleflyricStore((s) => s.playback.isPlaying);
  const vibe = useCleflyricStore((s) => s.vibe);

  return (
    <AnimatePresence>
      {miniPlayer && (
        <motion.div
          variants={modalVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          transition={pageTransition}
          className="fixed bottom-5 right-5 z-50 w-[320px] pointer-events-auto"
        >
          <GlassCard className="border border-white/15 p-3.5 shadow-2xl">
            <div className="flex items-center gap-3">
              {track?.albumArtUrl ? (
                <img
                  src={track.albumArtUrl}
                  alt={track.album}
                  className="h-12 w-12 rounded-xl object-cover ring-1 ring-white/15 shrink-0"
                />
              ) : (
                <div className="h-12 w-12 rounded-xl bg-white/10 shrink-0" />
              )}

              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-white">
                  {track?.title ?? 'No Track Active'}
                </p>
                <p className="truncate text-xs text-white/60">
                  {track ? `${track.artist} • ${vibe.vibeLabel}` : 'Play music to start'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setMiniPlayer(false)}
                title="Expand player"
                aria-label="Exit Mini Player"
                className="rounded-lg p-1.5 text-white/60 hover:bg-white/10 hover:text-white transition-colors"
              >
                <Maximize2 className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 flex items-center justify-center gap-3">
              <button
                type="button"
                aria-label="Previous track"
                onClick={() => onControl('previous')}
                className="rounded-full p-2 text-white/75 hover:bg-white/10 hover:text-white transition-colors"
              >
                <SkipBack className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label={isPlaying ? 'Pause' : 'Play'}
                onClick={() => onControl(isPlaying ? 'pause' : 'play')}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-rose-500 text-white shadow-lg hover:bg-rose-400 transition-colors"
              >
                {isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current ml-0.5" />}
              </button>
              <button
                type="button"
                aria-label="Next track"
                onClick={() => onControl('next')}
                className="rounded-full p-2 text-white/75 hover:bg-white/10 hover:text-white transition-colors"
              >
                <SkipForward className="h-4 w-4" />
              </button>
            </div>
          </GlassCard>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
