import { lazy, Suspense, useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { useSonoraStore } from '@/store/useSonoraStore';
import { VisualizerMode } from '@/types/sonora';

const AmbientScene = lazy(() => import('./scenes/AmbientScene'));
const PartyScene = lazy(() => import('./scenes/PartyScene'));
const LyricsBackdropScene = lazy(() => import('./scenes/LyricsBackdropScene'));
const UniverseScene = lazy(() => import('./scenes/UniverseScene'));

interface VisualEngineProps {
  modeOverride?: VisualizerMode;
  className?: string;
}

export function VisualEngine({ modeOverride, className = '' }: VisualEngineProps) {
  const visualizer = useSonoraStore((s) => s.visualizer);
  const palette = useSonoraStore((s) => s.palette);
  const vibe = useSonoraStore((s) => s.vibe);
  const settings = useSonoraStore((s) => s.settings);
  const playback = useSonoraStore((s) => s.playback);

  const activeMode = modeOverride ?? visualizer;
  const lowPerformance = settings.performanceMode === 'low';

  const dpr: [number, number] = useMemo(() => {
    if (settings.performanceMode === 'low') return [0.75, 1];
    if (settings.performanceMode === 'balanced') return [1, 1.15];
    return [1, 1.25];
  }, [settings.performanceMode]);

  const effectiveIntensity =
    (settings.metadataReactivity === 'calm'
      ? settings.animationIntensity * 0.6
      : settings.animationIntensity) * vibe.energy;

  const sceneProps = {
    palette,
    intensity: effectiveIntensity,
    isPlaying: playback.isPlaying,
    reducedMotion: settings.reducedMotion,
    lowPerformance,
  };

  return (
    <div className={`relative w-full h-full overflow-hidden bg-void ${className}`}>
      {/* Dynamic deep atmospheric gradient */}
      <div
        className="pointer-events-none absolute inset-0 transition-all duration-[1400ms] ease-out"
        style={{
          background: `radial-gradient(circle at 22% 18%, ${palette.primary}2c 0%, transparent 52%), radial-gradient(circle at 80% 78%, ${palette.accent}24 0%, transparent 54%), radial-gradient(circle at 50% 50%, ${palette.secondary}16 0%, #030306 78%)`,
        }}
      />

      <Canvas
        dpr={dpr}
        camera={{ position: [0, 0, 6.2], fov: 48, near: 0.1, far: 100 }}
        gl={{
          antialias: !lowPerformance && activeMode !== 'ambient' && activeMode !== 'lyrics',
          powerPreference: 'high-performance',
          alpha: false,
          stencil: false,
          depth: activeMode === 'party' || activeMode === 'universe',
        }}
        className="absolute inset-0"
      >
        <Suspense fallback={null}>
          {activeMode === 'ambient' && <AmbientScene {...sceneProps} />}
          {activeMode === 'party' && <PartyScene {...sceneProps} />}
          {activeMode === 'lyrics' && <LyricsBackdropScene {...sceneProps} />}
          {activeMode === 'universe' && <UniverseScene {...sceneProps} />}
        </Suspense>
      </Canvas>

      {/* Subtle vignette & organic film grain */}
      <div className="pointer-events-none absolute inset-0 cinematic-vignette" />
      <div className="pointer-events-none absolute inset-0 film-grain" />
    </div>
  );
}
