import { motion } from 'framer-motion';
import { Flame, Globe2, MicVocal, Sparkles, Star } from 'lucide-react';
import { GlassBadge } from '@/components/liquid-glass/glass-badge';
import { useSonoraStore } from '@/store/useSonoraStore';
import { VisualizerMode } from '@/types/sonora';

const EXPERIENCES: Array<{
  id: VisualizerMode;
  title: string;
  subtitle: string;
  description: string;
  tags: string[];
  gradient: string;
  icon: typeof Sparkles;
}> = [
  {
    id: 'ambient',
    title: 'AMBIENT',
    subtitle: 'Translucent Fresnel Spheres & Soft Gradients',
    description:
      'A calming, weightless atmosphere of floating refractive spheres, slow orbital drift, and gentle album-inspired lighting.',
    tags: ['Fresnel Shaders', 'Soft Particles', 'Meditative'],
    gradient: 'from-violet-600/35 via-indigo-900/25 to-transparent',
    icon: Sparkles,
  },
  {
    id: 'party',
    title: 'PARTY',
    subtitle: 'Neon Particle Vortex & Dynamic Lighting',
    description:
      'High-energy geometric torus knots, orbiting neon point lights, and a luminous particle vortex built for vibrant motion.',
    tags: ['Neon Vortex', 'Dynamic Lights', 'High Energy'],
    gradient: 'from-fuchsia-600/35 via-blue-700/25 to-transparent',
    icon: Flame,
  },
  {
    id: 'lyrics',
    title: 'LYRICS',
    subtitle: 'Cinematic Typography & Nebula Backdrop',
    description:
      'Large, centered expressive typography set against a slow-moving GLSL nebula ribbon with synced highlighting when licensed.',
    tags: ['Editorial Type', 'Nebula Shader', 'Focused'],
    gradient: 'from-sky-500/30 via-indigo-900/25 to-transparent',
    icon: MicVocal,
  },
  {
    id: 'star',
    title: 'STAR',
    subtitle: 'Drifting Constellations & Chasing Lyrics',
    description:
      'A tranquil night-sky canvas where glowing star dots continuously join into constellations and lyrics drift gently across the stars.',
    tags: ['Constellations', 'Chasing Lyrics', 'Relaxing'],
    gradient: 'from-sky-400/30 via-indigo-900/25 to-transparent',
    icon: Star,
  },
  {
    id: 'universe',
    title: '3D UNIVERSE',
    subtitle: 'Liquid Chrome & Floating Monoliths',
    description:
      'An experimental 3D space featuring a vertex-displaced liquid chrome sculpture, obsidian monoliths, and a deep-space starfield.',
    tags: ['Liquid Chrome GLSL', '3D Monoliths', 'Cinematic Camera'],
    gradient: 'from-cyan-500/30 via-violet-800/25 to-transparent',
    icon: Globe2,
  },
];

export function VisualizersPage() {
  const visualizer = useSonoraStore((s) => s.visualizer);
  const setVisualizer = useSonoraStore((s) => s.setVisualizer);
  const setRoute = useSonoraStore((s) => s.setRoute);

  return (
    <section className="relative z-10 h-full w-full overflow-y-auto px-6 md:px-14 lg:px-20 pt-6 pb-36">
      <div className="mx-auto max-w-5xl">
        <div className="mb-8">
          <p className="text-xs font-medium uppercase tracking-[0.3em] text-violet-glow mb-2">
            Visual Engine
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-white">
            Five Visual Experiences
          </h2>
          <p className="mt-2 text-sm text-white/60 max-w-xl">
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
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                whileHover={{ y: -3 }}
                whileTap={{ scale: 0.985 }}
                transition={{
                  delay: idx * 0.045,
                  duration: 0.35,
                  ease: [0.22, 1, 0.36, 1],
                }}
                onClick={() => {
                  setVisualizer(exp.id);
                  setRoute(exp.id === 'lyrics' ? 'lyrics' : 'now-playing');
                }}
                className={`group relative overflow-hidden rounded-3xl p-7 text-left glass-surface transition-[border-color,box-shadow] duration-300 will-change-transform ${
                  exp.id === 'universe' ? 'md:col-span-2' : ''
                } ${
                  active
                    ? 'ring-2 ring-violet-electric shadow-[0_0_40px_var(--sonora-glow)]'
                    : 'hover:border-white/25'
                }`}
              >
                <div
                  className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${exp.gradient} opacity-60 group-hover:opacity-90 transition-opacity duration-300`}
                />

                <div className="relative z-10">
                  <div className="flex items-center justify-between mb-5">
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 border border-white/15">
                      <Icon className="h-5 w-5 text-white" />
                    </div>
                    {active && <GlassBadge>Live</GlassBadge>}
                  </div>

                  <h3 className="font-display text-2xl font-bold tracking-wide text-white mb-1">
                    {exp.title}
                  </h3>
                  <p className="text-xs font-medium text-violet-glow/90 mb-3">{exp.subtitle}</p>
                  <p className="text-sm text-white/65 leading-relaxed mb-5">{exp.description}</p>

                  <div className="flex flex-wrap gap-2">
                    {exp.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-white/8 border border-white/10 px-2.5 py-0.5 text-[11px] text-white/70"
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
      </div>
    </section>
  );
}
