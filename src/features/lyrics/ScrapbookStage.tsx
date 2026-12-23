import { memo, useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useSyncedLyricIndex } from '@/hooks/useSyncedLyricIndex';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { getSongThemeProfile, type ScrapbookVariant } from '@/utils/songThemeProfile';

interface ScrapbookPalette {
  backdropBg: string;
  letterBg: string;
  kraftBg: string;
  journalBg: string;
  postcardBg: string;
  accentColor: string;
  stampPrimary: string;
  stampSecondary: string;
  inkColor: string;
  botanicalStroke: string;
  botanicalFill: string;
}

const SCRAPBOOK_PALETTES: Record<ScrapbookVariant, ScrapbookPalette> = {
  'parchment-journal': {
    backdropBg: 'linear-gradient(135deg, #efe2c8 0%, #e4d1ad 52%, #d5be95 100%)',
    letterBg: '#f6ebd4',
    kraftBg: '#c3a477',
    journalBg: 'linear-gradient(160deg, #faf1de 0%, #f1e1c1 52%, #e7d1a8 100%)',
    postcardBg: '#f5e8cf',
    accentColor: '#b91c1c',
    stampPrimary: '#a63a33',
    stampSecondary: '#2d6a4f',
    inkColor: '#1b1612',
    botanicalStroke: '#3a2e21',
    botanicalFill: '#9a7b4f',
  },
  'botanical-letters': {
    backdropBg: 'linear-gradient(135deg, #eae6d9 0%, #dcd4c0 55%, #c7bda4 100%)',
    letterBg: '#f4f0e4',
    kraftBg: '#b8ac92',
    journalBg: 'linear-gradient(160deg, #fbf8f0 0%, #efe9d8 52%, #e3dac2 100%)',
    postcardBg: '#f3efe3',
    accentColor: '#166534',
    stampPrimary: '#2d6a4f',
    stampSecondary: '#a47148',
    inkColor: '#1c241b',
    botanicalStroke: '#283d2c',
    botanicalFill: '#6b8e6b',
  },
  'vinyl-archive': {
    backdropBg: 'linear-gradient(135deg, #e7d7bf 0%, #d5be9e 55%, #bea27d 100%)',
    letterBg: '#f2e4cc',
    kraftBg: '#b89469',
    journalBg: 'linear-gradient(160deg, #f8ecda 0%, #ecdac0 52%, #dfc6a3 100%)',
    postcardBg: '#f0e1c8',
    accentColor: '#9a3412',
    stampPrimary: '#1d4ed8',
    stampSecondary: '#b45309',
    inkColor: '#211811',
    botanicalStroke: '#463222',
    botanicalFill: '#a17449',
  },
  'midnight-zine': {
    backdropBg: 'linear-gradient(135deg, #2d2622 0%, #241f1c 55%, #191513 100%)',
    letterBg: '#ddd0ba',
    kraftBg: '#8c7255',
    journalBg: 'linear-gradient(160deg, #ede2cf 0%, #e4d4ba 55%, #d6c1a2 100%)',
    postcardBg: '#e2d4bd',
    accentColor: '#991b1b',
    stampPrimary: '#991b1b',
    stampSecondary: '#312e81',
    inkColor: '#181412',
    botanicalStroke: '#2f251e',
    botanicalFill: '#7f6244',
  },
};

const TILE_FONTS = [
  "'Playfair Display', Georgia, serif",
  "'Special Elite', 'Courier New', monospace",
  "'Plus Jakarta Sans', sans-serif",
  "'Playfair Display', Georgia, serif",
] as const;

const TILE_PAPERS = ['#ffffff', '#f7eedb', '#e9dcc3', '#f3ece0'] as const;

function BotanicalStemSvg({
  stroke,
  fill,
  className = '',
}: {
  stroke: string;
  fill: string;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 120 200" fill="none" className={className} aria-hidden="true">
      <path d="M58 190 Q62 125 56 42" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M58 148 Q32 132 22 108 Q42 118 58 138" fill={fill} fillOpacity="0.65" stroke={stroke} strokeWidth="1.4" />
      <path d="M59 124 Q88 106 98 84 Q74 96 59 116" fill={fill} fillOpacity="0.6" stroke={stroke} strokeWidth="1.4" />
      <path d="M57 94 Q28 78 24 54 Q46 66 57 86" fill={fill} fillOpacity="0.7" stroke={stroke} strokeWidth="1.4" />
      <path d="M57 74 Q84 56 90 36 Q70 48 57 66" fill={fill} fillOpacity="0.65" stroke={stroke} strokeWidth="1.4" />
      <circle cx="56" cy="28" r="10" fill={fill} fillOpacity="0.78" stroke={stroke} strokeWidth="1.4" />
      <circle cx="42" cy="36" r="7" fill={fill} fillOpacity="0.65" stroke={stroke} strokeWidth="1.2" />
      <circle cx="71" cy="34" r="7.5" fill={fill} fillOpacity="0.65" stroke={stroke} strokeWidth="1.2" />
    </svg>
  );
}

function SheetMusicSvg({ ink }: { ink: string }) {
  const staves = [26, 84, 142, 200, 258, 316];
  return (
    <svg viewBox="0 0 260 360" fill="none" className="h-full w-full opacity-75" aria-hidden="true">
      {staves.map((top, si) => (
        <g key={top}>
          {[0, 6, 12, 18, 24].map((offset) => (
            <line
              key={offset}
              x1="12"
              y1={top + offset}
              x2="248"
              y2={top + offset}
              stroke={ink}
              strokeWidth="0.9"
              strokeOpacity="0.48"
            />
          ))}
          <line x1="12" y1={top} x2="12" y2={top + 24} stroke={ink} strokeWidth="1.2" strokeOpacity="0.55" />
          <line x1="128" y1={top} x2="128" y2={top + 24} stroke={ink} strokeWidth="0.9" strokeOpacity="0.45" />
          <line x1="246" y1={top} x2="246" y2={top + 24} stroke={ink} strokeWidth="1.2" strokeOpacity="0.55" />
          <path
            d={`M22 ${top + 24} C18 ${top + 14}, 28 ${top + 2}, 25 ${top - 6} C22 ${top - 10}, 19 ${top + 2}, 25 ${top + 18} C29 ${top + 26}, 20 ${top + 30}, 18 ${top + 24}`}
            stroke={ink}
            strokeWidth="1.35"
            strokeOpacity="0.68"
          />
          {[56, 86, 152, 192].map((nx, ni) => {
            const ny = top + ((si * 3 + ni * 7) % 16) + 4;
            return (
              <g key={nx}>
                <ellipse cx={nx} cy={ny} rx="3.4" ry="2.4" transform={`rotate(-20 ${nx} ${ny})`} fill={ink} fillOpacity="0.72" />
                <line x1={nx + 3} y1={ny} x2={nx + 3} y2={ny - 16} stroke={ink} strokeWidth="1.2" strokeOpacity="0.72" />
                <ellipse cx={nx + 16} cy={ny - 3} rx="3.4" ry="2.4" transform={`rotate(-20 ${nx + 16} ${ny - 3})`} fill={ink} fillOpacity="0.72" />
                <line x1={nx + 19} y1={ny - 3} x2={nx + 19} y2={ny - 18} stroke={ink} strokeWidth="1.2" strokeOpacity="0.72" />
                <line x1={nx + 3} y1={top < 300 ? ny - 16 : ny - 15} x2={nx + 19} y2={ny - 18} stroke={ink} strokeWidth="2.2" strokeOpacity="0.72" />
              </g>
            );
          })}
        </g>
      ))}
    </svg>
  );
}

function Filmstrip({ className = '' }: { className?: string }) {
  const holes = Array.from({ length: 12 }, (_, i) => i);
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none flex flex-col justify-between bg-[#161311] px-1.5 py-2 shadow-[0_12px_28px_rgba(0,0,0,0.42)] ${className}`}
    >
      {holes.map((h) => (
        <div key={h} className="my-0.5 flex items-center justify-between gap-1.5">
          <span className="h-2.5 w-2 rounded-[1px] bg-[#efe5d2]/80" />
          <span className="h-4 w-10 rounded-[1px] bg-gradient-to-br from-stone-700/80 via-amber-950/60 to-stone-900/90 border border-white/10" />
          <span className="h-2.5 w-2 rounded-[1px] bg-[#efe5d2]/80" />
        </div>
      ))}
    </div>
  );
}

function VintagePostcard({
  bg,
  ink,
  stampColor,
  subtitle,
  className = '',
}: {
  bg: string;
  ink: string;
  stampColor: string;
  subtitle: string;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      style={{ backgroundColor: bg }}
      className={`pointer-events-none border border-stone-800/20 p-4 shadow-[0_14px_34px_rgba(24,16,8,0.26)] ${className}`}
    >
      <div
        style={{ backgroundColor: stampColor }}
        className="ml-auto mb-3 flex h-11 w-9 items-center justify-center border-2 border-dashed border-[#f7eedc]/85 shadow-sm"
      >
        <div className="h-6 w-4 border border-[#f7eedc]/50" />
      </div>
      <svg viewBox="0 0 180 44" fill="none" className="absolute right-8 top-4 h-9 w-32 opacity-45">
        <circle cx="132" cy="22" r="15" stroke={ink} strokeWidth="1.2" />
        <circle cx="132" cy="22" r="10" stroke={ink} strokeWidth="0.8" strokeDasharray="2 2" />
        {[8, 16, 24, 32].map((y) => (
          <path key={y} d={`M10 ${y} Q40 ${y - 4} 70 ${y} T114 ${y}`} stroke={ink} strokeWidth="1.1" />
        ))}
      </svg>
      <div className="mt-3 space-y-2 opacity-65">
        <div className="h-[1px] w-full bg-stone-700/35" />
        <p style={{ fontFamily: "'Caveat', cursive", color: ink }} className="text-base leading-none truncate">
          {subtitle}
        </p>
        <div className="h-[1px] w-full bg-stone-700/35" />
        <p style={{ fontFamily: "'Caveat', cursive", color: ink }} className="text-sm leading-none">
          Turning every verse by hand...
        </p>
      </div>
    </div>
  );
}

const VIRAMA_END_RE = /[\u094D\u09CD\u0A4D\u0ACD\u0B4D\u0BCD\u0C4D\u0CCD\u0D4D]$/;
const graphemeSegmenter =
  typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

function splitGraphemes(word: string): string[] {
  const raw = graphemeSegmenter
    ? Array.from(graphemeSegmenter.segment(word), (s) => s.segment)
    : Array.from(word);
  // Keep Indic conjuncts joined across virama/halant on a single cutout tile
  const merged: string[] = [];
  for (const seg of raw) {
    if (merged.length > 0 && VIRAMA_END_RE.test(merged[merged.length - 1])) {
      merged[merged.length - 1] += seg;
    } else {
      merged.push(seg);
    }
  }
  return merged;
}

function LetterCutoutWords({
  text,
  lineIndex,
  seed,
  accentColor,
  reducedMotion,
  lineDurationSec,
}: {
  text: string;
  lineIndex: number;
  seed: number;
  accentColor: string;
  reducedMotion: boolean;
  lineDurationSec: number;
}) {
  const words = text.split(' ').filter(Boolean);
  const wordGraphemes = words.map((w) => splitGraphemes(w));
  const totalChars = Math.max(1, wordGraphemes.reduce((sum, g) => sum + g.length, 0));
  const assembleBudget = Math.min(0.85, Math.max(0.28, lineDurationSec * 0.34));
  const staggerPerChar = totalChars > 1 ? assembleBudget / (totalChars - 1) : 0;
  let runningCharIdx = 0;

  return (
    <span className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2.5 sm:gap-x-5 sm:gap-y-3">
      {words.map((word, wi) => {
        const chars = wordGraphemes[wi];
        return (
          <span key={`${wi}-${word}`} className="inline-flex flex-wrap items-center justify-center gap-1 sm:gap-1.5">
            {chars.map((ch, ci) => {
              const globalIdx = runningCharIdx++;
              const hash = Math.abs((globalIdx * 13 + lineIndex * 7 + seed) % 97);
              const tilt = (hash % 7) - 3;
              const restY = (hash % 5) - 2;
              const paper = TILE_PAPERS[hash % TILE_PAPERS.length];
              const font = TILE_FONTS[hash % TILE_FONTS.length];
              const isHighlight = (globalIdx + lineIndex + seed) % 7 === 2 && /[\p{L}\p{N}]/u.test(ch);
              const isDarkPaper = hash % 11 === 0 && !isHighlight;
              const flyOffsetX = ((hash % 9) - 4) * 10;
              const flyOffsetY = -26 - (hash % 4) * 8;
              const flyRotate = tilt + (hash % 2 === 0 ? 14 : -14);

              return (
                <motion.span
                  key={`${wi}-${ci}-${ch}`}
                  initial={
                    reducedMotion
                      ? { opacity: 0 }
                      : {
                          opacity: 0,
                          x: flyOffsetX,
                          y: flyOffsetY,
                          scale: 1.55,
                          rotate: flyRotate,
                        }
                  }
                  animate={
                    reducedMotion
                      ? { opacity: 1 }
                      : {
                          opacity: 1,
                          x: 0,
                          y: restY,
                          scale: 1,
                          rotate: tilt,
                        }
                  }
                  exit={
                    reducedMotion
                      ? { opacity: 0 }
                      : { opacity: 0, y: 12, scale: 0.85, transition: { duration: 0.14 } }
                  }
                  transition={
                    reducedMotion
                      ? { duration: 0.15 }
                      : {
                          type: 'spring',
                          stiffness: 420,
                          damping: 24,
                          mass: 0.7,
                          delay: globalIdx * staggerPerChar,
                        }
                  }
                  style={{
                    ...(reducedMotion ? { transform: `rotate(${tilt}deg) translateY(${restY}px)` } : {}),
                    fontFamily: font,
                    backgroundColor: isHighlight ? '#ffffff' : isDarkPaper ? '#1e1916' : paper,
                    color: isHighlight ? accentColor : isDarkPaper ? '#f7eedb' : '#181411',
                  }}
                  className="inline-flex min-w-[0.95em] items-center justify-center border border-stone-900/12 px-1.5 py-1 sm:px-2 sm:py-1.5 text-2xl sm:text-4xl md:text-[42px] font-bold leading-[1.35] shadow-[1px_3px_5px_rgba(25,16,8,0.22)] will-change-transform"
                >
                  {ch}
                </motion.span>
              );
            })}
          </span>
        );
      })}
    </span>
  );
}

export const ScrapbookStage = memo(function ScrapbookStage() {
  const { lyrics, isLoading, track, activeIndex, seekToLine } = useSyncedLyricIndex();
  const vibeEnergy = useCleflyricStore((s) => s.vibe.energy);
  const reducedMotion = useCleflyricStore((s) => s.settings.reducedMotion);
  const performanceMode = useCleflyricStore((s) => s.settings.performanceMode);
  const effectiveReducedMotion = reducedMotion || performanceMode === 'low';

  const profile = useMemo(
    () => getSongThemeProfile(track?.id, vibeEnergy),
    [track?.id, vibeEnergy]
  );
  const pal = SCRAPBOOK_PALETTES[profile.scrapbookVariant];

  const activeLine = lyrics?.lines[activeIndex];
  const prevLine = activeIndex > 0 ? lyrics?.lines[activeIndex - 1] : null;

  const lineDurationSec = useMemo(() => {
    if (!lyrics || !lyrics.isSynced) return 2.2;
    const cur = lyrics.lines[activeIndex]?.timeMs;
    const nxt = lyrics.lines[activeIndex + 1]?.timeMs;
    if (cur != null && nxt != null && nxt > cur) {
      return Math.min(4.5, Math.max(0.8, (nxt - cur) / 1000));
    }
    return 2.2;
  }, [lyrics, activeIndex]);

  // Dynamically vary journal tilt, tape color & coffee ring corner on EVERY lyric
  const stepPhase = activeIndex + (profile.seed % 11);
  const spreadTilt = ((stepPhase % 5) - 2) * 0.45;
  const flipStem = activeIndex % 2 === 1;
  const flipCoffee = activeIndex % 3 === 1;
  const tapeColors = ['bg-[#e8dab9]/85', 'bg-rose-200/70', 'bg-emerald-200/65', 'bg-amber-200/80'];
  const activeTape = tapeColors[stepPhase % tapeColors.length];

  const fallbackLead = isLoading
    ? 'turning the page...'
    : track
      ? track.title
      : 'yesterday is gone...';
  const fallbackCutout = isLoading
    ? 'loading lyrics'
    : track
      ? track.artist
      : 'play music to begin';

  return (
    <div
      className="relative h-full w-full overflow-hidden select-none"
      style={{ background: pal.backdropBg }}
    >
      {/* Top torn kraft paper scrap (shifts subtly on each lyric) */}
      <div
        aria-hidden="true"
        style={{
          backgroundColor: pal.kraftBg,
          transform: effectiveReducedMotion
            ? 'none'
            : `translateX(${((activeIndex % 3) - 1) * 18}px) rotate(${-1.4 + (activeIndex % 2) * 0.8}deg)`,
        }}
        className="pointer-events-none absolute -top-10 left-[38%] h-24 w-[40%] opacity-90 shadow-[0_8px_18px_rgba(24,16,8,0.22)] transition-transform duration-700"
      />

      {/* Left handwritten letter cleanly framed past sidebar safe zone */}
      <div
        aria-hidden="true"
        style={{
          backgroundColor: pal.letterBg,
          color: pal.inkColor,
          transform: effectiveReducedMotion
            ? 'none'
            : `rotate(${-1.8 + ((activeIndex % 3) - 1) * 0.5}deg)`,
        }}
        className="pointer-events-none absolute left-16 md:left-56 top-10 bottom-10 w-[30%] max-w-[360px] border border-stone-800/15 p-6 shadow-[0_14px_32px_rgba(24,16,8,0.2)] transition-transform duration-700 hidden lg:block"
      >
        <div
          style={{ fontFamily: "'Caveat', cursive" }}
          className="space-y-2 text-lg leading-snug opacity-70"
        >
          <p>your head is pressed against the glass,</p>
          <p>the rhythm slows and shadows pass...</p>
          <p className="pt-2">we keep the pages torn and wide,</p>
          <p>with melody on every side.</p>
          <p className="pt-2">and in the ink of midnight rain,</p>
          <p>the quiet verses start again.</p>
        </div>

        {/* Ink splatter SVG */}
        <svg viewBox="0 0 160 160" fill="none" className="absolute right-4 top-10 h-28 w-28 opacity-80">
          <circle cx="80" cy="68" r="7" fill={pal.inkColor} />
          <circle cx="64" cy="54" r="4" fill={pal.inkColor} />
          <circle cx="96" cy="80" r="4.5" fill={pal.inkColor} />
          <circle cx="58" cy="82" r="2.5" fill={pal.inkColor} />
          <circle cx="104" cy="58" r="2.8" fill={pal.inkColor} />
          <path d="M80 68 L104 46 M80 68 L54 88 M80 68 L98 96" stroke={pal.inkColor} strokeWidth="1.1" strokeOpacity="0.6" />
        </svg>

        {/* Taped botanical card neatly in bottom-left corner */}
        <div className="absolute bottom-5 left-6 rotate-[-3deg] border border-stone-800/15 bg-[#f0e0c4] px-3 py-2 shadow-md">
          <span className={`absolute -top-2 right-4 h-4 w-12 rotate-[6deg] ${activeTape}`} />
          <BotanicalStemSvg stroke={pal.botanicalStroke} fill={pal.botanicalFill} className="h-32 w-20" />
        </div>
      </div>

      {/* Right sheet music page neatly framed behind right edge of journal */}
      <div
        aria-hidden="true"
        style={{
          backgroundColor: pal.letterBg,
          transform: `rotate(${1.2 + ((activeIndex % 2) ? 0.6 : -0.4)}deg)`,
        }}
        className="pointer-events-none absolute right-[12%] top-[24%] h-[54%] w-[24%] max-w-[300px] border border-stone-800/20 p-3 shadow-[0_14px_32px_rgba(24,16,8,0.22)] transition-transform duration-700 hidden lg:block"
      >
        <SheetMusicSvg ink={pal.inkColor} />
      </div>

      {/* Right vintage postcard positioned cleanly below TopModeBar toolbar */}
      <VintagePostcard
        bg={pal.postcardBg}
        ink={pal.inkColor}
        stampColor={activeIndex % 2 === 0 ? pal.stampPrimary : pal.stampSecondary}
        subtitle={track ? track.album : 'Memories in Margin'}
        className="absolute right-4 top-20 w-[265px] rotate-[4deg] transition-transform duration-700 hidden lg:block"
      />

      {/* Right & bottom-right 35mm filmstrips */}
      <Filmstrip className="absolute -right-2 top-[44%] w-16 rotate-[-9deg] hidden sm:flex" />
      <Filmstrip className="absolute right-[18%] -bottom-8 w-16 rotate-[8deg] hidden md:flex" />

      {/* Center Folded Scrapbook Journal Spread (Stays anchored; letters physically form each word) */}
      <div className="relative z-10 flex h-full w-full flex-col items-center justify-center px-5 sm:px-10 text-center">
        <motion.div
          animate={reducedMotion ? { rotateZ: 0 } : { rotateZ: spreadTilt }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          style={{ background: pal.journalBg }}
          className="relative w-full max-w-[760px] border border-stone-900/18 px-6 py-10 sm:px-14 sm:py-14 shadow-[0_24px_65px_rgba(26,18,10,0.34)]"
        >
          {/* Center vertical book-fold crease */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-1/2 w-8 -translate-x-1/2 bg-gradient-to-r from-transparent via-stone-900/12 to-transparent"
          />

          {/* Shifting coffee cup ring stain & ink specks */}
          <svg
            aria-hidden="true"
            viewBox="0 0 120 120"
            fill="none"
            className={`pointer-events-none absolute h-20 w-20 opacity-20 transition-[transform,opacity] duration-500 ${
              flipCoffee ? 'left-10 top-6' : 'right-10 top-6'
            }`}
          >
            <circle cx="60" cy="60" r="38" stroke="#784b2a" strokeWidth="5" strokeDasharray="160 22 40 12" />
            <circle cx="62" cy="59" r="35" stroke="#8c5a35" strokeWidth="1.5" />
          </svg>

          {/* Translucent washi tape strips shifting per lyric */}
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute -top-3.5 left-[44%] h-7 w-24 rotate-[-2deg] shadow-sm transition-colors duration-500 ${activeTape}`}
          />
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute bottom-[-12px] right-12 h-7 w-28 rotate-[4deg] shadow-sm transition-colors duration-500 ${activeTape}`}
          />

          {/* Botanical sprig alternating left/right corner per lyric */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute -bottom-5 hidden sm:block transition-[transform,opacity] duration-500 ${
              flipStem ? 'left-8 rotate-[-14deg]' : 'right-8 rotate-[16deg]'
            }`}
          >
            <BotanicalStemSvg stroke={pal.botanicalStroke} fill={pal.botanicalFill} className="h-28 w-18 opacity-90" />
          </div>

          <div className="relative z-10 space-y-5 sm:space-y-6">
            {!track ? (
              <div aria-hidden="true" className="mx-auto max-w-md space-y-6 py-10 opacity-30">
                <div className="h-[1px] w-full" style={{ backgroundColor: pal.inkColor }} />
                <div className="h-[1px] w-5/6 mx-auto" style={{ backgroundColor: pal.inkColor }} />
                <div className="h-[1px] w-full" style={{ backgroundColor: pal.inkColor }} />
                <div className="h-[1px] w-4/5 mx-auto" style={{ backgroundColor: pal.inkColor }} />
              </div>
            ) : (
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.div
                  key={`lyric-${track.id}-${activeIndex}`}
                  exit={{ opacity: 0, transition: { duration: 0.1 } }}
                  className="space-y-5 sm:space-y-6"
                >
                  {prevLine ? (
                    <motion.button
                      type="button"
                      onClick={() => seekToLine(prevLine.timeMs)}
                      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, clipPath: 'inset(0 100% 0 0)' }}
                      animate={{ opacity: 0.9, clipPath: 'inset(0 0% 0 0)' }}
                      exit={{ opacity: 0, transition: { duration: 0.16 } }}
                      transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                      style={{ fontFamily: "'Caveat', cursive", color: pal.inkColor }}
                      className="inline-block cursor-pointer border-0 bg-transparent px-2 text-3xl sm:text-5xl font-semibold leading-tight hover:opacity-100 transition-opacity focus:outline-none"
                    >
                      <span>{prevLine.text}</span>
                      <svg viewBox="0 0 220 14" fill="none" className="mx-auto mt-0.5 h-2.5 w-44 opacity-60">
                        <path d="M6 9 Q110 1 214 8" stroke={pal.inkColor} strokeWidth="2.2" strokeLinecap="round" />
                      </svg>
                    </motion.button>
                  ) : (
                    <motion.div
                      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, clipPath: 'inset(0 100% 0 0)' }}
                      animate={{ opacity: 0.9, clipPath: 'inset(0 0% 0 0)' }}
                      exit={{ opacity: 0, transition: { duration: 0.16 } }}
                      transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                      style={{ fontFamily: "'Caveat', cursive", color: pal.inkColor }}
                      className="inline-block px-2 text-3xl sm:text-5xl font-semibold leading-tight"
                    >
                      <span>{fallbackLead}</span>
                      <svg viewBox="0 0 220 14" fill="none" className="mx-auto mt-0.5 h-2.5 w-44 opacity-60">
                        <path d="M6 9 Q110 1 214 8" stroke={pal.inkColor} strokeWidth="2.2" strokeLinecap="round" />
                      </svg>
                    </motion.div>
                  )}

                  {lyrics && lyrics.lines.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => seekToLine(activeLine?.timeMs ?? null)}
                      className="w-full cursor-pointer border-0 bg-transparent p-0 focus:outline-none"
                    >
                      <LetterCutoutWords
                        text={activeLine?.text || '···'}
                        lineIndex={activeIndex}
                        seed={profile.seed}
                        accentColor={pal.accentColor}
                        reducedMotion={reducedMotion}
                        lineDurationSec={lineDurationSec}
                      />
                    </button>
                  ) : (
                    <div className="pt-1">
                      <LetterCutoutWords
                        text={fallbackCutout}
                        lineIndex={0}
                        seed={profile.seed}
                        accentColor={pal.accentColor}
                        reducedMotion={reducedMotion}
                        lineDurationSec={lineDurationSec}
                      />
                    </div>
                  )}

                  <p
                    style={{ color: pal.inkColor }}
                    className="pt-2 font-mono text-[11px] uppercase tracking-[0.22em] opacity-55"
                  >
                    {track.title} &mdash; {track.artist}
                  </p>
                </motion.div>
              </AnimatePresence>
            )}
          </div>
        </motion.div>
      </div>
    </div>
  );
});
