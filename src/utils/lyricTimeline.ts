import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLyricsQuery } from '@/hooks/useLyricsQuery';
import { getElectronAPI } from '@/services/electronBridge';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import type { LyricLine } from '@/types/cleflyric';
import {
  getLiveProgressMs,
  getPlaybackClockSnapshot,
  subscribePlaybackClock,
  syncPlaybackClock,
} from '@/utils/playbackClock';

export interface TimedLine {
  lineIndex: number;
  text: string;
  startMs: number;
  endMs: number;
  durationMs: number;
  words: string[];
}

export interface LyricPosition {
  activeIndex: number;
  nextIndex: number | null;
  lineProgress: number;
  timeToNextMs: number;
  isInstrumentalGap: boolean;
}

export const LYRIC_LOOKAHEAD_MS = 75;

export function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function splitLyricTokens(text: string): string[] {
  return text.trim().split(/\s+/).filter(Boolean);
}

const UNSYNCED_WINDOW_MS = 3400;

/** Normalize ordering and duplicate timestamps once when a track's lyrics load. */
export function normalizeLyricLines(lines: LyricLine[]): LyricLine[] {
  const sorted = lines
    .map((line, order) => ({
      timeMs: line.timeMs,
      text: line.text.trim(),
      order,
    }))
    .filter((line) => line.text.length > 0)
    .sort((a, b) => {
      if (a.timeMs === null) return b.timeMs === null ? a.order - b.order : 1;
      if (b.timeMs === null) return -1;
      return a.timeMs - b.timeMs || a.order - b.order;
    });

  const normalized: LyricLine[] = [];
  for (const line of sorted) {
    const previous = normalized[normalized.length - 1];
    if (previous && line.timeMs !== null && previous.timeMs === line.timeMs) {
      if (previous.text !== line.text) previous.text = `${previous.text} ${line.text}`;
      continue;
    }
    normalized.push({ timeMs: line.timeMs, text: line.text });
  }
  return normalized;
}

export function buildLineTimings(
  lines: LyricLine[],
  isSynced: boolean,
  trackDurationMs: number
): TimedLine[] {
  if (!lines || lines.length === 0) return [];
  const normalizedLines = normalizeLyricLines(lines);

  if (!isSynced) {
    const timed: TimedLine[] = [];
    for (let i = 0; i < normalizedLines.length; i++) {
      const text = normalizedLines[i].text;
      if (!text) continue;
      const startMs = timed.length * UNSYNCED_WINDOW_MS;
      const endMs = startMs + UNSYNCED_WINDOW_MS;
      timed.push({
        lineIndex: timed.length,
        text,
        startMs,
        endMs,
        durationMs: UNSYNCED_WINDOW_MS,
        words: splitLyricTokens(text),
      });
    }
    return timed;
  }

  const nonEmpty: Array<{ text: string; timeMs: number }> = [];
  for (let i = 0; i < normalizedLines.length; i++) {
    const line = normalizedLines[i];
    const text = line.text;
    if (!text || line.timeMs === null) continue;
    nonEmpty.push({ text, timeMs: line.timeMs });
  }

  if (nonEmpty.length === 0) {
    // Fallback if marked synced but all timestamps are null
    return buildLineTimings(lines, false, trackDurationMs);
  }

  return nonEmpty.map((entry, idx) => {
    const nextTime = idx + 1 < nonEmpty.length ? nonEmpty[idx + 1].timeMs : null;
    const rawGap =
      nextTime !== null && nextTime > entry.timeMs
        ? nextTime - entry.timeMs
        : trackDurationMs > entry.timeMs
          ? trackDurationMs - entry.timeMs
          : UNSYNCED_WINDOW_MS;
    const durationMs = Math.min(5200, Math.max(1, rawGap));
    const endMs = entry.timeMs + durationMs;
    return {
      lineIndex: idx,
      text: entry.text,
      startMs: entry.timeMs,
      endMs,
      durationMs,
      words: splitLyricTokens(entry.text),
    };
  });
}

/** Find the current lyric phase in O(log n), including optional vocal lookahead. */
export function findLyricPosition(
  lines: readonly TimedLine[],
  progressMs: number,
  isSynced: boolean,
  lookaheadMs = LYRIC_LOOKAHEAD_MS
): LyricPosition {
  if (lines.length === 0) {
    return {
      activeIndex: 0,
      nextIndex: null,
      lineProgress: 0,
      timeToNextMs: Number.POSITIVE_INFINITY,
      isInstrumentalGap: false,
    };
  }

  const safeMs = Math.max(0, progressMs);
  if (!isSynced) {
    const totalLoopMs = lines.length * UNSYNCED_WINDOW_MS;
    const wrappedMs = totalLoopMs > 0 ? safeMs % totalLoopMs : 0;
    const activeIndex = Math.min(lines.length - 1, Math.floor(wrappedMs / UNSYNCED_WINDOW_MS));
    const nextIndex = activeIndex + 1 < lines.length ? activeIndex + 1 : 0;
    return {
      activeIndex,
      nextIndex,
      lineProgress: (wrappedMs - activeIndex * UNSYNCED_WINDOW_MS) / UNSYNCED_WINDOW_MS,
      timeToNextMs: UNSYNCED_WINDOW_MS - (wrappedMs % UNSYNCED_WINDOW_MS),
      isInstrumentalGap: false,
    };
  }

  const searchMs = safeMs + Math.max(0, lookaheadMs);
  let lo = 0;
  let hi = lines.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (lines[mid].startMs <= searchMs) lo = mid + 1;
    else hi = mid;
  }

  const activeIndex = Math.max(0, lo - 1);
  const nextIndex = activeIndex + 1 < lines.length ? activeIndex + 1 : null;
  const active = lines[activeIndex];
  const next = nextIndex === null ? null : lines[nextIndex];
  const lineProgress = active.durationMs > 0
    ? Math.min(1, Math.max(0, (safeMs - active.startMs) / active.durationMs))
    : 0;
  const isBeforeFirst = safeMs < lines[0].startMs;
  const isAfterLineEnd = safeMs > active.endMs && (!next || safeMs < next.startMs);

  return {
    activeIndex,
    nextIndex,
    lineProgress,
    timeToNextMs: next ? Math.max(0, next.startMs - safeMs) : Number.POSITIVE_INFINITY,
    isInstrumentalGap: isBeforeFirst || isAfterLineEnd,
  };
}

function computeActiveWordIndex(words: string[], lineProgress: number): number {
  if (words.length <= 1) return 0;
  const weights = words.map((tok) => {
    const stripped = tok.replace(/[^a-zA-Z0-9']/g, '');
    const hasPunct = /[,.;:!?…]$/.test(tok);
    return Math.max(2, stripped.length) + (hasPunct ? 2.2 : 0);
  });
  const totalWeight = Math.max(
    1,
    weights.reduce((sum, w) => sum + w, 0)
  );
  const clamped = Math.min(0.9999, Math.max(0, lineProgress));
  const target = clamped * totalWeight;

  let acc = 0;
  for (let i = 0; i < words.length; i++) {
    acc += weights[i];
    if (target < acc) return i;
  }
  return words.length - 1;
}

interface ProgressSnapshot {
  activeLineIndex: number;
  lineProgress: number;
  activeWordIndex: number;
  liveMs: number;
}

export interface UseSyncedLyricProgressOptions {
  trackLineProgress?: boolean;
  trackLiveMs?: boolean;
  progressSteps?: number;
}

export function useSyncedLyricProgress(options: UseSyncedLyricProgressOptions = {}) {
  const trackLineProgress = options.trackLineProgress ?? true;
  const trackLiveMs = options.trackLiveMs ?? false;
  const progressSteps = Math.max(1, options.progressSteps ?? 12);
  const { data: lyrics, isLoading } = useLyricsQuery();
  const track = useCleflyricStore((s) => s.playback.track);
  const activeProvider = useCleflyricStore((s) => s.activeProvider);
  const lyricOffsetMs = useCleflyricStore((s) => s.lyricOffsetMs);
  const api = getElectronAPI();

  const lines = useMemo(
    () =>
      buildLineTimings(
        lyrics?.lines ?? [],
        Boolean(lyrics?.isSynced),
        track?.durationMs ?? 0
      ),
    [lyrics?.lines, lyrics?.isSynced, track?.durationMs]
  );

  const isSynced = Boolean(lyrics?.isSynced);

  const [snapshot, setSnapshot] = useState<ProgressSnapshot>({
    activeLineIndex: 0,
    lineProgress: 0,
    activeWordIndex: 0,
    liveMs: 0,
  });
  const lineProgressRef = useRef(0);
  const timeToNextMsRef = useRef(Number.POSITIVE_INFINITY);
  const isInstrumentalGapRef = useRef(false);

  useEffect(() => {
    const compute = () => {
      const rawLiveMs = Math.max(0, getLiveProgressMs());
      const effectiveMs = Math.max(0, rawLiveMs + lyricOffsetMs);
      const shouldTrackLiveMs = trackLiveMs || lines.length === 0;
      const quantizedLiveMs = shouldTrackLiveMs ? Math.floor(rawLiveMs / 500) * 500 : 0;
      const position = findLyricPosition(lines, effectiveMs, isSynced, LYRIC_LOOKAHEAD_MS);
      lineProgressRef.current = position.lineProgress;
      timeToNextMsRef.current = position.timeToNextMs;
      isInstrumentalGapRef.current = position.isInstrumentalGap;
      const idx = position.activeIndex;
      // Compatibility value for existing stages. Continuous consumers should
      // paint from lineProgressRef to avoid React work on every animation frame.
      const quantizedProgress = trackLineProgress
        ? Math.round(position.lineProgress * progressSteps) / progressSteps
        : 0;
      const wordIdx = computeActiveWordIndex(
        lines[idx]?.words ?? [],
        position.lineProgress
      );

      setSnapshot((prev) => {
        if (
          prev.activeLineIndex === idx &&
          prev.lineProgress === quantizedProgress &&
          prev.activeWordIndex === wordIdx &&
          prev.liveMs === quantizedLiveMs
        ) {
          return prev;
        }
        return {
          activeLineIndex: idx,
          lineProgress: quantizedProgress,
          activeWordIndex: wordIdx,
          liveMs: quantizedLiveMs,
        };
      });
    };

    return subscribePlaybackClock(compute);
  }, [lines, isSynced, lyricOffsetMs, trackLineProgress, trackLiveMs, progressSteps]);

  const seekToLine = useCallback(
    (timeMs: number | null) => {
      if (timeMs === null || !api || !track) return;
      const clamped = Math.max(0, Math.min(track.durationMs, timeMs - lyricOffsetMs));
      syncPlaybackClock({
        progressMs: clamped,
        durationMs: track.durationMs,
        isPlaying: getPlaybackClockSnapshot().isPlaying,
        trackId: track.id,
        forceSnap: true,
      });
      const providerApi = activeProvider === 'ytmusic' ? api.ytmusic : api.spotify;
      void providerApi.controlPlayback('seek', clamped);
      window.dispatchEvent(new CustomEvent('cleflyric:refresh-playback', { detail: { delayMs: 700 } }));
    },
    [api, activeProvider, lyricOffsetMs, track]
  );

  return {
    lyrics,
    isLoading,
    isSynced,
    lyricOffsetMs,
    track,
    lines,
    activeLineIndex: snapshot.activeLineIndex,
    lineProgress: snapshot.lineProgress,
    lineProgressRef,
    activeWordIndex: snapshot.activeWordIndex,
    liveMs: snapshot.liveMs,
    timeToNextMsRef,
    isInstrumentalGapRef,
    seekToLine,
  };
}

/**
 * Computes continuous sub-millisecond progress (0..1) within the active line
 * without triggering React re-renders; ideal for 60fps requestAnimationFrame DOM refs.
 */
export function computeExactLineProgress(
  activeLine: TimedLine | null,
  isSynced: boolean,
  lyricOffsetMs: number,
  lineCount: number
): number {
  const rawLiveMs = Math.max(0, getLiveProgressMs());
  const effectiveMs = Math.max(0, rawLiveMs + lyricOffsetMs);
  if (!activeLine || lineCount === 0) {
    return (rawLiveMs % 4000) / 4000;
  }
  if (!isSynced) {
    const totalLoop = lineCount * UNSYNCED_WINDOW_MS;
    const wrappedMs = totalLoop > 0 ? effectiveMs % totalLoop : 0;
    const local = wrappedMs - activeLine.lineIndex * UNSYNCED_WINDOW_MS;
    return Math.min(1, Math.max(0, local / UNSYNCED_WINDOW_MS));
  }
  if (activeLine.durationMs <= 0) return 0;
  return Math.min(1, Math.max(0, (effectiveMs - activeLine.startMs) / activeLine.durationMs));
}

/**
 * 60fps character-by-character typing counter that only triggers state updates
 * when the visible character count advances by >= 1 character.
 */
export function useTypedChars(
  activeLine: TimedLine | null,
  isSynced: boolean,
  lyricOffsetMs: number,
  totalChars: number,
  lineCount: number,
  typingSpan = 0.8
): number {
  const [count, setCount] = useState(1);

  useEffect(() => {
    const safeTotal = Math.max(1, totalChars);
    const compute = () => {
      const p = computeExactLineProgress(activeLine, isSynced, lyricOffsetMs, lineCount);
      const next = Math.min(safeTotal, Math.max(1, Math.ceil(safeTotal * Math.min(1, p / typingSpan))));
      setCount((prev) => (prev === next ? prev : next));
    };

    return subscribePlaybackClock(compute);
  }, [activeLine, isSynced, lyricOffsetMs, totalChars, lineCount, typingSpan]);

  return count;
}
