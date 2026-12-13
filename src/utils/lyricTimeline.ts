import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLyricsQuery } from '@/hooks/useLyricsQuery';
import { getElectronAPI } from '@/services/electronBridge';
import { useSonoraStore } from '@/store/useSonoraStore';
import type { LyricLine } from '@/types/sonora';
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

export function buildLineTimings(
  lines: LyricLine[],
  isSynced: boolean,
  trackDurationMs: number
): TimedLine[] {
  if (!lines || lines.length === 0) return [];

  if (!isSynced) {
    const timed: TimedLine[] = [];
    for (let i = 0; i < lines.length; i++) {
      const text = lines[i].text.trim();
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
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const text = line.text.trim();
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
    const durationMs = Math.min(5200, Math.max(900, rawGap));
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

export function useSyncedLyricProgress() {
  const { data: lyrics, isLoading } = useLyricsQuery();
  const track = useSonoraStore((s) => s.playback.track);
  const activeProvider = useSonoraStore((s) => s.activeProvider);
  const lyricOffsetMs = useSonoraStore((s) => s.lyricOffsetMs);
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

  useEffect(() => {
    const compute = () => {
      const rawLiveMs = Math.max(0, getLiveProgressMs());
      const effectiveMs = Math.max(0, rawLiveMs + 180 + lyricOffsetMs);
      const quantizedLiveMs = Math.floor(rawLiveMs / 250) * 250;

      if (lines.length === 0) {
        setSnapshot((prev) =>
          prev.activeLineIndex === 0 &&
          prev.lineProgress === 0 &&
          prev.activeWordIndex === 0 &&
          prev.liveMs === quantizedLiveMs
            ? prev
            : {
                activeLineIndex: 0,
                lineProgress: 0,
                activeWordIndex: 0,
                liveMs: quantizedLiveMs,
              }
        );
        return;
      }

      let idx = 0;
      let rawProgress = 0;

      if (!isSynced) {
        const totalLoop = lines.length * UNSYNCED_WINDOW_MS;
        const wrappedMs = totalLoop > 0 ? effectiveMs % totalLoop : 0;
        idx = Math.min(
          lines.length - 1,
          Math.max(0, Math.floor(wrappedMs / UNSYNCED_WINDOW_MS))
        );
        rawProgress = (wrappedMs - idx * UNSYNCED_WINDOW_MS) / UNSYNCED_WINDOW_MS;
      } else {
        for (let i = 0; i < lines.length; i++) {
          if (effectiveMs >= lines[i].startMs) {
            idx = i;
          } else {
            break;
          }
        }
        const active = lines[idx];
        rawProgress =
          active && active.durationMs > 0
            ? (effectiveMs - active.startMs) / active.durationMs
            : 0;
      }

      const clampedProgress = Math.min(1, Math.max(0, rawProgress));
      const quantizedProgress = Math.round(clampedProgress * 50) / 50;
      const wordIdx = computeActiveWordIndex(
        lines[idx]?.words ?? [],
        quantizedProgress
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

    compute();

    let rafId = 0;
    let lastCheck = 0;

    const loop = (now: number) => {
      if (now - lastCheck >= 35) {
        lastCheck = now;
        compute();
      }
      rafId = getPlaybackClockSnapshot().isPlaying
        ? requestAnimationFrame(loop)
        : 0;
    };

    const kick = () => {
      compute();
      if (rafId) cancelAnimationFrame(rafId);
      if (getPlaybackClockSnapshot().isPlaying) {
        rafId = requestAnimationFrame(loop);
      }
    };

    kick();
    const unsub = subscribePlaybackClock(kick);
    return () => {
      unsub();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [lines, isSynced, lyricOffsetMs]);

  const seekToLine = useCallback(
    (timeMs: number | null) => {
      if (timeMs === null || !api || !track) return;
      const clamped = Math.max(0, timeMs);
      syncPlaybackClock({
        progressMs: clamped,
        durationMs: track.durationMs,
        isPlaying: getPlaybackClockSnapshot().isPlaying,
        trackId: track.id,
        forceSnap: true,
      });
      const providerApi = activeProvider === 'ytmusic' ? api.ytmusic : api.spotify;
      void providerApi.controlPlayback('seek', clamped);
    },
    [api, activeProvider, track]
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
    activeWordIndex: snapshot.activeWordIndex,
    liveMs: snapshot.liveMs,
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
  const effectiveMs = Math.max(0, rawLiveMs + 180 + lyricOffsetMs);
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

    compute();
    let rafId = 0;
    const loop = () => {
      compute();
      rafId = getPlaybackClockSnapshot().isPlaying ? requestAnimationFrame(loop) : 0;
    };
    const kick = () => {
      compute();
      if (rafId) cancelAnimationFrame(rafId);
      if (getPlaybackClockSnapshot().isPlaying) {
        rafId = requestAnimationFrame(loop);
      }
    };

    kick();
    const unsub = subscribePlaybackClock(kick);
    return () => {
      unsub();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [activeLine, isSynced, lyricOffsetMs, totalChars, lineCount, typingSpan]);

  return count;
}
