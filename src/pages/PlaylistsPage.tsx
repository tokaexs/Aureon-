import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { ArrowDown, ArrowUp, Clock, Heart, ListMusic, Play, Plus, Shuffle, Trash2, X } from 'lucide-react';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import { toast } from '@/components/liquid-glass/glass-toast';
import { getElectronAPI } from '@/services/electronBridge';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { CleflyricPlaylist, TrackMetadata } from '@/types/cleflyric';
import { formatDuration } from '@/utils/format';

const FAVORITES_ID = '__favorites__';

export function PlaylistsPage() {
  const api = getElectronAPI();
  const playlists = useCleflyricStore((s) => s.playlists);
  const knownTracks = useCleflyricStore((s) => s.knownTracks);
  const registerTracks = useCleflyricStore((s) => s.registerTracks);
  const setPlaylistTrackIds = useCleflyricStore((s) => s.setPlaylistTrackIds);
  const connectionStatus = useCleflyricStore((s) => s.connectionStatus);
  const activeProvider = useCleflyricStore((s) => s.activeProvider);
  const setRoute = useCleflyricStore((s) => s.setRoute);
  const selectedPlaylistId = useCleflyricStore((s) => s.selectedPlaylistId);
  const setSelectedPlaylistId = useCleflyricStore((s) => s.setSelectedPlaylistId);
  const openCreatePlaylist = useCleflyricStore((s) => s.openCreatePlaylist);
  const setOpenCreatePlaylist = useCleflyricStore((s) => s.setOpenCreatePlaylist);
  const createPlaylist = useCleflyricStore((s) => s.createPlaylist);
  const deletePlaylist = useCleflyricStore((s) => s.deletePlaylist);
  const toggleTrackInPlaylist = useCleflyricStore((s) => s.toggleTrackInPlaylist);
  const moveTrackInPlaylist = useCleflyricStore((s) => s.moveTrackInPlaylist);
  const likedTrackIds = useCleflyricStore((s) => s.likedTrackIds);
  const toggleLikeTrack = useCleflyricStore((s) => s.toggleLikeTrack);
  const setShuffleOn = useCleflyricStore((s) => s.setShuffleOn);
  const currentTrackId = useCleflyricStore((s) => s.playback.track?.id);
  const isPlaying = useCleflyricStore((s) => s.playback.isPlaying);

  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [pickedIds, setPickedIds] = useState<string[]>([]);

  useEffect(() => {
    if (!selectedPlaylistId && playlists.length > 0) {
      setSelectedPlaylistId(playlists[0].id);
    }
  }, [playlists, selectedPlaylistId, setSelectedPlaylistId]);

  const allKnownTracks = useMemo(() => Object.values(knownTracks), [knownTracks]);

  const favoriteTrackIds = useMemo(
    () => allKnownTracks.filter((t) => likedTrackIds[t.id]).map((t) => t.id),
    [allKnownTracks, likedTrackIds]
  );

  const favoritesPlaylist: CleflyricPlaylist = useMemo(
    () => ({
      id: FAVORITES_ID,
      name: 'Liked Tracks',
      description: 'Tracks you have hearted while listening in CLEFLYRIC.',
      trackIds: favoriteTrackIds,
    }),
    [favoriteTrackIds]
  );

  const activePlaylist =
    selectedPlaylistId === FAVORITES_ID
      ? favoritesPlaylist
      : playlists.find((p) => p.id === selectedPlaylistId) || playlists[0] || favoritesPlaylist;

  const isSpotifyPlaylist = Boolean(activePlaylist.spotifyUri);

  const spotifyTracksQuery = useQuery({
    queryKey: ['spotify-playlist-tracks', activePlaylist.id, connectionStatus.connected],
    queryFn: async () => {
      if (!api || !connectionStatus.connected || !isSpotifyPlaylist) return [];
      return api.spotify.getPlaylistTracks(activePlaylist.id, 1000);
    },
    enabled: Boolean(api && connectionStatus.connected && isSpotifyPlaylist),
    staleTime: 120_000,
    retry: 1,
  });

  useEffect(() => {
    if (spotifyTracksQuery.data && spotifyTracksQuery.data.length > 0) {
      registerTracks(spotifyTracksQuery.data);
      setPlaylistTrackIds(
        activePlaylist.id,
        spotifyTracksQuery.data.map((t) => t.id)
      );
    }
  }, [spotifyTracksQuery.data, activePlaylist.id, registerTracks, setPlaylistTrackIds]);

  const activeTracks = useMemo(
    () =>
      activePlaylist.trackIds
        .map((id) => knownTracks[id])
        .filter((t): t is TrackMetadata => Boolean(t)),
    [activePlaylist.trackIds, knownTracks]
  );

  const totalDurationMs = useMemo(
    () => activeTracks.reduce((sum, t) => sum + t.durationMs, 0),
    [activeTracks]
  );

  const playRemoteUri = async (uri: string, navigate = true) => {
    if (!api) {
      toast.info('Connect Spotify or YouTube Music to play tracks');
      return;
    }
    const providerApi = activeProvider === 'ytmusic' ? api.ytmusic : api.spotify;
    const res = await providerApi.controlPlayback('play', undefined, uri);
    if (!res.ok && res.error) {
      toast.error('Playback error', { description: res.error });
    } else if (navigate) {
      setRoute('now-playing');
    }
  };

  const handlePlayMix = (shuffled = false) => {
    setShuffleOn(shuffled);
    if (activePlaylist.spotifyUri && api && connectionStatus.connected) {
      void api.spotify.controlPlayback('shuffle', shuffled ? 1 : 0);
      void playRemoteUri(activePlaylist.spotifyUri, true);
      return;
    }
    if (activeTracks.length === 0) {
      toast.info('No tracks in this playlist yet');
      return;
    }
    const startTrack = shuffled
      ? activeTracks[Math.floor(Math.random() * activeTracks.length)]
      : activeTracks[0];
    void playRemoteUri(startTrack.uri, true);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) {
      toast.error('Please enter a playlist name');
      return;
    }
    const created = createPlaylist(newTitle, newDesc, pickedIds);
    setNewTitle('');
    setNewDesc('');
    setPickedIds([]);
    toast.success(`Created "${created.name}"`);
  };

  return (
    <section className="relative z-10 h-full w-full overflow-x-hidden overflow-y-auto px-4 sm:px-6 lg:px-10 pt-5 pb-44">
      <div className="mx-auto max-w-6xl space-y-5 min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.3em] text-violet-glow mb-2">
              Curated Mixes
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">Playlists</h1>
          </div>
          <GlassButton
            size="md"
            material="tinted"
            className="bg-violet-600 text-white"
            icon={openCreatePlaylist ? <X /> : <Plus />}
            iconPosition="start"
            onClick={() => setOpenCreatePlaylist(!openCreatePlaylist)}
          >
            {openCreatePlaylist ? 'Close Builder' : 'New Playlist'}
          </GlassButton>
        </div>

        {/* Create Playlist Form */}
        {openCreatePlaylist && (
          <motion.form
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            onSubmit={handleCreateSubmit}
            className="glass-surface rounded-3xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-white">Create New Playlist</h2>
              <button
                type="button"
                onClick={() => setOpenCreatePlaylist(false)}
                aria-label="Cancel playlist creation"
                className="rounded-lg p-1.5 text-white/55 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="pl-name" className="block text-xs text-white/65 mb-1.5">
                  Playlist Name
                </label>
                <input
                  id="pl-name"
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Midnight Synthwave"
                  className="w-full rounded-xl border border-white/12 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-white/35 focus:border-violet-electric focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="pl-desc" className="block text-xs text-white/65 mb-1.5">
                  Description
                </label>
                <input
                  id="pl-desc"
                  type="text"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Mood or theme for this mix"
                  className="w-full rounded-xl border border-white/12 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-white/35 focus:border-violet-electric focus:outline-none"
                />
              </div>
            </div>
            <div>
              <div className="text-xs text-white/65 mb-2">Select Tracks ({pickedIds.length} selected)</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {allKnownTracks.map((t) => {
                  const selected = pickedIds.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() =>
                        setPickedIds((prev) =>
                          prev.includes(t.id) ? prev.filter((id) => id !== t.id) : [...prev, t.id]
                        )
                      }
                      className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors ${
                        selected
                          ? 'border-violet-400/50 bg-violet-600/20 text-white'
                          : 'border-white/10 bg-white/[0.03] text-white/65 hover:bg-white/[0.06]'
                      }`}
                    >
                      <img src={t.albumArtUrl} alt={t.album} className="h-8 w-8 rounded-lg object-cover shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold">{t.title}</div>
                        <div className="truncate text-[11px] text-white/50">{t.artist}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <GlassButton size="sm" material="clear" onClick={() => setOpenCreatePlaylist(false)}>
                Cancel
              </GlassButton>
              <GlassButton type="submit" size="sm" material="tinted" className="bg-violet-600 text-white">
                Create Playlist
              </GlassButton>
            </div>
          </motion.form>
        )}

        {/* Two-Column Playlists Layout */}
        <div className="grid grid-cols-1 xl:grid-cols-[260px_minmax(0,1fr)] gap-5 items-start min-w-0">
          {/* Left: Playlist Selector */}
          <div className="glass-surface rounded-3xl p-3 space-y-1.5 min-w-0 max-h-[260px] xl:max-h-none overflow-y-auto">
            <button
              type="button"
              onClick={() => setSelectedPlaylistId(FAVORITES_ID)}
              className={`flex w-full items-center gap-3 rounded-2xl p-2.5 text-left transition-colors ${
                activePlaylist.id === FAVORITES_ID
                  ? 'bg-violet-600/25 border border-violet-400/35 text-white'
                  : 'border border-transparent text-white/75 hover:bg-white/[0.05]'
              }`}
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 shrink-0">
                <Heart className="h-5 w-5 fill-current" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold">Liked Tracks</div>
                <div className="text-[11px] text-white/50">
                  {favoriteTrackIds.length} {favoriteTrackIds.length === 1 ? 'track' : 'tracks'}
                </div>
              </div>
            </button>

            <div className="my-2 border-t border-white/[0.08]" />

            {playlists.map((pl) => {
              const firstTrack = knownTracks[pl.trackIds[0]];
              const thumbUrl = pl.imageUrl || firstTrack?.albumArtUrl;
              const count = pl.totalTracks ?? pl.trackIds.length;
              const active = activePlaylist.id === pl.id;
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => setSelectedPlaylistId(pl.id)}
                  className={`flex w-full items-center gap-3 rounded-2xl p-2.5 text-left transition-colors ${
                    active
                      ? 'bg-violet-600/25 border border-violet-400/35 text-white'
                      : 'border border-transparent text-white/75 hover:bg-white/[0.05]'
                  }`}
                >
                  {thumbUrl ? (
                    <img
                      src={thumbUrl}
                      alt={pl.name}
                      className="h-11 w-11 rounded-xl object-cover ring-1 ring-white/15 shrink-0"
                    />
                  ) : (
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/5 shrink-0">
                      <ListMusic className="h-5 w-5 text-white/40" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{pl.name}</div>
                    <div className="text-[11px] text-white/50">
                      {count} {count === 1 ? 'track' : 'tracks'}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Selected Playlist Detail & Track List */}
          <div className="glass-surface rounded-3xl p-4 sm:p-6 space-y-5 min-w-0 overflow-hidden">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.08] pb-5">
              <div className="flex items-center gap-4 min-w-0 flex-1 basis-[240px]">
                {activePlaylist.imageUrl || activeTracks[0]?.albumArtUrl ? (
                  <img
                    src={activePlaylist.imageUrl || activeTracks[0]?.albumArtUrl}
                    alt={activePlaylist.name}
                    className="h-20 w-20 rounded-2xl object-cover ring-1 ring-white/15 shrink-0"
                  />
                ) : (
                  <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-white/[0.06] border border-white/10 shrink-0">
                    <ListMusic className="h-8 w-8 text-violet-glow/70" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.22em] text-violet-glow mb-1">
                    {activePlaylist.spotifyUri
                      ? `Spotify Playlist • ${activePlaylist.ownerName || 'Spotify'}`
                      : activePlaylist.isCustom
                        ? 'Custom Playlist'
                        : 'Liked Tracks'}
                  </div>
                  <h2 className="font-display text-2xl font-bold text-white truncate">
                    {activePlaylist.name}
                  </h2>
                  <p className="mt-1 text-xs text-white/60 max-w-lg">{activePlaylist.description}</p>
                  <div className="mt-2 flex items-center gap-3 text-[11px] text-white/50">
                    <span>
                      {activeTracks.length} {activeTracks.length === 1 ? 'track' : 'tracks'}
                    </span>
                    <span>&bull;</span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Clock className="h-3 w-3" />
                      {formatDuration(totalDurationMs)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <GlassButton
                  size="md"
                  material="tinted"
                  className="bg-violet-600 text-white"
                  icon={<Play className="fill-current" />}
                  iconPosition="start"
                  disabled={activeTracks.length === 0 && !activePlaylist.spotifyUri}
                  onClick={() => handlePlayMix(false)}
                >
                  Play Mix
                </GlassButton>
                <GlassButton
                  size="md"
                  material="clear"
                  icon={<Shuffle />}
                  iconPosition="start"
                  disabled={activeTracks.length === 0 && !activePlaylist.spotifyUri}
                  onClick={() => handlePlayMix(true)}
                >
                  Shuffle
                </GlassButton>
                {activePlaylist.isCustom && (
                  <GlassButton
                    size="md"
                    material="clear"
                    aria-label={`Delete ${activePlaylist.name}`}
                    className="text-rose-300 hover:bg-rose-500/20"
                    onClick={() => {
                      deletePlaylist(activePlaylist.id);
                      toast.info(`Deleted "${activePlaylist.name}"`);
                    }}
                  >
                    <Trash2 />
                  </GlassButton>
                )}
              </div>
            </div>

            {spotifyTracksQuery.isLoading ? (
              <div className="py-12 text-center text-xs text-white/55">Loading Spotify playlist tracks...</div>
            ) : spotifyTracksQuery.isError ? (
              <div className="py-12 text-center space-y-3">
                <p className="text-sm font-medium text-white/80">Could not load Spotify playlist tracks</p>
                <p className="text-xs text-white/55 max-w-md mx-auto">
                  {spotifyTracksQuery.error instanceof Error
                    ? spotifyTracksQuery.error.message
                    : 'Reconnect Spotify in Connect Music to grant playlist read access.'}
                </p>
                <div className="flex items-center justify-center gap-2">
                  {activePlaylist.spotifyUri && (
                    <GlassButton size="sm" material="tinted" className="bg-violet-600 text-white" onClick={() => handlePlayMix(false)}>
                      Play on Spotify
                    </GlassButton>
                  )}
                  <GlassButton size="sm" material="clear" onClick={() => setRoute('connect')}>
                    Reconnect Spotify
                  </GlassButton>
                </div>
              </div>
            ) : activeTracks.length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <Heart className="mx-auto h-9 w-9 text-white/20 mb-2" />
                <p className="text-sm font-medium text-white/80">
                  {!connectionStatus.connected
                    ? 'Connect Spotify to view your Spotify playlists'
                    : `No tracks in ${activePlaylist.name}`}
                </p>
                <p className="text-xs text-white/50">
                  {!connectionStatus.connected
                    ? 'Authorize Spotify in Connect Music to browse and play your playlists.'
                    : 'Tap the heart icon on any track to save it to your Liked Tracks mix.'}
                </p>
                {!connectionStatus.connected && (
                  <GlassButton size="sm" material="tinted" className="bg-violet-600 text-white" onClick={() => setRoute('connect')}>
                    Connect Spotify
                  </GlassButton>
                )}
              </div>
            ) : (
              <div className="space-y-1.5">
                {activeTracks.map((track, index) => {
                  const isCurrent = currentTrackId === track.id;
                  const liked = Boolean(likedTrackIds[track.id]);
                  return (
                    <div
                      key={track.id}
                      className={`group flex items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors ${
                        isCurrent
                          ? 'bg-violet-600/20 border border-violet-400/30'
                          : 'border border-transparent hover:bg-white/[0.05]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void playRemoteUri(track.uri, true)}
                        className="flex flex-1 min-w-0 items-center gap-3 text-left"
                      >
                        <span className="w-5 text-center font-mono text-xs text-white/45 shrink-0">
                          {isCurrent && isPlaying ? '▶' : index + 1}
                        </span>
                        <img
                          src={track.albumArtUrl}
                          alt={track.album}
                          className="h-10 w-10 rounded-xl object-cover ring-1 ring-white/15 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold text-white">
                            {track.title}
                          </div>
                          <div className="truncate text-xs text-white/55">
                            {track.artist} &bull; {track.album}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleLikeTrack(track.id)}
                        aria-label={liked ? `Remove ${track.title} from favorites` : `Add ${track.title} to favorites`}
                        className={`rounded-full p-2 transition-colors ${
                          liked ? 'text-emerald-400' : 'text-white/40 hover:text-white'
                        }`}
                      >
                        <Heart className={`h-4 w-4 ${liked ? 'fill-current' : ''}`} />
                      </button>

                      {activePlaylist.id !== FAVORITES_ID && (
                        <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100">
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() => moveTrackInPlaylist(activePlaylist.id, index, index - 1)}
                            aria-label={`Move ${track.title} up`}
                            className="rounded-lg p-1.5 text-white/45 hover:bg-white/10 hover:text-white disabled:opacity-25 transition-colors"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={index === activeTracks.length - 1}
                            onClick={() => moveTrackInPlaylist(activePlaylist.id, index, index + 1)}
                            aria-label={`Move ${track.title} down`}
                            className="rounded-lg p-1.5 text-white/45 hover:bg-white/10 hover:text-white disabled:opacity-25 transition-colors"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          {activePlaylist.isCustom && (
                            <button
                              type="button"
                              onClick={() => toggleTrackInPlaylist(activePlaylist.id, track.id)}
                              aria-label={`Remove ${track.title} from ${activePlaylist.name}`}
                              className="rounded-lg p-1.5 text-rose-300/70 hover:bg-rose-500/20 hover:text-rose-200 transition-colors"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      )}

                      <span className="w-12 text-right font-mono text-xs text-white/50 tabular-nums shrink-0">
                        {formatDuration(track.durationMs)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {activePlaylist.isCustom && (
              <div className="border-t border-white/[0.08] pt-4">
                <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-white/45">
                  Add Tracks to {activePlaylist.name}
                </p>
                <div className="flex flex-wrap gap-2">
                  {allKnownTracks.filter((t) => !activePlaylist.trackIds.includes(t.id)).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        toggleTrackInPlaylist(activePlaylist.id, t.id);
                        toast.success(`Added ${t.title}`);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-white/75 hover:bg-violet-600/25 hover:text-white transition-colors"
                    >
                      <Plus className="h-3 w-3" />
                      {t.title}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
