import { motion } from 'framer-motion';
import { ArrowRight, Disc3, Play, Sparkles } from 'lucide-react';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import { useSonoraStore } from '@/store/useSonoraStore';

export function WelcomePage() {
  const setRoute = useSonoraStore((s) => s.setRoute);
  const enterDemoMode = useSonoraStore((s) => s.enterDemoMode);
  const isDemoMode = useSonoraStore((s) => s.isDemoMode);
  const connected = useSonoraStore(
    (s) => s.connectionStatus.connected || s.ytMusicStatus.connected
  );
  const hasActiveTrack = useSonoraStore((s) => Boolean(s.playback.track));

  return (
    <section className="relative z-10 flex h-full w-full flex-col items-center justify-center px-6 text-center">
      {/* Subtle matte scrim behind hero typography so 3D ribbons never reduce text legibility */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(4,4,7,0.82)_0%,rgba(4,4,7,0.48)_45%,transparent_75%)]"
      />

      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 max-w-3xl will-change-[transform,opacity]"
      >
        <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/15 bg-[#0d0c16]/80 px-4 py-1.5 text-xs font-medium tracking-[0.22em] uppercase text-violet-glow backdrop-blur-md">
          <Sparkles className="h-3.5 w-3.5" />
          Immersive Desktop Music Universe
        </div>

        <h1 className="font-display text-5xl sm:text-7xl md:text-8xl font-extrabold tracking-[0.14em] sm:tracking-[0.18em] text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.9)] mb-4">
          SONORA
        </h1>

        <p className="font-display text-sm sm:text-base tracking-[0.36em] uppercase text-violet-200 drop-shadow-[0_2px_12px_rgba(0,0,0,0.9)] mb-5">
          YOUR MUSIC. YOUR VISUAL UNIVERSE.
        </p>

        <p className="mx-auto max-w-xl text-base sm:text-lg text-white/80 font-light leading-relaxed mb-10 drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
          &ldquo;Turn every song into an experience.&rdquo;
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          {(connected || (isDemoMode && hasActiveTrack)) && (
            <GlassButton
              size="lg"
              material="tinted"
              className="bg-violet-600 border-violet-400/40 text-white"
              icon={<Disc3 />}
              iconPosition="start"
              onClick={() => setRoute('now-playing')}
            >
              Resume Now Playing
            </GlassButton>
          )}

          {!connected && (
            <GlassButton
              size="lg"
              material="tinted"
              className={
                isDemoMode && hasActiveTrack
                  ? 'bg-white/[0.08] border-white/15 text-white'
                  : 'bg-violet-600 border-violet-400/40 text-white'
              }
              icon={<ArrowRight />}
              onClick={() => setRoute('connect')}
            >
              Connect Music
            </GlassButton>
          )}

          <GlassButton
            size="lg"
            material="clear"
            icon={<Play />}
            iconPosition="start"
            onClick={() => enterDemoMode({ navigate: true })}
          >
            {isDemoMode ? 'Restart Studio Demo' : 'Explore Studio Demo'}
          </GlassButton>
        </div>
      </motion.div>
    </section>
  );
}
