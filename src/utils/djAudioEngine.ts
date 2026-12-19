export type DeckId = 'A' | 'B';

export interface DeckEqState {
  hi: number; // -1 .. 1
  mid: number; // -1 .. 1
  lo: number; // -1 .. 1
}

export interface DeckFxState {
  filter: boolean;
  echo: boolean;
  strobe: boolean;
  drop: boolean;
}

export interface DeckMetaInput {
  id: string;
  title: string;
  artist: string;
  albumArtUrl?: string;
  isLocalFile?: boolean;
  isPreview?: boolean;
}

export interface DeckSnapshot {
  loaded: boolean;
  id: string;
  title: string;
  artist: string;
  albumArtUrl: string;
  isLocalFile: boolean;
  isPreview: boolean;
  isPlaying: boolean;
  currentTimeSec: number;
  durationSec: number;
  cueSec: number;
  loop: boolean;
  playbackRate: number;
  waveform: number[];
}

export interface DeckLevel {
  vu: number;
  bass: number;
  bands: number[];
}

interface InternalDeck {
  audio: HTMLAudioElement;
  source: MediaElementAudioSourceNode;
  lowFilter: BiquadFilterNode;
  midFilter: BiquadFilterNode;
  highFilter: BiquadFilterNode;
  lpfFilter: BiquadFilterNode;
  channelGain: GainNode;
  crossfadeGain: GainNode;
  analyser: AnalyserNode;
  freqBuf: Uint8Array<ArrayBuffer>;
  blobUrl: string | null;
  loaded: boolean;
  id: string;
  title: string;
  artist: string;
  albumArtUrl: string;
  isLocalFile: boolean;
  isPreview: boolean;
  isPlaying: boolean;
  cueSec: number;
  loop: boolean;
  playbackRate: number;
  waveform: number[];
  eq: DeckEqState;
  channelVolume: number;
}

const DEFAULT_WAVEFORM_BARS = 56;
const EMPTY_WAVEFORM = Array.from({ length: DEFAULT_WAVEFORM_BARS }, () => 0.14);

function eqToGainDb(val: number): number {
  const clamped = Math.max(-1, Math.min(1, val));
  // Deeper cut (-24dB) than boost (+12dB) like a real Pioneer mixer
  return clamped < 0 ? clamped * 24 : clamped * 12;
}

async function extractWaveformPeaks(
  ctx: AudioContext,
  arrayBuffer: ArrayBuffer,
  bars = DEFAULT_WAVEFORM_BARS
): Promise<number[]> {
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const ch0 = decoded.getChannelData(0);
    const ch1 = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : null;
    const total = ch0.length;
    if (total === 0) return EMPTY_WAVEFORM.slice();

    const blockSize = Math.max(1, Math.floor(total / bars));
    const peaks = new Array<number>(bars);
    let maxPeak = 0.001;

    for (let i = 0; i < bars; i++) {
      const start = i * blockSize;
      const end = Math.min(total, start + blockSize);
      let sumSq = 0;
      let count = 0;
      // Stride slightly for super-fast decode analysis on long tracks
      const stride = Math.max(1, Math.floor((end - start) / 512));
      for (let j = start; j < end; j += stride) {
        const s = ch1 ? (ch0[j] + ch1[j]) * 0.5 : ch0[j];
        sumSq += s * s;
        count++;
      }
      const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
      peaks[i] = rms;
      if (rms > maxPeak) maxPeak = rms;
    }

    return peaks.map((p) => Math.max(0.1, Math.min(1, p / maxPeak)));
  } catch {
    return Array.from({ length: bars }, (_, i) => 0.25 + 0.55 * Math.abs(Math.sin(i * 0.37)));
  }
}

class DjAudioEngine {
  private ctx: AudioContext | null = null;
  private dropBassBoost: BiquadFilterNode | null = null;
  private echoSendGain: GainNode | null = null;
  private echoDelay: DelayNode | null = null;
  private decks: Record<DeckId, InternalDeck | null> = { A: null, B: null };
  private crossfader = 0.18;
  private fx: DeckFxState = { filter: false, echo: false, strobe: false, drop: false };
  private bpm = 124;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    const dropBassBoost = ctx.createBiquadFilter();
    dropBassBoost.type = 'lowshelf';
    dropBassBoost.frequency.value = 120;
    dropBassBoost.gain.value = 0;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.95;

    dropBassBoost.connect(masterGain);
    masterGain.connect(ctx.destination);

    // Parallel Echo Send Bus
    const echoSendGain = ctx.createGain();
    echoSendGain.gain.value = 0;

    const echoDelay = ctx.createDelay(1.2);
    echoDelay.delayTime.value = Math.max(0.15, Math.min(0.75, (60 / this.bpm) * 0.75));

    const echoFeedback = ctx.createGain();
    echoFeedback.gain.value = 0.42;

    const echoHighpass = ctx.createBiquadFilter();
    echoHighpass.type = 'highpass';
    echoHighpass.frequency.value = 320;

    echoSendGain.connect(echoDelay);
    echoDelay.connect(echoHighpass);
    echoHighpass.connect(echoFeedback);
    echoFeedback.connect(echoDelay);
    echoHighpass.connect(masterGain);

    this.ctx = ctx;
    this.dropBassBoost = dropBassBoost;
    this.echoSendGain = echoSendGain;
    this.echoDelay = echoDelay;
    return ctx;
  }

  private ensureDeck(deckId: DeckId): InternalDeck | null {
    const existing = this.decks[deckId];
    if (existing) return existing;

    const ctx = this.ensureContext();
    if (!ctx || !this.dropBassBoost || !this.echoSendGain) return null;

    const audio = document.createElement('audio');
    audio.preload = 'auto';
    audio.crossOrigin = 'anonymous';

    const source = ctx.createMediaElementSource(audio);

    const lowFilter = ctx.createBiquadFilter();
    lowFilter.type = 'lowshelf';
    lowFilter.frequency.value = 250;
    lowFilter.gain.value = 0;

    const midFilter = ctx.createBiquadFilter();
    midFilter.type = 'peaking';
    midFilter.frequency.value = 1000;
    midFilter.Q.value = 0.9;
    midFilter.gain.value = 0;

    const highFilter = ctx.createBiquadFilter();
    highFilter.type = 'highshelf';
    highFilter.frequency.value = 4000;
    highFilter.gain.value = 0;

    const lpfFilter = ctx.createBiquadFilter();
    lpfFilter.type = 'lowpass';
    lpfFilter.frequency.value = 20_000;
    lpfFilter.Q.value = 0.7;

    const channelGain = ctx.createGain();
    channelGain.gain.value = deckId === 'A' ? 0.9 : 0.85;

    const crossfadeGain = ctx.createGain();
    crossfadeGain.gain.value =
      deckId === 'A'
        ? Math.cos(this.crossfader * Math.PI * 0.5)
        : Math.sin(this.crossfader * Math.PI * 0.5);

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.7;

    source.connect(lowFilter);
    lowFilter.connect(midFilter);
    midFilter.connect(highFilter);
    highFilter.connect(lpfFilter);
    lpfFilter.connect(channelGain);
    channelGain.connect(crossfadeGain);
    crossfadeGain.connect(analyser);
    analyser.connect(this.dropBassBoost);
    crossfadeGain.connect(this.echoSendGain);

    const internal: InternalDeck = {
      audio,
      source,
      lowFilter,
      midFilter,
      highFilter,
      lpfFilter,
      channelGain,
      crossfadeGain,
      analyser,
      freqBuf: new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount)),
      blobUrl: null,
      loaded: false,
      id: '',
      title: '',
      artist: '',
      albumArtUrl: '',
      isLocalFile: false,
      isPreview: false,
      isPlaying: false,
      cueSec: 0,
      loop: false,
      playbackRate: 1,
      waveform: EMPTY_WAVEFORM.slice(),
      eq: { hi: 0, mid: 0, lo: 0 },
      channelVolume: deckId === 'A' ? 0.9 : 0.85,
    };

    audio.addEventListener('play', () => {
      internal.isPlaying = true;
    });
    audio.addEventListener('pause', () => {
      internal.isPlaying = false;
    });
    audio.addEventListener('ended', () => {
      if (!internal.loop) {
        internal.isPlaying = false;
      }
    });

    this.decks[deckId] = internal;
    this.applyFxToDeck(internal);
    return internal;
  }

  private applyFxToDeck(deck: InternalDeck): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const targetFreq = this.fx.filter ? 620 : 20_000;
    const targetQ = this.fx.filter ? 4.2 : 0.7;
    deck.lpfFilter.frequency.setTargetAtTime(targetFreq, now, 0.04);
    deck.lpfFilter.Q.setTargetAtTime(targetQ, now, 0.04);
  }

  private revokeDeckBlob(deck: InternalDeck): void {
    if (deck.blobUrl) {
      URL.revokeObjectURL(deck.blobUrl);
      deck.blobUrl = null;
    }
  }

  async loadDeckFromBytes(
    deckId: DeckId,
    bytes: Uint8Array,
    mimeType: string,
    meta: DeckMetaInput
  ): Promise<DeckSnapshot | null> {
    const ctx = this.ensureContext();
    const deck = this.ensureDeck(deckId);
    if (!ctx || !deck) return null;

    deck.audio.pause();
    this.revokeDeckBlob(deck);

    const safeBytes = new Uint8Array(bytes.byteLength);
    safeBytes.set(bytes);
    const blob = new Blob([safeBytes], { type: mimeType || 'audio/mp4' });
    const blobUrl = URL.createObjectURL(blob);

    deck.blobUrl = blobUrl;
    deck.audio.src = blobUrl;
    deck.audio.loop = Boolean(meta.isPreview);
    deck.audio.playbackRate = 1;
    deck.audio.currentTime = 0;

    deck.loaded = true;
    deck.id = meta.id;
    deck.title = meta.title;
    deck.artist = meta.artist;
    deck.albumArtUrl = meta.albumArtUrl || '';
    deck.isLocalFile = Boolean(meta.isLocalFile);
    deck.isPreview = Boolean(meta.isPreview);
    deck.isPlaying = false;
    deck.cueSec = 0;
    deck.loop = Boolean(meta.isPreview);
    deck.playbackRate = 1;

    await new Promise<void>((resolve) => {
      if (deck.audio.readyState >= 1) {
        resolve();
        return;
      }
      const onReady = () => {
        deck.audio.removeEventListener('loadedmetadata', onReady);
        deck.audio.removeEventListener('error', onReady);
        resolve();
      };
      deck.audio.addEventListener('loadedmetadata', onReady);
      deck.audio.addEventListener('error', onReady);
      window.setTimeout(onReady, 2500);
    });

    deck.waveform = await extractWaveformPeaks(ctx, safeBytes.buffer, DEFAULT_WAVEFORM_BARS);
    return this.getDeckSnapshot(deckId);
  }

  async loadDeckFromFile(deckId: DeckId, file: File): Promise<DeckSnapshot | null> {
    const buffer = await file.arrayBuffer();
    const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
    const parts = baseName.split(/\s+-\s+/);
    const artist = parts.length >= 2 ? parts[0].trim() : 'Local Audio';
    const title = parts.length >= 2 ? parts.slice(1).join(' - ').trim() : baseName || 'Untitled Track';

    return this.loadDeckFromBytes(deckId, new Uint8Array(buffer), file.type || 'audio/mpeg', {
      id: `local:${file.name}:${file.size}:${file.lastModified}`,
      title,
      artist,
      isLocalFile: true,
      isPreview: false,
    });
  }

  unloadDeck(deckId: DeckId): void {
    const deck = this.decks[deckId];
    if (!deck) return;
    deck.audio.pause();
    deck.audio.removeAttribute('src');
    deck.audio.load();
    this.revokeDeckBlob(deck);
    deck.loaded = false;
    deck.id = '';
    deck.title = '';
    deck.artist = '';
    deck.albumArtUrl = '';
    deck.isLocalFile = false;
    deck.isPreview = false;
    deck.isPlaying = false;
    deck.cueSec = 0;
    deck.loop = false;
    deck.playbackRate = 1;
    deck.waveform = EMPTY_WAVEFORM.slice();
  }

  async play(deckId: DeckId): Promise<boolean> {
    const deck = this.decks[deckId];
    if (!deck || !deck.loaded) return false;
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    try {
      await deck.audio.play();
      deck.isPlaying = true;
      return true;
    } catch {
      return false;
    }
  }

  pause(deckId: DeckId): void {
    const deck = this.decks[deckId];
    if (!deck) return;
    deck.audio.pause();
    deck.isPlaying = false;
  }

  async togglePlay(deckId: DeckId): Promise<boolean> {
    const deck = this.decks[deckId];
    if (!deck || !deck.loaded) return false;
    if (deck.isPlaying && !deck.audio.paused) {
      this.pause(deckId);
      return false;
    }
    return this.play(deckId);
  }

  seek(deckId: DeckId, sec: number): void {
    const deck = this.decks[deckId];
    if (!deck || !deck.loaded) return;
    const dur = Number.isFinite(deck.audio.duration) ? deck.audio.duration : 0;
    const clamped = dur > 0 ? Math.max(0, Math.min(dur, sec)) : Math.max(0, sec);
    deck.audio.currentTime = clamped;
  }

  nudge(deckId: DeckId, deltaSec: number): void {
    const deck = this.decks[deckId];
    if (!deck || !deck.loaded) return;
    this.seek(deckId, (deck.audio.currentTime || 0) + deltaSec);
  }

  setCue(deckId: DeckId, sec?: number): void {
    const deck = this.decks[deckId];
    if (!deck || !deck.loaded) return;
    deck.cueSec = typeof sec === 'number' ? Math.max(0, sec) : deck.audio.currentTime || 0;
  }

  jumpToCue(deckId: DeckId): void {
    const deck = this.decks[deckId];
    if (!deck || !deck.loaded) return;
    this.seek(deckId, deck.cueSec);
  }

  setLoop(deckId: DeckId, loop: boolean): void {
    const deck = this.decks[deckId];
    if (!deck) return;
    deck.loop = loop;
    deck.audio.loop = loop;
  }

  setPlaybackRate(deckId: DeckId, rate: number): void {
    const deck = this.decks[deckId];
    if (!deck) return;
    const clamped = Math.max(0.8, Math.min(1.2, rate));
    deck.playbackRate = clamped;
    deck.audio.playbackRate = clamped;
  }

  setEq(deckId: DeckId, eq: DeckEqState): void {
    const deck = this.decks[deckId];
    if (!deck || !this.ctx) return;
    deck.eq = { ...eq };
    const now = this.ctx.currentTime;
    deck.highFilter.gain.setTargetAtTime(eqToGainDb(eq.hi), now, 0.03);
    deck.midFilter.gain.setTargetAtTime(eqToGainDb(eq.mid), now, 0.03);
    deck.lowFilter.gain.setTargetAtTime(eqToGainDb(eq.lo), now, 0.03);
  }

  setChannelVolume(deckId: DeckId, vol: number): void {
    const deck = this.decks[deckId];
    const clamped = Math.max(0, Math.min(1, vol));
    if (!deck || !this.ctx) return;
    deck.channelVolume = clamped;
    deck.channelGain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.03);
  }

  setCrossfader(xf: number): void {
    const clamped = Math.max(0, Math.min(1, xf));
    this.crossfader = clamped;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    // Equal-power crossfade curve so center (0.5) mixes both decks cleanly at full warmth
    const gainA = Math.cos(clamped * Math.PI * 0.5);
    const gainB = Math.sin(clamped * Math.PI * 0.5);
    this.decks.A?.crossfadeGain.gain.setTargetAtTime(gainA, now, 0.03);
    this.decks.B?.crossfadeGain.gain.setTargetAtTime(gainB, now, 0.03);
  }

  setFx(fx: DeckFxState, bpm?: number): void {
    this.fx = { ...fx };
    if (typeof bpm === 'number' && bpm > 50 && bpm < 220) {
      this.bpm = bpm;
    }
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.decks.A) this.applyFxToDeck(this.decks.A);
    if (this.decks.B) this.applyFxToDeck(this.decks.B);

    if (this.echoDelay && this.echoSendGain) {
      const delaySec = Math.max(0.15, Math.min(0.75, (60 / this.bpm) * 0.75));
      this.echoDelay.delayTime.setTargetAtTime(delaySec, now, 0.06);
      this.echoSendGain.gain.setTargetAtTime(fx.echo ? 0.42 : 0, now, 0.05);
    }

    if (this.dropBassBoost) {
      this.dropBassBoost.gain.setTargetAtTime(fx.drop ? 6.0 : 0, now, 0.04);
    }
  }

  getDeckSnapshot(deckId: DeckId): DeckSnapshot {
    const deck = this.decks[deckId];
    if (!deck || !deck.loaded) {
      return {
        loaded: false,
        id: '',
        title: '',
        artist: '',
        albumArtUrl: '',
        isLocalFile: false,
        isPreview: false,
        isPlaying: false,
        currentTimeSec: 0,
        durationSec: 0,
        cueSec: 0,
        loop: false,
        playbackRate: 1,
        waveform: EMPTY_WAVEFORM.slice(),
      };
    }

    return {
      loaded: deck.loaded,
      id: deck.id,
      title: deck.title,
      artist: deck.artist,
      albumArtUrl: deck.albumArtUrl,
      isLocalFile: deck.isLocalFile,
      isPreview: deck.isPreview,
      isPlaying: deck.isPlaying && !deck.audio.paused,
      currentTimeSec: deck.audio.currentTime || 0,
      durationSec: Number.isFinite(deck.audio.duration) ? deck.audio.duration : 0,
      cueSec: deck.cueSec,
      loop: deck.loop,
      playbackRate: deck.playbackRate,
      waveform: deck.waveform,
    };
  }

  getDeckLevel(deckId: DeckId): DeckLevel {
    const deck = this.decks[deckId];
    if (!deck || !deck.loaded || !deck.isPlaying || deck.audio.paused) {
      return { vu: 0.01, bass: 0, bands: [] };
    }
    deck.analyser.getByteFrequencyData(deck.freqBuf);
    const len = deck.freqBuf.length;
    let sum = 0;
    let bassSum = 0;
    const bassBins = Math.min(8, len);
    for (let i = 0; i < len; i++) {
      const v = deck.freqBuf[i] / 255;
      sum += v;
      if (i < bassBins) bassSum += v;
    }
    const rawLevel = Math.min(1, (sum / Math.max(1, len)) * 1.9);
    const bass = Math.min(1, (bassSum / Math.max(1, bassBins)) * 1.45);
    const xfGain =
      deckId === 'A'
        ? Math.cos(this.crossfader * Math.PI * 0.5)
        : Math.sin(this.crossfader * Math.PI * 0.5);
    const effectiveGain = Math.min(1, deck.channelVolume * xfGain * 1.35);

    const bands = Array.from({ length: 16 }, (_, idx) => {
      const bin = Math.min(len - 1, Math.floor((idx / 16) * len * 0.75));
      return deck.freqBuf[bin] / 255;
    });

    return {
      vu: Math.min(1, rawLevel * effectiveGain),
      bass,
      bands,
    };
  }

  stopAll(): void {
    this.pause('A');
    this.pause('B');
    this.unloadDeck('A');
    this.unloadDeck('B');
  }
}

export const djAudioEngine = new DjAudioEngine();
