import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Disc3,
  FolderOpen,
  Library,
  Loader2,
  Mic,
  Pause,
  Play,
  Radio,
  Repeat,
  Search,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { toast } from '@/components/liquid-glass/glass-toast';
import { getElectronAPI } from '@/services/electronBridge';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { DjTrackCandidate, TrackMetadata } from '@/types/cleflyric';
import { audioEngine } from '@/utils/audioAnalyser';
import { DeckId, DeckSnapshot, djAudioEngine } from '@/utils/djAudioEngine';
import { formatDuration } from '@/utils/format';
import {
  getLiveProgressMs,
  getPlaybackClockSnapshot,
  syncPlaybackClock,
} from '@/utils/playbackClock';
import { setTapBeatOverride } from '@/utils/starBeat';
import { DJEqualizerBackdrop } from './DJEqualizerBackdrop';

type FxId = 'filter' | 'echo' | 'strobe' | 'drop';
type PickerTab = 'library' | 'search' | 'local';

interface RotaryKnobProps {
  label: string;
  value: number; // -1 .. 1
  accent: string;
  onChange: (next: number) => void;
  onReset: () => void;
}

function RotaryKnob({ label, value, accent, onChange, onReset }: RotaryKnobProps) {
  const dragRef = useRef<{ startY: number; startVal: number } | null>(null);
  const deg = value * 135;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startY: e.clientY, startVal: value };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dy = dragRef.current.startY - e.clientY;
    const next = Math.max(-1, Math.min(1, dragRef.current.startVal + dy / 90));
    onChange(next);
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  return (
    <div className="flex flex-col items-center gap-1 select-none">
      <div
        role="slider"
        aria-label={label}
        aria-valuemin={-100}
        aria-valuemax={100}
        aria-valuenow={Math.round(value * 100)}
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onDoubleClick={onReset}
        className="relative flex h-9 w-9 cursor-ns-resize items-center justify-center rounded-full border border-white/15 bg-gradient-to-b from-zinc-700/90 to-zinc-950 shadow-[inset_0_1px_1px_rgba(255,255,255,0.22),0_4px_12px_rgba(0,0,0,0.65)] active:scale-95 transition-transform"
        style={{
          boxShadow:
            Math.abs(value) > 0.08
              ? `0 0 12px ${accent}55, inset 0 1px 1px rgba(255,255,255,0.25)`
              : undefined,
        }}
      >
        <div
          className="h-7 w-7 rounded-full border border-white/10 bg-gradient-to-br from-zinc-800 to-black flex items-start justify-center p-1"
          style={{ transform: `rotate(${deg}deg)` }}
        >
          <span
            className="h-2.5 w-0.5 rounded-full"
            style={{ backgroundColor: Math.abs(value) > 0.08 ? accent : '#e4e4e7' }}
          />
        </div>
      </div>
      <span className="text-[9px] font-semibold tracking-[0.14em] text-white/65 uppercase">
        {label}
      </span>
    </div>
  );
}

const VU_SEGMENTS = 14;
const WAVE_BARS = 56;

interface LocalSessionFile {
  id: string;
  name: string;
  file: File;
}

export function DJModeStage() {
  const track = useCleflyricStore((s) => s.playback.track);
  const isPlaying = useCleflyricStore((s) => s.playback.isPlaying);
  const volumePercent = useCleflyricStore((s) => s.playback.device?.volumePercent ?? 80);
  const knownTracks = useCleflyricStore((s) => s.knownTracks);
  const activeProvider = useCleflyricStore((s) => s.activeProvider);
  const palette = useCleflyricStore((s) => s.palette);
  const vibe = useCleflyricStore((s) => s.vibe);
  const beatSync = useCleflyricStore((s) => s.beatSync);
  const animationIntensity = useCleflyricStore((s) => s.settings.animationIntensity);
  const reducedMotion = useCleflyricStore((s) => s.settings.reducedMotion);
  const trackId = track?.id;
  const vibeEnergy = vibe.energy;
  const api = getElectronAPI();

  const accent = palette.primary || '#8b5cf6';
  const secondary = palette.secondary || '#06b6d4';

  const [progressMs, setProgressMs] = useState(() => getLiveProgressMs());
  const [micActive, setMicActive] = useState(() => audioEngine.isLiveActive());
  const [bpmDisplay, setBpmDisplay] = useState<number>(124);
  const [crossfader, setCrossfader] = useState(0.5); // Center default so loaded decks immediately mix
  const [ch1Vol, setCh1Vol] = useState(volumePercent / 100);
  const [ch2Vol, setCh2Vol] = useState(0.85);
  const [eqA, setEqA] = useState({ hi: 0, mid: 0, lo: 0 });
  const [eqB, setEqB] = useState({ hi: 0, mid: 0, lo: 0 });
  const [activeFx, setActiveFx] = useState<Record<FxId, boolean>>({
    filter: false,
    echo: false,
    strobe: false,
    drop: false,
  });
  const [vuA, setVuA] = useState(0);
  const [vuB, setVuB] = useState(0);
  const [vuPeakA, setVuPeakA] = useState(0);
  const [vuPeakB, setVuPeakB] = useState(0);
  const [bassEnergy, setBassEnergy] = useState(0);
  const [beatFlash, setBeatFlash] = useState(0);
  const [downbeatFlash, setDownbeatFlash] = useState(0);
  const [beatPhase, setBeatPhase] = useState(-1);
  const [waveLevelsA, setWaveLevelsA] = useState<number[]>(() =>
    Array.from({ length: WAVE_BARS }, (_, i) => 0.25 + 0.55 * Math.abs(Math.sin(i * 0.37)))
  );

  const platterElARef = useRef<HTMLDivElement | null>(null);
  const platterElBRef = useRef<HTMLDivElement | null>(null);
  const platterAngleARef = useRef(0);
  const platterAngleBRef = useRef(0);
  const beatHitPulseRef = useRef(0);
  const downbeatPulseRef = useRef(0);
  const lastDownbeatIdxRef = useRef(-1);
  const beatPhaseRef = useRef(-1);
  const vuPeakARef = useRef(0);
  const vuPeakBRef = useRef(0);
  const vuHoldARef = useRef(0);
  const vuHoldBRef = useRef(0);

  // Dual-deck Web Audio snapshots
  const [deckAState, setDeckAState] = useState<DeckSnapshot>(() => djAudioEngine.getDeckSnapshot('A'));
  const [deckBState, setDeckBState] = useState<DeckSnapshot>(() => djAudioEngine.getDeckSnapshot('B'));
  const [dragOverDeck, setDragOverDeck] = useState<DeckId | null>(null);

  // Track picker modal state
  const [pickerDeck, setPickerDeck] = useState<DeckId | null>(null);
  const [pickerTab, setPickerTab] = useState<PickerTab>('library');
  const [libraryFilter, setLibraryFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<DjTrackCandidate[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [loadingTrackId, setLoadingTrackId] = useState<string | null>(null);
  const [localFiles, setLocalFiles] = useState<LocalSessionFile[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const directFileTargetRef = useRef<DeckId>('B');

  const tapTimesRef = useRef<number[]>([]);
  const platterDragRef = useRef<{ deck: DeckId; lastX: number } | null>(null);
  const initialLiveVolRef = useRef<number | null>(null);
  const liveVolModifiedRef = useRef(false);
  const liveVolTimerRef = useRef<number | null>(null);
  const pendingLiveVolRef = useRef<number | null>(null);
  const lastLiveVolSentRef = useRef(0);

  const providerApi = activeProvider === 'ytmusic' ? api?.ytmusic : api?.spotify;

  // Capture initial live Spotify/YTMusic volume to restore on unmount if crossfader changed it
  useEffect(() => {
    if (initialLiveVolRef.current === null) {
      initialLiveVolRef.current = useCleflyricStore.getState().playback.device?.volumePercent ?? 80;
    }
    return () => {
      if (liveVolTimerRef.current) {
        window.clearTimeout(liveVolTimerRef.current);
        liveVolTimerRef.current = null;
      }
      djAudioEngine.stopAll();
      if (liveVolModifiedRef.current && initialLiveVolRef.current !== null && api) {
        const prov = useCleflyricStore.getState().activeProvider;
        const pApi = prov === 'ytmusic' ? api.ytmusic : api.spotify;
        void pApi.controlPlayback('volume', initialLiveVolRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push mixer state into Web Audio DJ engine
  useEffect(() => {
    djAudioEngine.setEq('A', eqA);
  }, [eqA]);

  useEffect(() => {
    djAudioEngine.setEq('B', eqB);
  }, [eqB]);

  useEffect(() => {
    djAudioEngine.setChannelVolume('A', ch1Vol);
  }, [ch1Vol]);

  useEffect(() => {
    djAudioEngine.setChannelVolume('B', ch2Vol);
  }, [ch2Vol]);

  useEffect(() => {
    djAudioEngine.setCrossfader(crossfader);
  }, [crossfader]);

  useEffect(() => {
    djAudioEngine.setFx(activeFx, bpmDisplay);
  }, [activeFx, bpmDisplay]);

  // Throttled live volume fade for Deck A when Deck A is in Live Sync mode
  const pushLiveDeckAVolume = useCallback(
    (vol01: number, xf: number) => {
      if (deckAState.loaded || !providerApi) return;
      const gainA = Math.cos(xf * Math.PI * 0.5);
      const effectivePct = Math.max(0, Math.min(100, Math.round(vol01 * gainA * 100)));
      liveVolModifiedRef.current = true;
      pendingLiveVolRef.current = effectivePct;

      const send = (val: number) => {
        lastLiveVolSentRef.current = Date.now();
        void providerApi.controlPlayback('volume', val);
      };

      const elapsed = Date.now() - lastLiveVolSentRef.current;
      if (elapsed >= 150 && !liveVolTimerRef.current) {
        pendingLiveVolRef.current = null;
        send(effectivePct);
      } else {
        if (liveVolTimerRef.current) window.clearTimeout(liveVolTimerRef.current);
        liveVolTimerRef.current = window.setTimeout(() => {
          liveVolTimerRef.current = null;
          const latest = pendingLiveVolRef.current;
          pendingLiveVolRef.current = null;
          if (latest !== null) send(latest);
        }, Math.max(40, 150 - elapsed));
      }
    },
    [deckAState.loaded, providerApi]
  );

  useEffect(() => {
    lastDownbeatIdxRef.current = -1;
  }, [trackId, isPlaying, beatSync]);

  // Smooth RAF loop for platters (direct DOM transform), VU peak-hold, waveforms, and dual-deck snapshots
  useEffect(() => {
    let rafId = 0;
    let last = performance.now();
    let uiAccum = 0;
    let hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';

    const startLoop = () => {
      if (!rafId && !hidden) {
        last = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    const onVisibility = () => {
      hidden = document.visibilityState === 'hidden';
      if (hidden && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      } else {
        startLoop();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);

    const tick = (now: number) => {
      rafId = 0;
      if (hidden) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;

      const snapA = djAudioEngine.getDeckSnapshot('A');
      const snapB = djAudioEngine.getDeckSnapshot('B');
      const deckAPlaying = snapA.loaded ? snapA.isPlaying : isPlaying;
      const deckBPlaying = snapB.loaded && snapB.isPlaying;

      const sample = audioEngine.sample(dt, vibeEnergy, trackId, isPlaying);
      const animScale = Math.min(1.5, Math.max(0.25, animationIntensity));
      const beatActive = beatSync && !reducedMotion && isPlaying;
      const tempoFactor = beatSync && sample.bpm > 50 ? Math.max(0.55, Math.min(1.65, sample.bpm / 120)) : 1;

      if (beatActive) {
        if (sample.beatHit) {
          beatHitPulseRef.current = 1;
        } else {
          beatHitPulseRef.current *= Math.exp(-dt * 9.5);
          if (beatHitPulseRef.current < 0.002) beatHitPulseRef.current = 0;
        }

        if (sample.isBarDownbeat && sample.beatIndex !== lastDownbeatIdxRef.current) {
          lastDownbeatIdxRef.current = sample.beatIndex;
          downbeatPulseRef.current = 1;
        } else {
          downbeatPulseRef.current *= Math.exp(-dt * 4.8);
          if (downbeatPulseRef.current < 0.002) downbeatPulseRef.current = 0;
        }

        beatPhaseRef.current = ((sample.beatIndex % 4) + 4) % 4;
      } else {
        beatHitPulseRef.current *= Math.exp(-dt * 9.5);
        if (beatHitPulseRef.current < 0.002) beatHitPulseRef.current = 0;
        downbeatPulseRef.current *= Math.exp(-dt * 4.8);
        if (downbeatPulseRef.current < 0.002) downbeatPulseRef.current = 0;
        beatPhaseRef.current = -1;
      }

      if (!reducedMotion) {
        if (deckAPlaying) {
          const rateA = snapA.loaded ? snapA.playbackRate : tempoFactor;
          platterAngleARef.current = (platterAngleARef.current + dt * 112 * rateA) % 360;
          if (platterElARef.current) {
            platterElARef.current.style.transform = `rotate(${platterAngleARef.current.toFixed(2)}deg)`;
          }
        }
        if (deckBPlaying) {
          platterAngleBRef.current = (platterAngleBRef.current + dt * 112 * snapB.playbackRate) % 360;
          if (platterElBRef.current) {
            platterElBRef.current.style.transform = `rotate(${platterAngleBRef.current.toFixed(2)}deg)`;
          }
        }
      }

      const lvlA = djAudioEngine.getDeckLevel('A');
      const lvlB = djAudioEngine.getDeckLevel('B');
      const gainALive = ch1Vol * Math.cos(crossfader * Math.PI * 0.5);
      const kickNudge = beatActive
        ? (sample.isBarDownbeat ? 0.16 : sample.beatHit ? 0.1 : 0) * animScale
        : 0;

      const computedVuA = snapA.loaded
        ? Math.min(1, lvlA.vu + (snapA.isPlaying ? kickNudge : 0))
        : isPlaying
          ? Math.min(
              1,
              (sample.bass * 0.62 +
                sample.mid * 0.3 +
                (beatActive ? sample.beatPulse * 0.22 * animScale : 0) +
                kickNudge) *
                gainALive *
                1.2
            )
          : 0.02;
      const computedVuB = snapB.loaded
        ? Math.min(1, lvlB.vu + (snapB.isPlaying ? kickNudge * 0.75 : 0))
        : 0.01;

      if (computedVuA >= vuPeakARef.current) {
        vuPeakARef.current = computedVuA;
        vuHoldARef.current = 0.45;
      } else if (vuHoldARef.current > 0) {
        vuHoldARef.current = Math.max(0, vuHoldARef.current - dt);
      } else {
        vuPeakARef.current = Math.max(computedVuA, vuPeakARef.current - dt * 0.65);
      }

      if (computedVuB >= vuPeakBRef.current) {
        vuPeakBRef.current = computedVuB;
        vuHoldBRef.current = 0.45;
      } else if (vuHoldBRef.current > 0) {
        vuHoldBRef.current = Math.max(0, vuHoldBRef.current - dt);
      } else {
        vuPeakBRef.current = Math.max(computedVuB, vuPeakBRef.current - dt * 0.65);
      }

      uiAccum += dt;
      if (uiAccum >= 0.04) {
        uiAccum = 0;
        setProgressMs(getLiveProgressMs());
        setDeckAState(snapA);
        setDeckBState(snapB);

        const scaledBeatFlash = beatActive
          ? Math.min(1.25, Math.max(sample.beatPulse * 0.75, beatHitPulseRef.current) * animScale)
          : 0;
        const scaledDownbeatFlash = beatActive
          ? Math.min(1.3, downbeatPulseRef.current * animScale)
          : 0;

        setVuA(computedVuA);
        setVuB(computedVuB);
        setVuPeakA(vuPeakARef.current);
        setVuPeakB(vuPeakBRef.current);
        setBassEnergy(
          beatActive
            ? Math.min(1.3, Math.max(sample.bass * animScale, lvlA.bass, lvlB.bass))
            : Math.max(lvlA.bass, lvlB.bass)
        );
        setBeatFlash(scaledBeatFlash);
        setDownbeatFlash(scaledDownbeatFlash);
        setBeatPhase(beatPhaseRef.current);

        if (!snapA.loaded) {
          const src = sample.bands;
          setWaveLevelsA((prev) => {
            const next = new Array<number>(WAVE_BARS);
            for (let i = 0; i < WAVE_BARS; i++) {
              const idx = Math.min(src.length - 1, Math.floor((i / WAVE_BARS) * src.length));
              const target = Math.max(0.12, Math.min(1, ((src[idx] ?? 0) / 255) * 1.15));
              next[i] = prev[i] * 0.55 + target * 0.45;
            }
            return next;
          });
        }

        if (sample.bpm && sample.bpm > 50 && sample.bpm < 210) {
          setBpmDisplay(Math.round(sample.bpm));
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    startLoop();
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isPlaying, ch1Vol, crossfader, vibeEnergy, trackId, beatSync, animationIntensity, reducedMotion]);

  // Deck A calculations (Live Sync vs Loaded Audio)
  const deckAPlaying = deckAState.loaded ? deckAState.isPlaying : isPlaying;
  const durationMsA = deckAState.loaded
    ? Math.max(1, deckAState.durationSec * 1000)
    : Math.max(1, track?.durationMs ?? 180000);
  const progressMsA = deckAState.loaded ? deckAState.currentTimeSec * 1000 : progressMs;
  const progressFracA = Math.max(0, Math.min(1, progressMsA / durationMsA));
  const titleA = deckAState.loaded ? deckAState.title : (track?.title ?? 'No Active Track');
  const artistA = deckAState.loaded
    ? deckAState.artist
    : (track?.artist ?? 'Play music on Spotify or YouTube Music');
  const artA = deckAState.loaded ? deckAState.albumArtUrl : (track?.albumArtUrl ?? '');
  const waveformA = deckAState.loaded ? deckAState.waveform : waveLevelsA;

  // Deck B calculations
  const durationMsB = Math.max(1, deckBState.durationSec * 1000);
  const progressMsB = deckBState.currentTimeSec * 1000;
  const progressFracB = deckBState.loaded ? Math.max(0, Math.min(1, progressMsB / durationMsB)) : 0;

  const ringCircumference = 2 * Math.PI * 108;

  // ---- Deck A Controls ----
  const handleTogglePlayA = useCallback(() => {
    if (deckAState.loaded) {
      void djAudioEngine.togglePlay('A').then(() => {
        setDeckAState(djAudioEngine.getDeckSnapshot('A'));
      });
      return;
    }
    if (!providerApi) return;
    const current = useCleflyricStore.getState().playback;
    const nextPlay = !current.isPlaying;
    useCleflyricStore.getState().setPlayback({ ...current, isPlaying: nextPlay });
    syncPlaybackClock({
      progressMs: getLiveProgressMs(),
      durationMs: current.track?.durationMs ?? 1,
      isPlaying: nextPlay,
      trackId: current.track?.id ?? null,
      forceSnap: true,
    });
    void providerApi.controlPlayback(nextPlay ? 'play' : 'pause');
  }, [deckAState.loaded, providerApi]);

  const handlePrevA = useCallback(() => {
    if (deckAState.loaded) {
      djAudioEngine.seek('A', 0);
      setDeckAState(djAudioEngine.getDeckSnapshot('A'));
      return;
    }
    if (!providerApi) return;
    void providerApi.controlPlayback('previous');
  }, [deckAState.loaded, providerApi]);

  const handleNextA = useCallback(() => {
    if (deckAState.loaded) {
      djAudioEngine.seek('A', deckAState.durationSec);
      setDeckAState(djAudioEngine.getDeckSnapshot('A'));
      return;
    }
    if (!providerApi) return;
    void providerApi.controlPlayback('next');
  }, [deckAState.loaded, deckAState.durationSec, providerApi]);

  const handleCueA = useCallback(() => {
    if (deckAState.loaded) {
      djAudioEngine.jumpToCue('A');
      setDeckAState(djAudioEngine.getDeckSnapshot('A'));
      return;
    }
    if (!providerApi || !track) return;
    syncPlaybackClock({
      progressMs: 0,
      durationMs: track.durationMs,
      isPlaying: getPlaybackClockSnapshot().isPlaying,
      trackId: track.id,
      forceSnap: true,
    });
    setProgressMs(0);
    void providerApi.controlPlayback('seek', 0);
  }, [deckAState.loaded, providerApi, track]);

  const handleSeekA = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      if (deckAState.loaded) {
        djAudioEngine.seek('A', frac * deckAState.durationSec);
        setDeckAState(djAudioEngine.getDeckSnapshot('A'));
        return;
      }
      if (!providerApi || !track) return;
      const targetMs = Math.round(frac * track.durationMs);
      syncPlaybackClock({
        progressMs: targetMs,
        durationMs: track.durationMs,
        isPlaying: getPlaybackClockSnapshot().isPlaying,
        trackId: track.id,
        forceSnap: true,
      });
      setProgressMs(targetMs);
      void providerApi.controlPlayback('seek', targetMs);
    },
    [deckAState.loaded, deckAState.durationSec, providerApi, track]
  );

  // ---- Deck B Controls ----
  const handleTogglePlayB = useCallback(() => {
    if (!deckBState.loaded) {
      setPickerDeck('B');
      return;
    }
    void djAudioEngine.togglePlay('B').then(() => {
      setDeckBState(djAudioEngine.getDeckSnapshot('B'));
    });
  }, [deckBState.loaded]);

  const handleCueB = useCallback(() => {
    if (!deckBState.loaded) return;
    djAudioEngine.jumpToCue('B');
    setDeckBState(djAudioEngine.getDeckSnapshot('B'));
  }, [deckBState.loaded]);

  const handleSetCueB = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    if (!deckBState.loaded) return;
    djAudioEngine.setCue('B');
    toast.info('Deck B Cue set', {
      description: formatDuration(deckBState.currentTimeSec * 1000),
    });
  }, [deckBState.loaded, deckBState.currentTimeSec]);

  const handleSeekB = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!deckBState.loaded) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      djAudioEngine.seek('B', frac * deckBState.durationSec);
      setDeckBState(djAudioEngine.getDeckSnapshot('B'));
    },
    [deckBState.loaded, deckBState.durationSec]
  );

  const handleToggleLoopB = useCallback(() => {
    if (!deckBState.loaded) return;
    const next = !deckBState.loop;
    djAudioEngine.setLoop('B', next);
    setDeckBState(djAudioEngine.getDeckSnapshot('B'));
  }, [deckBState.loaded, deckBState.loop]);

  const handleToggleLoopA = useCallback(() => {
    if (!deckAState.loaded) return;
    const next = !deckAState.loop;
    djAudioEngine.setLoop('A', next);
    setDeckAState(djAudioEngine.getDeckSnapshot('A'));
  }, [deckAState.loaded, deckAState.loop]);

  // ---- Mixer Controls ----
  const handleCh1Volume = (v: number) => {
    const clamped = Math.max(0, Math.min(1, v));
    setCh1Vol(clamped);
    djAudioEngine.setChannelVolume('A', clamped);
    if (!deckAState.loaded) {
      pushLiveDeckAVolume(clamped, crossfader);
    }
  };

  const handleCh2Volume = (v: number) => {
    const clamped = Math.max(0, Math.min(1, v));
    setCh2Vol(clamped);
    djAudioEngine.setChannelVolume('B', clamped);
  };

  const handleCrossfader = (xf: number) => {
    const clamped = Math.max(0, Math.min(1, xf));
    setCrossfader(clamped);
    djAudioEngine.setCrossfader(clamped);
    if (!deckAState.loaded) {
      pushLiveDeckAVolume(ch1Vol, clamped);
    }
  };

  const handleToggleMic = async () => {
    if (audioEngine.isLiveActive()) {
      audioEngine.disableLive();
      setMicActive(false);
    } else {
      const ok = await audioEngine.enableMicrophone();
      setMicActive(ok);
    }
  };

  const handleTapBeat = () => {
    const now = performance.now();
    const taps = tapTimesRef.current.filter((t) => now - t < 2500);
    taps.push(now);
    tapTimesRef.current = taps;
    if (taps.length >= 2) {
      let sum = 0;
      for (let i = 1; i < taps.length; i++) sum += taps[i] - taps[i - 1];
      const avg = sum / (taps.length - 1);
      if (avg > 200 && avg < 1500) {
        const tappedBpm = Math.round(60000 / avg);
        setBpmDisplay(tappedBpm);
        if (trackId) {
          setTapBeatOverride(trackId, tappedBpm, getLiveProgressMs());
        }
      }
    }
  };

  const toggleFx = (id: FxId) => {
    setActiveFx((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // ---- Platter Scratch/Nudge ----
  const onPlatterPointerDown = (deck: DeckId) => (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    platterDragRef.current = { deck, lastX: e.clientX };
  };
  const onPlatterPointerMove = (deck: DeckId) => (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = platterDragRef.current;
    if (!drag || drag.deck !== deck) return;
    const dx = e.clientX - drag.lastX;
    drag.lastX = e.clientX;
    if (Math.abs(dx) < 1) return;
    if (deck === 'B' && deckBState.loaded) {
      djAudioEngine.nudge('B', dx * 0.04);
      platterAngleBRef.current = (platterAngleBRef.current + dx * 1.4) % 360;
      if (platterElBRef.current) {
        platterElBRef.current.style.transform = `rotate(${platterAngleBRef.current.toFixed(2)}deg)`;
      }
    } else if (deck === 'A' && deckAState.loaded) {
      djAudioEngine.nudge('A', dx * 0.04);
      platterAngleARef.current = (platterAngleARef.current + dx * 1.4) % 360;
      if (platterElARef.current) {
        platterElARef.current.style.transform = `rotate(${platterAngleARef.current.toFixed(2)}deg)`;
      }
    }
  };
  const onPlatterPointerUp = () => {
    platterDragRef.current = null;
  };

  // ---- Track Loading Helpers ----
  const applyDeckUpdate = useCallback((deck: DeckId, snap: DeckSnapshot | null) => {
    if (!snap) return;
    if (deck === 'A') {
      setDeckAState(snap);
      djAudioEngine.setEq('A', eqA);
      djAudioEngine.setChannelVolume('A', ch1Vol);
    } else {
      setDeckBState(snap);
      djAudioEngine.setEq('B', eqB);
      djAudioEngine.setChannelVolume('B', ch2Vol);
    }
    djAudioEngine.setCrossfader(crossfader);
    djAudioEngine.setFx(activeFx, bpmDisplay);
  }, [activeFx, bpmDisplay, ch1Vol, ch2Vol, crossfader, eqA, eqB]);

  const loadLocalFileToDeck = useCallback(
    async (deck: DeckId, file: File) => {
      setLoadingTrackId(`local:${file.name}`);
      try {
        const snap = await djAudioEngine.loadDeckFromFile(deck, file);
        if (!snap) {
          toast.error('Failed to load audio file');
          return;
        }
        applyDeckUpdate(deck, snap);
        setLocalFiles((prev) =>
          prev.some((f) => f.id === snap.id) ? prev : [{ id: snap.id, name: file.name, file }, ...prev]
        );
        toast.success(`Loaded onto Deck ${deck}`, { description: snap.title });
        setPickerDeck(null);
      } catch (err) {
        toast.error('Audio load error', {
          description: err instanceof Error ? err.message : 'Unsupported audio file.',
        });
      } finally {
        setLoadingTrackId(null);
      }
    },
    [applyDeckUpdate]
  );

  const loadCandidateToDeck = useCallback(
    async (deck: DeckId, candidate: DjTrackCandidate) => {
      if (!api?.dj) {
        toast.error('Desktop bridge unavailable', { description: 'Load a local audio file instead.' });
        return;
      }
      setLoadingTrackId(candidate.id);
      try {
        const fetched = await api.dj.fetchAudioBytes(candidate.previewUrl);
        if (!fetched.ok || !fetched.bytes) {
          toast.error('Could not download preview', { description: fetched.error || 'Unknown error' });
          return;
        }
        const snap = await djAudioEngine.loadDeckFromBytes(
          deck,
          fetched.bytes,
          fetched.mimeType || 'audio/mp4',
          {
            id: candidate.id,
            title: candidate.title,
            artist: candidate.artist,
            albumArtUrl: candidate.albumArtUrl,
            isPreview: true,
          }
        );
        applyDeckUpdate(deck, snap);
        toast.success(`Loaded onto Deck ${deck}`, {
          description: `${candidate.title} — ${candidate.artist} (30s Loop)`,
        });
        setPickerDeck(null);
      } catch (err) {
        toast.error('Track load failed', {
          description: err instanceof Error ? err.message : 'Unable to decode track audio.',
        });
      } finally {
        setLoadingTrackId(null);
      }
    },
    [api, applyDeckUpdate]
  );

  const loadLibraryTrackToDeck = useCallback(
    async (deck: DeckId, libTrack: TrackMetadata) => {
      if (!api?.dj) {
        toast.error('Desktop bridge unavailable', { description: 'Use a local audio file instead.' });
        return;
      }
      setLoadingTrackId(libTrack.id);
      try {
        const match = await api.dj.resolveTrackAudio(libTrack.title, libTrack.artist);
        if (!match) {
          toast.error('No playable preview found', {
            description: `Try searching manually or dropping a local MP3 for "${libTrack.title}".`,
          });
          return;
        }
        await loadCandidateToDeck(deck, {
          ...match,
          title: libTrack.title,
          artist: libTrack.artist,
          albumArtUrl: libTrack.albumArtUrl || match.albumArtUrl,
        });
      } finally {
        setLoadingTrackId(null);
      }
    },
    [api, loadCandidateToDeck]
  );

  const handleSearch = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault();
      if (!searchQuery.trim() || !api?.dj) return;
      setIsSearching(true);
      try {
        const results = await api.dj.searchTracks(searchQuery);
        setSearchResults(results);
        if (results.length === 0) {
          toast.info('No preview tracks found', { description: 'Try a different song or artist name.' });
        }
      } catch {
        toast.error('Search failed');
      } finally {
        setIsSearching(false);
      }
    },
    [api, searchQuery]
  );

  const handleDropOnDeck = (deck: DeckId) => (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOverDeck(null);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('audio/') && !/\.(mp3|wav|m4a|ogg|flac|aac|webm)$/i.test(file.name)) {
      toast.error('Drop an audio file', { description: 'Supported: MP3, WAV, M4A, OGG, FLAC, AAC.' });
      return;
    }
    void loadLocalFileToDeck(deck, file);
  };

  const libraryList = useMemo(() => {
    const q = libraryFilter.trim().toLowerCase();
    return Object.values(knownTracks).filter(
      (t) =>
        !q ||
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q)
    );
  }, [knownTracks, libraryFilter]);

  const strobeActive = activeFx.strobe && beatSync && !reducedMotion && beatFlash > 0.55;
  const ringGlowStrength = 6 + beatFlash * 10 + downbeatFlash * 12;

  return (
    <div className="pointer-events-auto relative flex h-full w-full flex-col items-center overflow-x-hidden overflow-y-auto px-4 sm:px-6 pt-16 pb-20 sm:pb-24 lg:pb-16 select-none bg-[#01040f]">
      {/* Hidden shared local audio file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aac"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void loadLocalFileToDeck(directFileTargetRef.current, file);
          }
          e.target.value = '';
        }}
      />

      {/* V-shaped 3D perspective LED equalizer wall + mirror floor */}
      <DJEqualizerBackdrop isPlaying={deckAPlaying || deckBState.isPlaying} strobe={activeFx.strobe} />

      {/* Stronger dark center vignette behind the console for crisp glass contrast */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 76% 72% at 50% 54%, rgba(3,5,16,0.62) 0%, rgba(2,4,14,0.22) 100%)',
        }}
      />

      {/* Strobe overlay */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-75"
        style={{
          opacity: strobeActive ? 0.16 : 0,
          background: `radial-gradient(circle at 50% 50%, #ffffff 0%, ${accent} 60%, transparent 100%)`,
        }}
      />

      {/* Subtle architectural booth grid */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.06]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.22) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.22) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />

      {/* Safe-Zone Vertically Centered Booth Wrapper */}
      <div className="relative z-10 my-auto flex w-full max-w-[1200px] flex-col">
      {/* Top Status Strip */}
      <div className="mb-3 flex w-full items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/16 bg-[#070812]/80 px-3 py-1 text-[10px] font-bold tracking-[0.2em] text-white/95 uppercase backdrop-blur-xl">
            <span
              className="h-2 w-2 rounded-full transition-transform duration-100"
              style={{
                backgroundColor: deckAPlaying || deckBState.isPlaying ? '#10b981' : '#f59e0b',
                transform: deckAPlaying || deckBState.isPlaying ? `scale(${1 + beatFlash * 0.45})` : 'scale(1)',
                boxShadow:
                  deckAPlaying || deckBState.isPlaying
                    ? `0 0 ${8 + downbeatFlash * 10}px #10b981`
                    : undefined,
              }}
            />
            DJ Booth • Dual Deck
          </span>
          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-[#070812]/70 px-2.5 py-1 text-[10px] font-semibold tracking-wider text-white/75 uppercase backdrop-blur-md">
            {vibe.vibeLabel}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleTapBeat}
            className="inline-flex items-center gap-2 rounded-full border border-white/16 bg-[#070812]/80 px-3 py-1 text-[11px] font-semibold text-white/90 hover:bg-white/[0.12] transition-colors cursor-pointer backdrop-blur-xl tabular-nums"
          >
            <Zap className="h-3 w-3 text-amber-400" />
            <span>Tap • {bpmDisplay} BPM</span>
            <span className="flex items-center gap-1" aria-hidden="true">
              {[0, 1, 2, 3].map((pip) => {
                const isActivePip = beatPhase === pip;
                const isDownbeatPip = pip === 0 && isActivePip;
                return (
                  <span
                    key={pip}
                    className="h-1.5 w-1.5 rounded-full transition-[opacity,transform,box-shadow] duration-75"
                    style={{
                      backgroundColor: isDownbeatPip ? '#fde68a' : isActivePip ? accent : 'rgba(255,255,255,0.22)',
                      opacity: isActivePip ? 1 : 0.45,
                      transform: isActivePip ? `scale(${1 + (isDownbeatPip ? 0.35 : 0.2)})` : 'scale(1)',
                      boxShadow: isActivePip
                        ? `0 0 ${isDownbeatPip ? 8 : 6}px ${isDownbeatPip ? '#fbbf24' : accent}`
                        : undefined,
                    }}
                  />
                );
              })}
            </span>
          </button>
          <button
            type="button"
            onClick={() => void handleToggleMic()}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-[transform,opacity,color,background-color,border-color,box-shadow] duration-150 cursor-pointer backdrop-blur-xl ${
              micActive
                ? 'border-emerald-400/70 bg-emerald-500/25 text-emerald-200 shadow-[0_0_16px_rgba(16,185,129,0.45)]'
                : 'border-white/16 bg-[#070812]/80 text-white/80 hover:bg-white/[0.12]'
            }`}
          >
            <Mic className="h-3 w-3" />
            {micActive ? 'Mic Live' : 'Mic'}
          </button>
        </div>
      </div>

      {/* Main Pioneer-Style Glass DJ Console */}
      <div
        className="relative grid w-full grid-cols-1 lg:grid-cols-[1fr_290px_1fr] gap-4 rounded-[28px] border border-white/16 bg-[#070812]/80 p-4 sm:p-5 backdrop-blur-2xl"
        style={{
          boxShadow: `0 30px 90px rgba(0,0,0,0.88), inset 0 1px 0 rgba(255,255,255,0.16), 0 0 ${
            28 + bassEnergy * 34 + downbeatFlash * 18
          }px ${accent}33`,
        }}
      >
        <div
          className="pointer-events-none absolute top-0 left-8 right-8 h-[2px] rounded-full opacity-80"
          style={{
            background: `linear-gradient(90deg, transparent, ${accent}, ${secondary}, transparent)`,
          }}
        />

        {/* ========================= DECK A ========================= */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOverDeck('A');
          }}
          onDragLeave={() => setDragOverDeck((d) => (d === 'A' ? null : d))}
          onDrop={handleDropOnDeck('A')}
          className={`flex flex-col justify-between gap-3.5 rounded-[22px] border bg-[#05060d]/76 p-4 transition-colors ${
            dragOverDeck === 'A' ? 'border-violet-400 bg-violet-950/35' : 'border-white/12'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 mb-1">
                <span
                  className="rounded px-1.5 py-0.5 text-[9px] font-black tracking-[0.18em] text-black uppercase"
                  style={{ backgroundColor: accent }}
                >
                  DECK A
                </span>
                <span className="text-[10px] font-mono tabular-nums font-semibold text-white/70">
                  {deckAState.loaded
                    ? deckAState.isPreview
                      ? '30s LOOP'
                      : 'LOCAL AUDIO'
                    : `LIVE SYNC • ${bpmDisplay} BPM`}
                </span>
              </div>
              <h2 className="truncate font-display text-lg font-bold text-white">{titleA}</h2>
              <p className="truncate text-xs text-white/65">{artistA}</p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <div className="text-right font-mono tabular-nums text-[11px] text-white/70">
                <p className="text-white font-semibold">{formatDuration(progressMsA)}</p>
                <p>{formatDuration(durationMsA)}</p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setPickerDeck('A');
                    setPickerTab('library');
                  }}
                  title="Load track to Deck A"
                  className="rounded-lg border border-white/12 bg-white/[0.06] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white/80 hover:bg-white/[0.14] cursor-pointer"
                >
                  Load
                </button>
                {deckAState.loaded && (
                  <button
                    type="button"
                    onClick={() => {
                      djAudioEngine.unloadDeck('A');
                      setDeckAState(djAudioEngine.getDeckSnapshot('A'));
                      toast.info('Deck A returned to Live Sync');
                    }}
                    title="Return Deck A to Spotify/YouTube Music Live Sync"
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
                  >
                    <Radio className="h-2.5 w-2.5" />
                    Sync Live
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Deck A Rotating Jog Wheel */}
          <div className="flex items-center justify-center py-0.5">
            <div
              onPointerDown={onPlatterPointerDown('A')}
              onPointerMove={onPlatterPointerMove('A')}
              onPointerUp={onPlatterPointerUp}
              onPointerCancel={onPlatterPointerUp}
              className="relative flex h-[192px] w-[192px] xl:h-[214px] xl:w-[214px] cursor-grab active:cursor-grabbing items-center justify-center rounded-full border border-white/14 bg-gradient-to-br from-zinc-800/85 via-zinc-950 to-black shadow-[0_18px_45px_rgba(0,0,0,0.85),inset_0_2px_4px_rgba(255,255,255,0.12)]"
            >
              {/* Beat / downbeat perimeter strobe halo */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-1 rounded-full transition-opacity duration-75"
                style={{
                  border: `1.5px solid ${accent}`,
                  opacity: Math.min(0.95, beatFlash * 0.35 + downbeatFlash * 0.55),
                  boxShadow: `0 0 ${12 + beatFlash * 16 + downbeatFlash * 22}px ${accent}`,
                }}
              />
              <svg className="pointer-events-none absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 228 228">
                <circle cx="114" cy="114" r="108" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="4" />
                <circle
                  cx="114"
                  cy="114"
                  r="108"
                  fill="none"
                  stroke={accent}
                  strokeWidth={4 + downbeatFlash * 1.4}
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringCircumference * (1 - progressFracA)}
                  style={{ filter: `drop-shadow(0 0 ${ringGlowStrength.toFixed(1)}px ${accent})` }}
                />
              </svg>
              <div
                ref={platterElARef}
                className="relative flex h-[164px] w-[164px] xl:h-[182px] xl:w-[182px] items-center justify-center rounded-full border border-white/12 will-change-transform"
                style={{
                  background:
                    'repeating-radial-gradient(circle, #0d0d12 0px, #0d0d12 3px, #191922 4px, #0d0d12 5px)',
                }}
              >
                <div
                  className="pointer-events-none absolute inset-0 rounded-full opacity-30"
                  style={{
                    background:
                      'conic-gradient(from 40deg, transparent 0deg, rgba(255,255,255,0.22) 30deg, transparent 65deg, transparent 180deg, rgba(255,255,255,0.16) 210deg, transparent 245deg)',
                  }}
                />
                {/* Primary 12 o'clock needle marker */}
                <span
                  className="absolute top-2 h-3 w-1 rounded-full"
                  style={{
                    backgroundColor: downbeatFlash > 0.3 ? '#fef3c7' : accent,
                    boxShadow: `0 0 ${8 + beatFlash * 8 + downbeatFlash * 12}px ${downbeatFlash > 0.3 ? '#fbbf24' : accent}`,
                  }}
                />
                {/* 4 cardinal beat-locked strobe LED markers */}
                {[0, 90, 180, 270].map((deg, idx) => {
                  const isActiveBeat = beatPhase === idx;
                  const isDownbeat = idx === 0 && (isActiveBeat || downbeatFlash > 0.25);
                  const ledColor = isDownbeat ? '#fde68a' : isActiveBeat ? '#ffffff' : accent;
                  return (
                    <span
                      key={deg}
                      className="pointer-events-none absolute inset-0"
                      style={{ transform: `rotate(${deg}deg)` }}
                    >
                      <span
                        className="absolute top-1 left-1/2 -translate-x-1/2 h-1.5 w-1.5 rounded-full"
                        style={{
                          backgroundColor: ledColor,
                          opacity: isDownbeat ? 1 : isActiveBeat ? 0.95 : 0.24,
                          boxShadow:
                            isDownbeat || isActiveBeat
                              ? `0 0 ${isDownbeat ? 12 : 8}px ${isDownbeat ? '#fbbf24' : accent}`
                              : undefined,
                        }}
                      />
                    </span>
                  );
                })}
                <div className="relative h-20 w-20 xl:h-24 xl:w-24 overflow-hidden rounded-full border-2 border-white/25 shadow-xl">
                  {artA ? (
                    <img src={artA} alt={titleA} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-zinc-900">
                      <Disc3 className="h-9 w-9 text-white/30" />
                    </div>
                  )}
                  <div className="absolute inset-0 m-auto h-3.5 w-3.5 rounded-full border border-white/40 bg-zinc-950" />
                </div>
              </div>
              {dragOverDeck === 'A' && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-full bg-violet-900/70 text-xs font-bold uppercase tracking-widest text-white">
                  Drop Audio
                </div>
              )}
            </div>
          </div>

          {/* Deck A Waveform Scrubber */}
          <div
            role="slider"
            aria-label="Deck A waveform seek"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progressFracA * 100)}
            tabIndex={0}
            onClick={handleSeekA}
            className="relative flex h-12 w-full cursor-pointer items-center gap-[2px] overflow-hidden rounded-xl border border-white/12 bg-black/70 px-2"
          >
            {waveformA.map((lvl, i) => {
              const barFrac = i / waveformA.length;
              const played = barFrac <= progressFracA;
              const h = Math.round(14 + lvl * 82);
              return (
                <div
                  key={i}
                  className="flex-1 rounded-full transition-[height] duration-75"
                  style={{
                    height: `${h}%`,
                    background: played
                      ? `linear-gradient(180deg, #ffffff 0%, ${accent} 100%)`
                      : 'rgba(255,255,255,0.18)',
                    opacity: activeFx.filter ? (i < waveformA.length * 0.65 ? 1 : 0.25) : 1,
                  }}
                />
              );
            })}
            <div
              className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-white shadow-[0_0_8px_#fff]"
              style={{ left: `${progressFracA * 100}%` }}
            />
          </div>

          {/* Deck A Transport */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleCueA}
              onContextMenu={(e) => {
                if (!deckAState.loaded) return;
                e.preventDefault();
                djAudioEngine.setCue('A');
                toast.info('Deck A Cue set', { description: formatDuration(deckAState.currentTimeSec * 1000) });
              }}
              className="flex h-10 flex-1 items-center justify-center rounded-xl border border-amber-400/45 bg-amber-500/15 text-[11px] font-black tracking-[0.2em] text-amber-300 hover:bg-amber-500/25 active:scale-95 transition-[transform,opacity,color,background-color,border-color,box-shadow] duration-150 cursor-pointer"
            >
              CUE
            </button>
            <button
              type="button"
              aria-label="Previous track"
              onClick={handlePrevA}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/12 bg-white/[0.06] text-white/80 hover:bg-white/[0.14] active:scale-95 transition-[transform,opacity,color,background-color,border-color,box-shadow] duration-150 cursor-pointer"
            >
              <SkipBack className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label={deckAPlaying ? 'Pause Deck A' : 'Play Deck A'}
              onClick={handleTogglePlayA}
              className="flex h-11 w-14 items-center justify-center rounded-xl border border-white/25 text-white shadow-lg active:scale-95 transition-[transform,opacity,color,background-color,border-color,box-shadow] duration-150 cursor-pointer"
              style={{
                background: `linear-gradient(135deg, ${accent}, ${secondary})`,
                boxShadow: `0 0 22px ${accent}55`,
              }}
            >
              {deckAPlaying ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 fill-current ml-0.5" />}
            </button>
            {deckAState.loaded ? (
              <button
                type="button"
                aria-label="Loop Deck A"
                onClick={handleToggleLoopA}
                className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-[transform,opacity,color,background-color,border-color,box-shadow] duration-150 cursor-pointer ${
                  deckAState.loop
                    ? 'border-violet-400/70 bg-violet-500/25 text-violet-200'
                    : 'border-white/12 bg-white/[0.06] text-white/70 hover:bg-white/[0.14]'
                }`}
              >
                <Repeat className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                aria-label="Next track"
                onClick={handleNextA}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/12 bg-white/[0.06] text-white/80 hover:bg-white/[0.14] active:scale-95 transition-[transform,opacity,color,background-color,border-color,box-shadow] duration-150 cursor-pointer"
              >
                <SkipForward className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* ========================= CENTER MIXER ========================= */}
        <div className="flex flex-col justify-between gap-3.5 rounded-[22px] border border-white/12 bg-[#090a14]/82 p-4">
          <div className="flex items-center justify-between text-[10px] font-bold tracking-[0.18em] text-white/70 uppercase">
            <span className="flex items-center gap-1.5">
              <Sliders className="h-3.5 w-3.5" style={{ color: accent }} />
              Mixer
            </span>
            <span className="font-mono text-white/60">2-CH DSP</span>
          </div>

          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            {/* CH A EQ */}
            <div className="flex flex-col items-center gap-2.5">
              <RotaryKnob label="HIGH" value={eqA.hi} accent={accent} onChange={(hi) => setEqA((p) => ({ ...p, hi }))} onReset={() => setEqA((p) => ({ ...p, hi: 0 }))} />
              <RotaryKnob label="MID" value={eqA.mid} accent={accent} onChange={(mid) => setEqA((p) => ({ ...p, mid }))} onReset={() => setEqA((p) => ({ ...p, mid: 0 }))} />
              <RotaryKnob label="LOW" value={eqA.lo} accent={accent} onChange={(lo) => setEqA((p) => ({ ...p, lo }))} onReset={() => setEqA((p) => ({ ...p, lo: 0 }))} />
            </div>

            {/* Dual Stereo LED VU Meters with Peak-Hold Tips */}
            <div className="flex items-end gap-2 rounded-xl border border-white/12 bg-black/70 px-2.5 py-3">
              {[
                { level: vuA, peak: vuPeakA },
                { level: vuB, peak: vuPeakB },
              ].map(({ level, peak }, ch) => {
                const peakIdx = peak > 0.04 ? Math.min(VU_SEGMENTS - 1, Math.max(0, Math.round(peak * VU_SEGMENTS) - 1)) : -1;
                return (
                  <div key={ch} className="flex flex-col-reverse gap-[3px]">
                    {Array.from({ length: VU_SEGMENTS }).map((_, s) => {
                      const threshold = (s + 1) / VU_SEGMENTS;
                      const lit = level >= threshold - 0.04;
                      const isPeakTip = s === peakIdx && peakIdx >= 0;
                      const color = s >= 12 ? '#ef4444' : s >= 9 ? '#f59e0b' : '#10b981';
                      const tipColor = isPeakTip && downbeatFlash > 0.35 ? '#fef3c7' : color;
                      return (
                        <span
                          key={s}
                          className="h-1.5 w-2.5 rounded-[2px] transition-opacity duration-75"
                          style={{
                            backgroundColor: isPeakTip ? tipColor : color,
                            opacity: isPeakTip ? 1 : lit ? 0.96 : 0.14,
                            boxShadow: isPeakTip
                              ? `0 0 ${8 + downbeatFlash * 8}px ${tipColor}`
                              : lit && s >= 9
                                ? `0 0 6px ${color}`
                                : undefined,
                          }}
                        />
                      );
                    })}
                  </div>
                );
              })}
            </div>

            {/* CH B EQ */}
            <div className="flex flex-col items-center gap-2.5">
              <RotaryKnob label="HIGH" value={eqB.hi} accent={secondary} onChange={(hi) => setEqB((p) => ({ ...p, hi }))} onReset={() => setEqB((p) => ({ ...p, hi: 0 }))} />
              <RotaryKnob label="MID" value={eqB.mid} accent={secondary} onChange={(mid) => setEqB((p) => ({ ...p, mid }))} onReset={() => setEqB((p) => ({ ...p, mid: 0 }))} />
              <RotaryKnob label="LOW" value={eqB.lo} accent={secondary} onChange={(lo) => setEqB((p) => ({ ...p, lo }))} onReset={() => setEqB((p) => ({ ...p, lo: 0 }))} />
            </div>
          </div>

          {/* Channel Volume Faders */}
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-white/12 bg-black/70 p-2.5">
            <label className="flex flex-col items-center gap-1.5">
              <span className="flex items-center gap-1 text-[9px] font-bold tracking-widest text-white/70 uppercase tabular-nums">
                <Volume2 className="h-2.5 w-2.5" /> CH A {Math.round(ch1Vol * 100)}%
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={ch1Vol}
                onChange={(e) => handleCh1Volume(parseFloat(e.target.value))}
                className="w-full accent-violet-500 cursor-pointer"
              />
            </label>
            <label className="flex flex-col items-center gap-1.5">
              <span className="text-[9px] font-bold tracking-widest text-white/70 uppercase tabular-nums">
                CH B {Math.round(ch2Vol * 100)}%
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={ch2Vol}
                onChange={(e) => handleCh2Volume(parseFloat(e.target.value))}
                className="w-full accent-cyan-400 cursor-pointer"
              />
            </label>
          </div>

          {/* FX Pads */}
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                ['filter', 'LPF'],
                ['echo', 'ECHO'],
                ['strobe', 'STRB'],
                ['drop', 'DROP'],
              ] as [FxId, string][]
            ).map(([id, label]) => {
              const on = activeFx[id];
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => toggleFx(id)}
                  className={`rounded-lg border py-1.5 text-[9px] font-black tracking-[0.14em] uppercase transition-[transform,opacity,color,background-color,border-color,box-shadow] duration-150 cursor-pointer ${
                    on
                      ? 'border-fuchsia-400/80 bg-fuchsia-500/30 text-white shadow-[0_0_12px_rgba(217,70,239,0.5)]'
                      : 'border-white/12 bg-white/[0.05] text-white/70 hover:bg-white/[0.12]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* Equal-Power Crossfader */}
          <div className="rounded-xl border border-white/12 bg-black/70 px-3 py-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[9px] font-bold tracking-[0.2em] text-white/65 uppercase tabular-nums">
              <span style={{ color: accent }}>A</span>
              <span>MIX • {Math.round((1 - crossfader) * 100)}/{Math.round(crossfader * 100)}</span>
              <span style={{ color: secondary }}>B</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={crossfader}
              onChange={(e) => handleCrossfader(parseFloat(e.target.value))}
              aria-label="Crossfader"
              className="w-full accent-white cursor-pointer"
            />
          </div>
        </div>

        {/* ========================= DECK B (REAL WEB AUDIO) ========================= */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOverDeck('B');
          }}
          onDragLeave={() => setDragOverDeck((d) => (d === 'B' ? null : d))}
          onDrop={handleDropOnDeck('B')}
          className={`flex flex-col justify-between gap-3.5 rounded-[22px] border bg-[#05060d]/76 p-4 transition-colors ${
            dragOverDeck === 'B' ? 'border-cyan-400 bg-cyan-950/35' : 'border-white/12'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 mb-1">
                <span
                  className="rounded px-1.5 py-0.5 text-[9px] font-black tracking-[0.18em] text-black uppercase"
                  style={{ backgroundColor: secondary }}
                >
                  DECK B
                </span>
                <span className="text-[10px] font-mono font-semibold text-white/70">
                  {deckBState.loaded
                    ? `${deckBState.isPlaying ? 'PLAYING' : 'CUED'} • ${
                        deckBState.isPreview ? '30s LOOP' : 'FULL AUDIO'
                      }`
                    : 'EMPTY DECK'}
                </span>
              </div>
              <h2 className="truncate font-display text-lg font-bold text-white/95">
                {deckBState.loaded ? deckBState.title : 'Load a Second Track'}
              </h2>
              <p className="truncate text-xs text-white/65">
                {deckBState.loaded ? deckBState.artist : 'Mix any song simultaneously with Deck A'}
              </p>
            </div>

            {deckBState.loaded ? (
              <div className="flex shrink-0 flex-col items-end gap-1">
                <div className="text-right font-mono tabular-nums text-[11px] text-white/70">
                  <p className="text-white font-semibold">{formatDuration(progressMsB)}</p>
                  <p>{formatDuration(durationMsB)}</p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setPickerDeck('B');
                      setPickerTab('library');
                    }}
                    className="rounded-lg border border-white/12 bg-white/[0.06] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white/80 hover:bg-white/[0.14] cursor-pointer"
                  >
                    Swap
                  </button>
                  <button
                    type="button"
                    aria-label="Eject Deck B"
                    title="Eject Deck B"
                    onClick={() => {
                      djAudioEngine.unloadDeck('B');
                      setDeckBState(djAudioEngine.getDeckSnapshot('B'));
                    }}
                    className="rounded-lg border border-rose-400/35 bg-rose-500/15 p-1 text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                  >
                    <Trash2 className="h-2.5 w-2.5" />
                  </button>
                </div>
              </div>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/35 bg-cyan-500/10 px-2 py-0.5 text-[9px] font-bold tracking-wider text-cyan-300 uppercase shrink-0">
                <Sparkles className="h-2.5 w-2.5" /> MIX READY
              </span>
            )}
          </div>

          {/* Deck B Jog Wheel */}
          <div className="flex items-center justify-center py-0.5">
            <div
              onClick={() => {
                if (!deckBState.loaded) {
                  setPickerDeck('B');
                  setPickerTab('library');
                }
              }}
              onPointerDown={deckBState.loaded ? onPlatterPointerDown('B') : undefined}
              onPointerMove={deckBState.loaded ? onPlatterPointerMove('B') : undefined}
              onPointerUp={onPlatterPointerUp}
              onPointerCancel={onPlatterPointerUp}
              className={`relative flex h-[192px] w-[192px] xl:h-[214px] xl:w-[214px] items-center justify-center rounded-full border border-white/12 bg-gradient-to-br from-zinc-900 via-zinc-950 to-black shadow-[0_18px_45px_rgba(0,0,0,0.85),inset_0_2px_4px_rgba(255,255,255,0.08)] ${
                deckBState.loaded ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer hover:border-cyan-400/45 transition-colors'
              }`}
            >
              {/* Beat / downbeat perimeter strobe halo */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-1 rounded-full transition-opacity duration-75"
                style={{
                  border: `1.5px solid ${secondary}`,
                  opacity: deckBState.loaded
                    ? Math.min(0.95, beatFlash * 0.35 + downbeatFlash * 0.55)
                    : Math.min(0.35, downbeatFlash * 0.25),
                  boxShadow: `0 0 ${12 + beatFlash * 16 + downbeatFlash * 22}px ${secondary}`,
                }}
              />
              <svg className="pointer-events-none absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 228 228">
                <circle
                  cx="114"
                  cy="114"
                  r="108"
                  fill="none"
                  stroke={secondary}
                  strokeOpacity={deckBState.loaded ? '0.18' : '0.32'}
                  strokeWidth={deckBState.loaded ? '4' : '3'}
                  strokeDasharray={deckBState.loaded ? undefined : '10 12'}
                />
                {deckBState.loaded && (
                  <circle
                    cx="114"
                    cy="114"
                    r="108"
                    fill="none"
                    stroke={secondary}
                    strokeWidth={4 + downbeatFlash * 1.4}
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringCircumference * (1 - progressFracB)}
                    style={{ filter: `drop-shadow(0 0 ${ringGlowStrength.toFixed(1)}px ${secondary})` }}
                  />
                )}
              </svg>
              <div
                ref={platterElBRef}
                className="relative flex h-[164px] w-[164px] xl:h-[182px] xl:w-[182px] items-center justify-center rounded-full border border-white/12 will-change-transform"
                style={{
                  background:
                    'repeating-radial-gradient(circle, #0a0a0f 0px, #0a0a0f 3px, #14141d 4px, #0a0a0f 5px)',
                }}
              >
                {deckBState.loaded && (
                  <>
                    <span
                      className="absolute top-2 h-3 w-1 rounded-full"
                      style={{
                        backgroundColor: downbeatFlash > 0.3 ? '#fef3c7' : secondary,
                        boxShadow: `0 0 ${8 + beatFlash * 8 + downbeatFlash * 12}px ${downbeatFlash > 0.3 ? '#fbbf24' : secondary}`,
                      }}
                    />
                    {[0, 90, 180, 270].map((deg, idx) => {
                      const isActiveBeat = beatPhase === idx;
                      const isDownbeat = idx === 0 && (isActiveBeat || downbeatFlash > 0.25);
                      const ledColor = isDownbeat ? '#fde68a' : isActiveBeat ? '#ffffff' : secondary;
                      return (
                        <span
                          key={deg}
                          className="pointer-events-none absolute inset-0"
                          style={{ transform: `rotate(${deg}deg)` }}
                        >
                          <span
                            className="absolute top-1 left-1/2 -translate-x-1/2 h-1.5 w-1.5 rounded-full"
                            style={{
                              backgroundColor: ledColor,
                              opacity: isDownbeat ? 1 : isActiveBeat ? 0.95 : 0.24,
                              boxShadow:
                                isDownbeat || isActiveBeat
                                  ? `0 0 ${isDownbeat ? 12 : 8}px ${isDownbeat ? '#fbbf24' : secondary}`
                                  : undefined,
                            }}
                          />
                        </span>
                      );
                    })}
                  </>
                )}
                {deckBState.loaded ? (
                  <div className="relative h-20 w-20 xl:h-24 xl:w-24 overflow-hidden rounded-full border-2 border-white/25 shadow-xl">
                    {deckBState.albumArtUrl ? (
                      <img
                        src={deckBState.albumArtUrl}
                        alt={deckBState.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-zinc-900">
                        <Disc3 className="h-9 w-9" style={{ color: secondary }} />
                      </div>
                    )}
                    <div className="absolute inset-0 m-auto h-3.5 w-3.5 rounded-full border border-white/40 bg-zinc-950" />
                  </div>
                ) : (
                  <div className="flex h-24 w-24 xl:h-28 xl:w-28 flex-col items-center justify-center rounded-full border border-dashed border-white/22 bg-black/80 px-2 text-center">
                    <Upload className="h-6 w-6 mb-1" style={{ color: secondary }} />
                    <span className="text-[9px] font-bold tracking-[0.14em] text-white/80 uppercase leading-tight">
                      Drop audio or click Load
                    </span>
                  </div>
                )}
              </div>
              {dragOverDeck === 'B' && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-full bg-cyan-900/70 text-xs font-bold uppercase tracking-widest text-white">
                  Drop Audio
                </div>
              )}
            </div>
          </div>

          {/* Deck B Real Waveform Scrubber */}
          <div
            role="slider"
            aria-label="Deck B waveform seek"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progressFracB * 100)}
            tabIndex={0}
            onClick={handleSeekB}
            className={`relative flex h-12 w-full items-center gap-[2px] overflow-hidden rounded-xl border border-white/12 bg-black/70 px-2 ${
              deckBState.loaded ? 'cursor-pointer' : 'opacity-65'
            }`}
          >
            {deckBState.waveform.map((lvl, i) => {
              const barFrac = i / deckBState.waveform.length;
              const played = deckBState.loaded && barFrac <= progressFracB;
              const h = Math.round(14 + lvl * 82);
              return (
                <div
                  key={i}
                  className="flex-1 rounded-full transition-[height] duration-75"
                  style={{
                    height: `${h}%`,
                    background: played
                      ? `linear-gradient(180deg, #ffffff 0%, ${secondary} 100%)`
                      : deckBState.loaded
                        ? 'rgba(255,255,255,0.2)'
                        : secondary,
                    opacity: deckBState.loaded ? (activeFx.filter ? (i < deckBState.waveform.length * 0.65 ? 1 : 0.25) : 1) : 0.22,
                  }}
                />
              );
            })}
            {deckBState.loaded && (
              <div
                className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-white shadow-[0_0_8px_#fff]"
                style={{ left: `${progressFracB * 100}%` }}
              />
            )}
          </div>

          {/* Deck B Controls */}
          {deckBState.loaded ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleCueB}
                  onContextMenu={handleSetCueB}
                  title="Click to jump to cue • Right-click to set cue"
                  className="flex h-10 flex-1 items-center justify-center rounded-xl border border-amber-400/45 bg-amber-500/15 text-[11px] font-black tracking-[0.2em] text-amber-300 hover:bg-amber-500/25 active:scale-95 transition-[transform,opacity,color,background-color,border-color,box-shadow] duration-150 cursor-pointer"
                >
                  CUE
                </button>
                <button
                  type="button"
                  aria-label={deckBState.isPlaying ? 'Pause Deck B' : 'Play Deck B'}
                  onClick={handleTogglePlayB}
                  className="flex h-11 w-14 items-center justify-center rounded-xl border border-white/25 text-white shadow-lg active:scale-95 transition-[transform,opacity,color,background-color,border-color,box-shadow] duration-150 cursor-pointer"
                  style={{
                    background: `linear-gradient(135deg, ${secondary}, ${accent})`,
                    boxShadow: `0 0 22px ${secondary}55`,
                  }}
                >
                  {deckBState.isPlaying ? (
                    <Pause className="h-5 w-5 fill-current" />
                  ) : (
                    <Play className="h-5 w-5 fill-current ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  aria-label="Toggle Deck B loop"
                  onClick={handleToggleLoopB}
                  title={deckBState.loop ? 'Loop On' : 'Loop Off'}
                  className={`flex h-10 flex-1 items-center justify-center gap-1 rounded-xl border text-[10px] font-bold tracking-[0.14em] uppercase transition-[transform,opacity,color,background-color,border-color,box-shadow] duration-150 cursor-pointer ${
                    deckBState.loop
                      ? 'border-cyan-400/70 bg-cyan-500/25 text-cyan-200'
                      : 'border-white/12 bg-white/[0.06] text-white/65 hover:bg-white/[0.14]'
                  }`}
                >
                  <Repeat className="h-3.5 w-3.5" />
                  Loop
                </button>
              </div>
              {/* Compact Tempo / Pitch Slider */}
              <div className="flex items-center gap-2 rounded-lg border border-white/12 bg-black/70 px-2.5 py-1">
                <span className="text-[9px] font-bold uppercase tracking-widest text-white/65">
                  Pitch
                </span>
                <input
                  type="range"
                  min={0.8}
                  max={1.2}
                  step={0.01}
                  value={deckBState.playbackRate}
                  onDoubleClick={() => {
                    djAudioEngine.setPlaybackRate('B', 1);
                    setDeckBState(djAudioEngine.getDeckSnapshot('B'));
                  }}
                  onChange={(e) => {
                    const rate = parseFloat(e.target.value);
                    djAudioEngine.setPlaybackRate('B', rate);
                    setDeckBState(djAudioEngine.getDeckSnapshot('B'));
                  }}
                  aria-label="Deck B playback rate"
                  className="flex-1 accent-cyan-400 cursor-pointer"
                />
                <span className="w-10 text-right font-mono tabular-nums text-[10px] text-cyan-200">
                  {deckBState.playbackRate.toFixed(2)}x
                </span>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPickerDeck('B');
                  setPickerTab('library');
                }}
                className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-cyan-400/45 bg-cyan-500/18 text-xs font-bold tracking-[0.14em] text-cyan-100 uppercase hover:bg-cyan-500/28 active:scale-[0.98] transition-[transform,opacity,color,background-color,border-color,box-shadow] duration-150 cursor-pointer"
              >
                <Search className="h-4 w-4" />
                Load Track to Deck B
              </button>
              <button
                type="button"
                onClick={() => {
                  directFileTargetRef.current = 'B';
                  fileInputRef.current?.click();
                }}
                title="Load local audio file"
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-white/[0.06] text-white/85 hover:bg-white/[0.14] transition-[transform,opacity,color,background-color,border-color,box-shadow] duration-150 cursor-pointer"
              >
                <FolderOpen className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>
      </div>

      {/* Inline DJ Track Picker Modal */}
      {pickerDeck && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setPickerDeck(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[82vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#0e0f1a]/96 shadow-[0_32px_90px_rgba(0,0,0,0.85)] backdrop-blur-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div>
                <h3 className="font-display text-lg font-bold text-white">
                  Load Track to Deck {pickerDeck}
                </h3>
                <p className="text-xs text-white/50">
                  Pick from your library, search online previews, or load a local MP3/WAV file.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close track picker"
                onClick={() => setPickerDeck(null)}
                className="rounded-xl p-2 text-white/55 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Tabs */}
            <div className="flex items-center gap-2 border-b border-white/10 px-5 py-2.5">
              {(
                [
                  ['library', 'Your Library', Library],
                  ['search', 'Search Songs', Search],
                  ['local', 'Local Audio', FolderOpen],
                ] as const
              ).map(([tabId, label, Icon]) => {
                const active = pickerTab === tabId;
                return (
                  <button
                    key={tabId}
                    type="button"
                    onClick={() => setPickerTab(tabId)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'border-cyan-400/60 bg-cyan-500/20 text-white'
                        : 'border-white/10 bg-white/[0.04] text-white/60 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </button>
                );
              })}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {pickerTab === 'library' && (
                <>
                  <input
                    type="text"
                    value={libraryFilter}
                    onChange={(e) => setLibraryFilter(e.target.value)}
                    placeholder="Filter your Spotify / YouTube Music tracks..."
                    className="w-full rounded-xl border border-white/12 bg-black/45 px-3.5 py-2 text-xs text-white placeholder:text-white/35 focus:border-cyan-400/60 focus:outline-none"
                  />
                  {libraryList.length === 0 ? (
                    <div className="py-10 text-center text-xs text-white/50">
                      No library tracks cached yet. Use <span className="text-cyan-300">Search Songs</span> or{' '}
                      <span className="text-cyan-300">Local Audio</span>.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {libraryList.slice(0, 60).map((t) => {
                        const busy = loadingTrackId === t.id;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            disabled={Boolean(loadingTrackId)}
                            onClick={() => void loadLibraryTrackToDeck(pickerDeck, t)}
                            className="flex w-full items-center gap-3 rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2 text-left hover:border-cyan-400/40 hover:bg-white/[0.07] disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            {t.albumArtUrl ? (
                              <img src={t.albumArtUrl} alt={t.album} className="h-10 w-10 rounded-lg object-cover shrink-0" />
                            ) : (
                              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/10 shrink-0">
                                <Disc3 className="h-5 w-5 text-white/40" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs font-semibold text-white">{t.title}</div>
                              <div className="truncate text-[11px] text-white/55">{t.artist}</div>
                            </div>
                            {busy ? (
                              <Loader2 className="h-4 w-4 animate-spin text-cyan-300 shrink-0" />
                            ) : (
                              <span className="rounded-lg bg-cyan-500/15 px-2 py-1 text-[10px] font-bold text-cyan-200 uppercase shrink-0">
                                Load
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}

              {pickerTab === 'search' && (
                <>
                  <form onSubmit={(e) => void handleSearch(e)} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search any song or artist..."
                      className="flex-1 rounded-xl border border-white/12 bg-black/45 px-3.5 py-2 text-xs text-white placeholder:text-white/35 focus:border-cyan-400/60 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={isSearching || !searchQuery.trim()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500/25 border border-cyan-400/50 px-4 py-2 text-xs font-bold text-cyan-100 hover:bg-cyan-500/35 disabled:opacity-50 cursor-pointer"
                    >
                      {isSearching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
                      Search
                    </button>
                  </form>
                  <div className="space-y-1.5">
                    {searchResults.map((c) => {
                      const busy = loadingTrackId === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          disabled={Boolean(loadingTrackId)}
                          onClick={() => void loadCandidateToDeck(pickerDeck, c)}
                          className="flex w-full items-center gap-3 rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2 text-left hover:border-cyan-400/40 hover:bg-white/[0.07] disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          {c.albumArtUrl ? (
                            <img src={c.albumArtUrl} alt={c.album} className="h-10 w-10 rounded-lg object-cover shrink-0" />
                          ) : (
                            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/10 shrink-0">
                              <Disc3 className="h-5 w-5 text-white/40" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-semibold text-white">{c.title}</div>
                            <div className="truncate text-[11px] text-white/55">
                              {c.artist} • <span className="uppercase">{c.source}</span>
                            </div>
                          </div>
                          {busy ? (
                            <Loader2 className="h-4 w-4 animate-spin text-cyan-300 shrink-0" />
                          ) : (
                            <span className="rounded-lg bg-cyan-500/15 px-2 py-1 text-[10px] font-bold text-cyan-200 uppercase shrink-0">
                              Load
                            </span>
                          )}
                        </button>
                      );
                    })}
                    {!isSearching && searchResults.length === 0 && (
                      <div className="py-10 text-center text-xs text-white/50">
                        Search above to load 30-second loopable audio previews into Deck {pickerDeck}.
                      </div>
                    )}
                  </div>
                </>
              )}

              {pickerTab === 'local' && (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => {
                      directFileTargetRef.current = pickerDeck;
                      fileInputRef.current?.click();
                    }}
                    className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-cyan-400/40 bg-cyan-500/8 px-4 py-8 text-center hover:bg-cyan-500/14 transition-colors cursor-pointer"
                  >
                    <Upload className="h-7 w-7 text-cyan-300" />
                    <div className="text-sm font-semibold text-white">Choose Local Audio File</div>
                    <div className="text-xs text-white/55">MP3, WAV, M4A, OGG, FLAC, AAC — full song playback</div>
                  </button>

                  {localFiles.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/45 px-1">
                        Loaded This Session
                      </p>
                      {localFiles.map((lf) => (
                        <button
                          key={lf.id}
                          type="button"
                          onClick={() => void loadLocalFileToDeck(pickerDeck, lf.file)}
                          className="flex w-full items-center gap-3 rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2 text-left hover:border-cyan-400/40 hover:bg-white/[0.07] transition-colors cursor-pointer"
                        >
                          <FolderOpen className="h-4 w-4 text-cyan-300 shrink-0" />
                          <span className="truncate text-xs font-medium text-white flex-1">{lf.name}</span>
                          <span className="rounded-lg bg-cyan-500/15 px-2 py-1 text-[10px] font-bold text-cyan-200 uppercase">
                            Load
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
