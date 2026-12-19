import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Disc3,
  Mic,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Volume2,
  Zap,
} from 'lucide-react';
import { getElectronAPI } from '@/services/electronBridge';
import { useSonoraStore } from '@/store/useSonoraStore';
import { audioEngine } from '@/utils/audioAnalyser';
import { formatDuration } from '@/utils/format';
import {
  getLiveProgressMs,
  getPlaybackClockSnapshot,
  syncPlaybackClock,
} from '@/utils/playbackClock';
import { DJEqualizerBackdrop } from './DJEqualizerBackdrop';

type FxId = 'filter' | 'echo' | 'strobe' | 'drop';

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
        {/* Knurled ring */}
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
      <span className="text-[9px] font-semibold tracking-[0.14em] text-white/45 uppercase">
        {label}
      </span>
    </div>
  );
}

const VU_SEGMENTS = 14;
const WAVE_BARS = 56;

export function DJModeStage() {
  const track = useSonoraStore((s) => s.playback.track);
  const isPlaying = useSonoraStore((s) => s.playback.isPlaying);
  const volumePercent = useSonoraStore((s) => s.playback.device?.volumePercent ?? 80);
  const activeProvider = useSonoraStore((s) => s.activeProvider);
  const palette = useSonoraStore((s) => s.palette);
  const vibe = useSonoraStore((s) => s.vibe);
  const api = getElectronAPI();

  const accent = palette.primary || '#8b5cf6';
  const secondary = palette.secondary || '#06b6d4';

  const [progressMs, setProgressMs] = useState(() => getLiveProgressMs());
  const [micActive, setMicActive] = useState(() => audioEngine.isLiveActive());
  const [bpmDisplay, setBpmDisplay] = useState<number>(124);
  const [platterAngle, setPlatterAngle] = useState(0);
  const [crossfader, setCrossfader] = useState(0.18); // leaned slightly toward Deck A (live)
  const [ch1Vol, setCh1Vol] = useState(volumePercent / 100);
  const [ch2Vol, setCh2Vol] = useState(0.45);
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
  const [bassEnergy, setBassEnergy] = useState(0);
  const [beatFlash, setBeatFlash] = useState(0);
  const [waveLevels, setWaveLevels] = useState<number[]>(() =>
    Array.from({ length: WAVE_BARS }, (_, i) => 0.25 + 0.55 * Math.abs(Math.sin(i * 0.37)))
  );
  const tapTimesRef = useRef<number[]>([]);

  useEffect(() => {
    setCh1Vol(volumePercent / 100);
  }, [volumePercent]);

  // Smooth RAF loop for platter rotation, VU meters, live waveform, and beat flash
  useEffect(() => {
    let rafId = 0;
    let last = performance.now();
    let uiAccum = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      const sample = audioEngine.sample(dt, 1, undefined, isPlaying);
      if (isPlaying) {
        setPlatterAngle((prev) => (prev + dt * 112) % 360);
      }

      uiAccum += dt;
      if (uiAccum >= 0.05) {
        uiAccum = 0;
        const liveMs = getLiveProgressMs();
        setProgressMs(liveMs);
        setBassEnergy(sample.bass);
        setBeatFlash(sample.beatPulse);

        const gainA = ch1Vol * Math.min(1, 1.35 - crossfader * 0.8);
        const gainB = ch2Vol * Math.min(1, 0.4 + crossfader * 0.9);
        const levelA = isPlaying
          ? Math.min(1, (sample.bass * 0.65 + sample.mid * 0.35 + sample.beatPulse * 0.2) * gainA)
          : 0.02;
        const levelB = isPlaying
          ? Math.min(1, (sample.mid * 0.45 + sample.high * 0.35) * gainB * 0.7)
          : 0.01;
        setVuA(levelA);
        setVuB(levelB);

        const src = sample.bands;
        setWaveLevels((prev) => {
          const next = new Array<number>(WAVE_BARS);
          for (let i = 0; i < WAVE_BARS; i++) {
            const idx = Math.min(src.length - 1, Math.floor((i / WAVE_BARS) * src.length));
            const target = Math.max(0.12, Math.min(1, (src[idx] ?? 0) * 1.15));
            next[i] = prev[i] * 0.55 + target * 0.45;
          }
          return next;
        });

        if (sample.bpm && sample.bpm > 50 && sample.bpm < 210) {
          setBpmDisplay(Math.round(sample.bpm));
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, ch1Vol, ch2Vol, crossfader]);

  const durationMs = Math.max(1, track?.durationMs ?? 180000);
  const progressFrac = Math.max(0, Math.min(1, progressMs / durationMs));
  const ringCircumference = 2 * Math.PI * 108;

  const providerApi = activeProvider === 'ytmusic' ? api?.ytmusic : api?.spotify;

  const handleTogglePlay = useCallback(() => {
    if (!providerApi) return;
    const current = useSonoraStore.getState().playback;
    const nextPlay = !current.isPlaying;
    useSonoraStore.getState().setPlayback({ ...current, isPlaying: nextPlay });
    syncPlaybackClock({
      progressMs: getLiveProgressMs(),
      durationMs: current.track?.durationMs ?? 1,
      isPlaying: nextPlay,
      trackId: current.track?.id ?? null,
      forceSnap: true,
    });
    void providerApi.controlPlayback(nextPlay ? 'play' : 'pause');
  }, [providerApi]);

  const handlePrev = useCallback(() => {
    if (!providerApi) return;
    void providerApi.controlPlayback('previous');
  }, [providerApi]);

  const handleNext = useCallback(() => {
    if (!providerApi) return;
    void providerApi.controlPlayback('next');
  }, [providerApi]);

  const handleCue = useCallback(() => {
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
  }, [providerApi, track]);

  const handleSeek = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!providerApi || !track) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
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
    [providerApi, track]
  );

  const handleCh1Volume = (v: number) => {
    const clamped = Math.max(0, Math.min(1, v));
    setCh1Vol(clamped);
    if (providerApi) {
      void providerApi.controlPlayback('volume', Math.round(clamped * 100));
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
        setBpmDisplay(Math.round(60000 / avg));
      }
    }
  };

  const toggleFx = (id: FxId) => {
    setActiveFx((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const strobeActive = activeFx.strobe && beatFlash > 0.55;

  return (
    <div className="pointer-events-auto relative flex h-full w-full flex-col items-center justify-center overflow-hidden px-4 sm:px-6 pt-16 pb-6 select-none bg-[#01040f]">
      {/* V-shaped 3D perspective LED equalizer wall + mirror floor (DJ mode only) */}
      <DJEqualizerBackdrop isPlaying={isPlaying} strobe={activeFx.strobe} />

      {/* Subtle dark vignette behind the console so controls stay ultra legible */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 75% 70% at 50% 56%, rgba(3,5,16,0.48) 0%, rgba(2,4,14,0.12) 100%)',
        }}
      />

      {/* Subtle club booth strobe overlay when FX STROBE is enabled */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-75"
        style={{
          opacity: strobeActive ? 0.16 : 0,
          background: `radial-gradient(circle at 50% 50%, #ffffff 0%, ${accent} 60%, transparent 100%)`,
        }}
      />

      {/* Subtle architectural booth grid */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.22) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.22) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />

      {/* Top Status Strip */}
      <div className="relative z-10 mb-3 flex w-full max-w-[1200px] items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/50 px-3 py-1 text-[10px] font-bold tracking-[0.2em] text-white/90 uppercase backdrop-blur-md">
            <span
              className="h-2 w-2 rounded-full transition-transform duration-100"
              style={{
                backgroundColor: isPlaying ? '#10b981' : '#f59e0b',
                transform: isPlaying ? `scale(${1 + beatFlash * 0.45})` : 'scale(1)',
                boxShadow: isPlaying ? '0 0 8px #10b981' : undefined,
              }}
            />
            DJ Booth • Live
          </span>
          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[10px] font-semibold tracking-wider text-white/65 uppercase">
            {vibe.vibeLabel}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleTapBeat}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-[11px] font-semibold text-white/85 hover:bg-white/[0.12] transition-colors cursor-pointer"
          >
            <Zap className="h-3 w-3 text-amber-400" />
            Tap • {bpmDisplay} BPM
          </button>
          <button
            type="button"
            onClick={() => void handleToggleMic()}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
              micActive
                ? 'border-emerald-400/70 bg-emerald-500/25 text-emerald-200 shadow-[0_0_16px_rgba(16,185,129,0.45)]'
                : 'border-white/15 bg-white/[0.06] text-white/75 hover:bg-white/[0.12]'
            }`}
          >
            <Mic className="h-3 w-3" />
            {micActive ? 'Mic Live' : 'Mic'}
          </button>
        </div>
      </div>

      {/* Main Pioneer-Style Glass DJ Console */}
      <div
        className="relative z-10 grid w-full max-w-[1200px] grid-cols-1 lg:grid-cols-[1fr_290px_1fr] gap-4 rounded-[28px] border border-white/15 bg-zinc-950/58 p-4 sm:p-5 backdrop-blur-xl"
        style={{
          boxShadow: `0 30px 90px rgba(0,0,0,0.85), inset 0 1px 0 rgba(255,255,255,0.14), 0 0 ${
            28 + bassEnergy * 34
          }px ${accent}28`,
        }}
      >
        {/* Edge LED accents */}
        <div
          className="pointer-events-none absolute top-0 left-8 right-8 h-[2px] rounded-full opacity-75"
          style={{
            background: `linear-gradient(90deg, transparent, ${accent}, ${secondary}, transparent)`,
          }}
        />

        {/* ========================= DECK A (LIVE) ========================= */}
        <div className="flex flex-col justify-between gap-4 rounded-[22px] border border-white/10 bg-black/45 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span
                  className="rounded px-1.5 py-0.5 text-[9px] font-black tracking-[0.18em] text-black uppercase"
                  style={{ backgroundColor: accent }}
                >
                  DECK A
                </span>
                <span className="text-[10px] font-mono font-semibold text-white/50">
                  MASTER • {bpmDisplay} BPM
                </span>
              </div>
              <h2 className="truncate font-display text-lg font-bold text-white">
                {track?.title ?? 'No Active Track'}
              </h2>
              <p className="truncate text-xs text-white/55">
                {track?.artist ?? 'Play music on Spotify or YouTube Music'}
              </p>
            </div>
            <div className="shrink-0 text-right font-mono text-[11px] text-white/60">
              <p className="text-white font-semibold">{formatDuration(progressMs)}</p>
              <p>{formatDuration(durationMs)}</p>
            </div>
          </div>

          {/* Rotating Motorized Jog Wheel */}
          <div className="flex items-center justify-center py-1">
            <div className="relative flex h-[228px] w-[228px] items-center justify-center rounded-full border border-white/12 bg-gradient-to-br from-zinc-800/80 via-zinc-950 to-black shadow-[0_18px_45px_rgba(0,0,0,0.8),inset_0_2px_4px_rgba(255,255,255,0.12)]">
              {/* Outer progress ring SVG */}
              <svg className="pointer-events-none absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 228 228">
                <circle
                  cx="114"
                  cy="114"
                  r="108"
                  fill="none"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="4"
                />
                <circle
                  cx="114"
                  cy="114"
                  r="108"
                  fill="none"
                  stroke={accent}
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringCircumference * (1 - progressFrac)}
                  style={{ filter: `drop-shadow(0 0 6px ${accent})` }}
                />
              </svg>

              {/* Spinning vinyl grooves + artwork label */}
              <div
                className="relative flex h-[196px] w-[196px] items-center justify-center rounded-full border border-white/10"
                style={{
                  transform: `rotate(${platterAngle}deg)`,
                  background:
                    'repeating-radial-gradient(circle, #0d0d12 0px, #0d0d12 3px, #191922 4px, #0d0d12 5px)',
                }}
              >
                {/* Vinyl sheen highlight */}
                <div
                  className="pointer-events-none absolute inset-0 rounded-full opacity-30"
                  style={{
                    background:
                      'conic-gradient(from 40deg, transparent 0deg, rgba(255,255,255,0.22) 30deg, transparent 65deg, transparent 180deg, rgba(255,255,255,0.16) 210deg, transparent 245deg)',
                  }}
                />
                {/* Strobe cue marker */}
                <span
                  className="absolute top-2.5 h-3 w-1 rounded-full"
                  style={{ backgroundColor: accent, boxShadow: `0 0 8px ${accent}` }}
                />
                {/* Center album art disc */}
                <div className="relative h-24 w-24 overflow-hidden rounded-full border-2 border-white/25 shadow-xl">
                  {track?.albumArtUrl ? (
                    <img
                      src={track.albumArtUrl}
                      alt={track.album}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-zinc-900">
                      <Disc3 className="h-9 w-9 text-white/30" />
                    </div>
                  )}
                  <div className="absolute inset-0 m-auto h-3.5 w-3.5 rounded-full border border-white/40 bg-zinc-950" />
                </div>
              </div>
            </div>
          </div>

          {/* Interactive scrolling beat waveform scrubber */}
          <div
            role="slider"
            aria-label="Deck A waveform seek"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progressFrac * 100)}
            tabIndex={0}
            onClick={handleSeek}
            className="relative flex h-12 w-full cursor-pointer items-center gap-[2px] overflow-hidden rounded-xl border border-white/10 bg-black/65 px-2"
          >
            {waveLevels.map((lvl, i) => {
              const barFrac = i / WAVE_BARS;
              const played = barFrac <= progressFrac;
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
                    opacity: activeFx.filter ? (i < WAVE_BARS * 0.65 ? 1 : 0.25) : 1,
                  }}
                />
              );
            })}
            {/* Playhead line */}
            <div
              className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-white shadow-[0_0_8px_#fff]"
              style={{ left: `${progressFrac * 100}%` }}
            />
          </div>

          {/* Deck A Transport */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleCue}
              className="flex h-10 flex-1 items-center justify-center rounded-xl border border-amber-400/45 bg-amber-500/15 text-[11px] font-black tracking-[0.2em] text-amber-300 hover:bg-amber-500/25 active:scale-95 transition-all cursor-pointer"
            >
              CUE
            </button>
            <button
              type="button"
              aria-label="Previous track"
              onClick={handlePrev}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/12 bg-white/[0.06] text-white/80 hover:bg-white/[0.14] active:scale-95 transition-all cursor-pointer"
            >
              <SkipBack className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label={isPlaying ? 'Pause' : 'Play'}
              onClick={handleTogglePlay}
              className="flex h-11 w-14 items-center justify-center rounded-xl border border-white/25 text-white shadow-lg active:scale-95 transition-all cursor-pointer"
              style={{
                background: `linear-gradient(135deg, ${accent}, ${secondary})`,
                boxShadow: `0 0 22px ${accent}55`,
              }}
            >
              {isPlaying ? (
                <Pause className="h-5 w-5 fill-current" />
              ) : (
                <Play className="h-5 w-5 fill-current ml-0.5" />
              )}
            </button>
            <button
              type="button"
              aria-label="Next track"
              onClick={handleNext}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/12 bg-white/[0.06] text-white/80 hover:bg-white/[0.14] active:scale-95 transition-all cursor-pointer"
            >
              <SkipForward className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* ========================= CENTER MIXER ========================= */}
        <div className="flex flex-col justify-between gap-3.5 rounded-[22px] border border-white/10 bg-zinc-900/65 p-4">
          <div className="flex items-center justify-between text-[10px] font-bold tracking-[0.18em] text-white/50 uppercase">
            <span className="flex items-center gap-1.5">
              <Sliders className="h-3.5 w-3.5" style={{ color: accent }} />
              Mixer
            </span>
            <span className="font-mono text-white/40">2-CH DSP</span>
          </div>

          {/* EQ + VU Columns */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            {/* CH 1 EQ */}
            <div className="flex flex-col items-center gap-2.5">
              <RotaryKnob
                label="HIGH"
                value={eqA.hi}
                accent={accent}
                onChange={(hi) => setEqA((p) => ({ ...p, hi }))}
                onReset={() => setEqA((p) => ({ ...p, hi: 0 }))}
              />
              <RotaryKnob
                label="MID"
                value={eqA.mid}
                accent={accent}
                onChange={(mid) => setEqA((p) => ({ ...p, mid }))}
                onReset={() => setEqA((p) => ({ ...p, mid: 0 }))}
              />
              <RotaryKnob
                label="LOW"
                value={eqA.lo}
                accent={accent}
                onChange={(lo) => setEqA((p) => ({ ...p, lo }))}
                onReset={() => setEqA((p) => ({ ...p, lo: 0 }))}
              />
            </div>

            {/* Dual Stereo LED VU Meters */}
            <div className="flex items-end gap-2 rounded-xl border border-white/8 bg-black/55 px-2.5 py-3">
              {[vuA, vuB].map((level, ch) => (
                <div key={ch} className="flex flex-col-reverse gap-[3px]">
                  {Array.from({ length: VU_SEGMENTS }).map((_, s) => {
                    const threshold = (s + 1) / VU_SEGMENTS;
                    const lit = level >= threshold - 0.04;
                    const color =
                      s >= 12 ? '#ef4444' : s >= 9 ? '#f59e0b' : '#10b981';
                    return (
                      <span
                        key={s}
                        className="h-1.5 w-2.5 rounded-[2px] transition-opacity duration-75"
                        style={{
                          backgroundColor: color,
                          opacity: lit ? 1 : 0.14,
                          boxShadow: lit && s >= 9 ? `0 0 6px ${color}` : undefined,
                        }}
                      />
                    );
                  })}
                </div>
              ))}
            </div>

            {/* CH 2 EQ */}
            <div className="flex flex-col items-center gap-2.5">
              <RotaryKnob
                label="HIGH"
                value={eqB.hi}
                accent={secondary}
                onChange={(hi) => setEqB((p) => ({ ...p, hi }))}
                onReset={() => setEqB((p) => ({ ...p, hi: 0 }))}
              />
              <RotaryKnob
                label="MID"
                value={eqB.mid}
                accent={secondary}
                onChange={(mid) => setEqB((p) => ({ ...p, mid }))}
                onReset={() => setEqB((p) => ({ ...p, mid: 0 }))}
              />
              <RotaryKnob
                label="LOW"
                value={eqB.lo}
                accent={secondary}
                onChange={(lo) => setEqB((p) => ({ ...p, lo }))}
                onReset={() => setEqB((p) => ({ ...p, lo: 0 }))}
              />
            </div>
          </div>

          {/* Channel Volume Faders */}
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-white/8 bg-black/40 p-2.5">
            <label className="flex flex-col items-center gap-1.5">
              <span className="flex items-center gap-1 text-[9px] font-bold tracking-widest text-white/55 uppercase">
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
              <span className="text-[9px] font-bold tracking-widest text-white/55 uppercase">
                CH B {Math.round(ch2Vol * 100)}%
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={ch2Vol}
                onChange={(e) => setCh2Vol(parseFloat(e.target.value))}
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
                  className={`rounded-lg border py-1.5 text-[9px] font-black tracking-[0.14em] uppercase transition-all cursor-pointer ${
                    on
                      ? 'border-fuchsia-400/80 bg-fuchsia-500/30 text-white shadow-[0_0_12px_rgba(217,70,239,0.5)]'
                      : 'border-white/10 bg-white/[0.04] text-white/55 hover:bg-white/[0.1]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* Crossfader */}
          <div className="rounded-xl border border-white/10 bg-black/55 px-3 py-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[9px] font-bold tracking-[0.2em] text-white/45 uppercase">
              <span style={{ color: accent }}>A</span>
              <span>CROSSFADER</span>
              <span style={{ color: secondary }}>B</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={crossfader}
              onChange={(e) => setCrossfader(parseFloat(e.target.value))}
              aria-label="Crossfader"
              className="w-full accent-white cursor-pointer"
            />
          </div>
        </div>

        {/* ========================= DECK B (CUE / NEXT) ========================= */}
        <div className="flex flex-col justify-between gap-4 rounded-[22px] border border-white/10 bg-black/45 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span
                  className="rounded px-1.5 py-0.5 text-[9px] font-black tracking-[0.18em] text-black uppercase"
                  style={{ backgroundColor: secondary }}
                >
                  DECK B
                </span>
                <span className="text-[10px] font-mono font-semibold text-white/50">
                  SYNC READY • {bpmDisplay} BPM
                </span>
              </div>
              <h2 className="truncate font-display text-lg font-bold text-white/85">
                Auto-Mix Standby
              </h2>
              <p className="truncate text-xs text-white/45">
                Next track in your queue
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/35 bg-cyan-500/10 px-2 py-0.5 text-[9px] font-bold tracking-wider text-cyan-300 uppercase">
              <Sparkles className="h-2.5 w-2.5" /> BEATLOCK
            </span>
          </div>

          {/* Standby Jog Wheel */}
          <div className="flex items-center justify-center py-1">
            <div className="relative flex h-[228px] w-[228px] items-center justify-center rounded-full border border-white/10 bg-gradient-to-br from-zinc-900 via-zinc-950 to-black shadow-[0_18px_45px_rgba(0,0,0,0.8),inset_0_2px_4px_rgba(255,255,255,0.08)]">
              <svg className="pointer-events-none absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 228 228">
                <circle
                  cx="114"
                  cy="114"
                  r="108"
                  fill="none"
                  stroke={secondary}
                  strokeOpacity="0.28"
                  strokeWidth="3"
                  strokeDasharray="10 12"
                />
              </svg>
              <div
                className="relative flex h-[196px] w-[196px] items-center justify-center rounded-full border border-white/8"
                style={{
                  transform: `rotate(${-platterAngle * 0.15}deg)`,
                  background:
                    'repeating-radial-gradient(circle, #0a0a0f 0px, #0a0a0f 3px, #14141d 4px, #0a0a0f 5px)',
                }}
              >
                <div className="flex h-24 w-24 flex-col items-center justify-center rounded-full border border-white/15 bg-black/80 text-center">
                  <Disc3 className="h-7 w-7 mb-1" style={{ color: secondary }} />
                  <span className="text-[9px] font-bold tracking-[0.18em] text-white/55 uppercase">
                    READY
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Simulated standby energy strip */}
          <div className="flex h-12 w-full items-center gap-[3px] overflow-hidden rounded-xl border border-white/8 bg-black/60 px-2.5">
            {Array.from({ length: 36 }).map((_, i) => {
              const h = 18 + Math.round(52 * Math.abs(Math.sin(i * 0.42 + (activeFx.echo ? 1 : 0))));
              return (
                <div
                  key={i}
                  className="flex-1 rounded-full"
                  style={{
                    height: `${h}%`,
                    backgroundColor: secondary,
                    opacity: 0.25 + (activeFx.drop ? 0.55 * beatFlash : 0.18),
                  }}
                />
              );
            })}
          </div>

          {/* Deck B Load / Skip Action */}
          <button
            type="button"
            onClick={handleNext}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-cyan-400/40 bg-cyan-500/15 text-xs font-bold tracking-[0.16em] text-cyan-200 uppercase hover:bg-cyan-500/25 active:scale-[0.98] transition-all cursor-pointer"
          >
            <SkipForward className="h-4 w-4" />
            Drop Next Track
          </button>
        </div>
      </div>
    </div>
  );
}
