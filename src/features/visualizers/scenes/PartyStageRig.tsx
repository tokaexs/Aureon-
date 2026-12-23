import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { ArtworkPalette } from '@/types/cleflyric';
import { getSongThemeProfile } from '@/utils/songThemeProfile';
import { samplePartyAudio } from './choreo';

interface StageRigProps {
  palette?: ArtworkPalette;
  intensity: number;
  isPlaying: boolean;
  reducedMotion: boolean;
  lowPerformance: boolean;
  beatSync?: boolean;
  trackId?: string;
}

function boostColor(hex: string, fallback: string): THREE.Color {
  const c = new THREE.Color(hex || fallback);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, Math.max(hsl.s, 0.85), Math.min(Math.max(hsl.l, 0.48), 0.6));
  return c;
}

interface MovingBeam {
  pos: [number, number, number];
  angleBase: number;
  swing: number;
  speed: number;
  phase: number;
  channel: 'main' | 'accent';
  width: number;
  length: number;
}

const MOVING_BEAMS: MovingBeam[] = [
  // Outer truss corner sweepers
  { pos: [-0.41, 0.31, 0.05], angleBase: -0.45, swing: 0.34, speed: 0.62, phase: 0.0, channel: 'main', width: 0.24, length: 0.98 },
  { pos: [0.41, 0.31, 0.05], angleBase: 0.45, swing: 0.34, speed: 0.62, phase: 3.14, channel: 'accent', width: 0.24, length: 0.98 },
  // Mid-truss crossing X beams
  { pos: [-0.21, 0.25, 0.06], angleBase: -0.22, swing: 0.36, speed: 0.78, phase: 0.8, channel: 'accent', width: 0.17, length: 0.92 },
  { pos: [0.21, 0.25, 0.06], angleBase: 0.22, swing: 0.36, speed: 0.78, phase: 2.4, channel: 'main', width: 0.17, length: 0.92 },
  // Inner rear center sweeping spotlights
  { pos: [-0.08, 0.22, 0.06], angleBase: -0.06, swing: 0.26, speed: 0.92, phase: 1.5, channel: 'main', width: 0.14, length: 0.88 },
  { pos: [0.08, 0.22, 0.06], angleBase: 0.06, swing: 0.26, speed: 0.92, phase: 4.2, channel: 'accent', width: 0.14, length: 0.88 },
];

function makeOverlayBeamShader() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color('#ff1f8f') },
      uIntensity: { value: 0.35 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        // vUv.y = 1.0 at overhead lamp lens, 0.0 at floor
        float widen = mix(0.18, 1.0, 1.0 - vUv.y);
        float dx = abs(vUv.x - 0.5) / widen;
        float cone = exp(-pow(dx * 3.1, 2.0));
        float lenFade = smoothstep(0.0, 0.32, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
        float alpha = cone * lenFade * uIntensity;
        // Pure saturated theme color (zero white clipping)
        gl_FragColor = vec4(uColor * alpha, alpha);
      }
    `,
  });
}

/**
 * Renders the user's crisp high-res concert stage photograph with a luminance-
 * preserving theme re-tint shader and smoothly sweeping volumetric spotlights
 * anchored directly to the overhead truss positions.
 */
export function PartyStageRig({
  palette,
  intensity,
  isPlaying,
  reducedMotion,
  beatSync = true,
  trackId,
}: StageRigProps) {
  const { camera, viewport } = useThree();
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const beamRefs = useRef<(THREE.Group | null)[]>([]);

  const themePreset = useCleflyricStore((s) => s.settings.themePreset);
  const mood = useCleflyricStore((s) => s.vibe.mood);
  const vibeEnergy = useCleflyricStore((s) => s.vibe.energy);
  const profile = useMemo(() => getSongThemeProfile(trackId, vibeEnergy), [trackId, vibeEnergy]);

  const [targetMain, targetAccent] = useMemo<[THREE.Color, THREE.Color]>(() => {
    if (themePreset === 'red-black') {
      return [new THREE.Color('#ff143c'), new THREE.Color('#ff4d2e')];
    }
    if (themePreset === 'party-prism') {
      return [new THREE.Color('#ff1f8f'), new THREE.Color('#38bdf8')];
    }
    if (themePreset === 'auto') {
      if (mood === 'pop-party') {
        return profile.seed % 3 === 0
          ? [new THREE.Color('#ff1f8f'), new THREE.Color('#38bdf8')]
          : [new THREE.Color('#ff143c'), new THREE.Color('#ff4d2e')];
      }
      if (mood === 'romantic') {
        return [new THREE.Color('#ff2e82'), new THREE.Color('#c084fc')];
      }
      if (mood === 'sad') {
        return [new THREE.Color('#2563eb'), new THREE.Color('#38bdf8')];
      }
    }
    return [
      boostColor(palette?.primary || '#ff1f8f', '#ff1f8f'),
      boostColor(palette?.accent || '#38bdf8', '#38bdf8'),
    ];
  }, [themePreset, mood, profile.seed, palette]);

  // Random initial offset so every launch starts in a unique stage lighting moment
  const timeSeedRef = useRef(19.4 + Math.random() * 140);

  const curMain = useRef(targetMain.clone());
  const curAccent = useRef(targetAccent.clone());

  const stageTex = useMemo(() => {
    const loader = new THREE.TextureLoader();
    const tex = loader.load('./images/party-stage.jpg');
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 8;
    return tex;
  }, []);

  const beamMats = useMemo(() => MOVING_BEAMS.map(() => makeOverlayBeamShader()), []);
  useEffect(
    () => () => {
      stageTex.dispose();
      beamMats.forEach((m) => m.dispose());
    },
    [stageTex, beamMats]
  );

  const uniforms = useMemo(
    () => ({
      uTex: { value: stageTex },
      uMain: { value: new THREE.Color('#ff1f8f') },
      uAccent: { value: new THREE.Color('#38bdf8') },
      uBass: { value: 0 },
      uBeat: { value: 0 },
      uTime: { value: 0 },
      uUseNative: { value: 0 },
    }),
    [stageTex]
  );

  // Rolling volumetric stage clouds drifting across the lower half in pure theme color
  const cloudUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uBass: { value: 0 },
      uMain: { value: new THREE.Color('#ff1f8f') },
      uAccent: { value: new THREE.Color('#38bdf8') },
    }),
    []
  );

  useLayoutEffect(() => {
    const c = camera as THREE.PerspectiveCamera;
    c.position.set(0, 0, 5);
    c.lookAt(0, 0, 0);
    c.fov = 50;
    c.updateProjectionMatrix();
  }, [camera]);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = clock.elapsedTime;
    const sample = samplePartyAudio(dt, intensity, trackId, isPlaying, beatSync, reducedMotion, vibeEnergy);
    const moving = isPlaying && !reducedMotion;

    const ck = Math.min(1, dt * 3.0);
    curMain.current.lerp(targetMain, ck);
    curAccent.current.lerp(targetAccent, ck);

    const elapsed = t + timeSeedRef.current;
    uniforms.uMain.value.copy(curMain.current);
    uniforms.uAccent.value.copy(curAccent.current);
    uniforms.uBass.value = sample.beatActive ? sample.bass * (0.45 + 0.55 * sample.energyNorm) : moving ? 0.14 : 0.08;
    uniforms.uBeat.value = sample.beatActive ? sample.beatPulse * sample.strobeScale : 0;
    uniforms.uTime.value = elapsed * (moving ? 1 : 0.28);

    cloudUniforms.uTime.value = elapsed * (reducedMotion ? 0.12 : moving ? 0.78 : 0.3);
    cloudUniforms.uBass.value = sample.beatActive ? sample.bass * (0.5 + 0.5 * sample.energyNorm) : moving ? 0.14 : 0.08;
    cloudUniforms.uMain.value.copy(curMain.current);
    cloudUniforms.uAccent.value.copy(curAccent.current);
    // Keep the exact original vivid magenta/pink look on party-prism when left idle
    uniforms.uUseNative.value = themePreset === 'party-prism' ? 0.22 : 0.0;

    // Non-repeating evolving DMX choreography (3 incommensurate rates + shifting scene cues)
    const rate = !moving
      ? 0.25
      : sample.beatActive
        ? 0.85 + Math.min(0.6, sample.bpm / 180)
        : 0.9;
    const ct = elapsed * rate;
    const sceneCross = Math.sin(elapsed * 0.137) * 0.5 + 0.5;
    const asymWave = Math.cos(elapsed * 0.219) * 0.14;

    MOVING_BEAMS.forEach((b, i) => {
      const grp = beamRefs.current[i];
      const bm = beamMats[i];
      if (!grp || !bm) return;

      const s1 = Math.sin(ct * b.speed + b.phase);
      const s2 = Math.sin(ct * b.speed * 0.618 + b.phase * 1.73 + i * 0.9) * 0.55;
      const s3 = Math.cos(ct * 0.371 + i * 2.31) * 0.35;
      const swing = reducedMotion ? 0 : (s1 * 0.58 + s2 * 0.42 + s3 * 0.25) * b.swing;

      const baseAngle = b.angleBase * (0.65 + sceneCross * 0.75) + (i % 2 === 0 ? asymWave : -asymWave);
      grp.rotation.z = baseAngle + swing;

      const lead = 0.72 + 0.28 * Math.sin(elapsed * (0.43 + i * 0.11) + b.phase);
      bm.uniforms.uColor.value.copy(b.channel === 'main' ? curMain.current : curAccent.current);
      bm.uniforms.uIntensity.value =
        (0.24 + sample.bass * 0.16 * (0.45 + 0.55 * sample.energyNorm) + sample.beatPulse * 0.08 * sample.strobeScale) *
        lead *
        (0.78 + 0.22 * intensity);
    });
  });

  // Cover-fit plane preserving the 16:9 image proportions with zero distortion
  const imgAspect = 16 / 9;
  const viewAspect = viewport.width / Math.max(viewport.height, 0.001);
  const scaleW = viewAspect > imgAspect ? viewport.width * 1.04 : viewport.height * imgAspect * 1.04;
  const scaleH = viewAspect > imgAspect ? (viewport.width / imgAspect) * 1.04 : viewport.height * 1.04;

  return (
    <>
      <color attach="background" args={['#020105']} />
      <mesh position={[0, 0, 0]}>
        <planeGeometry args={[scaleW, scaleH]} />
        <shaderMaterial
          ref={matRef}
          uniforms={uniforms}
          vertexShader={/* glsl */ `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `}
          fragmentShader={/* glsl */ `
            uniform sampler2D uTex;
            uniform vec3 uMain;
            uniform vec3 uAccent;
            uniform float uBass;
            uniform float uBeat;
            uniform float uTime;
            uniform float uUseNative;
            varying vec2 vUv;

            void main() {
              // Real-time 5-tap unsharp / Contrast Adaptive Sharpening for ultra-crisp 4K/8K edges
              vec2 px = vec2(1.0 / 1344.0, 1.0 / 756.0);
              vec3 c = texture2D(uTex, vUv).rgb;
              vec3 n = texture2D(uTex, vUv + vec2(0.0, px.y)).rgb;
              vec3 s = texture2D(uTex, vUv - vec2(0.0, px.y)).rgb;
              vec3 e = texture2D(uTex, vUv + vec2(px.x, 0.0)).rgb;
              vec3 w = texture2D(uTex, vUv - vec2(px.x, 0.0)).rgb;
              vec3 blur = (n + s + e + w) * 0.25;
              vec3 orig = clamp(c + (c - blur) * 0.65, 0.0, 1.0);
              float lum = dot(orig, vec3(0.299, 0.587, 0.114));

              // Micro-contrast clean-up to crush haze in black rafters while keeping highlights rich
              vec3 cleaned = max(vec3(0.0), (orig - 0.02) * 1.1);
              float cleanLum = dot(cleaned, vec3(0.299, 0.587, 0.114));

              // Separate colored smoke/beams from neutral black trusses
              float sat = max(cleaned.r, max(cleaned.g, cleaned.b)) - min(cleaned.r, min(cleaned.g, cleaned.b));
              float beamMask = smoothstep(0.04, 0.45, sat + cleanLum * 0.45);

              // Non-repeating dual-color theme wash sweeping smoothly across left/right stage wings
              float sweepDrift = sin(uTime * 0.193) * 0.16 + cos(uTime * 0.311) * 0.08;
              float side = smoothstep(0.16, 0.84, vUv.x + sweepDrift);
              vec3 themeHue = mix(uMain, uAccent, side);

              // Luminance-preserving tint: dark steel stays jet-black, beams & smoke glow in theme color
              vec3 tinted = mix(cleaned, themeHue * (cleanLum * 1.48), beamMask * (1.0 - uUseNative));
              float core = smoothstep(0.84, 0.99, lum);
              tinted = mix(tinted, mix(themeHue, orig, 0.45) * 1.08, core * 0.55);

              // Multi-rate organic shimmer drifting through the stage beams & smoke
              float beamWave = 0.84 + 0.1 * sin((vUv.x - 0.5) * 9.0 + uTime * 0.97) + 0.07 * cos((vUv.x + vUv.y * 0.4) * 13.0 - uTime * 0.618);
              float pulse = (0.9 + uBass * 0.18 + uBeat * 0.08) * mix(1.0, beamWave, beamMask);
              vec3 finalCol = clamp(tinted * pulse, 0.0, 1.0);

              // Micro dither to eliminate banding in dark gradients on HDMI/OLED displays
              float dither = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.004;
              gl_FragColor = vec4(finalCol + dither, 1.0);
            }
          `}
        />
      </mesh>

      {/* Live smoothly sweeping volumetric spotlights anchored to the photo's trusses */}
      {MOVING_BEAMS.map((b, i) => (
        <group
          key={`stage-beam-${i}`}
          position={[b.pos[0] * scaleW, b.pos[1] * scaleH, b.pos[2]]}
          ref={(el) => {
            beamRefs.current[i] = el;
          }}
        >
          <mesh
            position={[0, -(b.length * scaleH) / 2, 0]}
            material={beamMats[i]}
            frustumCulled={false}
          >
            <planeGeometry args={[b.width * scaleW, b.length * scaleH]} />
          </mesh>
        </group>
      ))}
      {/* Live rolling volumetric stage smoke/clouds drifting across the floor */}
      <mesh position={[0, 0, 0.08]}>
        <planeGeometry args={[scaleW, scaleH]} />
        <shaderMaterial
          uniforms={cloudUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          vertexShader={/* glsl */ `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `}
          fragmentShader={/* glsl */ `
            uniform float uTime;
            uniform float uBass;
            uniform vec3 uMain;
            uniform vec3 uAccent;
            varying vec2 vUv;

            float hash(vec2 p) {
              p = fract(p * vec2(127.1, 311.7));
              p += dot(p, p + 34.53);
              return fract(p.x * p.y);
            }

            float noise(vec2 p) {
              vec2 i = floor(p);
              vec2 f = fract(p);
              vec2 u = f * f * (3.0 - 2.0 * f);
              return mix(
                mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
                u.y
              );
            }

            float fbm(vec2 p) {
              float v = 0.0;
              float a = 0.5;
              mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
              for (int i = 0; i < 4; i++) {
                v += a * noise(p);
                p = rot * p * 2.05 + vec2(1.7, 9.2);
                a *= 0.5;
              }
              return v;
            }

            void main() {
              // Restrict clouds cleanly to lower/mid stage smoke zone (never blurs overhead trusses)
              float band = smoothstep(0.0, 0.22, vUv.y) * smoothstep(0.66, 0.24, vUv.y);
              float edgeX = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);

              // Multi-rate counter-flowing smoke layers with irrational drift (never visibly loops)
              vec2 uvA = vec2(vUv.x * 3.6 + uTime * 0.24 + sin(uTime * 0.137) * 0.45, vUv.y * 2.3 - sin(uTime * 0.193) * 0.18);
              vec2 uvB = vec2(vUv.x * 4.9 - uTime * 0.173 + cos(uTime * 0.219) * 0.38, vUv.y * 2.8 + cos(uTime * 0.149) * 0.14);
              float cloudA = fbm(uvA);
              float cloudB = fbm(uvB + cloudA * 0.88 + vec2(uTime * 0.071, -uTime * 0.043));
              float smoke = smoothstep(0.3, 0.86, cloudA * 0.52 + cloudB * 0.58);

              float sideMix = smoothstep(0.14, 0.86, vUv.x + sin(uTime * 0.173) * 0.14 + cos(uTime * 0.271) * 0.07);
              vec3 col = mix(uMain, uAccent, sideMix);
              float cloudBreath = 0.86 + 0.18 * sin(uTime * 0.293);
              float alpha = smoke * band * edgeX * (0.28 + uBass * 0.16) * cloudBreath;
              gl_FragColor = vec4(col * alpha, alpha);
            }
          `}
        />
      </mesh>
    </>
  );
}
