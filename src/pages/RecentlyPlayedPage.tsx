import { motion } from 'framer-motion';
import { Clock, Disc3, Play } from 'lucide-react';
import { RecentlyPlayedItem } from '@/types/sonora';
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
    <section className="relative z-10 h-full w-full overflow-y-auto px-6 md:px-20 pt-8 pb-36">
      <div className="mx-auto max-w-6xl">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.3em] text-violet-glow mb-2">
              Listening History
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-white">
              Recently Played
            </h2>
          </div>
          <span className="text-xs text-white/50">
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
            <h3 className="font-display text-lg font-semibold text-white mb-1">
              No Listening History Yet
            </h3>
            <p className="text-sm text-white/55">
              Connect Spotify or explore Demo Mode to see your artwork-focused listening timeline.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {items.map((item, idx) => (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                whileHover={{ y: -4 }}
                whileTap={{ scale: 0.98 }}
                transition={{
                  delay: Math.min(idx * 0.03, 0.28),
                  duration: 0.34,
                  ease: [0.22, 1, 0.36, 1],
                }}
                onClick={() => onPlayTrack(item)}
                className="group cursor-pointer rounded-3xl glass-surface p-4 transition-[border-color,box-shadow] duration-250 hover:border-white/25 will-change-transform"
              >
                <div className="relative aspect-square overflow-hidden rounded-2xl mb-4 bg-white/5">
                  {item.track.albumArtUrl ? (
                    <img
                      src={item.track.albumArtUrl}
                      alt={item.track.album}
                      className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <Disc3 className="h-10 w-10 text-white/25" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity duration-250 flex items-center justify-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-void shadow-xl scale-90 group-hover:scale-100 transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]">
                      <Play className="h-5 w-5 fill-current translate-x-0.5" />
                    </div>
                  </div>
                </div>

                <h3 className="truncate font-semibold text-white text-sm mb-0.5">
                  {item.track.title}
                </h3>
                <p className="truncate text-xs text-white/60 mb-3">{item.track.artist}</p>

                <div className="flex items-center justify-between text-[11px] text-white/45 border-t border-white/8 pt-2.5">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {formatRelativeTime(item.playedAt)}
                  </span>
                  <span className="font-mono">{formatDuration(item.track.durationMs)}</span>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
