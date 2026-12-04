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
}): void {
  const now = performance.now();
  const live = getLiveProgressMs();
  const drift = Math.abs(live - params.progressMs);
  const trackChanged = params.trackId !== state.trackId;
  const playStateChanged = params.isPlaying !== state.isPlaying;
  const durationChanged = params.durationMs !== state.durationMs;

  // Avoid snap-back jitter from Spotify 3s polling unless track/playstate changed or real seek (>1.4s)
  if (params.forceSnap || trackChanged || playStateChanged || !params.isPlaying || drift > 1400) {
    state.anchorMs = Math.max(0, Math.min(params.durationMs || 1, params.progressMs));
    state.anchorPerfNow = now;
    state.durationMs = Math.max(1, params.durationMs || 1);
    state.isPlaying = params.isPlaying;
    state.trackId = params.trackId;
    listeners.forEach((fn) => fn());
  } else if (durationChanged) {
    state.durationMs = Math.max(1, params.durationMs || 1);
    listeners.forEach((fn) => fn());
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
