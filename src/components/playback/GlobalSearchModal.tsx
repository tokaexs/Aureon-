import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ListMusic, Play, Plus, Search, X } from 'lucide-react';
import { GlassCard } from '@/components/liquid-glass/glass-card';
import { toast } from '@/components/liquid-glass/glass-toast';
import { getElectronAPI } from '@/services/electronBridge';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { modalVariants, overlayTransition, pageTransition } from '@/utils/motion';

export function GlobalSearchModal() {
  const api = getElectronAPI();
  const searchOpen = useCleflyricStore((s) => s.searchOpen);
  const setSearchOpen = useCleflyricStore((s) => s.setSearchOpen);
  const playlists = useCleflyricStore((s) => s.playlists);
  const knownTracks = useCleflyricStore((s) => s.knownTracks);
  const activeProvider = useCleflyricStore((s) => s.activeProvider);
  const enqueueTrack = useCleflyricStore((s) => s.enqueueTrack);
  const setSelectedPlaylistId = useCleflyricStore((s) => s.setSelectedPlaylistId);
  const setRoute = useCleflyricStore((s) => s.setRoute);

  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!searchOpen) {
      setQuery('');
      return;
    }
    const id = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(id);
  }, [searchOpen]);

  const allTracks = useMemo(() => Object.values(knownTracks), [knownTracks]);
  const q = query.trim().toLowerCase();

  const matchingTracks = useMemo(() => {
    if (!q) return allTracks;
    return allTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q),
    );
  }, [allTracks, q]);

  const matchingPlaylists = useMemo(() => {
    if (!q) return playlists.slice(0, 6);
    return playlists.filter(
      (p) =>
        p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q),
    );
  }, [playlists, q]);

  const handlePlayTrack = async (uri: string) => {
    if (!api) {
      toast.info('Connect Spotify or YouTube Music to play tracks');
      return;
    }
    const providerApi = activeProvider === 'ytmusic' ? api.ytmusic : api.spotify;
    const res = await providerApi.controlPlayback('play', undefined, uri);
    if (!res.ok && res.error) {
      toast.error('Playback error', { description: res.error });
    } else {
      setSearchOpen(false);
      setRoute('now-playing');
    }
  };

  return (
    <AnimatePresence>
      {searchOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={overlayTransition}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 backdrop-blur-md px-4 pt-20"
          onClick={() => setSearchOpen(false)}
        >
          <motion.div
            variants={modalVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={pageTransition}
            className="w-full max-w-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <GlassCard className="overflow-hidden border border-white/15 p-0 shadow-2xl">
              <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3.5">
                <Search className="h-4 w-4 text-white/55 shrink-0" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setSearchOpen(false);
                  }}
                  placeholder="Search loaded tracks, artists, albums, or playlists..."
                  aria-label="Global search"
                  className="w-full bg-transparent text-sm text-white placeholder:text-white/40 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setSearchOpen(false)}
                  aria-label="Close search"
                  className="rounded-lg p-1 text-white/50 hover:bg-white/10 hover:text-white transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="max-h-[60vh] overflow-y-auto p-4 space-y-5">
                <div>
                  <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-white/45">
                    Tracks ({matchingTracks.length})
                  </p>
                  {matchingTracks.length === 0 ? (
                    <p className="px-2 py-3 text-xs text-white/50">
                      {allTracks.length === 0
                        ? 'Connect Spotify or YouTube Music and play or open a playlist to populate tracks.'
                        : 'No matching tracks found.'}
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {matchingTracks.map((t) => (
                        <div
                          key={t.id}
                          className="group flex items-center justify-between gap-3 rounded-xl px-2.5 py-2 hover:bg-white/[0.06] transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => void handlePlayTrack(t.uri)}
                            className="flex min-w-0 flex-1 items-center gap-3 text-left"
                          >
                            {t.albumArtUrl ? (
                              <img
                                src={t.albumArtUrl}
                                alt={t.album}
                                className="h-9 w-9 rounded-lg object-cover ring-1 ring-white/10 shrink-0"
                              />
                            ) : (
                              <div className="h-9 w-9 rounded-lg bg-white/10 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-white">{t.title}</p>
                              <p className="truncate text-xs text-white/55">
                                {t.artist} &bull; {t.album}
                              </p>
                            </div>
                          </button>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                enqueueTrack(t.id);
                                toast.success('Added to queue', { description: t.title });
                              }}
                              title="Add to queue"
                              aria-label={`Add ${t.title} to queue`}
                              className="rounded-lg p-1.5 text-white/55 hover:bg-white/10 hover:text-white transition-colors"
                            >
                              <Plus className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handlePlayTrack(t.uri)}
                              title="Play track"
                              aria-label={`Play ${t.title}`}
                              className="rounded-lg bg-white/10 p-1.5 text-white hover:bg-violet-500/80 transition-colors"
                            >
                              <Play className="h-3.5 w-3.5 fill-current" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {matchingPlaylists.length > 0 && (
                  <div>
                    <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-white/45">
                      Playlists ({matchingPlaylists.length})
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {matchingPlaylists.map((pl) => (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => {
                            setSelectedPlaylistId(pl.id);
                            setRoute('playlists');
                            setSearchOpen(false);
                          }}
                          className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-left hover:bg-white/[0.08] transition-colors"
                        >
                          <ListMusic className="h-4 w-4 text-violet-glow shrink-0" />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-white">{pl.name}</p>
                            <p className="truncate text-xs text-white/50">
                              {pl.totalTracks ?? pl.trackIds.length} tracks
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </GlassCard>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
