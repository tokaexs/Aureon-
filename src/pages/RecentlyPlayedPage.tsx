import { motion } from 'framer-motion';
import { Clock, Disc3, Play } from 'lucide-react';
import { RecentlyPlayedItem } from '@/types/cleflyric';
import { formatDuration, formatRelativeTime } from '@/utils/format';

interface RecentlyPlayedPageProps {
  items: RecentlyPlayedItem[];
  isLoading: boolean;
  onPlayTrack: (item: RecentlyPlayedItem) => void;
}

export function RecentlyPlayedPage({
  items,
  isLoading,
  onPlayTrack,
}: RecentlyPlayedPageProps) {
  return (
    <section className="relative z-10 h-full w-full overflow-x-hidden overflow-y-auto px-4 sm:px-6 lg:px-10 xl:px-16 pt-5 pb-44">
      <div className="mx-auto max-w-6xl">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.3em] text-violet-glow mb-2">
              Listening History
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">
              Recently Played
            </h1>
          </div>
          <span className="text-xs text-white/55">
            {items.length} {items.length === 1 ? 'track' : 'tracks'} captured
          </span>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="aspect-square rounded-3xl bg-white/5 animate-pulse border border-white/10"
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="glass-surface rounded-3xl p-12 text-center">
            <Disc3 className="mx-auto h-10 w-10 text-white/25 mb-3" />
            <h2 className="font-display text-lg font-semibold text-white mb-1">
              No Listening History Yet
            </h2>
            <p className="text-sm text-white/60">
              Connect Spotify or YouTube Music to see your artwork-focused listening timeline.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {items.map((item, idx) => (
              <motion.button
                key={item.id}
                type="button"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                whileHover={{ y: -3 }}
                whileTap={{ scale: 0.985 }}
                transition={{
                  delay: Math.min(idx * 0.03, 0.25),
                  duration: 0.3,
                  ease: [0.22, 1, 0.36, 1],
                }}
                onClick={() => onPlayTrack(item)}
                className="group cursor-pointer rounded-3xl glass-surface p-4 text-left transition-[border-color] duration-200 hover:border-white/22 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 will-change-transform"
              >
                <div className="relative aspect-square overflow-hidden rounded-2xl mb-4 bg-white/5">
                  {item.track.albumArtUrl ? (
                    <img
                      src={item.track.albumArtUrl}
                      alt={item.track.album}
                      className="h-full w-full object-cover transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <Disc3 className="h-10 w-10 text-white/25" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center">
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-violet-600 text-white shadow-lg scale-90 group-hover:scale-100 transition-transform duration-200">
                      <Play className="h-5 w-5 fill-current translate-x-0.5" />
                    </div>
                  </div>
                </div>

                <h2 className="truncate font-semibold text-white text-sm mb-0.5">
                  {item.track.title}
                </h2>
                <p className="truncate text-xs text-white/60 mb-3">{item.track.artist}</p>

                <div className="flex items-center justify-between text-[11px] text-white/50 border-t border-white/[0.08] pt-2.5">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {formatRelativeTime(item.playedAt)}
                  </span>
                  <span className="font-mono tabular-nums">{formatDuration(item.track.durationMs)}</span>
                </div>
              </motion.button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
