import type { StarFormationOverride } from '@/types/sonora';

export type StarFormation = 'cascade' | 'orbit' | 'ascent' | 'spiral';

export interface StarEnvironmentProfile {
  formation: StarFormation;
  bpm: number;
  /** Galaxy disk tilt [rx, ry, rz] in radians */
  galaxyTilt: [number, number, number];
  /** Base spiral rotation multiplier */
  spinMultiplier: number;
  /** Beats between automatic shooting stars (1 = every beat, 2 = every 2 beats, etc.) */
  meteorEveryBeats: number;
  /** Extra burst meteors on every 4-beat bar downbeat */
  barBurstCount: number;
}

export interface BeatState {
  beatIndex: number;
  beatPhase: number;
  /** Sharp kick on beat hit (1 -> 0) */
  beatPulse: number;
  /** True on the first beat of a 4-beat bar */
  isBarDownbeat: boolean;
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Deterministic per-song BPM derived from vibe energy + track ID so every
 * song has a distinct natural beat cadence without audio scraping.
 */
export function getSongBpm(energy: number, trackId?: string): number {
  const clamped = Math.min(1.35, Math.max(0.55, energy));
  const norm = (clamped - 0.55) / 0.8; // 0..1
  const baseBpm = 74 + norm * 60; // 74..134 BPM
  const jitter = trackId ? ((hashString(trackId) % 13) - 6) : 0; // -6..+6 BPM
  return Math.round(Math.min(142, Math.max(68, baseBpm + jitter)));
}

/**
 * Computes the current beat index, phase (0..1), and decaying beat pulse
 * locked to the song's live playback clock.
 */
export function getBeatState(progressMs: number, bpm: number, isPlaying: boolean): BeatState {
  if (!isPlaying || bpm <= 0) {
    return { beatIndex: 0, beatPhase: 0, beatPulse: 0, isBarDownbeat: false };
  }
  const beatsElapsed = Math.max(0, (progressMs / 1000) * (bpm / 60));
  const beatIndex = Math.floor(beatsElapsed);
  const beatPhase = beatsElapsed - beatIndex;
  const beatPulse = Math.pow(1 - beatPhase, 3.6);
  return {
    beatIndex,
    beatPhase,
    beatPulse,
    isBarDownbeat: beatIndex % 4 === 0,
  };
}

const FORMATIONS: readonly StarFormation[] = ['cascade', 'orbit', 'ascent', 'spiral'];

/**
 * Selects a song-specific star formation and 3D galaxy environment based on
 * track identity and song energy.
 */
export function getStarEnvironment(
  trackId: string | undefined,
  energy: number,
  override: StarFormationOverride = 'auto',
): StarEnvironmentProfile {
  const id = trackId || 'sonora-demo';
  const h = hashString(id);
  const bpm = getSongBpm(energy, id);

  // Bias formation selection by energy while still varying across tracks
  let formation: StarFormation;
  if (override !== 'auto') {
    formation = override;
  } else if (energy >= 1.1) {
    formation = h % 2 === 0 ? 'ascent' : 'spiral';
  } else if (energy <= 0.72) {
    formation = h % 2 === 0 ? 'orbit' : 'cascade';
  } else {
    formation = FORMATIONS[h % FORMATIONS.length];
  }

  const tiltPresets: Record<StarFormation, [number, number, number]> = {
    cascade: [0.48, 0.12, -0.34],
    orbit: [0.64, -0.18, 0.22],
    ascent: [0.36, 0.26, -0.52],
    spiral: [0.54, -0.24, 0.42],
  };

  const meteorEveryBeats = energy >= 1.05 ? 1 : energy >= 0.8 ? 2 : 3;
  const barBurstCount = energy >= 1.1 ? 3 : energy >= 0.82 ? 2 : 1;
  const spinMultiplier = 0.75 + (energy - 0.55) * 0.9;

  return {
    formation,
    bpm,
    galaxyTilt: tiltPresets[formation],
    spinMultiplier,
    meteorEveryBeats,
    barBurstCount,
  };
}

/** Parses `#rrggbb` into `r, g, b` integers (0..255). */
export function hexToRgb(hex: string, fallback: [number, number, number] = [244, 114, 182]): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
  } else if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
  }
  return fallback;
}
