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

  return (
    <section className="relative z-10 h-full w-full overflow-y-auto px-6 md:px-14 lg:px-20 pt-6 pb-40">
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
      </div>
    </section>
  );
}
