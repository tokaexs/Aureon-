/**
 * High-precision playback clock that computes interpolated playback position on demand
 * without triggering React re-renders at 10-60Hz.
 */

interface PlaybackClockState {
  anchorMs: number;
  anchorPerfNow: number;
  durationMs: number;
  isPlaying: boolean;
  trackId: string | null;
}

const state: PlaybackClockState = {
  anchorMs: 0,
  anchorPerfNow: typeof performance !== 'undefined' ? performance.now() : 0,
  durationMs: 1,
  isPlaying: false,
  trackId: null,
};

type Listener = () => void;
const listeners = new Set<Listener>();

export function syncPlaybackClock(params: {
  progressMs: number;
  durationMs: number;
  isPlaying: boolean;
  trackId: string | null;
  forceSnap?: boolean;
  maxDriftMs?: number;
  sampledAt?: number;
  skipDriftNudge?: boolean;
}): void {
  const now = performance.now();
  const ageMs =
    params.isPlaying && params.sampledAt
      ? Math.max(0, Math.min(800, Date.now() - params.sampledAt))
      : 0;
  const targetProgressMs = params.progressMs + ageMs;
  const live = getLiveProgressMs();
  const drift = Math.abs(live - targetProgressMs);
  const trackChanged = params.trackId !== state.trackId;
  const playStateChanged = params.isPlaying !== state.isPlaying;
  const durationChanged = params.durationMs !== state.durationMs;

  const maxDrift = params.maxDriftMs ?? 1400;

  // Avoid snap-back jitter from polling unless track/playstate changed or real seek (> maxDrift)
  if (params.forceSnap || trackChanged || playStateChanged || !params.isPlaying || drift > maxDrift) {
    state.anchorMs = Math.max(0, Math.min(params.durationMs || 1, targetProgressMs));
    state.anchorPerfNow = now;
    state.durationMs = Math.max(1, params.durationMs || 1);
    state.isPlaying = params.isPlaying;
    state.trackId = params.trackId;
    listeners.forEach((fn) => fn());
  } else {
    // Converge small drift (120ms..maxDrift) smoothly within 1-2 polls instead of lingering
    if (!params.skipDriftNudge && drift > 120) {
      const step = Math.sign(targetProgressMs - live) * Math.min(220, drift * 0.5);
      state.anchorMs = Math.max(0, Math.min(params.durationMs || 1, live + step));
      state.anchorPerfNow = now;
    }
    if (durationChanged) {
      state.durationMs = Math.max(1, params.durationMs || 1);
      listeners.forEach((fn) => fn());
    }
  }
}

export function getLiveProgressMs(): number {
  if (!state.isPlaying) {
    return state.anchorMs;
  }
  const elapsed = performance.now() - state.anchorPerfNow;
  return Math.max(0, Math.min(state.durationMs, state.anchorMs + elapsed));
}

export function getPlaybackClockSnapshot(): Readonly<PlaybackClockState> {
  return state;
}

export function subscribePlaybackClock(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
