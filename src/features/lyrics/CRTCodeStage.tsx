import { memo, useEffect, useMemo, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { LyricMotifArt } from '@/features/lyrics/LyricMotifArt';
import { selectShouldHideFullscreenHud, useSonoraStore } from '@/store/useSonoraStore';
import {
  buildCodeFileHeader,
  CodeToken,
  CodeTokenKind,
  formatLyricAsCode,
  selectTerminalLanguageForSong,
} from '@/utils/codeLyricFormatter';
import { analyzeLineSemantics, analyzeSongLyricIdentity } from '@/utils/lyricDirector';
import { TimedLine, useSyncedLyricProgress, useTypedChars } from '@/utils/lyricTimeline';

function getCRTColor(kind: CodeTokenKind, accentHex: string, secondaryHex: string): string {
  switch (kind) {
    case 'keyword':
      return '#f43f5e';
    case 'fn':
      return '#f8fafc';
    case 'var':
      return accentHex;
    case 'prop':
      return '#fb923c';
    case 'type':
      return '#38bdf8';
    case 'str':
      return secondaryHex;
    case 'comment':
      return 'rgba(255,255,255,0.34)';
    case 'error':
      return '#ef4444';
    case 'punct':
    default:
      return 'rgba(255,255,255,0.68)';
  }
}

function renderCRTSlicedTokens(
  tokens: CodeToken[],
  charLimit: number,
  accentHex: string,
  secondaryHex: string,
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
          color: getCRTColor(tok.kind, accentHex, secondaryHex),
          textDecoration: isErr ? 'underline wavy #ef4444' : undefined,
          textUnderlineOffset: isErr ? '4px' : undefined,
          textShadow: `0 0 12px ${getCRTColor(tok.kind, accentHex, secondaryHex)}55`,
        }}
      >
        {slice}
      </span>
    );
  }
  return nodes;
}

export const CRTCodeStage = memo(function CRTCodeStage() {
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

  const palette = useSonoraStore((s) => s.palette);
  const vibe = useSonoraStore((s) => s.vibe);
  const reducedMotion = useSonoraStore((s) => s.settings.reducedMotion);
  const hideHud = useSonoraStore(selectShouldHideFullscreenHud);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const targetCamRef = useRef({ rz: 0, ry: -2, ty: 0 });

  const displayLines = useMemo<TimedLine[]>(() => {
    if (lines.length > 0) return lines;
    if (!track) return [];
    const fallbackTexts = [
      `never hang your hopes on me`,
      `i wanna feel anything`,
      `god you look so pretty`,
      `i wish that i could lie`,
      `but my mind gets in the way`,
      `always way too self aware`,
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

  const language = useMemo(() => selectTerminalLanguageForSong(identity), [identity]);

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

  useEffect(() => {
    targetCamRef.current = {
      rz: ((effectiveIdx % 3) - 1) * 1.4,
      ry: effectiveIdx % 2 === 0 ? -3 : 3,
      ty: ((effectiveIdx % 2) - 0.5) * 4,
    };
  }, [effectiveIdx]);

  // 60fps continuous macro camera float
  useEffect(() => {
    const el = stageRef.current;
    if (!el || reducedMotion) return;

    let rafId = 0;
    let last = performance.now();
    let curRz = 0;
    let curRy = -2;
    let curTy = 0;
    let t = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;
      const k = 1 - Math.exp(-3 * dt);
      const tgt = targetCamRef.current;
      curRz += (tgt.rz + Math.sin(t * 0.65) * 0.65 - curRz) * k;
      curRy += (tgt.ry + Math.cos(t * 0.5) * 1.2 - curRy) * k;
      curTy += (tgt.ty + Math.sin(t * 0.85) * 3.5 - curTy) * k;

      el.style.transform = `perspective(980px) translate3d(0, ${curTy.toFixed(2)}px, 0) rotateZ(${curRz.toFixed(2)}deg) rotateY(${curRy.toFixed(2)}deg)`;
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
      <div className="flex h-full w-full items-center justify-center bg-[#050507] px-6 text-center select-none">
        <p className="text-xs font-medium uppercase tracking-[0.28em] text-white/45">
          Play any track to open Noir Terminal
        </p>
      </div>
    );
  }

  const showCrashModal = Boolean(activeFormatted?.shouldShowCrashModal && effectiveProgress > 0.44);
  const showCameraSprite = effectiveIdx % 3 === 1 || lineSem.subject === 'butterfly-dream';
  const crashName = `${(lineSem.heroWord || 'mind').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mind'}.exe`;

  return (
    <div
      className={`relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-[#050507] px-5 sm:px-10 text-white select-none ${safePadding}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(ellipse 68% 58% at 50% 48%, ${identity.accentHex}22 0%, rgba(12,6,10,0.4) 55%, #030305 100%)`,
        }}
      />

      {/* Subtle Analog CRT Scanline Overlay */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-30 opacity-20"
        style={{
          backgroundImage:
            'repeating-linear-gradient(0deg, rgba(0,0,0,0) 0px, rgba(0,0,0,0) 2px, rgba(0,0,0,0.55) 3px)',
        }}
      />

      <div className="pointer-events-none absolute top-16 left-6 right-6 z-20 flex items-center justify-between text-[11px] font-mono">
        <span className="inline-flex items-center gap-2 text-white/55">
          <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_10px_#34d399]" />
          <span>camera on &bull; {fileHeader.langBadge}</span>
        </span>
        <div className="flex items-center gap-2">
          <span className="text-right uppercase tracking-[0.2em] text-white/55">
            {identity.worldLabel}
          </span>
          <LyricMotifArt
            subject={lineSem.subject}
            accentHex={identity.accentHex}
            secondaryHex={identity.secondaryHex}
            variant="badge"
            seed={identity.seed + effectiveIdx}
            className="h-6 w-6 ring-1 ring-white/25"
          />
        </div>
      </div>

      {isLoading && lines.length === 0 && (
        <div className="pointer-events-none absolute top-24 left-1/2 z-30 -translate-x-1/2 font-mono text-[10px] uppercase tracking-[0.25em] text-white/50">
          {`// syncing ${lyrics?.providerName || 'lyrics'}...`}
        </div>
      )}

      <div
        ref={stageRef}
        style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}
        className="relative z-10 w-full max-w-3xl will-change-transform"
      >
        <div className="mb-4 flex items-center gap-3 text-xs text-white/35">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: identity.accentHex }} />
          <span>{fileHeader.fileName}</span>
          <span>&bull;</span>
          <span className="truncate">{fileHeader.breadcrumb}</span>
        </div>

        <div className="space-y-2.5 text-base sm:text-xl md:text-2xl leading-relaxed">
          {visibleSlice.map((item) => {
            const isActive = item.lineNumber === activeFormatted?.lineNumber;
            const lineNumStr = String(item.lineNumber).padStart(2, '0');
            return (
              <motion.div
                key={item.lineNumber}
                layout={!reducedMotion}
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                animate={{ opacity: isActive ? 1 : 0.42, y: 0 }}
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                onClick={() => seekToLine(displayLines[item.lineNumber - 2]?.startMs ?? null)}
                className={`relative flex items-center gap-4 rounded-lg px-2 py-1 cursor-pointer ${
                  isActive ? 'bg-white/[0.04]' : 'hover:opacity-75'
                }`}
              >
                <span className="w-7 shrink-0 text-right text-xs text-white/30 select-none">
                  {lineNumStr}
                </span>

                <div className="min-w-0 flex-1 break-words">
                  {isActive ? (
                    <>
                      {renderCRTSlicedTokens(
                        item.tokens,
                        typedChars,
                        identity.accentHex,
                        identity.secondaryHex,
                        item.hasErrorSquiggle && effectiveProgress > 0.5
                      )}
                      <motion.span
                        aria-hidden="true"
                        animate={{ opacity: [1, 0.25, 1] }}
                        transition={{ duration: 0.68, repeat: Infinity, ease: 'linear' }}
                        className="ml-1 inline-block h-[1.05em] w-[0.58em] align-middle rounded-[2px]"
                        style={{
                          backgroundColor: identity.accentHex,
                          boxShadow: `0 0 18px ${identity.accentHex}, 0 0 6px #ffffff`,
                        }}
                      />
                    </>
                  ) : (
                    renderCRTSlicedTokens(
                      item.tokens,
                      item.flatText.length,
                      identity.accentHex,
                      identity.secondaryHex,
                      false
                    )
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>

        <AnimatePresence>
          {activeFormatted?.diagnosticTag && effectiveProgress > 0.5 && !showCrashModal && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mt-3 inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#121218]/95 px-3 py-1 font-mono text-xs text-white/80 shadow-xl"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
              <span>{activeFormatted.diagnosticTag}</span>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {showCrashModal && (
            <motion.div
              key={`crash-${effectiveIdx}`}
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 320, damping: 24 }}
              className="mt-5 max-w-sm rounded-xl border border-rose-500/45 bg-[#110b10]/95 p-4 shadow-[0_24px_64px_rgba(0,0,0,0.9)] backdrop-blur-xl"
            >
              <div className="mb-1 font-mono text-[11px] text-white/45">{crashName}</div>
              <div className="mb-3 font-mono text-base font-bold text-white">
                is not responding
              </div>
              <div className="flex items-center gap-2 font-mono text-xs">
                <span className="rounded border border-white/15 bg-white/[0.06] px-3 py-1 text-white/75">
                  wait
                </span>
                <span
                  className="rounded px-3 py-1 font-semibold text-white shadow-lg"
                  style={{
                    backgroundColor: '#ef4444',
                    boxShadow: '0 0 18px rgba(239,68,68,0.55)',
                  }}
                >
                  force quit
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {showCameraSprite && !reducedMotion && (
            <motion.div
              key={`sprite-${effectiveIdx}`}
              initial={{ opacity: 0, x: -30, y: 20, scale: 0.8 }}
              animate={{ opacity: 0.95, x: 180, y: -42, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 2.2, ease: 'easeInOut' }}
              className="pointer-events-none absolute right-10 top-6 flex items-center justify-center rounded-full border p-1.5 backdrop-blur-md"
              style={{
                borderColor: `${identity.accentHex}88`,
                backgroundColor: 'rgba(10,10,16,0.8)',
                boxShadow: `0 0 28px ${identity.accentHex}55`,
              }}
            >
              <LyricMotifArt
                subject={lineSem.subject}
                accentHex={identity.accentHex}
                secondaryHex={identity.secondaryHex}
                variant="badge"
                seed={identity.seed + effectiveIdx}
                className="h-11 w-11"
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {activeLine && (
        <div
          className={`pointer-events-none absolute left-1/2 z-20 -translate-x-1/2 max-w-lg px-4 text-center ${
            hideHud ? 'bottom-4' : 'bottom-28'
          }`}
        >
          <span className="inline-block rounded-full border border-white/10 bg-black/70 px-3 py-0.5 font-mono text-[11px] text-white/75">
            {activeLine.text}
          </span>
        </div>
      )}
    </div>
  );
});
