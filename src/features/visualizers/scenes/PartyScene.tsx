import { type ComponentRef, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import * as THREE from 'three';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { ArtworkPalette } from '@/types/cleflyric';
import { getSongThemeProfile } from '@/utils/songThemeProfile';
import { createTunnel, TunnelThemeColors } from './tunnel';
import { createDirector, createPulses, samplePartyAudio } from './choreo';
import { createJourney } from './journey';
import { PartyStageRig } from './PartyStageRig';
import { PartyGoldWall } from './PartyGoldWall';

/** CLEFLYRIC · Party mode: flight through a theme-reactive neon mirror corridor. */
interface SceneProps {
  palette: ArtworkPalette;
  intensity: number;
  isPlaying: boolean;
  reducedMotion: boolean;
  lowPerformance: boolean;
  beatSync?: boolean;
  bands?: ArrayLike<number>;
}

interface CorridorTheme {
  bg: string;
  fog: string;
  tunnel: TunnelThemeColors;
}

const RED_BLACK_THEME: CorridorTheme = {
  bg: '#060103',
  fog: '#120206',
  tunnel: {
    panel: '#1d0308',
    panel2: '#2e050d',
    metal: '#050102',
    lamp: '#ff9b9b',
    barA: '#ff1e42',
    barB: '#ff3b1f',
    core: '#ffe0e5',
    reflA: '#ff1e42',
    reflB: '#d90429',
    washA: '#ff2442',
    washB: '#b91c1c',
  },
};

const PARTY_PRISM_THEME: CorridorTheme = {
  bg: '#060312',
  fog: '#100626',
  tunnel: {
    panel: '#180c36',
    panel2: '#28124d',
    metal: '#070312',
    lamp: '#7dd3fc',
    barA: '#ec4899',
    barB: '#8b5cf6',
    core: '#f5d0fe',
    reflA: '#38bdf8',
    reflB: '#f43f5e',
    washA: '#ec4899',
    washB: '#38bdf8',
  },
};

const ROMANTIC_THEME: CorridorTheme = {
  bg: '#0a0208',
  fog: '#180412',
  tunnel: {
    panel: '#280818',
    panel2: '#3f0e28',
    metal: '#080207',
    lamp: '#fecdd3',
    barA: '#e11d48',
    barB: '#9333ea',
    core: '#ffe4e6',
    reflA: '#fb7185',
    reflB: '#a855f7',
    washA: '#e11d48',
    washB: '#7c3aed',
  },
};

const SAD_THEME: CorridorTheme = {
  bg: '#030712',
  fog: '#091229',
  tunnel: {
    panel: '#0c1830',
    panel2: '#152544',
    metal: '#040812',
    lamp: '#bae6fd',
    barA: '#38bdf8',
    barB: '#6366f1',
    core: '#e0f2fe',
    reflA: '#38bdf8',
    reflB: '#818cf8',
    washA: '#0ea5e9',
    washB: '#4f46e5',
  },
};

function buildPaletteTheme(palette: ArtworkPalette): CorridorTheme {
  const p = new THREE.Color(palette.primary);
  const s = new THREE.Color(palette.secondary);
  const a = new THREE.Color(palette.accent);
  const dark = new THREE.Color('#050208');

  const panel = dark.clone().lerp(p, 0.2).getStyle();
  const panel2 = dark.clone().lerp(s, 0.28).getStyle();
  const bg = dark.clone().lerp(s, 0.08).getStyle();
  const fog = dark.clone().lerp(p, 0.14).getStyle();
  const lamp = a.clone().lerp(new THREE.Color('#ffffff'), 0.45).getStyle();
  const core = p.clone().lerp(new THREE.Color('#ffffff'), 0.68).getStyle();

  return {
    bg,
    fog,
    tunnel: {
      panel,
      panel2,
      metal: '#07030a',
      lamp,
      barA: palette.accent,
      barB: palette.primary,
      core,
      reflA: palette.accent,
      reflB: palette.secondary,
      washA: palette.primary,
      washB: palette.accent,
    },
  };
}

export default function PartyScene({
  palette,
  intensity,
  isPlaying,
  reducedMotion,
  lowPerformance,
  beatSync = true,
}: SceneProps) {
  const themePreset = useCleflyricStore((s) => s.settings.themePreset);
  const mood = useCleflyricStore((s) => s.vibe.mood);
  const vibeEnergy = useCleflyricStore((s) => s.vibe.energy);
  const trackId = useCleflyricStore((s) => s.playback.track?.id);
  const partyStageMode = useCleflyricStore((s) => s.partyStageMode);

  const profile = useMemo(() => getSongThemeProfile(trackId, vibeEnergy), [trackId, vibeEnergy]);

  const corridorTheme = useMemo<CorridorTheme>(() => {
    if (themePreset === 'red-black') return RED_BLACK_THEME;
    if (themePreset === 'party-prism') return PARTY_PRISM_THEME;
    if (themePreset === 'auto') {
      if (mood === 'pop-party') {
        return profile.seed % 3 === 0 ? PARTY_PRISM_THEME : RED_BLACK_THEME;
      }
      if (mood === 'romantic') return ROMANTIC_THEME;
      if (mood === 'sad') return SAD_THEME;
    }
    return buildPaletteTheme(palette);
  }, [themePreset, mood, profile.seed, palette]);

  const tunnel = useMemo(() => createTunnel(lowPerformance ? 10 : 16), [lowPerformance]);
  useEffect(() => {
    tunnel.setTheme(corridorTheme.tunnel);
  }, [tunnel, corridorTheme]);
  useEffect(() => () => tunnel.dispose(), [tunnel]);
  const direct = useMemo(() => createDirector(), []);
  const rings = useMemo(() => createPulses(), []);
  useEffect(() => () => rings.dispose(), [rings]);
  const journey = useMemo(() => createJourney(), []);
  useEffect(() => () => journey.dispose(), [journey]);
  const [portalColor, streakColor] = useMemo(
    () => [new THREE.Color(corridorTheme.tunnel.barB), new THREE.Color(corridorTheme.tunnel.core)],
    [corridorTheme.tunnel.barB, corridorTheme.tunnel.core]
  );
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const bloomRef = useRef<ComponentRef<typeof Bloom>>(null);
  const dropBoostRef = useRef(0);
  const speed = useRef(0);
  const flicker = useRef(0);
  const beatAge = useRef(1);
  const fovSmooth = useRef(76);
  const queuedRings = useRef<Array<{ delay: number; color: string; boost: number }>>([]);
  const baseBloom = reducedMotion ? 1.35 : lowPerformance ? 1.4 : 1.75;

  useLayoutEffect(() => {
    camera.position.set(0, 0, 0);
    camera.rotation.set(0, 0, 0);
    camera.fov = 76;
    camera.far = 200;
    camera.updateProjectionMatrix();
  }, [camera]);

  useFrame(({ clock }, delta) => {
    if (partyStageMode === 'stage' || partyStageMode === 'gold') return;
    const dt = Math.min(delta, 0.05);
    const sample = samplePartyAudio(dt, intensity, trackId, isPlaying, beatSync, reducedMotion, vibeEnergy);
    const pulse = sample.beatPulse;
    let dim = 0;
    let burst = 0;
    let rush = 0;

    if (sample.beatActive && sample.audio) {
      let bandSum = 0;
      const bandLen = sample.audio.bands.length || 1;
      for (let i = 0; i < sample.audio.bands.length; i++) bandSum += sample.audio.bands[i];
      const level = bandSum / (bandLen * 255);
      const cue = direct(dt, level, sample.beatPulse, !sample.audio.isLiveAudio);
      dim = cue.dim * sample.energyNorm;
      burst = cue.burst * sample.highEnergyFactor;
      rush = cue.rush * sample.highEnergyFactor;

      if (sample.beatHit) {
        beatAge.current = 0;
        flicker.current = (sample.isBarDownbeat ? 1.65 : 1.3) * sample.strobeScale;
        if (sample.isBarDownbeat && dim < 0.45) {
          rings.fire(corridorTheme.tunnel.barB, 1.9);
        }
      } else {
        beatAge.current += dt;
      }

      if (cue.drop && sample.highEnergyFactor > 0.25) {
        rings.fire(corridorTheme.tunnel.barA, 2.15);
      }

      if (queuedRings.current.length > 0) {
        const remaining: Array<{ delay: number; color: string; boost: number }> = [];
        for (const item of queuedRings.current) {
          const nextDelay = item.delay - dt;
          if (nextDelay <= 0) {
            rings.fire(item.color, item.boost);
          } else {
            remaining.push({ ...item, delay: nextDelay });
          }
        }
        queuedRings.current = remaining;
      }
    } else {
      beatAge.current += dt;
      if (queuedRings.current.length > 0) queuedRings.current = [];
    }

    flicker.current *= Math.exp(-dt * 14);
    rings.update(dt);

    const bpmScale = Math.max(0.7, Math.min(1.45, sample.bpm / 115));
    const target = reducedMotion
      ? 2
      : !isPlaying
        ? 2.5
        : !beatSync
          ? 10.5 * bpmScale
          : ((10 + pulse * 14) * bpmScale + rush * 16 + burst * 30) * (1 - dim * 0.65);
    speed.current += (target - speed.current) * (1 - Math.exp(-dt * 8));

    // Soften strobe oscillation depth by track energy; completely off when !beatActive
    const oscDepth = 0.14 + 0.28 * sample.energyNorm;
    const strobe =
      sample.beatActive && flicker.current > 0.08
        ? flicker.current * ((1 - oscDepth) + oscDepth * Math.cos(beatAge.current * 68))
        : 0;

    const targetDropBoost = sample.beatActive
      ? Math.min(
          1.25,
          (burst * 0.95 + rush * 0.3 + (sample.isBarDownbeat && sample.beatPulse > 0.5 ? 0.22 : 0)) *
            sample.highEnergyFactor
        )
      : 0;
    const boostRate = targetDropBoost > dropBoostRef.current ? 10 : 2.6;
    dropBoostRef.current += (targetDropBoost - dropBoostRef.current) * (1 - Math.exp(-dt * boostRate));

    tunnel.update(
      dt,
      speed.current,
      sample.beatActive
        ? pulse + strobe + burst * 1.4 - dim * 0.9
        : isPlaying && !reducedMotion
          ? 0.18
          : 0.05,
      dropBoostRef.current
    );

    if (bloomRef.current) {
      bloomRef.current.intensity = baseBloom + dropBoostRef.current * 0.72;
    }

    journey.update(dt, reducedMotion ? 2 : speed.current, portalColor, streakColor);
    const targetFov = 76 + (sample.beatActive ? pulse * 4.5 + rush * 6 + burst * 10 : 0);
    fovSmooth.current += (targetFov - fovSmooth.current) * (1 - Math.exp(-dt * 12));
    if (Math.abs(camera.fov - fovSmooth.current) > 0.04) {
      camera.fov = fovSmooth.current;
      camera.updateProjectionMatrix();
    }
    camera.position.set(0, 0, 0);
    camera.rotation.z = reducedMotion ? 0 : Math.sin(clock.elapsedTime * 0.25) * 0.05;
  });

  if (partyStageMode === 'gold') {
    return (
      <>
        <PartyGoldWall
          palette={palette}
          intensity={intensity}
          isPlaying={isPlaying}
          reducedMotion={reducedMotion}
          lowPerformance={lowPerformance}
          beatSync={beatSync}
          trackId={trackId}
        />
        <EffectComposer multisampling={0}>
          <Bloom mipmapBlur levels={2} intensity={0.62} luminanceThreshold={0.72} radius={0.48} />
          <Vignette offset={0.25} darkness={0.55} />
        </EffectComposer>
      </>
    );
  }

  if (partyStageMode === 'stage') {
    return (
      <>
        <PartyStageRig
          palette={palette}
          intensity={intensity}
          isPlaying={isPlaying}
          reducedMotion={reducedMotion}
          lowPerformance={lowPerformance}
          beatSync={beatSync}
          trackId={trackId}
        />
        <EffectComposer multisampling={0}>
          <Bloom mipmapBlur levels={2} intensity={0.32} luminanceThreshold={0.85} radius={0.45} />
          <Vignette offset={0.25} darkness={0.5} />
        </EffectComposer>
      </>
    );
  }

  return (
    <>
      <color attach="background" args={[corridorTheme.bg]} />
      <fog attach="fog" args={[corridorTheme.fog, 25, 140]} />
      <primitive object={tunnel.group} />
      <primitive object={rings.group} />
      {!reducedMotion && <primitive object={journey.group} />}
      <EffectComposer multisampling={0}>
        <Bloom
          ref={bloomRef}
          mipmapBlur
          levels={4}
          intensity={baseBloom}
          luminanceThreshold={0.28}
          radius={0.78}
        />
        <Vignette offset={0.25} darkness={0.68} />
      </EffectComposer>
    </>
  );
}
