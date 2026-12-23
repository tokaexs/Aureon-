import { useEffect, useState } from 'react';
import { selectShouldHideFullscreenHud, useCleflyricStore } from '@/store/useCleflyricStore';
import type { PerformanceMode } from '@/types/cleflyric';

export interface StageSettings {
  performanceMode: PerformanceMode;
  isLowPower: boolean;
  isBalanced: boolean;
  dprCap: number;
  reducedMotion: boolean;
  animationIntensity: number;
  metadataReactivity: 'dynamic' | 'calm';
  /** Unified motion/beat multiplier honoring both animationIntensity (0.25–1.5) and metadataReactivity. */
  effectiveIntensity: number;
  beatSync: boolean;
  lyricOffsetMs: number;
  hideHud: boolean;
  isVisible: boolean;
}

/**
 * Shared atomic stage-settings hook used across visualizer and lyric stages so every theme
 * consistently honors performanceMode, reducedMotion, animationIntensity, metadataReactivity,
 * beatSync, lyricOffsetMs, fullscreen HUD visibility, and document visibility pauses.
 */
export function useStageSettings(): StageSettings {
  const performanceMode = useCleflyricStore((s) => s.settings.performanceMode);
  const reducedMotion = useCleflyricStore((s) => s.settings.reducedMotion);
  const animationIntensity = useCleflyricStore((s) => s.settings.animationIntensity);
  const metadataReactivity = useCleflyricStore((s) => s.settings.metadataReactivity);
  const beatSync = useCleflyricStore((s) => s.beatSync);
  const lyricOffsetMs = useCleflyricStore((s) => s.lyricOffsetMs);
  const hideHud = useCleflyricStore(selectShouldHideFullscreenHud);

  const [isVisible, setIsVisible] = useState<boolean>(
    () => typeof document === 'undefined' || document.visibilityState !== 'hidden'
  );

  useEffect(() => {
    const onVisChange = () => {
      setIsVisible(document.visibilityState !== 'hidden');
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => document.removeEventListener('visibilitychange', onVisChange);
  }, []);

  const isLowPower = performanceMode === 'low';
  const isBalanced = performanceMode === 'balanced';
  const dprCap = isLowPower ? 1 : isBalanced ? 1.25 : 1.5;
  const reactivityScale = metadataReactivity === 'calm' ? 0.6 : 1.0;
  const effectiveIntensity = reducedMotion ? 0 : animationIntensity * reactivityScale;

  return {
    performanceMode,
    isLowPower,
    isBalanced,
    dprCap,
    reducedMotion,
    animationIntensity,
    metadataReactivity,
    effectiveIntensity,
    beatSync,
    lyricOffsetMs,
    hideHud,
    isVisible,
  };
}
