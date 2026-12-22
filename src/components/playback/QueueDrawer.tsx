import { useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ListOrdered, Play, X } from 'lucide-react';
import { GlassCard } from '@/components/liquid-glass/glass-card';
import { toast } from '@/components/liquid-glass/glass-toast';
import { getElectronAPI } from '@/services/electronBridge';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { TrackMetadata } from '@/types/cleflyric';
import { formatDuration } from '@/utils/format';
import { drawerTransition, drawerVariants, overlayTransition } from '@/utils/motion';

export function QueueDrawer() {
  const api = getElectronAPI();
  const queueOpen = useCleflyricStore((s) => s.queueOpen);
  const setQueueOpen = useCleflyricStore((s) => s.setQueueOpen);
  const activeQueueTrackIds = useCleflyricStore((s) => s.activeQueueTrackIds);
  const knownTracks = useCleflyricStore((s) => s.knownTracks);
  const activeProvider = useCleflyricStore((s) => s.activeProvider);
  const currentTrack = useCleflyricStore((s) => s.playback.track);

  const queueTracks = useMemo(() => {
    const ids = activeQueueTrackIds ?? Object.keys(knownTracks);
    return ids.map((id) => knownTracks[id]).filter((t): t is TrackMetadata => Boolean(t));
  }, [activeQueueTrackIds, knownTracks]);

  const handlePlayTrack = async (uri: string) => {
    if (!api) {
      toast.info('Connect Spotify or YouTube Music to play tracks');
      return;
    }
    const providerApi = activeProvider === 'ytmusic' ? api.ytmusic : api.spotify;
    const res = await providerApi.controlPlayback('play', undefined, uri);
    if (!res.ok && res.error) {
      toast.error('Playback error', { description: res.error });
    }
  };

  return (
    <AnimatePresence>
      {queueOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={overlayTransition}
            onClick={() => setQueueOpen(false)}
            className="fixed inset-0 z-40 bg-black/35 backdrop-blur-[2px]"
            aria-hidden="true"
          />
          <motion.aside
            variants={drawerVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={drawerTransition}
            className="fixed right-3 sm:right-4 top-16 bottom-4 sm:top-20 sm:bottom-28 z-50 w-[min(340px,calc(100vw-1.5rem))]"
            aria-label="Up Next Queue"
          >
          <GlassCard className="flex h-full flex-col overflow-hidden border border-white/15 p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ListOrdered className="h-4 w-4 text-violet-glow" />
                <h2 className="font-display text-sm font-semibold text-white">Up Next Queue</h2>
              </div>
              <button
                type="button"
                onClick={() => setQueueOpen(false)}
                aria-label="Close queue"
                className="rounded-lg p-1 text-white/55 hover:bg-white/10 hover:text-white transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {currentTrack && (
              <div className="mb-3 rounded-xl border border-violet-400/25 bg-violet-500/10 p-2.5">
                <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-violet-200/75">
                  Now Playing
                </p>
                <div className="flex items-center gap-2.5">
                  {currentTrack.albumArtUrl ? (
                    <img
                      src={currentTrack.albumArtUrl}
                      alt={currentTrack.album}
                      className="h-9 w-9 rounded-lg object-cover shrink-0"
                    />
                  ) : (
                    <div className="h-9 w-9 rounded-lg bg-white/10 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-white">{currentTrack.title}</p>
                    <p className="truncate text-[11px] text-white/60">{currentTrack.artist}</p>
                  </div>
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto space-y-1 pr-1">
              {queueTracks.length === 0 ? (
                <p className="px-2 py-6 text-center text-xs text-white/50">
                  Play tracks or open a Spotify playlist to populate your queue.
                </p>
              ) : (
                queueTracks.map((t, idx) => {
                  const isCurrent = currentTrack?.id === t.id;
                  return (
                    <button
                      key={`${t.id}-${idx}`}
                      type="button"
                      onClick={() => void handlePlayTrack(t.uri)}
                      className={`group flex w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
                        isCurrent
                          ? 'bg-white/10 text-white'
                          : 'text-white/80 hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="w-4 text-center text-[11px] text-white/40">
                          {isCurrent ? <Play className="h-3 w-3 inline fill-current text-violet-glow" /> : idx + 1}
                        </span>
                        {t.albumArtUrl ? (
                          <img
                            src={t.albumArtUrl}
                            alt={t.album}
                            className="h-8 w-8 rounded-md object-cover shrink-0"
                          />
                        ) : (
                          <div className="h-8 w-8 rounded-md bg-white/10 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium">{t.title}</p>
                          <p className="truncate text-[11px] text-white/50">{t.artist}</p>
                        </div>
                      </div>
                      <span className="shrink-0 font-mono tabular-nums text-[11px] text-white/40">
                        {formatDuration(t.durationMs)}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </GlassCard>
        </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
