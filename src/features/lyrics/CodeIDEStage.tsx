import { memo, useEffect, useMemo, useRef } from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, Terminal } from 'lucide-react';
import { LyricMotifArt } from '@/features/lyrics/LyricMotifArt';
import { selectShouldHideFullscreenHud, useCleflyricStore } from '@/store/useCleflyricStore';
import {
  buildCodeFileHeader,
  CodeToken,
  CodeTokenKind,
  formatLyricAsCode,
  selectIdeLanguageForSong,
} from '@/utils/codeLyricFormatter';
import { formatDuration } from '@/utils/format';
import { analyzeLineSemantics, analyzeSongLyricIdentity } from '@/utils/lyricDirector';
import { TimedLine, useSyncedLyricProgress, useTypedChars } from '@/utils/lyricTimeline';

function getTokenColor(kind: CodeTokenKind, dark: boolean, accentHex: string): string {
  if (dark) {
    switch (kind) {
      case 'keyword':
        return '#c084fc';
      case 'fn':
        return '#60a5fa';
      case 'var':
        return '#f472b6';
      case 'prop':
        return '#38bdf8';
      case 'type':
        return '#34d399';
      case 'str':
        return '#fde047';
      case 'comment':
        return 'rgba(255,255,255,0.42)';
      case 'error':
        return '#fb7185';
      case 'punct':
      default:
        return 'rgba(255,255,255,0.78)';
    }
  }
  switch (kind) {
    case 'keyword':
      return '#7c3aed';
    case 'fn':
      return '#2563eb';
    case 'var':
      return '#db2777';
    case 'prop':
      return accentHex;
    case 'type':
      return '#0d9488';
    case 'str':
      return '#047857';
    case 'comment':
      return 'rgba(30,41,59,0.45)';
    case 'error':
      return '#dc2626';
    case 'punct':
    default:
      return '#334155';
  }
}

function renderSlicedTokens(
  tokens: CodeToken[],
  charLimit: number,
  dark: boolean,
  accentHex: string,
  hasSquiggle: boolean
) {
  let remaining = charLimit;
  const nodes: React.ReactNode[] = [];

  for (let i = 0; i < tokens.length; i++) {
    if (remaining <= 0) break;
    const tok = tokens[i];
    const slice = tok.text.slice(0, remaining);
    remaining -= slice.length;
    const isErr = hasSquiggle && tok.kind === 'error';
    nodes.push(
      <span
        key={i}
        style={{
          color: getTokenColor(tok.kind, dark, accentHex),
          textDecoration: isErr ? 'underline wavy #ef4444' : undefined,
          textUnderlineOffset: isErr ? '4px' : undefined,
        }}
      >
        {slice}
      </span>
    );
  }
  return nodes;
}

export const CodeIDEStage = memo(function CodeIDEStage() {
  const {
    lyrics,
    isLoading,
    isSynced,
    lyricOffsetMs,
    track,
    lines,
    activeLineIndex,
    lineProgress,
    liveMs,
    seekToLine,
  } = useSyncedLyricProgress();

  const palette = useCleflyricStore((s) => s.palette);
  const vibe = useCleflyricStore((s) => s.vibe);
  const reducedMotion = useCleflyricStore((s) => s.settings.reducedMotion);
  const hideHud = useCleflyricStore(selectShouldHideFullscreenHud);

  const editorRef = useRef<HTMLDivElement | null>(null);
  const targetTiltRef = useRef({ rx: 1, ry: -3, ty: 0 });

  const displayLines = useMemo<TimedLine[]>(() => {
    if (lines.length > 0) return lines;
    if (!track) return [];
    const fallbackTexts = [
      `wake up in the morning`,
      `everything is alright`,
      `with at the end of the story`,
      `you hold me tight`,
      `i wish that i could lie`,
      `but my mind gets in the way`,
    ];
    return fallbackTexts.map((text, idx) => ({
      lineIndex: idx,
      text,
      startMs: idx * 3400,
      endMs: (idx + 1) * 3400,
      durationMs: 3400,
      words: text.split(/\s+/).filter(Boolean),
    }));
  }, [lines, track]);

  const identity = useMemo(
    () => analyzeSongLyricIdentity(track, displayLines, palette, vibe),
    [track, displayLines, palette, vibe]
  );

  const language = useMemo(() => selectIdeLanguageForSong(identity), [identity]);

  const fileHeader = useMemo(
    () => buildCodeFileHeader(track, identity, language),
    [track, identity, language]
  );

  const formattedLines = useMemo(
    () =>
      displayLines.map((ln, idx) =>
        formatLyricAsCode(
          ln,
          idx > 0 ? displayLines[idx - 1] : null,
          idx + 1 < displayLines.length ? displayLines[idx + 1] : null,
          idx,
          language,
          identity
        )
      ),
    [displayLines, language, identity]
  );

  const effectiveIdx =
    lines.length > 0 ? activeLineIndex : Math.floor(liveMs / 4000) % Math.max(1, displayLines.length);
  const effectiveProgress = lines.length > 0 ? lineProgress : (liveMs % 4000) / 4000;
  const activeLine = displayLines[effectiveIdx] ?? null;
  const activeFormatted = formattedLines[effectiveIdx] ?? null;

  const lineSem = useMemo(
    () => analyzeLineSemantics(activeLine, track, identity),
    [activeLine, track, identity]
  );

  const typedChars = useTypedChars(
    activeLine,
    isSynced,
    lyricOffsetMs,
    activeFormatted?.flatText.length ?? 1,
    displayLines.length,
    0.78
  );

  const isDarkPhase = Boolean(
    activeFormatted?.isDarkTrigger ||
      effectiveIdx >= Math.max(4, Math.floor(displayLines.length * 0.42)) ||
      language === 'rust' ||
      language === 'cpp'
  );

  useEffect(() => {
    targetTiltRef.current = {
      rx: ((effectiveIdx % 3) - 1) * 1.8,
      ry: (effectiveIdx % 2 === 0 ? -1 : 1) * 3.8,
      ty: ((effectiveIdx % 2) - 0.5) * 4,
    };
  }, [effectiveIdx]);

  // 60fps continuous camera float on the 3D IDE window
  useEffect(() => {
    const el = editorRef.current;
    if (!el || reducedMotion) return;

    let rafId = 0;
    let last = performance.now();
    let curRx = 0;
    let curRy = -2;
    let curTy = 0;
    let t = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;
      const k = 1 - Math.exp(-3.2 * dt);
      const tgt = targetTiltRef.current;
      curRx += (tgt.rx + Math.sin(t * 0.7) * 0.9 - curRx) * k;
      curRy += (tgt.ry + Math.cos(t * 0.55) * 1.4 - curRy) * k;
      curTy += (tgt.ty + Math.sin(t * 0.9) * 3 - curTy) * k;

      el.style.transform = `perspective(1200px) translate3d(0, ${curTy.toFixed(2)}px, 0) rotateX(${curRx.toFixed(2)}deg) rotateY(${curRy.toFixed(2)}deg)`;
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [reducedMotion]);

  const visibleWindowStart = Math.max(0, effectiveIdx - 5);
  const visibleSlice = formattedLines.slice(visibleWindowStart, effectiveIdx + 1);
  const safePadding = hideHud ? 'pt-8 pb-8' : 'pt-14 pb-32';

  if (!track) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#0b0c14] px-6 text-center select-none">
        <p className="text-xs font-medium uppercase tracking-[0.28em] text-white/45">
          Play any track to open Code IDE
        </p>
      </div>
    );
  }

  return (
    <div
      className={`relative flex h-full w-full flex-col items-center justify-center overflow-hidden px-4 sm:px-8 transition-colors duration-700 select-none ${safePadding} ${
        isDarkPhase ? 'bg-[#070612] text-white' : 'bg-[#e9eef8] text-slate-900'
      }`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-700"
        style={{
          background: isDarkPhase
            ? `radial-gradient(ellipse 75% 60% at 50% 48%, ${identity.accentHex}2a 0%, rgba(10,8,24,0.8) 65%, #04030a 100%)`
            : `radial-gradient(ellipse 75% 60% at 50% 45%, #ffffff 0%, ${identity.accentHex}1e 75%, #dce4f5 100%)`,
        }}
      />

      {isLoading && lines.length === 0 && (
        <div className="pointer-events-none absolute top-16 left-1/2 z-30 -translate-x-1/2 rounded-full bg-black/70 px-3 py-1 text-[10px] font-medium uppercase tracking-[0.22em] text-white/75 backdrop-blur-md">
          Compiling {lyrics?.providerName || 'lyrics'}...
        </div>
      )}

      <div
        ref={editorRef}
        className={`relative z-10 flex w-full max-w-4xl flex-col overflow-hidden rounded-2xl border shadow-[0_32px_90px_rgba(0,0,0,0.45)] transition-colors duration-700 will-change-transform ${
          isDarkPhase
            ? 'border-white/15 bg-[#0e0d1a]/92 shadow-[0_32px_90px_rgba(0,0,0,0.85)]'
            : 'border-slate-900/12 bg-white/95 shadow-[0_28px_75px_rgba(30,41,59,0.18)]'
        } backdrop-blur-2xl`}
      >
        {/* Top Editor Tab Bar */}
        <div
          className={`flex items-center justify-between border-b px-4 py-2.5 text-xs ${
            isDarkPhase
              ? 'border-white/10 bg-[#141324]/90 text-white/75'
              : 'border-slate-200 bg-slate-100/90 text-slate-600'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="hidden sm:flex items-center gap-1.5 shrink-0">
              <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
            </div>
            <div className="flex items-center gap-1 font-mono text-[11px] min-w-0">
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-semibold truncate ${
                  isDarkPhase
                    ? 'border-white/12 bg-[#0e0d1a] text-white'
                    : 'border-slate-300/80 bg-white text-slate-900'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: identity.accentHex }}
                />
                {fileHeader.fileName}
              </span>
              <span className="hidden sm:inline-block px-2.5 py-1 opacity-55 truncate">
                {fileHeader.secondaryTab}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className="hidden sm:inline rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold"
              style={{
                backgroundColor: `${identity.accentHex}24`,
                color: isDarkPhase ? '#ffffff' : '#0f172a',
              }}
            >
              {fileHeader.langBadge}
            </span>
            <LyricMotifArt
              subject={lineSem.subject}
              accentHex={identity.accentHex}
              secondaryHex={identity.secondaryHex}
              variant="badge"
              seed={identity.seed + effectiveIdx}
              className="h-6 w-6 ring-1 ring-white/20"
            />
          </div>
        </div>

        {/* Breadcrumb Strip */}
        <div
          className={`flex items-center justify-between border-b px-5 py-1.5 font-mono text-[11px] ${
            isDarkPhase
              ? 'border-white/[0.06] text-white/40'
              : 'border-slate-200/70 text-slate-400'
          }`}
        >
          <span className="truncate">{fileHeader.breadcrumb}</span>
          <span className="tabular-nums">{formatDuration(liveMs)}</span>
        </div>

        {/* Code Body */}
        <div
          style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}
          className="relative flex flex-col gap-1.5 px-4 sm:px-6 py-5 text-sm sm:text-base md:text-lg leading-relaxed"
        >
          <div className="flex items-baseline gap-4 opacity-75">
            <span className="w-7 shrink-0 text-right text-xs opacity-45 select-none">01</span>
            <div className="min-w-0 flex-1 overflow-hidden">
              {fileHeader.headerTokens.map((tok, i) => (
                <span key={i} style={{ color: getTokenColor(tok.kind, isDarkPhase, identity.accentHex) }}>
                  {tok.text}
                </span>
              ))}
            </div>
          </div>

          {visibleSlice.map((item) => {
            const isActive = item.lineNumber === activeFormatted?.lineNumber;
            const lineNumStr = String(item.lineNumber).padStart(2, '0');
            return (
              <motion.div
                key={item.lineNumber}
                layout={!reducedMotion}
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                animate={{ opacity: isActive ? 1 : 0.52, y: 0 }}
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                onClick={() => seekToLine(displayLines[item.lineNumber - 2]?.startMs ?? null)}
                className={`relative flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg px-1 py-0.5 cursor-pointer transition-colors ${
                  isActive
                    ? isDarkPhase
                      ? 'bg-white/[0.07]'
                      : 'bg-slate-900/[0.05]'
                    : 'hover:opacity-85'
                }`}
              >
                <span className="w-6 shrink-0 text-right text-xs opacity-45 select-none">
                  {lineNumStr}
                </span>
                <div
                  className="min-w-0 flex-1 break-words"
                  style={{ paddingLeft: `${item.indent * 1.25}rem` }}
                >
                  {isActive ? (
                    <>
                      {renderSlicedTokens(
                        item.tokens,
                        typedChars,
                        isDarkPhase,
                        identity.accentHex,
                        item.hasErrorSquiggle && effectiveProgress > 0.55
                      )}
                      <motion.span
                        aria-hidden="true"
                        animate={{ opacity: [1, 0, 1] }}
                        transition={{ duration: 0.72, repeat: Infinity, ease: 'linear' }}
                        className="ml-0.5 inline-block h-[1.05em] w-[2.5px] align-middle"
                        style={{
                          backgroundColor: identity.accentHex,
                          boxShadow: `0 0 12px ${identity.accentHex}`,
                        }}
                      />
                    </>
                  ) : (
                    renderSlicedTokens(
                      item.tokens,
                      item.flatText.length,
                      isDarkPhase,
                      identity.accentHex,
                      false
                    )
                  )}
                </div>

                {isActive && item.diagnosticTag && effectiveProgress > 0.52 && (
                  <motion.span
                    initial={{ opacity: 0, x: 8 }}
                    animate={{ opacity: 1, x: 0 }}
                    className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[11px] font-medium text-rose-400"
                  >
                    <AlertCircle className="h-3 w-3 shrink-0" />
                    {item.diagnosticTag}
                  </motion.span>
                )}

                {isActive && !item.diagnosticTag && effectiveProgress > 0.6 && (
                  <motion.div
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`hidden sm:flex flex-col rounded-lg border px-2.5 py-1.5 text-[11px] shadow-xl ${
                      isDarkPhase
                        ? 'border-white/15 bg-[#19182b] text-white/85'
                        : 'border-slate-300 bg-white text-slate-800'
                    }`}
                  >
                    {item.autocompleteOptions.map((opt, oi) => (
                      <span
                        key={`${oi}-${opt}`}
                        className={`rounded px-1.5 py-0.5 ${
                          oi === 0 ? 'font-semibold text-white' : 'opacity-55'
                        }`}
                        style={oi === 0 ? { backgroundColor: identity.accentHex } : undefined}
                      >
                        {opt}
                      </span>
                    ))}
                  </motion.div>
                )}
              </motion.div>
            );
          })}

          {fileHeader.closingToken && (
            <div className="flex items-baseline gap-4 opacity-50">
              <span className="w-7 shrink-0 text-right text-xs opacity-45 select-none">
                {String((activeFormatted?.lineNumber ?? 2) + 1).padStart(2, '0')}
              </span>
              <span style={{ color: getTokenColor('punct', isDarkPhase, identity.accentHex) }}>
                {fileHeader.closingToken}
              </span>
            </div>
          )}
        </div>

        {/* Bottom Terminal Strip */}
        <div
          className={`flex flex-wrap items-center justify-between gap-3 border-t px-4 py-2.5 font-mono text-[11px] ${
            isDarkPhase
              ? 'border-white/10 bg-[#090812]/90 text-white/65'
              : 'border-slate-200 bg-slate-100/95 text-slate-600'
          }`}
        >
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline opacity-45">PROBLEMS</span>
            <span className="hidden sm:inline opacity-45">OUTPUT</span>
            <span
              className="inline-flex items-center gap-1.5 border-b-2 pb-0.5 font-semibold"
              style={{
                borderColor: identity.accentHex,
                color: isDarkPhase ? '#ffffff' : '#0f172a',
              }}
            >
              <Terminal className="h-3 w-3" />
              TERMINAL
            </span>
          </div>

          <div className="truncate">
            <span style={{ color: identity.accentHex }}>$</span> {fileHeader.commandLabel} &bull;{' '}
            <span className={isDarkPhase ? 'text-white/85' : 'text-slate-800'}>
              {activeLine?.text || track.title}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
});
