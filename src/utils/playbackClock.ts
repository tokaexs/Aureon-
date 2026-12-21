/**
 * Monotonic playback clock. Provider updates correct this clock, while UI and
 * lyric consumers read an interpolated position without putting frame updates
 * into React or Zustand.
 */

interface PlaybackClockState {
  anchorProgressMs: number;
  anchorPerfNow: number;
  durationMs: number;
  isPlaying: boolean;
  playbackRate: number;
  trackId: string | null;
  slewOffsetMs: number;
  slewStartedAt: number;
  slewDurationMs: number;
  slewLinear: boolean;
  lastLocalSnapAt: number;
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

const state: PlaybackClockState = {
  anchorProgressMs: 0,
  anchorPerfNow: now(),
  durationMs: 1,
  isPlaying: false,
  playbackRate: 1,
  trackId: null,
  slewOffsetMs: 0,
  slewStartedAt: 0,
  slewDurationMs: 250,
  slewLinear: false,
  lastLocalSnapAt: 0,
};

type Listener = () => void;
const listeners = new Set<Listener>();
let frameId = 0;
let documentVisible = typeof document === 'undefined' || document.visibilityState !== 'hidden';

function notifyListeners(): void {
  for (const listener of [...listeners]) listener();
}

function stopFrameLoop(): void {
  if (frameId && typeof cancelAnimationFrame !== 'undefined') {
    cancelAnimationFrame(frameId);
    frameId = 0;
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    const visible = document.visibilityState !== 'hidden';
    if (visible === documentVisible) return;
    documentVisible = visible;
    if (visible) notifyListeners();
    updateFrameLoop();
  });
}

function tickListeners(): void {
  frameId = 0;
  if (!documentVisible || !state.isPlaying || listeners.size === 0) return;
  notifyListeners();
  if (documentVisible && state.isPlaying && listeners.size > 0) {
    frameId = requestAnimationFrame(tickListeners);
  }
}

function updateFrameLoop(): void {
  if (!documentVisible || !state.isPlaying || listeners.size === 0) {
    stopFrameLoop();
    return;
  }
  if (!frameId && typeof requestAnimationFrame !== 'undefined') {
    frameId = requestAnimationFrame(tickListeners);
  }
}

function applyAnchor(progressMs: number, durationMs: number, at: number): void {
  state.anchorProgressMs = Math.max(0, Math.min(durationMs, progressMs));
  state.anchorPerfNow = at;
  state.durationMs = durationMs;
  state.slewOffsetMs = 0;
  state.slewStartedAt = 0;
  state.slewLinear = false;
}

export function syncPlaybackClock(params: {
  progressMs: number;
  durationMs: number;
  isPlaying: boolean;
  trackId: string | null;
  playbackRate?: number;
  forceSnap?: boolean;
  sampledAt?: number;
  requestStartedAt?: number;
  rttMs?: number;
  skipDriftNudge?: boolean;
}): void {
  const at = now();
  const durationMs = Math.max(1, params.durationMs || 1);
  const playbackRate = Number.isFinite(params.playbackRate)
    ? Math.max(0.25, Math.min(4, params.playbackRate ?? 1))
    : 1;
  const trackChanged = params.trackId !== state.trackId;
  const durationChanged = durationMs !== state.durationMs;

  if (!params.forceSnap && !trackChanged) {
    if (typeof params.requestStartedAt === 'number' && params.requestStartedAt < state.lastLocalSnapAt) {
      if (durationChanged) state.durationMs = durationMs;
      return;
    }
    if (state.lastLocalSnapAt > 0 && at - state.lastLocalSnapAt < 900) {
      if (durationChanged) state.durationMs = durationMs;
      return;
    }
  }

  const sampleAgeMs =
    params.isPlaying && Number.isFinite(params.sampledAt)
      ? Math.max(0, Math.min(800, Date.now() - (params.sampledAt ?? Date.now())))
      : 0;
  const halfRttMs = params.isPlaying
    ? Math.max(0, Math.min(250, (params.rttMs ?? 0) / 2))
    : 0;
  const targetProgressMs = Math.max(
    0,
    Math.min(durationMs, params.progressMs + (sampleAgeMs + halfRttMs) * playbackRate)
  );
  const live = getCurrentProgressMs();
  const drift = targetProgressMs - live;
  const absDrift = Math.abs(drift);
  const playStateChanged = params.isPlaying !== state.isPlaying;
  const rateChanged = playbackRate !== state.playbackRate;

  state.playbackRate = playbackRate;
  state.trackId = params.trackId;

  if (params.forceSnap || trackChanged || playStateChanged || rateChanged || !params.isPlaying) {
    if (params.forceSnap) {
      state.lastLocalSnapAt = at;
    }
    applyAnchor(targetProgressMs, durationMs, at);
    state.isPlaying = params.isPlaying;
    notifyListeners();
    updateFrameLoop();
    return;
  }

  state.isPlaying = params.isPlaying;
  if (!params.skipDriftNudge && absDrift > 350) {
    applyAnchor(targetProgressMs, durationMs, at);
  } else if (!params.skipDriftNudge && absDrift >= 80) {
    // Forward catch-up eases quickly; backward drift slows linearly so playback
    // never runs backwards across a lyric boundary.
    state.anchorProgressMs = live;
    state.anchorPerfNow = at;
    state.slewOffsetMs = drift;
    state.slewStartedAt = at;
    if (drift < 0) {
      state.slewLinear = true;
      state.slewDurationMs = Math.max(400, Math.round(absDrift * 3.0));
    } else {
      state.slewLinear = false;
      state.slewDurationMs = Math.max(250, Math.round(absDrift * 1.6));
    }
  }

  if (durationChanged) state.durationMs = durationMs;
  if (trackChanged || playStateChanged || rateChanged || durationChanged || absDrift >= 80) {
    notifyListeners();
  }
  updateFrameLoop();
}

export function getCurrentProgressMs(): number {
  const at = now();
  const elapsed = state.isPlaying ? Math.max(0, at - state.anchorPerfNow) * state.playbackRate : 0;
  const base = state.anchorProgressMs + elapsed;
  let correction = 0;

  if (state.slewOffsetMs !== 0) {
    const t = Math.max(0, Math.min(1, (at - state.slewStartedAt) / state.slewDurationMs));
    const eased = state.slewLinear ? t : 1 - (1 - t) * (1 - t);
    correction = state.slewOffsetMs * eased;
    if (t >= 1) {
      state.anchorProgressMs = Math.max(0, Math.min(state.durationMs, base + state.slewOffsetMs));
      state.anchorPerfNow = at;
      state.slewOffsetMs = 0;
      state.slewLinear = false;
      return state.anchorProgressMs;
    }
  }

  return Math.max(0, Math.min(state.durationMs, base + correction));
}

/** Backwards-compatible alias for existing playback consumers. */
export const getLiveProgressMs = getCurrentProgressMs;

export function getPlaybackClockSnapshot(): Readonly<PlaybackClockState> {
  return state;
}

/**
 * Subscribe to clock corrections and the shared animation-frame clock. The
 * clock owns one rAF regardless of how many active lyric/UI consumers listen.
 */
export function subscribePlaybackClock(listener: Listener): () => void {
  listeners.add(listener);
  listener();
  updateFrameLoop();
  return () => {
    listeners.delete(listener);
    updateFrameLoop();
  };
}
