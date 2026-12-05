import { memo, useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { useSonoraStore } from '@/store/useSonoraStore';
import { VisualizerMode } from '@/types/sonora';
import AmbientScene from './scenes/AmbientScene';
import LyricsBackdropScene from './scenes/LyricsBackdropScene';
import PartyScene from './scenes/PartyScene';
import StarScene from './scenes/StarScene';
import UniverseScene from './scenes/UniverseScene';

interface VisualEngineProps {
  modeOverride?: VisualizerMode;
  className?: string;
}

const GL_CONFIG = {
  antialias: true,
  powerPreference: 'high-performance' as const,
  alpha: false,
  stencil: false,
  depth: true,
};

const CAMERA_CONFIG = {
  position: [0, 0, 6.2] as [number, number, number],
  fov: 48,
  near: 0.1,
  far: 100,
};

export const VisualEngine = memo(function VisualEngine({
  modeOverride,
  className = '',
}: VisualEngineProps) {
  const visualizer = useSonoraStore((s) => s.visualizer);
  const palette = useSonoraStore((s) => s.palette);
  const vibeEnergy = useSonoraStore((s) => s.vibe.energy);
  const performanceMode = useSonoraStore((s) => s.settings.performanceMode);
  const metadataReactivity = useSonoraStore((s) => s.settings.metadataReactivity);
  const animationIntensity = useSonoraStore((s) => s.settings.animationIntensity);
  const reducedMotion = useSonoraStore((s) => s.settings.reducedMotion);
  const isPlaying = useSonoraStore((s) => s.playback.isPlaying);

  const activeMode = modeOverride ?? visualizer;
  const lowPerformance = performanceMode === 'low';

  const dpr: [number, number] = useMemo(() => {
    if (performanceMode === 'low') return [0.75, 1];
    if (performanceMode === 'balanced') return [1, 1.15];
    return [1, 1.25];
  }, [performanceMode]);

  const effectiveIntensity =
    (metadataReactivity === 'calm' ? animationIntensity * 0.6 : animationIntensity) *
    vibeEnergy;

  const sceneProps = useMemo(
    () => ({
      palette,
      intensity: effectiveIntensity,
      isPlaying,
      reducedMotion,
      lowPerformance,
    }),
    [palette, effectiveIntensity, isPlaying, reducedMotion, lowPerformance]
  );

  const backdropGradient = useMemo(() => {
    if (activeMode === 'party') {
      return 'radial-gradient(circle at 20% 22%, rgba(236, 72, 153, 0.24) 0%, transparent 52%), radial-gradient(circle at 82% 72%, rgba(6, 182, 212, 0.22) 0%, transparent 54%), radial-gradient(circle at 50% 45%, rgba(139, 92, 246, 0.16) 0%, #030306 78%)';
    }
    if (activeMode === 'ambient') {
      return 'radial-gradient(circle at 22% 18%, rgba(253, 186, 116, 0.18) 0%, transparent 52%), radial-gradient(circle at 80% 78%, rgba(167, 139, 250, 0.18) 0%, transparent 54%), radial-gradient(circle at 50% 50%, rgba(244, 114, 182, 0.1) 0%, #030306 78%)';
    }
    if (activeMode === 'star') {
      return 'radial-gradient(circle at 25% 22%, rgba(96, 165, 250, 0.16) 0%, transparent 54%), radial-gradient(circle at 78% 76%, rgba(167, 139, 250, 0.16) 0%, transparent 54%), radial-gradient(circle at 50% 50%, rgba(15, 23, 42, 0.4) 0%, #02040b 80%)';
    }
    return `radial-gradient(circle at 22% 18%, ${palette.primary}2c 0%, transparent 52%), radial-gradient(circle at 80% 78%, ${palette.accent}24 0%, transparent 54%), radial-gradient(circle at 50% 50%, ${palette.secondary}16 0%, #030306 78%)`;
  }, [activeMode, palette.accent, palette.primary, palette.secondary]);

  return (
    <div className={`relative w-full h-full overflow-hidden bg-void ${className}`}>
      {/* Dynamic deep atmospheric gradient */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-[1200ms] ease-out"
        style={{ background: backdropGradient }}
      />

      <Canvas
        dpr={dpr}
        camera={CAMERA_CONFIG}
        gl={GL_CONFIG}
        className="absolute inset-0"
      >
        {activeMode === 'ambient' && <AmbientScene {...sceneProps} />}
        {activeMode === 'party' && <PartyScene {...sceneProps} />}
        {activeMode === 'lyrics' && <LyricsBackdropScene {...sceneProps} />}
        {activeMode === 'star' && <StarScene {...sceneProps} />}
        {activeMode === 'universe' && <UniverseScene {...sceneProps} />}
      </Canvas>

      {/* Subtle vignette & organic film grain */}
      <div className="pointer-events-none absolute inset-0 cinematic-vignette" />
      <div className="pointer-events-none absolute inset-0 film-grain" />
    </div>
  );
});
