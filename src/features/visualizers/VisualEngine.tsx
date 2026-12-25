import { Suspense, lazy, memo, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  extractYouTubeVideoId,
  YouTubeVideoBackdrop,
} from '@/components/visuals/YouTubeVideoBackdrop';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { VisualizerMode } from '@/types/cleflyric';
import { resolveHogwartsHouse } from '@/utils/hogwartsHouses';
import { overlayTransition } from '@/utils/motion';
import UniverseScene from './scenes/UniverseScene';

const AmbientScene = lazy(() => import('./scenes/AmbientScene'));
const HogwartsScene = lazy(() => import('./scenes/HogwartsScene'));
const LyricsBackdropScene = lazy(() => import('./scenes/LyricsBackdropScene'));
const PartyScene = lazy(() => import('./scenes/PartyScene'));
const StarScene = lazy(() => import('./scenes/StarScene'));
const ParticleDissolveStage = lazy(() =>
  import('@/features/lyrics/ParticleDissolveStage').then((m) => ({ default: m.ParticleDissolveStage }))
);
const WatercolorSplashStage = lazy(() =>
  import('@/features/lyrics/WatercolorSplashStage').then((m) => ({ default: m.WatercolorSplashStage }))
);
const ScrapbookStage = lazy(() =>
  import('@/features/lyrics/ScrapbookStage').then((m) => ({ default: m.ScrapbookStage }))
);
const KineticFlowStage = lazy(() =>
  import('@/features/lyrics/KineticFlowStage').then((m) => ({ default: m.KineticFlowStage }))
);
const GlyphMotionStage = lazy(() => import('@/features/lyrics/GlyphMotionStage'));
const NeonCardsStage = lazy(() =>
  import('@/features/lyrics/NeonCardsStage').then((m) => ({ default: m.NeonCardsStage }))
);
const EditorialOSStage = lazy(() =>
  import('@/features/lyrics/EditorialOSStage').then((m) => ({ default: m.EditorialOSStage }))
);
const StudioUIStage = lazy(() =>
  import('@/features/lyrics/StudioUIStage').then((m) => ({ default: m.StudioUIStage }))
);
const CodeIDEStage = lazy(() =>
  import('@/features/lyrics/CodeIDEStage').then((m) => ({ default: m.CodeIDEStage }))
);
const OrbitKineticStage = lazy(() =>
  import('@/features/lyrics/OrbitKineticStage').then((m) => ({ default: m.OrbitKineticStage }))
);
const DJModeStage = lazy(() =>
  import('./DJModeStage').then((m) => ({ default: m.DJModeStage }))
);
const ConstellationWaveStage = lazy(() => import('./ConstellationWaveStage'));
const PlasmaWaveStage = lazy(() =>
  import('./PlasmaWaveStage').then((m) => ({ default: m.PlasmaWaveStage }))
);
const DoomStage = lazy(() =>
  import('./DoomStage').then((m) => ({ default: m.DoomStage }))
);
const LyricCoverStage = lazy(() =>
  import('./LyricCoverStage').then((m) => ({ default: m.LyricCoverStage }))
);
const PeriodicTableStage = lazy(() =>
  import('./PeriodicTableStage').then((m) => ({ default: m.PeriodicTableStage }))
);
const NucleosynthesisStage = lazy(() =>
  import('./NucleosynthesisStage').then((m) => ({ default: m.NucleosynthesisStage }))
);

interface VisualEngineProps {
  modeOverride?: VisualizerMode;
  className?: string;
  isActive?: boolean;
}

const CAMERA_CONFIG = {
  position: [0, 0, 6.2] as [number, number, number],
  fov: 48,
  near: 0.1,
  far: 100,
};

function CameraModeReset({ activeMode }: { activeMode: VisualizerMode }) {
  const { camera } = useThree();

  useEffect(() => {
    if (activeMode === 'party' || activeMode === 'hogwarts') return;
    camera.position.set(0, 0, 6.2);
    camera.lookAt(0, 0, 0);
    const persp = camera as THREE.PerspectiveCamera;
    if (persp.isPerspectiveCamera) {
      persp.fov = 48;
      persp.near = 0.1;
      persp.far = 100;
      persp.updateProjectionMatrix();
    }
  }, [activeMode, camera]);

  return null;
}

function InvalidateOnActivation({ active }: { active: boolean }) {
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    if (active) invalidate();
  }, [active, invalidate]);
  return null;
}

export const VisualEngine = memo(function VisualEngine({
  modeOverride,
  className = '',
  isActive = true,
}: VisualEngineProps) {
  const visualizer = useCleflyricStore((s) => s.visualizer);
  const palette = useCleflyricStore((s) => s.palette);
  const vibeEnergy = useCleflyricStore((s) => s.vibe.energy);
  const track = useCleflyricStore((s) => s.playback.track);
  const trackId = track?.id;
  const trackUrl = track?.externalUrl || track?.uri;
  const trackArtUrl = track?.albumArtUrl;
  const hogwartsHouseOverride = useCleflyricStore((s) => s.hogwartsHouseOverride);
  const hogwartsSortNonce = useCleflyricStore((s) => s.hogwartsSortNonce);
  const hogwartsHouse = useMemo(
    () => resolveHogwartsHouse(track, hogwartsHouseOverride, hogwartsSortNonce),
    [track, hogwartsHouseOverride, hogwartsSortNonce]
  );
  const starFormationOverride = useCleflyricStore((s) => s.starFormationOverride);
  const particleDensity = useCleflyricStore((s) => s.particleDensity);
  const beatSync = useCleflyricStore((s) => s.beatSync);
  const performanceMode = useCleflyricStore((s) => s.settings.performanceMode);
  const metadataReactivity = useCleflyricStore((s) => s.settings.metadataReactivity);
  const animationIntensity = useCleflyricStore((s) => s.settings.animationIntensity);
  const reducedMotion = useCleflyricStore((s) => s.settings.reducedMotion);
  const isPlaying = useCleflyricStore((s) => s.playback.isPlaying);

  const [isVisible, setIsVisible] = useState(
    () => typeof document === 'undefined' || document.visibilityState !== 'hidden'
  );

  useEffect(() => {
    const onVisChange = () => {
      setIsVisible(document.visibilityState !== 'hidden');
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => document.removeEventListener('visibilitychange', onVisChange);
  }, []);

  const activeMode = modeOverride ?? visualizer;
  const renderActive = isActive && isVisible;
  const ambientVideoId = useMemo(
    () => (activeMode === 'ambient' ? extractYouTubeVideoId(trackUrl, trackArtUrl) : null),
    [activeMode, trackUrl, trackArtUrl]
  );
  const [ambientVideoReady, setAmbientVideoReady] = useState(false);
  const isCustomStageTheme =
    activeMode === 'particle-dissolve' ||
    activeMode === 'watercolor' ||
    activeMode === 'scrapbook' ||
    activeMode === 'kinetic-flow' ||
    activeMode === 'glyph-motion' ||
    activeMode === 'neon-cards' ||
    activeMode === 'dj' ||
    activeMode === 'constellation-wave' ||
    activeMode === 'plasma-wave' ||
    activeMode === 'doom' ||
    activeMode === 'lyric-cover' ||
    activeMode === 'desktop-editorial' ||
    activeMode === 'studio-ui' ||
    activeMode === 'code-ide' ||
    activeMode === 'orbit-kinetic' ||
    activeMode === 'periodic-table' ||
    activeMode === 'nucleosynthesis';
  const lowPerformance = performanceMode !== 'high';

  const dpr: [number, number] = useMemo(() => {
    if (activeMode === 'universe' || activeMode === 'party') {
      if (performanceMode === 'low') return [0.65, 1];
      if (performanceMode === 'balanced') return [0.85, 1.25];
      return [1, 1.5];
    }
    if (performanceMode === 'low') return [0.65, 1];
    if (performanceMode === 'balanced') return [0.8, 1.1];
    return [1, 1.25];
  }, [activeMode, performanceMode]);

  const glConfig = useMemo(
    () => ({
      antialias: performanceMode === 'high',
      powerPreference: performanceMode === 'high' ? 'high-performance' as const : 'low-power' as const,
      alpha: true,
      stencil: false,
      depth: true,
    }),
    [performanceMode]
  );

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
      beatSync,
    }),
    [palette, effectiveIntensity, isPlaying, reducedMotion, lowPerformance, beatSync]
  );

  const backdropGradient = useMemo(() => {
    if (activeMode === 'constellation-wave') return '#050507';
    if (activeMode === 'glyph-motion') return '#000000';
    if (activeMode === 'party') {
      return 'radial-gradient(circle at 20% 22%, rgba(236, 72, 153, 0.24) 0%, transparent 52%), radial-gradient(circle at 82% 72%, rgba(6, 182, 212, 0.22) 0%, transparent 54%), radial-gradient(circle at 50% 45%, rgba(139, 92, 246, 0.16) 0%, #030306 78%)';
    }
    if (activeMode === 'ambient') {
      return 'radial-gradient(circle at 22% 18%, rgba(253, 186, 116, 0.18) 0%, transparent 52%), radial-gradient(circle at 80% 78%, rgba(167, 139, 250, 0.18) 0%, transparent 54%), radial-gradient(circle at 50% 50%, rgba(244, 114, 182, 0.1) 0%, #030306 78%)';
    }
    if (activeMode === 'star') {
      return `radial-gradient(circle at 24% 22%, ${palette.primary}38 0%, transparent 56%), radial-gradient(circle at 78% 76%, ${palette.accent}30 0%, transparent 58%), radial-gradient(circle at 50% 50%, ${palette.secondary}26 0%, #05020a 84%)`;
    }
    if (activeMode === 'hogwarts') {
      return `radial-gradient(circle at 50% 25%, ${hogwartsHouse.bgTop} 0%, ${hogwartsHouse.bgMid} 58%, ${hogwartsHouse.bgBottom} 100%)`;
    }
    return `radial-gradient(circle at 22% 18%, ${palette.primary}2c 0%, transparent 52%), radial-gradient(circle at 80% 78%, ${palette.accent}24 0%, transparent 54%), radial-gradient(circle at 50% 50%, ${palette.secondary}16 0%, #030306 78%)`;
  }, [activeMode, hogwartsHouse.bgBottom, hogwartsHouse.bgMid, hogwartsHouse.bgTop, palette.accent, palette.primary, palette.secondary]);

  return (
    <div className={`absolute inset-0 h-full w-full overflow-hidden bg-void ${className}`}>
      {isCustomStageTheme && (!isActive || !isVisible) ? (
        <div className="pointer-events-none absolute inset-0" style={{ background: backdropGradient }} />
      ) : isCustomStageTheme ? (
        <Suspense fallback={<div className="pointer-events-none absolute inset-0" style={{ background: backdropGradient }} />}>
          <AnimatePresence mode="sync" initial={false}>
            <motion.div
              key={activeMode}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={overlayTransition}
              className="absolute inset-0 will-change-[opacity]"
            >
              {activeMode === 'particle-dissolve' && <ParticleDissolveStage />}
              {activeMode === 'watercolor' && <WatercolorSplashStage />}
              {activeMode === 'scrapbook' && <ScrapbookStage />}
              {activeMode === 'kinetic-flow' && <KineticFlowStage />}
              {activeMode === 'glyph-motion' && <GlyphMotionStage />}
              {activeMode === 'neon-cards' && <NeonCardsStage />}
              {activeMode === 'dj' && <DJModeStage />}
              {activeMode === 'constellation-wave' && <ConstellationWaveStage />}
              {activeMode === 'plasma-wave' && <PlasmaWaveStage />}
              {activeMode === 'doom' && <DoomStage />}
              {activeMode === 'lyric-cover' && <LyricCoverStage />}
              {activeMode === 'desktop-editorial' && <EditorialOSStage />}
              {activeMode === 'studio-ui' && <StudioUIStage />}
              {activeMode === 'code-ide' && <CodeIDEStage />}
              {activeMode === 'orbit-kinetic' && <OrbitKineticStage />}
              {activeMode === 'periodic-table' && <PeriodicTableStage />}
              {activeMode === 'nucleosynthesis' && <NucleosynthesisStage />}
            </motion.div>
          </AnimatePresence>
        </Suspense>
      ) : (
        <>
          {/* Dynamic deep atmospheric gradient */}
          <AnimatePresence initial={false}>
            <motion.div
              key={backdropGradient}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-none absolute inset-0"
              style={{ background: backdropGradient }}
            />
          </AnimatePresence>

          {activeMode === 'ambient' && renderActive && (
            <YouTubeVideoBackdrop
              videoId={ambientVideoId}
              isPlaying={isPlaying}
              appearance="ambient"
              onReadyChange={setAmbientVideoReady}
            />
          )}

          <Canvas
            dpr={dpr}
            frameloop={renderActive ? 'always' : 'never'}
            camera={CAMERA_CONFIG}
            gl={glConfig}
            className="visual-engine-canvas absolute inset-0 block h-full w-full border-0 p-0 m-0"
          >
            <InvalidateOnActivation active={renderActive} />
            <CameraModeReset activeMode={activeMode} />
            <Suspense fallback={null}>
              {activeMode === 'ambient' && (
                <AmbientScene
                  {...sceneProps}
                  hasVideoBackdrop={Boolean(ambientVideoId && ambientVideoReady)}
                />
              )}
              {activeMode === 'party' && <PartyScene {...sceneProps} />}
              {activeMode === 'lyrics' && <LyricsBackdropScene {...sceneProps} />}
              {activeMode === 'star' && (
                <StarScene
                  {...sceneProps}
                  energy={vibeEnergy}
                  trackId={trackId}
                  particleDensity={particleDensity}
                  starFormation={starFormationOverride}
                />
              )}
              {activeMode === 'universe' && <UniverseScene {...sceneProps} />}
              {activeMode === 'hogwarts' && (
                <HogwartsScene
                  {...sceneProps}
                  energy={vibeEnergy}
                  trackId={trackId}
                  particleDensity={particleDensity}
                  house={hogwartsHouse}
                />
              )}
            </Suspense>
          </Canvas>

          {/* Subtle vignette & organic film grain */}
          {activeMode !== 'star' && activeMode !== 'universe' && (
            <div className="pointer-events-none absolute inset-0 cinematic-vignette" />
          )}
          {activeMode !== 'universe' && (
            <div className="pointer-events-none absolute inset-0 film-grain" />
          )}
        </>
      )}
    </div>
  );
});
