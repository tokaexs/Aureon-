import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import type { ArtworkPalette, StarFormationOverride } from '@/types/cleflyric'
import { useCleflyricStore } from '@/store/useCleflyricStore'
import { audioEngine } from '@/utils/audioAnalyser'
import { getStarEnvironment } from '@/utils/starBeat'

interface SceneProps {
  palette: ArtworkPalette
  intensity: number
  isPlaying: boolean
  reducedMotion: boolean
  lowPerformance: boolean
  energy?: number
  trackId?: string
  particleDensity?: number
  starFormation?: StarFormationOverride
  beatSync?: boolean
}

/* ───────────────────────── Shaders ───────────────────────── */

// Full-screen cosmic nebula sky with a diagonal Milky Way band
const SKY_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.9999, 1.0);
  }
`

const SKY_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime, uAspect, uIntensity, uReveal, uBreath;
  uniform vec2 uCam;
  uniform vec3 uPrimary, uAccent;
  varying vec2 vUv;

  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p){
    float v = 0.0, a = 0.5;
    mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
    for (int i = 0; i < OCTAVES; i++) { v += a * noise(p); p = r * p * 2.03 + 11.7; a *= 0.5; }
    return v;
  }

  void main(){
    vec2 uv = vUv - 0.5;
    vec2 p = uv * vec2(uAspect, 1.0) * 1.7 + uCam * 0.35;
    float t = uTime * 0.024;

    // Diagonal Milky Way plane
    vec2 gUv = vec2(uv.x * uAspect, uv.y);
    float bandDist = abs(gUv.y * 0.88 - gUv.x * 0.42 + 0.05 * sin(gUv.x * 2.5 + t));
    float milkyBand = exp(-bandDist * 3.1);

    vec2 q = vec2(fbm(p + t), fbm(p + vec2(5.2, 1.3) - t));
    vec2 r = vec2(fbm(p + 3.0 * q + vec2(1.7, 9.2) + t * 1.3), fbm(p + 3.0 * q + vec2(8.3, 2.8) - t));
    float f = fbm(p + 3.2 * r);

    vec3 night  = vec3(0.010, 0.008, 0.022);
    vec3 indigo = vec3(0.045, 0.032, 0.115);
    vec3 cloudA = mix(indigo, uPrimary * 0.65, 0.62);
    vec3 cloudB = mix(vec3(0.08, 0.14, 0.34), uAccent * 0.68, 0.58);
    vec3 coreWarm = vec3(0.42, 0.24, 0.32);

    float body = smoothstep(0.24, 0.95, f);
    float ridge = smoothstep(0.50, 0.9, f) * smoothstep(0.32, 0.8, length(q));
    vec3 col = night;
    col = mix(col, cloudA, body * (0.48 + 0.35 * milkyBand) * uIntensity * uBreath);
    col = mix(col, cloudB, smoothstep(0.36, 1.0, r.x) * (0.24 + 0.30 * milkyBand) * uIntensity);
    col += coreWarm * milkyBand * smoothstep(0.35, 0.85, f) * 0.22 * uIntensity;
    col += mix(uPrimary, uAccent, 0.5) * ridge * 0.14 * uIntensity;

    float vig = smoothstep(1.35, 0.18, length(uv * vec2(0.88, 1.1)));
    col *= mix(0.28, 1.0, vig);

    // Subtle dither to keep dark cosmic gradients smooth
    col += (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) / 160.0;

    gl_FragColor = vec4(max(col, 0.0) * uReveal, 1.0);
    #include <colorspace_fragment>
  }
`

// Spiral Galaxy particles: thousands of stars swirling in logarithmic arms
const GALAXY_VERT = /* glsl */ `
  attribute float aSize, aPhase, aTemp, aRadial;
  uniform float uTime, uPixelRatio, uReveal, uIntensity, uSparkle;
  varying float vTw, vReveal, vRadial;

  void main() {
    float tw = 0.72 + 0.28 * sin(uTime * (0.6 + aTemp * 0.9) + aPhase * 6.2831);
    float glimmer = 0.5 + 0.5 * sin(uTime * (3.6 + aTemp * 2.4) + aPhase * 25.1327);
    tw += uSparkle * (0.14 + 0.42 * glimmer * glimmer);
    vTw = tw;
    vReveal = uReveal;
    vRadial = aRadial;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * 10.5 * uPixelRatio * (7.5 / max(1.8, -mv.z)) * (0.85 + 0.2 * tw) * (0.9 + 0.15 * uIntensity), 1.4, 34.0);
    gl_Position = projectionMatrix * mv;
  }
`

const GALAXY_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uPrimary, uAccent;
  varying float vTw, vReveal, vRadial;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r = length(c);
    if (r > 0.5) discard;
    vec3 coreColor = vec3(1.0, 0.945, 0.839);
    vec3 midColor = mix(vec3(0.957, 0.447, 0.714), uPrimary, 0.45);
    vec3 outerColor = mix(vec3(0.376, 0.647, 0.980), uAccent, 0.45);
    vec3 armCol = vRadial < 0.35
      ? mix(coreColor, midColor, vRadial / 0.35)
      : mix(midColor, outerColor, (vRadial - 0.35) / 0.65);
    float core = exp(-r * 16.0);
    float halo = exp(-r * 5.8) * 0.42;
    float alpha = (core + halo) * vTw * vReveal * smoothstep(0.5, 0.35, r);
    vec3 col = mix(armCol, vec3(1.0, 0.98, 0.95), core * 0.75);
    gl_FragColor = vec4(col * (0.9 + core * 1.4), alpha);
    #include <colorspace_fragment>
  }
`

// Hero stars: GPU twinkle, temperature tint and diffraction spikes
const STAR_VERT = /* glsl */ `
  attribute float aSize, aPhase, aFade, aTemp;
  uniform float uTime, uPixelRatio, uBoost, uReveal, uSparkle;
  varying float vReveal;
  varying float vTw, vFade, vTemp, vSize, vPhase;

  void main(){
    float tw = 0.76 + 0.24 * sin(uTime * (0.45 + aTemp * 0.5) + aPhase * 6.2831);
    tw *= 0.93 + 0.07 * sin(uTime * 1.3 + aPhase * 17.0);
    float spk = 0.5 + 0.5 * sin(uTime * 4.2 + aPhase * 23.0);
    tw += uSparkle * (0.12 + 0.36 * spk * spk);
    vReveal = uReveal;
    vTw = tw; vFade = aFade; vTemp = aTemp; vSize = aSize; vPhase = aPhase;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * 16.0 * uPixelRatio * (8.0 / max(1.5, -mv.z)) * (0.8 + 0.3 * tw) * uBoost * (1.0 + uSparkle * 0.14), 2.0, 128.0);
    gl_Position = projectionMatrix * mv;
  }
`

const STAR_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uPrimary, uAccent;
  uniform float uSparkle;
  varying float vReveal;
  varying float vTw, vFade, vTemp, vSize, vPhase;

  void main(){
    vec2 c = gl_PointCoord - 0.5;
    float r = length(c);
    float box = max(abs(c.x), abs(c.y));

    float core = exp(-r * 24.0);
    float halo = exp(-r * 6.5) * 0.34;
    float big = smoothstep(1.4, 3.8, vSize);

    float s1 = exp(-abs(c.x) * 80.0) * exp(-abs(c.y) * 5.2) + exp(-abs(c.y) * 80.0) * exp(-abs(c.x) * 5.2);
    vec2 d = vec2(c.x + c.y, c.x - c.y) * 0.7071;
    float s2 = (exp(-abs(d.x) * 105.0) * exp(-abs(d.y) * 8.5) + exp(-abs(d.y) * 105.0) * exp(-abs(d.x) * 8.5)) * 0.5;
    float spikes = (s1 + s2) * big * (0.95 + uSparkle * 0.65);

    vec3 cool = vec3(0.76, 0.86, 1.00);
    vec3 warm = vec3(1.00, 0.88, 0.72);
    vec3 rose = vec3(1.00, 0.68, 0.80);
    vec3 col = mix(cool, warm, smoothstep(0.45, 0.95, vTemp));
    col = mix(col, rose, 0.25 * step(vTemp, 0.35));
    col = mix(col, mix(uPrimary, uAccent, fract(vPhase * 3.7)) * 1.4, 0.24 * step(vTemp, 0.55));
    col = mix(col, vec3(1.0), core);

    float a = (core + halo + spikes) * vTw * vFade * smoothstep(0.5, 0.32, box) * vReveal;
    gl_FragColor = vec4(col * (1.0 + core * (2.2 + uSparkle * 0.85) + spikes), a);
    #include <colorspace_fragment>
  }
`

// Far cosmic dust: thousands of motes with depth parallax
const DUST_VERT = /* glsl */ `
  attribute float aSize, aPhase, aDepth;
  uniform float uTime, uPixelRatio, uReveal, uSparkle;
  uniform vec2 uCam;
  varying float vA;

  void main(){
    vec3 p = position;
    p.x = mod(p.x + uTime * 0.035 * aDepth + 10.0, 20.0) - 10.0;
    p.xy += uCam * (0.4 + aDepth * 0.9);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float tw = 0.7 + 0.3 * sin(uTime * 0.45 + aPhase * 6.2831);
    float glimmer = 0.5 + 0.5 * sin(uTime * 3.8 + aPhase * 19.0);
    tw += uSparkle * (0.12 + 0.35 * glimmer * glimmer);
    vA = uReveal * tw * (0.28 + aDepth * 0.55) * smoothstep(10.0, 6.5, abs(p.x));
    gl_PointSize = max(1.0, aSize * uPixelRatio * (6.0 / max(1.5, -mv.z)));
    gl_Position = projectionMatrix * mv;
  }
`

const DUST_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uTint;
  varying float vA;
  void main(){
    float r = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, r);
    gl_FragColor = vec4(uTint, a * a * vA);
    #include <colorspace_fragment>
  }
`

// Constellation threads: per-segment fade plus a light pulse travelling along each line
const LINE_VERT = /* glsl */ `
  attribute float aAlpha, aU, aPh;
  varying float vAlpha, vU, vPh;
  void main(){
    vAlpha = aAlpha; vU = aU; vPh = aPh;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const LINE_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime, uReveal;
  uniform vec3 uPrimary, uAccent;
  varying float vAlpha, vU, vPh;
  void main(){
    float head = fract(uTime * 0.08 + vPh);
    float pulse = exp(-abs(vU - head) * 9.0);
    vec3 base = mix(vec3(0.85, 0.72, 1.0), mix(uPrimary, uAccent, vU), 0.45);
    vec3 col = base * (0.55 + pulse * 1.7);
    gl_FragColor = vec4(col, vAlpha * (0.55 + pulse * 0.65) * uReveal);
    #include <colorspace_fragment>
  }
`

// Out-of-focus bokeh lights far behind the stars
const BOKEH_VERT = /* glsl */ `
  attribute float aSize, aPhase, aDepth;
  uniform float uTime, uPixelRatio;
  uniform vec2 uCam;
  varying float vMix, vPh;
  void main(){
    vec3 p = position;
    p.x += sin(uTime * 0.06 + aPhase * 6.2831) * 0.9;
    p.y += cos(uTime * 0.05 + aPhase * 5.1) * 0.6;
    p.xy += uCam * (0.3 + aDepth * 0.6);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vMix = aDepth; vPh = aPhase;
    gl_PointSize = min(aSize * uPixelRatio * (8.0 / max(1.5, -mv.z)), 420.0);
    gl_Position = projectionMatrix * mv;
  }
`

const BOKEH_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime, uReveal, uBreath;
  uniform vec3 uPrimary, uAccent;
  varying float vMix, vPh;
  void main(){
    float r = length(gl_PointCoord - 0.5);
    float disc = smoothstep(0.5, 0.44, r) * (0.45 + 0.55 * smoothstep(0.18, 0.47, r));
    float soft = 0.75 + 0.25 * sin(uTime * 0.18 + vPh * 6.2831);
    vec3 col = mix(uPrimary, uAccent, vMix) * 0.9 + 0.12;
    gl_FragColor = vec4(col, disc * 0.18 * soft * uBreath * uReveal);
    #include <colorspace_fragment>
  }
`

// Shooting star: a tapered streak, bright at the head
const METEOR_VERT = /* glsl */ `
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`

const METEOR_FRAG = /* glsl */ `
  precision highp float;
  uniform float uAlpha;
  uniform vec3 uTint, uAccent;
  varying vec2 vUv;
  void main(){
    float along = pow(vUv.x, 2.1);
    float across = 1.0 - smoothstep(0.0, 1.0, abs(vUv.y * 2.0 - 1.0));
    float head = smoothstep(0.88, 1.0, vUv.x) * 2.6;
    float flare = exp(-length(vec2((vUv.x - 0.96) * 8.0, (vUv.y - 0.5) * 2.2)) * 2.5) * 1.4;
    float wake = 1.0 - smoothstep(0.12, 0.78, vUv.x);
    vec3 tailCol = mix(uTint, mix(uAccent * 1.15, uTint, 0.35 + 0.65 * across), wake * 0.72);
    vec3 col = mix(tailCol, vec3(1.0, 0.98, 0.96), clamp(head * 0.7 + flare * 0.5, 0.0, 1.0));
    gl_FragColor = vec4(col * (1.6 + head * 2.2), (along + head + flare) * across * uAlpha);
    #include <colorspace_fragment>
  }
`

/* ───────────────────────── Data ───────────────────────── */

function rng(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface StarSeed { bx: number; by: number; bz: number; vx: number; vy: number; phase: number; orbitR: number; orbitSpeed: number }
interface Meteor { active: boolean; t: number; dur: number; x: number; y: number; dx: number; dy: number; len: number }

const HALF_W = 6.8
const HALF_H = 3.8
const MAX_METEORS = 10
const METEOR_WHITE = new THREE.Color('#f8fafc')
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/* ───────────────────────── Scene ───────────────────────── */

export default function StarScene({
  palette,
  intensity,
  isPlaying,
  reducedMotion,
  lowPerformance,
  energy = 0.85,
  trackId,
  particleDensity = 1,
  starFormation = 'auto',
  beatSync = true,
}: SceneProps) {
  const { camera, size, viewport } = useThree()
  const performanceMode = useCleflyricStore((s) => s.settings.performanceMode)
  const galaxyGroupRef = useRef<THREE.Group>(null)
  const galaxyRef = useRef<THREE.Points>(null)
  const starGeom = useRef<THREE.BufferGeometry>(null)
  const lineGeom = useRef<THREE.BufferGeometry>(null)
  const meteorRefs = useRef<(THREE.Mesh | null)[]>([])

  const phaseRef = useRef(0)
  const motionRef = useRef(0.45)
  const nextMeteor = useRef(2.2)
  const lastBeatRef = useRef(-1)
  const entryBurstRef = useRef(true)
  const manualBurstRef = useRef(0)
  const beatSmoothRef = useRef(0)
  const sparkleRef = useRef(0)
  const revealRef = useRef(0.78)
  const initializedTiltRef = useRef(false)
  const meteors = useRef<Meteor[]>(Array.from({ length: MAX_METEORS }, () => ({ active: false, t: 0, dur: 1, x: 0, y: 0, dx: 1, dy: -0.4, len: 1.6 })))

  const starEnv = useMemo(() => getStarEnvironment(trackId, energy, starFormation), [trackId, energy, starFormation])

  useEffect(() => {
    if (!initializedTiltRef.current && galaxyGroupRef.current) {
      initializedTiltRef.current = true
      galaxyGroupRef.current.rotation.set(starEnv.galaxyTilt[0], starEnv.galaxyTilt[1], starEnv.galaxyTilt[2])
    }
  }, [starEnv.galaxyTilt])

  const density = Math.min(1.5, Math.max(0.5, particleDensity))
  const galaxyCount = Math.round((lowPerformance ? 550 : 1300) * density)
  const starCount = lowPerformance ? 64 : 115
  const dustCount = Math.round((lowPerformance ? 280 : 650) * density)
  const nBokeh = lowPerformance ? 6 : 12
  const maxSegs = lowPerformance ? 160 : 320
  const connect = lowPerformance ? 1.65 : 1.85
  const connectSq = connect * connect
  const octaves = lowPerformance ? 2 : 3

  const primary = useMemo(() => new THREE.Color('#7c3aed').lerp(new THREE.Color(palette.primary), 0.85), [palette.primary])
  const accent = useMemo(() => new THREE.Color('#38bdf8').lerp(new THREE.Color(palette.accent), 0.85), [palette.accent])

  const U = useMemo(() => {
    const reveal = { value: 0.78 }
    const breath = { value: 1 }
    const sparkle = { value: 0 }
    const shared = { uReveal: reveal, uTime: { value: 0 }, uPrimary: { value: new THREE.Color('#7c3aed') }, uAccent: { value: new THREE.Color('#38bdf8') } }
    return {
      sky: { ...shared, uBreath: breath, uAspect: { value: 1 }, uIntensity: { value: 1 }, uCam: { value: new THREE.Vector2() } },
      galaxy: { uTime: shared.uTime, uPixelRatio: { value: 1 }, uReveal: reveal, uIntensity: { value: 1 }, uSparkle: sparkle, uPrimary: shared.uPrimary, uAccent: shared.uAccent },
      star: { ...shared, uPixelRatio: { value: 1 }, uBoost: { value: 1 }, uSparkle: sparkle },
      bokeh: { uTime: shared.uTime, uReveal: reveal, uBreath: breath, uPixelRatio: { value: 1 }, uCam: { value: new THREE.Vector2() }, uPrimary: shared.uPrimary, uAccent: shared.uAccent },
      dust: { uReveal: reveal, uTime: shared.uTime, uPixelRatio: { value: 1 }, uCam: { value: new THREE.Vector2() }, uTint: { value: new THREE.Color('#d8b4fe') }, uSparkle: sparkle },
      line: shared,
      meteors: Array.from({ length: MAX_METEORS }, () => ({ uAlpha: { value: 0 }, uTint: { value: new THREE.Color('#e0e7ff') }, uAccent: shared.uAccent })),
    }
  }, [])

  const data = useMemo(() => {
    const r = rng(1337)

    // Logarithmic spiral galaxy arms + luminous core (colors driven dynamically by uPrimary/uAccent)
    const gPos = new Float32Array(galaxyCount * 3)
    const gRadial = new Float32Array(galaxyCount)
    const gSize = new Float32Array(galaxyCount)
    const gPhase = new Float32Array(galaxyCount)
    const gTemp = new Float32Array(galaxyCount)

    const arms = 4
    const maxRadius = 8.4

    for (let i = 0; i < galaxyCount; i++) {
      const radialBias = Math.pow(r(), 1.2)
      const radius = 0.85 + radialBias * maxRadius
      const armAngle = ((i % arms) / arms) * Math.PI * 2
      const spinAngle = radius * 0.72
      const scatterScale = 0.22 + radialBias * 0.95
      const sx = (r() - 0.5 + (r() - 0.5)) * scatterScale
      const sy = (r() - 0.5) * (0.28 + (1 - radialBias) * 0.35)
      const sz = (r() - 0.5 + (r() - 0.5)) * scatterScale

      const x = Math.cos(armAngle + spinAngle) * radius + sx
      const z = Math.sin(armAngle + spinAngle) * radius + sz
      gPos.set([x, sy, z], i * 3)

      const t = Math.min(1, radius / maxRadius)
      gRadial[i] = t
      gSize[i] = (0.45 + Math.pow(r(), 2.2) * 1.9) * (1.2 - 0.4 * t)
      gPhase[i] = r()
      gTemp[i] = r()
    }

    // Hero stars
    const seeds: StarSeed[] = []
    const pos = new Float32Array(starCount * 3)
    const sizes = new Float32Array(starCount)
    const phases = new Float32Array(starCount)
    const fades = new Float32Array(starCount).fill(1)
    const temps = new Float32Array(starCount)
    for (let i = 0; i < starCount; i++) {
      const bx = (r() - 0.5) * 13.0
      const by = (r() - 0.5) * 7.2
      const bz = (r() - 0.5) * 4.5 - 1.0
      const phase = r()
      seeds.push({ bx, by, bz, vx: (r() - 0.5) * 0.24, vy: (r() - 0.5) * 0.16, phase: phase * Math.PI * 2, orbitR: 0.22 + r() * 0.6, orbitSpeed: 0.2 + r() * 0.32 })
      pos.set([bx, by, bz], i * 3)
      sizes[i] = 0.9 + Math.pow(r(), 2.3) * 3.6
      phases[i] = phase
      temps[i] = r()
    }

    const dPos = new Float32Array(dustCount * 3)
    const dSize = new Float32Array(dustCount)
    const dPhase = new Float32Array(dustCount)
    const dDepth = new Float32Array(dustCount)
    for (let i = 0; i < dustCount; i++) {
      dPos.set([(r() - 0.5) * 20, (r() - 0.5) * 12, -2 - r() * 8], i * 3)
      dDepth[i] = r()
      dSize[i] = 0.6 + r() * 1.4
      dPhase[i] = r()
    }

    const bPos = new Float32Array(nBokeh * 3)
    const bSize = new Float32Array(nBokeh)
    const bPhase = new Float32Array(nBokeh)
    const bDepth = new Float32Array(nBokeh)
    for (let i = 0; i < nBokeh; i++) {
      bPos.set([(r() - 0.5) * 16, (r() - 0.5) * 8.5, -3.5 - r() * 3.5], i * 3)
      bSize[i] = 24 + r() * 36
      bPhase[i] = r()
      bDepth[i] = r()
    }

    const lineU = new Float32Array(maxSegs * 2)
    for (let i = 0; i < maxSegs; i++) lineU[i * 2 + 1] = 1
    return {
      gPos, gRadial, gSize, gPhase, gTemp,
      seeds, bPos, bSize, bPhase, bDepth, pos, sizes, phases, fades, temps, dPos, dSize, dPhase, dDepth,
      linePos: new Float32Array(maxSegs * 6),
      lineAlpha: new Float32Array(maxSegs * 2),
      linePh: new Float32Array(maxSegs * 2),
      lineU,
    }
  }, [galaxyCount, starCount, dustCount, maxSegs, nBokeh])

  const dustTint = useMemo(() => new THREE.Color('#e0e7ff'), [])
  const targetDustTint = useMemo(() => primary.clone().lerp(dustTint, 0.72), [primary, dustTint])

  useEffect(() => {
    lastBeatRef.current = -1
    entryBurstRef.current = true
  }, [trackId])

  useEffect(() => {
    const onBurst = () => {
      manualBurstRef.current = Math.min(4, manualBurstRef.current + 1)
    }
    window.addEventListener('cleflyric:star-burst', onBurst)
    return () => window.removeEventListener('cleflyric:star-burst', onBurst)
  }, [])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const audio = audioEngine.sample(dt, energy, trackId, isPlaying)
    const targetBeat = reducedMotion || !beatSync ? 0 : audio.beatPulse
    beatSmoothRef.current = THREE.MathUtils.lerp(beatSmoothRef.current, targetBeat, 1 - Math.exp(-14 * dt))
    const bp = beatSmoothRef.current

    if (!reducedMotion && beatSync && isPlaying) {
      const perfScale = performanceMode === 'high' ? 1.0 : performanceMode === 'balanced' ? 0.65 : 0.35
      const chorusPeak = THREE.MathUtils.clamp((audio.energy - 0.82) / 0.35, 0, 1)
      const targetSparkle = THREE.MathUtils.clamp(
        audio.high * (0.28 + 0.72 * chorusPeak) * perfScale * Math.min(1.4, Math.max(0.4, intensity)),
        0,
        1
      )
      const rate = targetSparkle > sparkleRef.current ? 12 : 4.5
      sparkleRef.current = THREE.MathUtils.lerp(sparkleRef.current, targetSparkle, 1 - Math.exp(-rate * dt))
    } else {
      sparkleRef.current = THREE.MathUtils.lerp(sparkleRef.current, 0, 1 - Math.exp(-4.5 * dt))
    }

    const targetMotion = reducedMotion
      ? 0.1
      : (isPlaying ? 0.55 * starEnv.spinMultiplier : 0.24) * intensity * (1 + bp * 0.45)
    const damp = 1 - Math.exp(-1.6 * dt)
    const transitionDamp = 1 - Math.exp(-5.0 * dt)
    motionRef.current = THREE.MathUtils.lerp(motionRef.current, targetMotion, damp)
    phaseRef.current += dt * motionRef.current
    const p = phaseRef.current

    revealRef.current = Math.min(1, revealRef.current + dt / 0.45)
    const rv = revealRef.current
    U.sky.uReveal.value = 1 - Math.pow(1 - rv, 3)
    U.sky.uBreath.value = reducedMotion ? 1 : 0.9 + 0.08 * Math.sin(state.clock.elapsedTime * 0.7) + bp * 0.14

    const pr = Math.min(state.gl.getPixelRatio(), 2)
    U.sky.uTime.value = p
    U.sky.uAspect.value = size.width / size.height
    U.sky.uIntensity.value = 0.92 + 0.36 * intensity + bp * 0.24
    U.sky.uPrimary.value.lerp(primary, transitionDamp)
    U.sky.uAccent.value.lerp(accent, transitionDamp)
    U.dust.uTint.value.lerp(targetDustTint, transitionDamp)
    U.galaxy.uPixelRatio.value = pr
    U.galaxy.uIntensity.value = intensity * (0.95 + bp * 0.35)
    U.galaxy.uSparkle.value = sparkleRef.current
    U.star.uPixelRatio.value = pr
    U.dust.uPixelRatio.value = pr
    U.star.uBoost.value = 0.92 + 0.2 * intensity + bp * 0.3 + (reducedMotion ? 0 : Math.sin(state.clock.elapsedTime * 0.7) * 0.04)
    U.bokeh.uPixelRatio.value = pr

    if (galaxyGroupRef.current) {
      const [tx, ty, tz] = starEnv.galaxyTilt
      galaxyGroupRef.current.rotation.x = THREE.MathUtils.lerp(galaxyGroupRef.current.rotation.x, tx + bp * 0.03, transitionDamp)
      galaxyGroupRef.current.rotation.y = THREE.MathUtils.lerp(galaxyGroupRef.current.rotation.y, ty, transitionDamp)
      galaxyGroupRef.current.rotation.z = THREE.MathUtils.lerp(galaxyGroupRef.current.rotation.z, tz, transitionDamp)
    }

    if (galaxyRef.current) {
      galaxyRef.current.rotation.y = p * 0.04 * starEnv.spinMultiplier
    }

    const { seeds, pos, fades } = data
    for (let i = 0; i < starCount; i++) {
      const s = seeds[i]
      const t = p * s.orbitSpeed + s.phase
      let x = s.bx + Math.sin(t) * s.orbitR + p * s.vx
      let y = s.by + Math.cos(t * 0.85) * s.orbitR * 0.75 + p * s.vy
      x = ((((x + HALF_W) % (HALF_W * 2)) + HALF_W * 2) % (HALF_W * 2)) - HALF_W
      y = ((((y + HALF_H) % (HALF_H * 2)) + HALF_H * 2) % (HALF_H * 2)) - HALF_H
      pos[i * 3] = x
      pos[i * 3 + 1] = y
      pos[i * 3 + 2] = s.bz + Math.sin(t * 0.5) * 0.25
      const edgeFade = smooth(0, 1.1, HALF_W - Math.abs(x)) * smooth(0, 0.8, HALF_H - Math.abs(y))
      const centerClear = 0.22 + 0.78 * smooth(0.5, 3.2, Math.hypot(x * 0.65, y))
      fades[i] = edgeFade * centerClear
    }
    if (starGeom.current) {
      ;(starGeom.current.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
      ;(starGeom.current.getAttribute('aFade') as THREE.BufferAttribute).needsUpdate = true
    }

    const { linePos, lineAlpha, linePh } = data
    let seg = 0
    for (let i = 0; i < starCount && seg < maxSegs; i++) {
      const fi = fades[i]
      if (fi < 0.03) continue
      const ax = pos[i * 3], ay = pos[i * 3 + 1], az = pos[i * 3 + 2]
      for (let j = i + 1; j < starCount && seg < maxSegs; j++) {
        const dx = ax - pos[j * 3]
        if (dx >= connect || dx <= -connect) continue
        const dy = ay - pos[j * 3 + 1]
        if (dy >= connect || dy <= -connect) continue
        const dz = az - pos[j * 3 + 2]
        const dSq = dx * dx + dy * dy + dz * dz
        if (dSq >= connectSq) continue
        const fade = 1 - Math.sqrt(dSq) / connect
        const alpha = fade * fade * 0.44 * (fi < fades[j] ? fi : fades[j])
        if (alpha < 0.01) continue
        const b = seg * 6
        linePos[b] = ax; linePos[b + 1] = ay; linePos[b + 2] = az
        linePos[b + 3] = pos[j * 3]; linePos[b + 4] = pos[j * 3 + 1]; linePos[b + 5] = pos[j * 3 + 2]
        lineAlpha[seg * 2] = lineAlpha[seg * 2 + 1] = alpha
        linePh[seg * 2] = linePh[seg * 2 + 1] = ((i * 0.618 + j * 0.382) % 1)
        seg++
      }
    }
    if (lineGeom.current) {
      const g = lineGeom.current
      ;(g.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
      ;(g.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true
      ;(g.getAttribute('aPh') as THREE.BufferAttribute).needsUpdate = true
      g.setDrawRange(0, seg * 2)
    }

    const spawnMeteor = (isBurst: boolean) => {
      const idx = meteors.current.findIndex((x) => !x.active)
      if (idx === -1) return
      const m = meteors.current[idx]
      const ang = (-0.22 - Math.random() * 0.36) * Math.PI
      const speedDur = (isBurst ? 1.15 : 1.5) + Math.random() * 0.75
      Object.assign(m, {
        active: true,
        t: 0,
        dur: speedDur / Math.max(0.75, energy),
        x: -4.2 + Math.random() * 8.4,
        y: 1.1 + Math.random() * 2.5,
        dx: Math.cos(ang),
        dy: Math.sin(ang),
        len: (isBurst ? 1.65 : 1.25) + Math.random() * 1.35,
      })
      const tint = U.meteors[idx].uTint.value
      tint.copy(Math.random() > 0.45 ? accent : primary).lerp(METEOR_WHITE, 0.45)
    }

    if (!reducedMotion) {
      const cap = lowPerformance ? 4 : MAX_METEORS
      const activeCount = meteors.current.reduce((acc, m) => acc + (m.active ? 1 : 0), 0)

      if (entryBurstRef.current && activeCount < cap) {
        entryBurstRef.current = false
        spawnMeteor(true)
        if (cap > 2) spawnMeteor(false)
      }

      while (manualBurstRef.current > 0) {
        manualBurstRef.current -= 1
        spawnMeteor(true)
      }

      if (beatSync && audio.isLiveAudio && isPlaying) {
        if (audio.beatHit && activeCount < cap) {
          spawnMeteor(audio.bass > 0.55)
        }
      } else if (beatSync && isPlaying && audio.beatIndex !== lastBeatRef.current) {
        lastBeatRef.current = audio.beatIndex
        if (activeCount < cap && audio.beatIndex % starEnv.meteorEveryBeats === 0) {
          const count = audio.isBarDownbeat ? Math.min(starEnv.barBurstCount, cap - activeCount) : 1
          for (let b = 0; b < count; b++) spawnMeteor(audio.isBarDownbeat)
        }
      } else if (!isPlaying) {
        nextMeteor.current -= dt * 0.35
        if (nextMeteor.current <= 0 && activeCount < cap) {
          spawnMeteor(false)
          nextMeteor.current = 7 + Math.random() * 6
        }
      }
    }
    meteors.current.forEach((m, i) => {
      const mesh = meteorRefs.current[i]
      if (!mesh) return
      if (!m.active) { mesh.visible = false; return }
      m.t += dt / m.dur
      if (m.t >= 1) { m.active = false; mesh.visible = false; return }
      const travel = m.t * (5.0 + energy * 1.5)
      mesh.visible = true
      mesh.position.set(m.x + m.dx * travel, m.y + m.dy * travel, -1.5)
      mesh.rotation.z = Math.atan2(m.dy, m.dx)
      mesh.scale.set(m.len, 0.068, 1)
      ;(mesh.material as THREE.ShaderMaterial).uniforms.uAlpha.value = Math.pow(Math.sin(m.t * Math.PI), 1.25) * 0.92
    })

    const camDamp = 1 - Math.exp(-1.2 * dt)
    const px = reducedMotion ? 0 : state.pointer.x * 0.28 * intensity
    const py = reducedMotion ? 0 : state.pointer.y * 0.18 * intensity
    camera.position.x = THREE.MathUtils.lerp(camera.position.x, px + (reducedMotion ? 0 : Math.sin(p * 0.08) * 0.14), camDamp)
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, py + (reducedMotion ? 0 : Math.cos(p * 0.06) * 0.08), camDamp)
    camera.lookAt(0, 0, 0)
    U.sky.uCam.value.set(camera.position.x, camera.position.y)
    U.dust.uCam.value.set(-camera.position.x * 0.5, -camera.position.y * 0.5)
    U.bokeh.uCam.value.set(-camera.position.x * 0.8, -camera.position.y * 0.8)
    void viewport
  })

  const dyn = THREE.DynamicDrawUsage

  return (
    <>
      <mesh frustumCulled={false} renderOrder={-1000}>
        <planeGeometry args={[2, 2]} />
        <shaderMaterial key={`sky${octaves}`} vertexShader={SKY_VERT} fragmentShader={SKY_FRAG} uniforms={U.sky} defines={{ OCTAVES: octaves }} depthTest={false} depthWrite={false} />
      </mesh>

      {/* Tilted 3D Spiral Galaxy Disk (offset slightly so center lyrics stay crisp) */}
      <group ref={galaxyGroupRef} position={[0.92, -0.38, -3.5]}>
        <points ref={galaxyRef} frustumCulled={false}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[data.gPos, 3]} />
            <bufferAttribute attach="attributes-aRadial" args={[data.gRadial, 1]} />
            <bufferAttribute attach="attributes-aSize" args={[data.gSize, 1]} />
            <bufferAttribute attach="attributes-aPhase" args={[data.gPhase, 1]} />
            <bufferAttribute attach="attributes-aTemp" args={[data.gTemp, 1]} />
          </bufferGeometry>
          <shaderMaterial vertexShader={GALAXY_VERT} fragmentShader={GALAXY_FRAG} uniforms={U.galaxy} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
        </points>
      </group>

      <points frustumCulled={false} renderOrder={-900}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[data.bPos, 3]} />
          <bufferAttribute attach="attributes-aSize" args={[data.bSize, 1]} />
          <bufferAttribute attach="attributes-aPhase" args={[data.bPhase, 1]} />
          <bufferAttribute attach="attributes-aDepth" args={[data.bDepth, 1]} />
        </bufferGeometry>
        <shaderMaterial vertexShader={BOKEH_VERT} fragmentShader={BOKEH_FRAG} uniforms={U.bokeh} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </points>

      <points frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[data.dPos, 3]} />
          <bufferAttribute attach="attributes-aSize" args={[data.dSize, 1]} />
          <bufferAttribute attach="attributes-aPhase" args={[data.dPhase, 1]} />
          <bufferAttribute attach="attributes-aDepth" args={[data.dDepth, 1]} />
        </bufferGeometry>
        <shaderMaterial vertexShader={DUST_VERT} fragmentShader={DUST_FRAG} uniforms={U.dust} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </points>

      <lineSegments frustumCulled={false}>
        <bufferGeometry ref={lineGeom}>
          <bufferAttribute attach="attributes-position" args={[data.linePos, 3]} usage={dyn} />
          <bufferAttribute attach="attributes-aAlpha" args={[data.lineAlpha, 1]} usage={dyn} />
          <bufferAttribute attach="attributes-aPh" args={[data.linePh, 1]} usage={dyn} />
          <bufferAttribute attach="attributes-aU" args={[data.lineU, 1]} />
        </bufferGeometry>
        <shaderMaterial vertexShader={LINE_VERT} fragmentShader={LINE_FRAG} uniforms={U.line} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </lineSegments>

      <points frustumCulled={false}>
        <bufferGeometry ref={starGeom}>
          <bufferAttribute attach="attributes-position" args={[data.pos, 3]} usage={dyn} />
          <bufferAttribute attach="attributes-aSize" args={[data.sizes, 1]} />
          <bufferAttribute attach="attributes-aPhase" args={[data.phases, 1]} />
          <bufferAttribute attach="attributes-aFade" args={[data.fades, 1]} usage={dyn} />
          <bufferAttribute attach="attributes-aTemp" args={[data.temps, 1]} />
        </bufferGeometry>
        <shaderMaterial vertexShader={STAR_VERT} fragmentShader={STAR_FRAG} uniforms={U.star} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </points>

      {Array.from({ length: MAX_METEORS }, (_, i) => (
        <mesh key={i} ref={(el) => { meteorRefs.current[i] = el }} visible={false} frustumCulled={false}>
          <planeGeometry args={[1, 1]} />
          <shaderMaterial vertexShader={METEOR_VERT} fragmentShader={METEOR_FRAG} uniforms={U.meteors[i]} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
        </mesh>
      ))}
    </>
  )
}
