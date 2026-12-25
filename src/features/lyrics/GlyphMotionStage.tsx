import {
  type CSSProperties,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useLyricsQuery } from '@/hooks/useLyricsQuery';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { audioEngine } from '@/utils/audioAnalyser';
import { buildLineTimings, LYRIC_LOOKAHEAD_MS, type TimedLine } from '@/utils/lyricTimeline';
import { getCurrentProgressMs, subscribePlaybackClock } from '@/utils/playbackClock';
import { useGlyphViewport } from './glyphViewport';
import './glyph-motion.css';

const symbols = [
  ['love heart', 'M12 22 3.4 13.5C-2.4 7.6 5.2-.7 12 5.8 18.8-.7 26.4 7.6 20.6 13.5Z'],
  ['you your me her him', 'M12 2a4.8 4.8 0 1 0 0 9.6A4.8 4.8 0 0 0 12 2ZM3 22v-2a9 9 0 0 1 18 0v2Z'],
  ['head mind think', 'M11 4C9 1 5 2 5 5 2 5 1 8 3 10c-3 2-2 6 1 7-1 3 2 5 5 4l2-2Zm2 0c2-3 6-2 6 1 3 0 4 3 2 5 3 2 2 6-1 7 1 3-2 5-5 4l-2-2Z'],
  ['lost fly away', 'm2 10 20-8-6 20-5-7 7-9-9 7Z'],
  ['earrings diamond ring gold', 'M10 1.8a2.8 2.8 0 0 1 4 0l8.2 8.2a2.8 2.8 0 0 1 0 4L14 22.2a2.8 2.8 0 0 1-4 0L1.8 14a2.8 2.8 0 0 1 0-4Z'],
  ['night moon tonight', 'M20.9 15.2A9.9 9.9 0 0 1 8.6 2.4 10.2 10.2 0 1 0 21.6 15Z'],
  ['home house', 'm1 11 11-9 11 9-2 2-2-1.6V22h-5v-7h-4v7H5V11.4L3 13Z'],
  ['bed', 'M1 5h3v7h17v-2a4 4 0 0 0-4-4h-5v5H5V8a2.5 2.5 0 1 1 5 0v3H5v1H1Zm0 8h22v7h-3v-3H4v3H1Z'],
  ['tell say speak talk', 'M5 2h14a4 4 0 0 1 4 4v9a4 4 0 0 1-4 4h-7l-6 4v-4H5a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4Z'],
  ['fire burn hot', 'M13 1c1 6-4 7-3 12 2-1 4-3 5-6 4 4 6 7 5 10a8.3 8.3 0 0 1-16-1c0-5 4-8 5-11 0 3 0 4 1 5 2-3 3-6 3-9Z'],
  ['rain cry tears', 'M12 1C9 6 4 11 4 15a8 8 0 0 0 16 0c0-4-5-9-8-14Z'],
  ['time clock wait', 'M4 2h16v3h-1c0 3.5-2.4 5.5-5 7 2.6 1.5 5 3.5 5 7h1v3H4v-3h1c0-3.5 2.4-5.5 5-7-2.6-1.5-5-3.5-5-7H4Zm4 3c0 2.1 1.8 4 4 5.2C14.2 9 16 7.1 16 5Z'],
  ['eye eyes look see', 'M.5 12S5 4 12 4s11.5 8 11.5 8S19 20 12 20 .5 12 .5 12Zm11.5-5a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0 2a3 3 0 1 1 0 6 3 3 0 0 1 0-6Z'],
  ['music song beat', 'M9 5 21 2v14c0 4.4-7 5.4-7 1.4 0-2.2 2.4-3.6 4.5-3.4V7L11.5 9v10c0 4.4-7.5 5.4-7.5 1.4 0-2.3 2.7-3.8 5-3.4Z'],
  ['world earth', 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm6.9 6h-3.1a14 14 0 0 0-1.3-3.6A8 8 0 0 1 18.9 8ZM12 4.1c.8 1 1.4 2.4 1.8 3.9h-3.6c.4-1.5 1-2.9 1.8-3.9ZM4.1 12c0-.7.1-1.3.2-2h3.4a16 16 0 0 0 0 4H4.3a8 8 0 0 1-.2-2Zm1 4h3.1c.3 1.3.7 2.5 1.3 3.6A8 8 0 0 1 5.1 16Zm3.1-8H5.1a8 8 0 0 1 4.4-3.6C8.9 5.5 8.5 6.7 8.2 8Zm3.8 11.9c-.8-1-1.4-2.4-1.8-3.9h3.6c-.4 1.5-1 2.9-1.8 3.9Zm2.3-5.9H9.7a14 14 0 0 1 0-4h4.6a14 14 0 0 1 0 4Zm.2 5.6c.6-1.1 1-2.3 1.3-3.6h3.1a8 8 0 0 1-4.4 3.6Zm1.8-5.6a16 16 0 0 0 0-4h3.4a8 8 0 0 1 0 4h-3.4Z'],
  ['star stars sky', 'm12 2 2.9 6.3L22 9.2l-5 4.8 1.2 7L12 17.6 5.8 21 7 14l-5-4.8 7.1-.9Z'],
  ['hand hold touch', 'M12 2a1.5 1.5 0 0 1 1.5 1.5V11h1V5a1.5 1.5 0 0 1 3 0v6.5h1V8a1.5 1.5 0 0 1 3 0v7.5a6.5 6.5 0 0 1-6.5 6.5h-2a6.5 6.5 0 0 1-5.4-2.9l-3.2-4.8a1.6 1.6 0 0 1 2.5-1.9L9 14V4.5a1.5 1.5 0 0 1 3 0V11h.5V3.5A1.5 1.5 0 0 1 12 2Z'],
  ['light sun', 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0-5 1.2 3h-2.4L12 2Zm0 20-1.2-3h2.4L12 22ZM2 12l3-1.2v2.4L2 12Zm20 0-3 1.2v-2.4L22 12ZM4.9 4.9l2.9 1.3-1.6 1.6-1.3-2.9Zm14.2 14.2-2.9-1.3 1.6-1.6 1.3 2.9Zm0-14.2-1.3 2.9-1.6-1.6 2.9-1.3ZM4.9 19.1l1.3-2.9 1.6 1.6-2.9 1.3Z'],
];

const iconByWord = new Map(
  symbols.flatMap(([keys, path]) => keys.split(' ').map((key) => [key, path] as const))
);

const HIGHLIGHT_RE =
  /^(earrings|diamond|ring|gold|love|heart|night|dream|fire|soul|forever|never|always|tonight|you)$/;

const CONNECTED_SCRIPT_RE = /[\u0600-\u06FF\u0900-\u0DFF]/;
const GLYPH_EDGE_RED = '#ff2442';
const GLYPH_TEXT_RED = '#ff4d63';

interface GlyphWord {
  text: string;
  path?: string;
  highlighted: boolean;
  start: number;
  end: number;
  phrase: number;
}

function prepareLyrics(lines: TimedLine[]) {
  const words: GlyphWord[] = [];
  const phrases: GlyphWord[][] = [];
  let lastHighlightedPhrase = -3;

  for (const line of lines) {
    const weights = line.words.map(
      (word) =>
        Math.max(2, word.replace(/[^\p{L}\p{N}]/gu, '').length) +
        (/[,.;:!?…।॥]$/.test(word) ? 2 : 0)
    );
    const total = Math.max(1, weights.reduce((sum, weight) => sum + weight, 0));
    let elapsed = 0;
    let icons = 0;

    for (const [index, text] of line.words.entries()) {
      if (index % 6 === 0) {
        phrases.push([]);
        icons = 0;
      }
      const phraseIndex = phrases.length - 1;
      const key = text.toLowerCase().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
      // Leave room for the noun after a possessive ("her bed", for example).
      const nextKey = line.words[index + 1]?.toLowerCase().replace(/[^\p{L}]/gu, '');
      const possessive = /^(her|your)$/.test(key) && nextKey && iconByWord.has(nextKey);
      const path = icons < 2 && !possessive ? iconByWord.get(key) : undefined;
      if (path) icons++;

      const start = line.startMs + (line.durationMs * elapsed) / total;
      elapsed += weights[index];
      const end = line.startMs + (line.durationMs * elapsed) / total;

      const highlighted =
        HIGHLIGHT_RE.test(key) && phraseIndex >= lastHighlightedPhrase + 2;
      if (highlighted) lastHighlightedPhrase = phraseIndex;

      const word: GlyphWord = { text, path, highlighted, start, end, phrase: phraseIndex };
      words.push(word);
      phrases[phraseIndex].push(word);
    }
  }
  return { words, phrases };
}

function splitRows(words: GlyphWord[]) {
  const widths = words.map((word) => word.text.length + (word.path ? 2 : 0) + 1);
  const total = widths.reduce((a, b) => a + b, 0);
  if (total <= 25 || words.length < 2) return [words];
  let left = widths[0];
  let split = 1;
  while (
    split < words.length - 1 &&
    Math.abs(total / 2 - left - widths[split]) < Math.abs(total / 2 - left)
  ) {
    left += widths[split++];
  }
  return [words.slice(0, split), words.slice(split)];
}

function renderAnimatedText(word: GlyphWord) {
  const isConnected = CONNECTED_SCRIPT_RE.test(word.text);
  const chars = isConnected ? [word.text] : Array.from(word.text);
  const durationMs = Math.max(120, word.end - word.start);
  const charStepMs = Math.min(26, Math.max(12, Math.round((durationMs * 0.45) / Math.max(1, chars.length))));
  const hlDelayMs = Math.min(260, Math.max(110, chars.length * charStepMs + 60));

  const glyphs = isConnected ? (
    <span className="glyph-word-whole">{word.text}</span>
  ) : (
    chars.map((ch, ci) => (
      <span
        key={ci}
        className="glyph-char"
        style={{ '--ci': ci, '--cstep': `${charStepMs}ms` } as CSSProperties}
      >
        {ch}
      </span>
    ))
  );

  if (!word.highlighted) return glyphs;

  return (
    <span className="glyph-hl-wrap" style={{ '--hl-delay': `${hlDelayMs}ms` } as CSSProperties}>
      <span className="glyph-hl-base">{glyphs}</span>
      <span className="glyph-hl-fill" aria-hidden="true">
        {word.text}
      </span>
    </span>
  );
}

function Phrase({
  words,
  active,
  animate,
  low,
}: {
  words: GlyphWord[];
  active: GlyphWord;
  animate: boolean;
  low: boolean;
}) {
  const rows = useMemo(() => splitRows(words), [words]);
  const type = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const prevVisibleCountRef = useRef(0);

  const visibleRows = useMemo(
    () =>
      rows
        .filter((row) => row[0].start <= active.start)
        .map((row) => row.filter((word) => word.start <= active.start)),
    [rows, active.start]
  );

  const visibleCount = useMemo(
    () => visibleRows.reduce((sum, row) => sum + row.length, 0),
    [visibleRows]
  );

  useLayoutEffect(() => {
    const label = type.current;
    const box = frame.current;
    if (!label || !box) return;
    const fit = () => {
      const scale = Math.min(1, (box.clientWidth * 0.94) / Math.max(1, label.offsetWidth));
      label.style.setProperty('--glyph-fit', String(scale));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    observer.observe(label);
    return () => observer.disconnect();
  }, []);

  // Subtle horizontal shift smear on already-visible sibling words when a new word arrives
  useLayoutEffect(() => {
    const prevCount = prevVisibleCountRef.current;
    prevVisibleCountRef.current = visibleCount;
    if (!animate || low || visibleCount <= 1 || visibleCount <= prevCount) return;
    const root = type.current;
    if (!root) return;
    const tokens = root.querySelectorAll<HTMLElement>('.glyph-token');
    tokens.forEach((el, idx) => {
      if (idx >= visibleCount - 1) return;
      if (typeof el.animate !== 'function') return;
      el.animate(
        [
          { filter: 'blur(0px)' },
          { filter: 'blur(1.4px)', offset: 0.25 },
          { filter: 'blur(0px)' },
        ],
        { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      );
    });
  }, [visibleCount, animate, low]);

  return (
    <motion.div
      ref={frame}
      className="glyph-frame"
      initial={animate ? { x: '2%', opacity: 0 } : false}
      animate={{ x: 0, scale: 1, opacity: 1, filter: 'blur(0px)' }}
      exit={
        animate
          ? { x: '-4%', scale: 0.96, opacity: 0, filter: low ? 'blur(0px)' : 'blur(6px)' }
          : { opacity: 0 }
      }
      transition={{ duration: animate ? 0.28 : 0, ease: [0.22, 1, 0.36, 1] }}
    >
      <div ref={type} className="glyph-type">
        {visibleRows.map((row, i) => (
          <div className="glyph-row" key={i}>
            {row.map((word) => (
              <motion.span
                key={word.start}
                layout={animate ? 'position' : false}
                transition={{ layout: { duration: 0.2, ease: [0.22, 1, 0.36, 1] } }}
                className="glyph-token"
              >
                <span className="glyph-word" data-current={word === active}>
                  {word.path && (
                    <svg className="glyph-icon" aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
                      <path fillRule="evenodd" d={word.path} />
                    </svg>
                  )}
                  {renderAnimatedText(word)}
                </span>
              </motion.span>
            ))}
          </div>
        ))}
      </div>
    </motion.div>
  );
}

export default memo(function GlyphMotionStage() {
  const { data: lyrics } = useLyricsQuery();
  const trackId = useCleflyricStore((s) => s.playback.track?.id);
  const albumArtUrl = useCleflyricStore((s) => s.playback.track?.albumArtUrl || '');
  const duration = useCleflyricStore((s) => s.playback.track?.durationMs ?? 0);
  const offset = useCleflyricStore((s) => s.lyricOffsetMs);
  const isPlaying = useCleflyricStore((s) => s.playback.isPlaying);
  const vibeEnergy = useCleflyricStore((s) => s.vibe.energy);
  const beatSync = useCleflyricStore((s) => s.beatSync);
  const reducedMotion = useCleflyricStore((s) => s.settings.reducedMotion);
  const performanceMode = useCleflyricStore((s) => s.settings.performanceMode);
  const intensity = useCleflyricStore((s) => s.settings.animationIntensity);
  const ambientEdge = useCleflyricStore(
    (s) =>
      s.settings.ambientLineVisibility === 'always' ||
      (s.settings.ambientLineVisibility === 'fullscreen' && s.windowState.isFullScreen)
  );
  const viewport = useGlyphViewport();
  const edge = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const animate = !reducedMotion && intensity > 0;
  const low = performanceMode === 'low';

  const { words, phrases } = useMemo(
    () => prepareLyrics(buildLineTimings(lyrics?.lines ?? [], Boolean(lyrics?.isSynced), duration)),
    [lyrics, duration]
  );

  // Encoded snapshot: >=0 active word index, -1 show cover (intro/break/outro), -2 brief breath between lines
  const getStateCode = useCallback(() => {
    if (words.length === 0) return -1;
    let ms = getCurrentProgressMs() + offset + LYRIC_LOOKAHEAD_MS;
    if (!lyrics?.isSynced) {
      const span = Math.max(1, words[words.length - 1].end);
      ms = ((ms % span) + span) % span;
    }
    if (ms < words[0].start) return -1;
    let lo = 0;
    let hi = words.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (words[mid].start <= ms) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) {
      const prev = words[lo - 1];
      if (ms < prev.end) return lo - 1;
      const isOutro = lo >= words.length;
      const isLongPause = !isOutro && words[lo].start - prev.end >= 1400;
      if ((isOutro || isLongPause) && ms >= prev.end + 250) return -1;
    }
    return -2;
  }, [lyrics?.isSynced, offset, words]);

  const stateCode = useSyncExternalStore(subscribePlaybackClock, getStateCode);
  const active = stateCode >= 0 ? words[stateCode] : undefined;
  const hasStarted = stateCode !== -1;
  const showCover = Boolean(albumArtUrl) && !hasStarted;

  useEffect(() => {
    const targets = [edge.current, stage.current];
    if (!animate || !beatSync || !isPlaying || !trackId) return;
    let previous = performance.now();
    const unsubscribe = subscribePlaybackClock(() => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - previous) / 1000);
      previous = now;
      const audio = audioEngine.sample(dt, vibeEnergy, trackId, isPlaying);
      const pulse = Math.min(1, (audio.beatPulse * 0.78 + audio.bass * 0.22) * intensity);
      for (const el of targets) el?.style.setProperty('--glyph-pulse', pulse.toFixed(3));
    });
    return () => {
      unsubscribe();
      for (const el of targets) el?.style.removeProperty('--glyph-pulse');
    };
  }, [animate, beatSync, isPlaying, trackId, vibeEnergy, intensity, viewport, ambientEdge]);

  return (
    <>
      <div className="glyph-black" style={{ color: GLYPH_EDGE_RED }} aria-hidden="true">
        {!ambientEdge && (
          <div
            ref={edge}
            className="glyph-edge"
            data-flow={animate && isPlaying}
            style={{ color: GLYPH_EDGE_RED }}
          />
        )}
      </div>
      {viewport &&
        createPortal(
          <div
            ref={stage}
            className="glyph-stage"
            style={{ color: GLYPH_TEXT_RED, '--glyph-accent': GLYPH_TEXT_RED } as CSSProperties}
            data-motion={animate}
            data-low={low}
          >
            {albumArtUrl && (
              <div className="glyph-cover-stage" aria-hidden="true">
                <motion.div
                  key={trackId || albumArtUrl}
                  className="glyph-cover-frame"
                  initial={animate ? { opacity: 0, scale: 0.94, y: 10 } : false}
                  animate={
                    showCover
                      ? { opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }
                      : {
                          opacity: 0,
                          scale: 0.72,
                          y: 18,
                          filter: animate && !low ? 'blur(10px)' : 'blur(0px)',
                        }
                  }
                  transition={{
                    duration: animate ? (showCover ? 0.85 : 1.2) : 0.3,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                >
                  <img className="glyph-cover-img" src={albumArtUrl} alt="" />
                  <div className="glyph-cover-vignette" />
                </motion.div>
              </div>
            )}
            <AnimatePresence initial={false}>
              {active && (
                <Phrase
                  key={trackId + '/' + active.phrase}
                  words={phrases[active.phrase]}
                  active={active}
                  animate={animate}
                  low={low}
                />
              )}
            </AnimatePresence>
          </div>,
          viewport
        )}
    </>
  );
});
