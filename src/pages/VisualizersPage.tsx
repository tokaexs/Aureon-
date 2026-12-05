import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { BookmarkPlus, Flame, Globe2, Lock, Mic, MicVocal, Radio, Sparkles, Star, Trash2, Unlock } from 'lucide-react';
import { GlassBadge } from '@/components/liquid-glass/glass-badge';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import { toast } from '@/components/liquid-glass/glass-toast';
import { useSonoraStore } from '@/store/useSonoraStore';
import { StarFormationOverride, VisualizerMode } from '@/types/sonora';
import { audioEngine, type AudioSourceMode } from '@/utils/audioAnalyser';

const EXPERIENCES: Array<{
  id: VisualizerMode;
  title: string;
  subtitle: string;
  description: string;
  tags: string[];
  tintClass: string;
  icon: typeof Sparkles;
}> = [
  {
    id: 'ambient',
    title: 'AMBIENT',
    subtitle: 'Translucent Fresnel Spheres & Soft Gradients',
    description:
      'A calming, weightless atmosphere of floating refractive spheres, slow orbital drift, and gentle album-inspired lighting.',
    tags: ['Fresnel Shaders', 'Soft Particles', 'Meditative'],
    tintClass: 'from-violet-600/18 via-indigo-900/10 to-transparent',
    icon: Sparkles,
  },
  {
    id: 'party',
    title: 'PARTY',
    subtitle: 'Neon Particle Vortex & Dynamic Lighting',
    description:
      'High-energy geometric torus knots, orbiting neon point lights, and a luminous particle vortex built for vibrant motion.',
    tags: ['Neon Vortex', 'Dynamic Lights', 'High Energy'],
    tintClass: 'from-fuchsia-600/18 via-blue-700/10 to-transparent',
    icon: Flame,
  },
  {
    id: 'lyrics',
    title: 'LYRICS',
    subtitle: 'Cinematic Typography & Nebula Backdrop',
    description:
      'Large, centered expressive typography set against a slow-moving GLSL nebula ribbon with synced highlighting when licensed.',
    tags: ['Editorial Type', 'Nebula Shader', 'Focused'],
    tintClass: 'from-sky-500/16 via-indigo-900/10 to-transparent',
    icon: MicVocal,
  },
  {
    id: 'star',
    title: 'STAR',
    subtitle: 'Drifting Constellations & Chasing Lyrics',
    description:
      'A tranquil night-sky canvas where glowing star dots continuously join into constellations and lyrics drift gently across the stars.',
    tags: ['Constellations', 'Chasing Lyrics', 'Relaxing'],
    tintClass: 'from-rose-500/16 via-indigo-900/10 to-transparent',
    icon: Star,
  },
  {
    id: 'universe',
    title: '3D UNIVERSE',
    subtitle: 'Liquid Chrome & Floating Monoliths',
    description:
      'An experimental 3D space featuring a vertex-displaced liquid chrome sculpture, obsidian monoliths, and a deep-space starfield.',
    tags: ['Liquid Chrome GLSL', '3D Monoliths', 'Cinematic Camera'],
    tintClass: 'from-cyan-500/16 via-violet-800/10 to-transparent',
    icon: Globe2,
  },
];

export function VisualizersPage() {
  const visualizer = useSonoraStore((s) => s.visualizer);
  const setVisualizer = useSonoraStore((s) => s.setVisualizer);
  const setRoute = useSonoraStore((s) => s.setRoute);
  const starFormationOverride = useSonoraStore((s) => s.starFormationOverride);
  const setStarFormationOverride = useSonoraStore((s) => s.setStarFormationOverride);
  const particleDensity = useSonoraStore((s) => s.particleDensity);
  const setParticleDensity = useSonoraStore((s) => s.setParticleDensity);
  const colorLock = useSonoraStore((s) => s.colorLock);
  const setColorLock = useSonoraStore((s) => s.setColorLock);
  const beatSync = useSonoraStore((s) => s.beatSync);
  const setBeatSync = useSonoraStore((s) => s.setBeatSync);
  const visualizerPresets = useSonoraStore((s) => s.visualizerPresets);
  const saveVisualizerPreset = useSonoraStore((s) => s.saveVisualizerPreset);
  const applyVisualizerPreset = useSonoraStore((s) => s.applyVisualizerPreset);
  const deleteVisualizerPreset = useSonoraStore((s) => s.deleteVisualizerPreset);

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
    <section className="relative z-10 h-full w-full overflow-y-auto px-4 sm:px-6 lg:px-10 xl:px-16 pt-5 pb-48">
      <div className="mx-auto max-w-5xl">
        <div className="mb-8">
          <p className="text-xs font-medium uppercase tracking-[0.3em] text-violet-glow mb-2">
            Visual Engine
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">
            Five Visual Experiences
          </h1>
          <p className="mt-2 text-sm text-white/65 max-w-xl">
            Each environment runs a dedicated Three.js scene and custom GLSL shader pipeline
            calibrated to your album artwork palette.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {EXPERIENCES.map((exp, idx) => {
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
                transition={{
                  delay: idx * 0.04,
                  duration: 0.3,
                  ease: [0.22, 1, 0.36, 1],
                }}
                onClick={() => {
                  setVisualizer(exp.id);
                  setRoute(exp.id === 'lyrics' ? 'lyrics' : 'now-playing');
                }}
                className={`group relative overflow-hidden rounded-3xl p-7 text-left glass-surface transition-[border-color] duration-200 will-change-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
                  exp.id === 'universe' ? 'md:col-span-2' : ''
                } ${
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
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/[0.07] border border-white/12">
                      <Icon className="h-5 w-5 text-white" />
                    </div>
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
