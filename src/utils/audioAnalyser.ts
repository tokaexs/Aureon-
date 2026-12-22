import { getLiveProgressMs } from '@/utils/playbackClock';
import { getBeatState, getSongBpm, getTapBeatOverride } from '@/utils/starBeat';

const BAND_COUNT = 64;

export type AudioSourceMode = 'reactive-synth' | 'microphone' | 'system-audio';

export interface AudioFrame {
  bands: Uint8Array;
  bass: number;
  mid: number;
  high: number;
  energy: number;
  beatPulse: number;
  beatHit: boolean;
  beatIndex: number;
  isBarDownbeat: boolean;
  isLiveAudio: boolean;
  bpm: number;
}

class CleflyricAudioEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private stream: MediaStream | null = null;
  private freqBuf = new Uint8Array(BAND_COUNT);
  private bands = new Uint8Array(BAND_COUNT);
  private sourceMode: AudioSourceMode = 'reactive-synth';
  private prevBass = 0;
  private avgBass = 0.15;
  private bassDev = 0.04;
  private smoothBass = 0;
  private sinceBeat = 1;
  private lastBeatIndex = -1;
  private smoothPulse = 0;
  private liveOnsetsMs: number[] = [];
  private liveBpm: number | null = null;
  private listeners = new Set<() => void>();

  getMode(): AudioSourceMode {
    return this.sourceMode;
  }

  isLiveActive(): boolean {
    return this.analyser !== null && this.stream !== null;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private notify(): void {
    this.listeners.forEach((fn) => fn());
  }

  async enableMicrophone(): Promise<boolean> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return false;
    try {
      this.disableLive();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      this.attachStream(stream, 'microphone');
      return true;
    } catch {
      return false;
    }
  }

  async enableSystemAudio(): Promise<boolean> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) return false;
    try {
      this.disableLive();
      const stream = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true });
      // Stop video track immediately if only audio spectrum is needed
      for (const vt of stream.getVideoTracks()) {
        vt.stop();
      }
      if (stream.getAudioTracks().length === 0) {
        return false;
      }
      this.attachStream(stream, 'system-audio');
      return true;
    } catch {
      return false;
    }
  }

  private attachStream(stream: MediaStream, mode: AudioSourceMode): void {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.62;
    src.connect(analyser);

    this.ctx = ctx;
    this.analyser = analyser;
    this.stream = stream;
    this.sourceMode = mode;
    this.freqBuf = new Uint8Array(analyser.frequencyBinCount);

    stream.getAudioTracks().forEach((t) => {
      t.addEventListener('ended', () => this.disableLive());
    });
    this.notify();
  }

  disableLive(): void {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.analyser = null;
    this.sourceMode = 'reactive-synth';
    this.liveOnsetsMs = [];
    this.liveBpm = null;
    this.smoothBass = 0;
    this.notify();
  }

  sample(dt: number, vibeEnergy: number, trackId: string | undefined, isPlaying: boolean): AudioFrame {
    const bpm = getSongBpm(vibeEnergy, trackId);
    const progressMs = getLiveProgressMs();
    const tapAnchorMs = getTapBeatOverride(trackId)?.phaseAnchorMs ?? 0;
    const beat = getBeatState(progressMs, bpm, isPlaying, tapAnchorMs);

    if (this.analyser && this.ctx && this.ctx.state === 'running') {
      this.analyser.getByteFrequencyData(this.freqBuf);
      const binLen = this.freqBuf.length;
      let midSum = 0;
      let highSum = 0;

      for (let i = 0; i < BAND_COUNT; i++) {
        const idx = Math.min(binLen - 1, Math.floor((i / BAND_COUNT) * binLen * 0.75));
        const val = this.freqBuf[idx];
        this.bands[i] = val;
        const norm = val / 255;
        if (i >= 10 && i < 34) midSum += norm;
        else if (i >= 34) highSum += norm;
      }

      // Strict kick-drum transient isolation (bins 1..2 = ~45-185Hz at 48kHz with fftSize 512)
      const kickBins = Math.min(2, binLen - 1);
      let rawKick = 0;
      for (let b = 1; b <= kickBins; b++) {
        rawKick += this.freqBuf[b] / 255;
      }
      const instantBass = rawKick / Math.max(1, kickBins);
      const attack = instantBass > this.smoothBass ? 32 : 12;
      this.smoothBass += (instantBass - this.smoothBass) * (1 - Math.exp(-dt * attack));

      const mid = midSum / 24;
      const high = highSum / 30;
      const energy = Math.min(1.4, 0.55 + this.smoothBass * 0.65 + mid * 0.28);

      // Pure percussive onset flux (ignores sustained vocals/pads/basslines)
      const flux = Math.max(0, instantBass - this.prevBass);
      const avgAlpha = 1 - Math.exp(-dt * 6.0);
      const devAlpha = 1 - Math.exp(-dt * 7.2);
      this.avgBass += (instantBass - this.avgBass) * avgAlpha;
      this.bassDev += (flux - this.bassDev) * devAlpha;
      const dynamicThresh = Math.max(0.042, this.bassDev * 2.1);
      const minBeatInterval = this.liveBpm ? Math.max(0.2, (60 / this.liveBpm) * 0.6) : 0.22;
      const hit = flux > dynamicThresh && this.sinceBeat > minBeatInterval && instantBass > 0.06;

      if (hit) {
        const nowMs = performance.now();
        const lastOnset = this.liveOnsetsMs[this.liveOnsetsMs.length - 1];
        if (!lastOnset || nowMs - lastOnset > 2200) {
          this.liveOnsetsMs = [nowMs];
        } else {
          this.liveOnsetsMs = [...this.liveOnsetsMs.slice(-7), nowMs];
          if (this.liveOnsetsMs.length >= 3) {
            const intervals: number[] = [];
            for (let k = 1; k < this.liveOnsetsMs.length; k++) {
              const gap = this.liveOnsetsMs[k] - this.liveOnsetsMs[k - 1];
              if (gap >= 320 && gap <= 1100) intervals.push(gap);
            }
            if (intervals.length >= 2) {
              intervals.sort((x, y) => x - y);
              const med = intervals[Math.floor(intervals.length / 2)];
              const est = Math.round(Math.min(185, Math.max(55, 60_000 / med)));
              this.liveBpm = this.liveBpm ? Math.round(this.liveBpm * 0.7 + est * 0.3) : est;
            }
          }
        }
        this.smoothPulse = 1;
        this.sinceBeat = 0;
      } else {
        this.smoothPulse *= Math.exp(-dt * 8.5);
        if (this.smoothPulse < 0.005) this.smoothPulse = 0;
        this.sinceBeat += dt;
      }
      this.prevBass = instantBass;

      return {
        bands: this.bands,
        bass: this.smoothBass,
        mid,
        high,
        energy,
        beatPulse: this.smoothPulse,
        beatHit: hit,
        beatIndex: beat.beatIndex,
        isBarDownbeat: beat.isBarDownbeat,
        isLiveAudio: true,
        bpm: this.liveBpm ?? bpm,
      };
    }

    // Reactive synthesized spectrum locked to the song's live playback clock + BPM
    const t = progressMs / 1000;
    const amp = isPlaying ? Math.min(1.25, Math.max(0.35, vibeEnergy * 0.78)) : 0.08;
    const kick = isPlaying ? beat.beatPulse : 0;
    let bassSum = 0;
    let midSum = 0;
    let highSum = 0;

    for (let i = 0; i < BAND_COUNT; i++) {
      const f = i / (BAND_COUNT - 1);
      const wave = 0.5 + 0.5 * Math.sin(t * (2.2 + f * 5.2) + i * 0.7);
      const shape = (0.3 + 0.7 * Math.pow(1 - f, 1.4)) * wave * 0.55 + kick * Math.pow(1 - f, 1.2) * 0.65;
      const val = Math.min(255, Math.max(0, Math.round(shape * amp * 255)));
      this.bands[i] = val;
      const norm = val / 255;
      if (i < 10) bassSum += norm;
      else if (i < 34) midSum += norm;
      else highSum += norm;
    }

    const beatHit = isPlaying && beat.beatIndex !== this.lastBeatIndex;
    if (beatHit) {
      this.lastBeatIndex = beat.beatIndex;
      this.smoothPulse = 1;
    } else {
      this.smoothPulse = Math.max(beat.beatPulse, this.smoothPulse * Math.exp(-dt * 5.2));
    }

    return {
      bands: this.bands,
      bass: bassSum / 10,
      mid: midSum / 24,
      high: highSum / 30,
      energy: vibeEnergy,
      beatPulse: isPlaying ? this.smoothPulse : 0,
      beatHit,
      beatIndex: beat.beatIndex,
      isBarDownbeat: beat.isBarDownbeat,
      isLiveAudio: false,
      bpm,
    };
  }
}

export const audioEngine = new CleflyricAudioEngine();
