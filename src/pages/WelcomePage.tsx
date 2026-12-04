import { motion } from 'framer-motion';
import { ArrowRight, Play, Sparkles } from 'lucide-react';
import { useSonoraStore } from '@/store/useSonoraStore';

export function WelcomePage() {
  const setRoute = useSonoraStore((s) => s.setRoute);
  const enterDemoMode = useSonoraStore((s) => s.enterDemoMode);

  return (
    <section className="relative z-10 flex h-full w-full flex-col items-center justify-center px-6 text-center">
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
        className="max-w-3xl"
      >
        <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/5 px-4 py-1.5 text-xs font-medium tracking-[0.22em] uppercase text-violet-glow backdrop-blur-md">
          <Sparkles className="h-3.5 w-3.5" />
          Immersive Desktop Music Universe
        </div>

        <h1 className="font-display text-6xl sm:text-7xl md:text-8xl font-extrabold tracking-[0.18em] text-white text-glow mb-4">
          SONORA
        </h1>

        <p className="font-display text-sm sm:text-base tracking-[0.36em] uppercase text-violet-glow/90 mb-5">
          YOUR MUSIC. YOUR VISUAL UNIVERSE.
        </p>

        <p className="mx-auto max-w-xl text-base sm:text-lg text-white/65 font-light leading-relaxed mb-10">
          &ldquo;Turn every song into an experience.&rdquo;
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
          <button
            type="button"
            onClick={() => setRoute('connect')}
            className="group inline-flex items-center gap-3 rounded-full bg-white px-8 py-3.5 text-sm font-semibold text-void shadow-[0_0_40px_rgba(139,92,246,0.45)] hover:scale-[1.03] transition-all"
          >
            Connect Spotify
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </button>

          <button
            type="button"
            onClick={enterDemoMode}
            className="inline-flex items-center gap-2.5 rounded-full glass-pill px-7 py-3.5 text-sm font-medium text-white/90 hover:bg-white/12 transition"
          >
            <Play className="h-4 w-4 text-violet-glow fill-current" />
            Explore Studio Demo
          </button>
        </div>
      </motion.div>
    </section>
  );
}
