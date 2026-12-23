import { memo, useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { resolveHogwartsHouse } from '@/utils/hogwartsHouses';
import { useSyncedLyricProgress } from '@/utils/lyricTimeline';

export const HogwartsLyricsOverlay = memo(function HogwartsLyricsOverlay() {
  const {
    track,
    lines,
    activeLineIndex,
    activeWordIndex,
    seekToLine,
  } = useSyncedLyricProgress({ trackLineProgress: false });

  const houseOverride = useCleflyricStore((s) => s.hogwartsHouseOverride);
  const sortNonce = useCleflyricStore((s) => s.hogwartsSortNonce);
  const reducedMotion = useCleflyricStore((s) => s.settings.reducedMotion);

  const house = useMemo(
    () => resolveHogwartsHouse(track, houseOverride, sortNonce),
    [track, houseOverride, sortNonce]
  );

  const activeLine = lines[activeLineIndex] ?? null;
  const prevLine = activeLineIndex > 0 ? lines[activeLineIndex - 1] : null;
  const nextLine = activeLineIndex + 1 < lines.length ? lines[activeLineIndex + 1] : null;
  const words = activeLine?.words ?? [];
  const clampedWordIdx = Math.min(Math.max(0, words.length - 1), Math.max(0, activeWordIndex));

  return (
    <div className="pointer-events-none relative flex h-full w-full flex-col items-center justify-end pb-5 sm:pb-7 px-6 sm:px-12 text-center select-none">
      {track && lines.length > 0 && activeLine ? (
        <div
          className="relative flex max-w-4xl flex-col items-center gap-2 sm:gap-2.5 rounded-3xl px-7 py-4 sm:px-10 sm:py-5"
          style={{
            background:
              'radial-gradient(ellipse at 50% 55%, rgba(4, 4, 10, 0.72) 0%, rgba(4, 4, 10, 0.36) 62%, transparent 100%)',
          }}
        >
          {/* Previous Lyric Line */}
          {prevLine && (
            <button
              type="button"
              onClick={() => seekToLine(prevLine.startMs)}
              style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}
              className="pointer-events-auto max-w-2xl cursor-pointer border-0 bg-transparent text-sm sm:text-lg italic text-white/45 hover:text-white/80 transition-colors"
            >
              {prevLine.text}
            </button>
          )}

          {/* Active Synced Lyric Line */}
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={`hw-line-${activeLineIndex}-${activeLine.text}`}
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
              animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0, transition: { duration: 0.08 } } : { opacity: 0, y: -6, transition: { duration: 0.1 } }}
              transition={{ duration: reducedMotion ? 0.08 : 0.15, ease: [0.22, 1, 0.36, 1] }}
              style={{ fontFamily: "'Cinzel', 'Playfair Display', serif" }}
              className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[clamp(1.35rem,3vw,2.65rem)] font-bold leading-snug tracking-wide"
            >
              {words.map((word, wi) => {
                const isCurrent = wi === clampedWordIdx;
                const isSung = wi < clampedWordIdx;
                return (
                  <span
                    key={`${wi}-${word}`}
                    className="inline-block transition-[color,text-shadow,transform] duration-150"
                    style={{
                      color: isCurrent
                        ? '#FFFFFF'
                        : isSung
                          ? house.spellCore
                          : 'rgba(255, 255, 255, 0.58)',
                      textShadow: isCurrent
                        ? `0 0 20px ${house.accent}, 0 0 38px ${house.primaryBright}, 0 2px 10px rgba(0,0,0,0.85)`
                        : isSung
                          ? `0 0 12px ${house.spellGlow}, 0 2px 8px rgba(0,0,0,0.8)`
                          : '0 2px 10px rgba(0,0,0,0.85)',
                      transform: isCurrent && !reducedMotion ? 'scale(1.05)' : 'scale(1)',
                    }}
                  >
                    {word}
                  </span>
                );
              })}
            </motion.div>
          </AnimatePresence>

          {/* Next Lyric Line */}
          {nextLine && (
            <button
              type="button"
              onClick={() => seekToLine(nextLine.startMs)}
              style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}
              className="pointer-events-auto max-w-2xl cursor-pointer border-0 bg-transparent text-sm sm:text-lg italic text-white/42 hover:text-white/80 transition-colors"
            >
              {nextLine.text}
            </button>
          )}

          {/* Subtle Dignified House Emblem Seal */}
          <div className="mt-1.5 flex items-center gap-3.5 opacity-90">
            <span
              className="h-px w-10 sm:w-14"
              style={{
                background: `linear-gradient(90deg, transparent, ${house.accent})`,
              }}
            />
            <img
              src={`./hogwarts/${house.id}.png`}
              alt={`${house.name} emblem`}
              className="h-9 w-9 object-contain"
              style={{
                filter: `drop-shadow(0 0 12px ${house.spellGlow})`,
              }}
            />
            <span
              className="h-px w-10 sm:w-14"
              style={{
                background: `linear-gradient(90deg, ${house.accent}, transparent)`,
              }}
            />
          </div>
        </div>
      ) : (
        <motion.div
          key={track?.id || 'hogwarts-idle'}
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
          animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
          transition={{ duration: reducedMotion ? 0.12 : 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="flex max-w-2xl flex-col items-center gap-2.5 rounded-3xl px-8 py-5"
          style={{
            background:
              'radial-gradient(ellipse at 50% 60%, rgba(4, 4, 10, 0.68) 0%, rgba(4, 4, 10, 0.3) 65%, transparent 100%)',
          }}
        >
          <div className="flex items-center justify-center gap-4">
            <img
              src="./hogwarts/hogwarts-crest.png"
              alt="Hogwarts Crest"
              className="h-20 w-20 sm:h-24 sm:w-24 object-contain"
              style={{
                filter: `drop-shadow(0 0 22px ${house.spellGlow}) drop-shadow(0 8px 18px rgba(0,0,0,0.85))`,
              }}
            />
            {track && (
              <img
                src={`./hogwarts/${house.id}.png`}
                alt={`${house.name} emblem`}
                className="h-12 w-12 sm:h-14 sm:w-14 object-contain opacity-95"
                style={{
                  filter: `drop-shadow(0 0 14px ${house.spellGlow}) drop-shadow(0 6px 14px rgba(0,0,0,0.85))`,
                }}
              />
            )}
          </div>

          {track && (
            <div className="space-y-0.5">
              <h2
                style={{
                  fontFamily: "'Cinzel', 'Playfair Display', serif",
                  color: house.spellCore,
                  textShadow: `0 0 22px ${house.spellGlow}, 0 2px 10px rgba(0,0,0,0.85)`,
                }}
                className="text-xl sm:text-3xl font-bold tracking-wide"
              >
                {track.title}
              </h2>
              <p
                style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}
                className="text-base sm:text-lg italic text-white/80"
              >
                {track.artist}
              </p>
            </div>
          )}
        </motion.div>
      )}
    </div>
  );
});
