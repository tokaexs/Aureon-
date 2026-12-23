import { motion } from 'framer-motion';
import { ArrowRight, Disc3, Flame, Globe2, ListMusic, MicVocal, Sparkles, Star } from 'lucide-react';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import { CleflyricLogo } from '@/components/ui/CleflyricLogo';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { VisualizerMode } from '@/types/cleflyric';

const QUICK_MODES: Array<{ id: VisualizerMode; label: string; subtitle: string; icon: typeof Star }> = [
  { id: 'star', label: 'Star Galaxy', subtitle: 'Beat-reactive constellations & meteors', icon: Star },
  { id: 'universe', label: '3D Universe', subtitle: 'Liquid chrome & monoliths', icon: Globe2 },
  { id: 'party', label: 'Party Vortex', subtitle: 'Neon torus & pulse lights', icon: Flame },
  { id: 'ambient', label: 'Ambient', subtitle: 'Weightless Fresnel spheres', icon: Sparkles },
  { id: 'lyrics', label: 'Lyrics Stage', subtitle: 'Synced editorial typography', icon: MicVocal },
];

export function WelcomePage() {
  const setRoute = useCleflyricStore((s) => s.setRoute);
  const setVisualizer = useCleflyricStore((s) => s.setVisualizer);
  const setSelectedPlaylistId = useCleflyricStore((s) => s.setSelectedPlaylistId);
  const connectionStatus = useCleflyricStore((s) => s.connectionStatus);
  const ytMusicStatus = useCleflyricStore((s) => s.ytMusicStatus);
  const activeProvider = useCleflyricStore((s) => s.activeProvider);
  const playback = useCleflyricStore((s) => s.playback);
  const vibe = useCleflyricStore((s) => s.vibe);
  const playlists = useCleflyricStore((s) => s.playlists);
  const knownTracks = useCleflyricStore((s) => s.knownTracks);

  const connected = connectionStatus.connected || ytMusicStatus.connected;

  if (!connected) {
    return (
      <section className="relative z-10 flex h-full w-full flex-col items-center justify-center px-6 text-center">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(4,4,7,0.62)_0%,rgba(4,4,7,0.30)_48%,transparent_76%)]"
        />

        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-10 max-w-3xl will-change-[transform,opacity]"
        >
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-white/15 bg-[#0d0c16]/80 shadow-[0_0_40px_rgba(139,92,246,0.25)] backdrop-blur-md">
            <CleflyricLogo className="h-10 w-10" label="CLEFLYRIC logo" />
          </div>

          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/15 bg-[#0d0c16]/80 px-4 py-1.5 text-xs font-medium tracking-[0.22em] uppercase text-violet-glow backdrop-blur-md">
            <Sparkles className="h-3.5 w-3.5" />
            Immersive Desktop Music Universe
          </div>

          <h1 className="font-display text-4xl sm:text-6xl md:text-7xl font-extrabold tracking-[0.12em] sm:tracking-[0.15em] text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.9)] mb-4">
            CLEFLYRIC
          </h1>

          <p className="font-display text-sm sm:text-base tracking-[0.36em] uppercase text-violet-200 drop-shadow-[0_2px_12px_rgba(0,0,0,0.9)] mb-5">
            YOUR MUSIC. YOUR VISUAL UNIVERSE.
          </p>

          <p className="mx-auto max-w-xl text-base sm:text-lg text-white/80 font-light leading-relaxed mb-10 drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
            &ldquo;Turn every song into an experience.&rdquo;
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <GlassButton
              size="lg"
              material="tinted"
              className="bg-violet-600 border-violet-400/40 text-white"
              icon={<ArrowRight />}
              onClick={() => setRoute('connect')}
            >
              Connect Spotify or YouTube Music
            </GlassButton>
          </div>
        </motion.div>
      </section>
    );
  }

  const track = playback.track;
  const providerLabel =
    activeProvider === 'ytmusic' && ytMusicStatus.connected ? 'YouTube Music Live' : 'Spotify Live';

  return (
    <section className="relative z-10 h-full w-full overflow-x-hidden overflow-y-auto px-4 sm:px-6 lg:px-10 xl:px-16 pt-5 pb-44">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.28em] text-violet-glow mb-1.5">
              {providerLabel}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">Home</h1>
          </div>
          <GlassButton
            size="md"
            material="tinted"
            className="bg-violet-600 text-white"
            icon={<Disc3 />}
            iconPosition="start"
            onClick={() => setRoute('now-playing')}
          >
            Open Full Stage
          </GlassButton>
        </div>

        {/* Now Playing Hero Card */}
        <div className="glass-surface rounded-3xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0 flex-1 basis-[240px]">
            {track?.albumArtUrl ? (
              <img
                src={track.albumArtUrl}
                alt={track.album}
                className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl object-cover ring-1 ring-white/15 shrink-0"
              />
            ) : (
              <div className="flex h-16 w-16 sm:h-20 sm:w-20 items-center justify-center rounded-2xl bg-white/[0.06] border border-white/10 shrink-0">
                <Disc3 className="h-8 w-8 text-violet-glow/70" />
              </div>
            )}
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-violet-glow mb-1">
                {track ? (playback.isPlaying ? 'Now Playing' : 'Paused') : 'Ready to Play'}
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-white truncate">
                {track ? track.title : 'Start a song on Spotify or YouTube Music'}
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-white/65 truncate">
                {track ? `${track.artist} • ${track.album} • ${vibe.vibeLabel}` : 'CLEFLYRIC syncs automatically with your active playback.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <GlassButton size="sm" material="clear" onClick={() => setRoute('lyrics')}>
              Lyrics
            </GlassButton>
            <GlassButton size="sm" material="tinted" className="bg-white/10 text-white" onClick={() => setRoute('now-playing')}>
              Visualizer Stage
            </GlassButton>
          </div>
        </div>

        {/* Quick Visualizers */}
        <div>
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.22em] text-white/55">
            Jump into a Visualizer
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {QUICK_MODES.map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setVisualizer(m.id);
                    setRoute(m.id === 'lyrics' ? 'lyrics' : 'now-playing');
                  }}
                  className="glass-surface rounded-2xl p-4 text-left hover:border-violet-400/50 transition-colors flex items-start gap-3"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.06] border border-white/10 shrink-0">
                    <Icon className="h-5 w-5 text-violet-glow" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white">{m.label}</div>
                    <div className="text-xs text-white/55 truncate">{m.subtitle}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Quick Playlists */}
        {playlists.length > 0 && (
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-[0.22em] text-white/55">
                Your Playlists
              </h2>
              <button
                type="button"
                onClick={() => setRoute('playlists')}
                className="text-xs text-violet-glow hover:underline"
              >
                View all
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {playlists.slice(0, 6).map((pl) => {
                const thumb = pl.imageUrl || knownTracks[pl.trackIds[0]]?.albumArtUrl;
                const count = pl.totalTracks ?? pl.trackIds.length;
                return (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => {
                      setSelectedPlaylistId(pl.id);
                      setRoute('playlists');
                    }}
                    className="glass-surface rounded-2xl p-3 text-left hover:border-violet-400/50 transition-colors flex items-center gap-3 min-w-0"
                  >
                    {thumb ? (
                      <img src={thumb} alt={pl.name} className="h-12 w-12 rounded-xl object-cover shrink-0" />
                    ) : (
                      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/10 shrink-0">
                        <ListMusic className="h-5 w-5 text-white/50" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-white">{pl.name}</div>
                      <div className="text-xs text-white/55">
                        {count} {count === 1 ? 'track' : 'tracks'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
