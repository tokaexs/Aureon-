import { motion } from 'framer-motion';
import { ArrowRight, Play, Sparkles } from 'lucide-react';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import { useSonoraStore } from '@/store/useSonoraStore';

export function WelcomePage() {
  const setRoute = useSonoraStore((s) => s.setRoute);
  const enterDemoMode = useSonoraStore((s) => s.enterDemoMode);

  return (
    <section className="relative z-10 flex h-full w-full flex-col items-center justify-center px-6 text-center">
      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
        className="max-w-3xl will-change-[transform,opacity]"
      >
        <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/5 px-4 py-1.5 text-xs font-medium tracking-[0.22em] uppercase text-violet-glow backdrop-blur-md">
          <Sparkles className="h-3.5 w-3.5" />
          Immersive Desktop Music Universe
        </div>

        <h1 className="font-display text-5xl sm:text-7xl md:text-8xl font-extrabold tracking-[0.14em] sm:tracking-[0.18em] text-white text-glow mb-4">
          SONORA
        </h1>

        <p className="font-display text-sm sm:text-base tracking-[0.36em] uppercase text-violet-glow/90 mb-5">
          YOUR MUSIC. YOUR VISUAL UNIVERSE.
        </p>

        <p className="mx-auto max-w-xl text-base sm:text-lg text-white/65 font-light leading-relaxed mb-10">
          &ldquo;Turn every song into an experience.&rdquo;
        </p>

        {/* 48px row (lg), 12px gap so glass buttons sit cleanly apart */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <GlassButton
            size="lg"
            material="tinted"
            className="bg-violet-600 text-white"
            icon={<ArrowRight />}
            onClick={() => setRoute('connect')}
          >
            Connect Spotify
          </GlassButton>

          <GlassButton
            size="lg"
            material="clear"
            tint={0.28}
            icon={<Play />}
            iconPosition="start"
            onClick={enterDemoMode}
          >
            Explore Studio Demo
          </GlassButton>
        </div>
      </motion.div>
    </section>
  );
}
