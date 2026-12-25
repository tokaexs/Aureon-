import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, BookmarkPlus, Check, Lock, Mic, Radio, RotateCcw, Sparkles, Trash2, Unlock } from 'lucide-react';
import { GlassBadge } from '@/components/liquid-glass/glass-badge';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import { toast } from '@/components/liquid-glass/glass-toast';
import { MAX_TOP_BAR_THEMES, useCleflyricStore } from '@/store/useCleflyricStore';
import { HogwartsHouseOverride, StarFormationOverride } from '@/types/cleflyric';
import { audioEngine, type AudioSourceMode } from '@/utils/audioAnalyser';
import { HOGWARTS_HOUSE_LIST } from '@/utils/hogwartsHouses';
import { THEME_REGISTRY } from '@/utils/themeRegistry';
import { pageTransition } from '@/utils/motion';

export function VisualizersPage() {
  const visualizer = useCleflyricStore((s) => s.visualizer);
  const setVisualizer = useCleflyricStore((s) => s.setVisualizer);
  const setRoute = useCleflyricStore((s) => s.setRoute);
  const starFormationOverride = useCleflyricStore((s) => s.starFormationOverride);
  const setStarFormationOverride = useCleflyricStore((s) => s.setStarFormationOverride);
  const hogwartsHouseOverride = useCleflyricStore((s) => s.hogwartsHouseOverride);
  const setHogwartsHouseOverride = useCleflyricStore((s) => s.setHogwartsHouseOverride);
  const particleDensity = useCleflyricStore((s) => s.particleDensity);
  const setParticleDensity = useCleflyricStore((s) => s.setParticleDensity);
  const colorLock = useCleflyricStore((s) => s.colorLock);
  const setColorLock = useCleflyricStore((s) => s.setColorLock);
  const beatSync = useCleflyricStore((s) => s.beatSync);
  const setBeatSync = useCleflyricStore((s) => s.setBeatSync);
  const topBarThemes = useCleflyricStore((s) => s.topBarThemes);
  const atTopBarLimit = topBarThemes.length >= MAX_TOP_BAR_THEMES;
  const toggleTopBarTheme = useCleflyricStore((s) => s.toggleTopBarTheme);
  const moveTopBarTheme = useCleflyricStore((s) => s.moveTopBarTheme);
  const resetTopBarThemes = useCleflyricStore((s) => s.resetTopBarThemes);
  const visualizerPresets = useCleflyricStore((s) => s.visualizerPresets);
  const saveVisualizerPreset = useCleflyricStore((s) => s.saveVisualizerPreset);
  const applyVisualizerPreset = useCleflyricStore((s) => s.applyVisualizerPreset);
  const deleteVisualizerPreset = useCleflyricStore((s) => s.deleteVisualizerPreset);

  const [presetName, setPresetName] = useState('');
  const [audioMode, setAudioMode] = useState<AudioSourceMode>(() => audioEngine.getMode());

  useEffect(() => {
    return audioEngine.subscribe(() => setAudioMode(audioEngine.getMode()));
  }, []);

  const handleAudioSource = async (mode: AudioSourceMode) => {
    if (mode === 'reactive-synth') {
      audioEngine.disableLive();
      toast.info('Switched to Reactive Beat Synth');
      return;
    }
    const ok =
      mode === 'microphone'
        ? await audioEngine.enableMicrophone()
        : await audioEngine.enableSystemAudio();
    if (ok) {
      toast.success(mode === 'microphone' ? 'Live microphone spectrum active' : 'Live system audio spectrum active');
    } else {
      toast.error('Audio permission declined or unavailable');
    }
  };

  return (
    <section className="relative z-10 h-full w-full overflow-x-hidden overflow-y-auto px-4 sm:px-6 lg:px-10 xl:px-16 pt-5 pb-48">
      <div className="mx-auto max-w-5xl">
        <div className="mb-8">
          <p className="text-xs font-medium uppercase tracking-[0.3em] text-violet-glow mb-2">
            Visual Engine
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">
            Visual Experiences &amp; Themes
          </h1>
          <p className="mt-2 text-sm text-white/65 max-w-xl">
            Each theme runs a dedicated shader or kinetic canvas calibrated to your track palette.
            Pin any subset to your upper theme bar below.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {THEME_REGISTRY.map((exp, idx) => {
            const Icon = exp.icon;
            const active = visualizer === exp.id;
            return (
              <motion.button
                key={exp.id}
                type="button"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.99 }}
                transition={{ ...pageTransition, delay: idx * 0.02 }}
                onClick={() => {
                  setVisualizer(exp.id);
                  setRoute(exp.id === 'lyrics' ? 'lyrics' : 'now-playing');
                }}
                className={`group relative overflow-hidden rounded-3xl p-7 text-left glass-surface transition-[border-color] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
                  active
                    ? 'border-violet-400/60 ring-1 ring-violet-400/40'
                    : 'hover:border-white/22'
                }`}
              >
                <div
                  className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${exp.tintClass} opacity-75 group-hover:opacity-100 transition-opacity duration-200`}
                />

                <div className="relative z-10">
                  <div className="flex items-center justify-between mb-5">
                    {exp.id === 'hogwarts' ? (
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-black/35 border border-amber-400/25 p-1.5">
                        <img
                          src="./hogwarts/hogwarts-crest.png"
                          alt="Hogwarts Crest"
                          className="h-full w-full object-contain drop-shadow-[0_2px_10px_rgba(252,211,77,0.4)]"
                        />
                      </div>
                    ) : (
                      <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/[0.07] border border-white/12">
                        <Icon className="h-5 w-5 text-white" />
                      </div>
                    )}
                    {active && <GlassBadge>Live</GlassBadge>}
                  </div>

                  <h2 className="font-display text-2xl font-bold tracking-wide text-white mb-1">
                    {exp.title}
                  </h2>
                  <p className="text-xs font-medium text-violet-glow mb-3">{exp.subtitle}</p>
                  <p className="text-sm text-white/70 leading-relaxed mb-5">{exp.description}</p>

                  <div className="flex flex-wrap gap-2">
                    {exp.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-white/[0.06] border border-white/10 px-2.5 py-0.5 text-[11px] text-white/75"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                  <div className="mt-4 flex flex-wrap gap-1.5 text-[10px] font-medium text-white/65">
                    {exp.supportsLyricsOverlay && (
                      <span className="rounded-full border border-white/10 bg-black/25 px-2 py-0.5">Lyrics</span>
                    )}
                    {exp.supportsAudioReactivity && (
                      <span className="rounded-full border border-white/10 bg-black/25 px-2 py-0.5">Audio reactive</span>
                    )}
                    <span className="rounded-full border border-white/10 bg-black/25 px-2 py-0.5">
                      {exp.performanceCost} GPU
                    </span>
                  </div>
                </div>
              </motion.button>
            );
          })}
        </div>

        {/* Scene Customization & Presets */}
        <div className="mt-8 glass-surface rounded-3xl p-6 sm:p-7 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-white">Scene Customization &amp; Audio Engine</h2>
              <p className="text-xs text-white/60">
                Tune star formation, particle density, live audio spectrum input, and saved presets.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setBeatSync(!beatSync)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                  beatSync
                    ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                    : 'border-white/12 bg-white/[0.04] text-white/70 hover:text-white'
                }`}
              >
                <Radio className="h-3.5 w-3.5" />
                {beatSync ? 'Beat Sync: On' : 'Beat Sync: Off'}
              </button>
              <button
                type="button"
                onClick={() => setColorLock(!colorLock)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                  colorLock
                    ? 'border-violet-400/50 bg-violet-600/25 text-white'
                    : 'border-white/12 bg-white/[0.04] text-white/70 hover:text-white'
                }`}
              >
                {colorLock ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                {colorLock ? 'Palette Locked' : 'Dynamic Album Palette'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-white/50">
                Audio Reactivity Source
              </p>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'reactive-synth', label: 'Beat Synth', icon: Radio },
                    { id: 'microphone', label: 'Microphone', icon: Mic },
                    { id: 'system-audio', label: 'Tab / System Audio', icon: Sparkles },
                  ] as const
                ).map((item) => {
                  const SrcIcon = item.icon;
                  const active = audioMode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void handleAudioSource(item.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? 'border-violet-400/60 bg-violet-600/30 text-white'
                          : 'border-white/10 bg-white/[0.04] text-white/70 hover:bg-white/[0.08]'
                      }`}
                    >
                      <SrcIcon className="h-3.5 w-3.5" />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold uppercase tracking-[0.18em] text-white/50">
                  Particle Density
                </span>
                <span className="font-mono text-white/80">{Math.round(particleDensity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={1.5}
                step={0.1}
                value={particleDensity}
                onChange={(e) => setParticleDensity(Number(e.target.value))}
                aria-label="Particle density"
                className="w-full accent-violet-500"
              />
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-white/50">
              Star Constellation Formation
            </p>
            <div className="flex flex-wrap gap-2">
              {(['auto', 'cascade', 'orbit', 'ascent', 'spiral'] as StarFormationOverride[]).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setStarFormationOverride(fmt)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium capitalize transition-colors ${
                    starFormationOverride === fmt
                      ? 'border-violet-400/60 bg-violet-600/30 text-white'
                      : 'border-white/10 bg-white/[0.04] text-white/70 hover:bg-white/[0.08]'
                  }`}
                >
                  {fmt === 'auto' ? 'Auto by Song' : fmt}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-white/50">
              Hogwarts House Sorting
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setHogwartsHouseOverride('auto')}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  hogwartsHouseOverride === 'auto'
                    ? 'border-amber-400/60 bg-amber-500/25 text-white'
                    : 'border-white/10 bg-white/[0.04] text-white/70 hover:bg-white/[0.08]'
                }`}
              >
                Auto by Song
              </button>
              {HOGWARTS_HOUSE_LIST.map((h) => {
                const selected = hogwartsHouseOverride === h.id;
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => setHogwartsHouseOverride(h.id as HogwartsHouseOverride)}
                    className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors"
                    style={
                      selected
                        ? {
                            borderColor: h.accent,
                            backgroundColor: h.pillBg,
                            color: h.spellCore,
                          }
                        : {
                            borderColor: 'rgba(255, 255, 255, 0.1)',
                            backgroundColor: 'rgba(255, 255, 255, 0.04)',
                            color: 'rgba(255, 255, 255, 0.72)',
                          }
                    }
                  >
                    <img
                      src={`./hogwarts/${h.id}.png`}
                      alt={h.name}
                      className="h-4 w-4 object-contain"
                    />
                    {h.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Customize Upper Theme Bar */}
          <div className="border-t border-white/[0.08] pt-4">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/50">
                  Upper Theme Bar ({topBarThemes.length}/{MAX_TOP_BAR_THEMES} active)
                </p>
                <p className="text-[11px] text-white/45">
                  Choose and reorder up to {MAX_TOP_BAR_THEMES} themes to appear in the top bar on Now Playing.
                </p>
              </div>
              <button
                type="button"
                onClick={resetTopBarThemes}
                className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[11px] text-white/70 hover:text-white transition-colors"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {THEME_REGISTRY.map((t) => {
                const enabled = topBarThemes.includes(t.id);
                const idx = topBarThemes.indexOf(t.id);
                const disabledAdd = !enabled && atTopBarLimit;
                const Icon = t.icon;
                return (
                  <div
                    key={t.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 transition-colors ${
                      enabled
                        ? 'border-violet-400/45 bg-violet-600/15'
                        : disabledAdd
                          ? 'border-white/10 bg-white/[0.02] opacity-45'
                          : 'border-white/10 bg-white/[0.03]'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={disabledAdd}
                      title={
                        disabledAdd
                          ? `Maximum ${MAX_TOP_BAR_THEMES} themes in the upper bar. Remove one to add another.`
                          : undefined
                      }
                      onClick={() => toggleTopBarTheme(t.id)}
                      className={`flex flex-1 min-w-0 items-center gap-2 text-left ${
                        disabledAdd ? 'cursor-not-allowed' : ''
                      }`}
                    >
                      <span
                        className={`flex h-4 w-4 items-center justify-center rounded border shrink-0 ${
                          enabled
                            ? 'border-violet-400 bg-violet-600 text-white'
                            : 'border-white/25 bg-transparent'
                        }`}
                      >
                        {enabled && <Check className="h-3 w-3" />}
                      </span>
                      <Icon className="h-3.5 w-3.5 text-violet-glow shrink-0" />
                      <span className="truncate text-xs font-medium text-white">{t.label}</span>
                    </button>
                    {enabled && (
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveTopBarTheme(t.id, -1)}
                          aria-label={`Move ${t.label} earlier`}
                          className="rounded p-1 text-white/55 hover:bg-white/10 hover:text-white disabled:opacity-25"
                        >
                          <ArrowLeft className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === topBarThemes.length - 1}
                          onClick={() => moveTopBarTheme(t.id, 1)}
                          aria-label={`Move ${t.label} later`}
                          className="rounded p-1 text-white/55 hover:bg-white/10 hover:text-white disabled:opacity-25"
                        >
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="border-t border-white/[0.08] pt-4">
            <p className="mb-2.5 text-xs font-semibold uppercase tracking-[0.18em] text-white/50">
              Saved Presets
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const saved = saveVisualizerPreset(presetName);
                setPresetName('');
                toast.success(`Saved preset "${saved.name}"`);
              }}
              className="flex flex-wrap items-center gap-2 mb-3"
            >
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="Preset name (e.g. Midnight Orbit)..."
                aria-label="Preset name"
                className="flex-1 min-w-[200px] rounded-xl border border-white/12 bg-white/[0.05] px-3 py-2 text-xs text-white placeholder:text-white/40 focus:border-violet-400/60 focus:outline-none"
              />
              <GlassButton
                type="submit"
                size="sm"
                material="tinted"
                className="bg-violet-600 text-white"
                icon={<BookmarkPlus />}
                iconPosition="start"
              >
                Save Preset
              </GlassButton>
            </form>

            {visualizerPresets.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {visualizerPresets.map((p) => (
                  <div
                    key={p.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.05] pl-3 pr-1.5 py-1 text-xs text-white/85"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        applyVisualizerPreset(p.id);
                        toast.info(`Applied "${p.name}"`);
                      }}
                      className="hover:text-violet-glow transition-colors"
                    >
                      {p.name}
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete preset ${p.name}`}
                      onClick={() => deleteVisualizerPreset(p.id)}
                      className="rounded-full p-1 text-white/45 hover:bg-rose-500/20 hover:text-rose-200 transition-colors"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
