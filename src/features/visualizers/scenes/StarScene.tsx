import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import type { ArtworkPalette } from '@/types/sonora'

interface SceneProps {
  palette: ArtworkPalette
  intensity: number
  isPlaying: boolean
  reducedMotion: boolean
  lowPerformance: boolean
}

/* ───────────────────────── Shaders ───────────────────────── */

// Full-screen nebula. Clip-space quad: always covers the view at any aspect or FOV.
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
    float t = uTime * 0.026;

    vec2 q = vec2(fbm(p + t), fbm(p + vec2(5.2, 1.3) - t));
    vec2 r = vec2(fbm(p + 3.2 * q + vec2(1.7, 9.2) + t * 1.4), fbm(p + 3.2 * q + vec2(8.3, 2.8) - t));
    float f = fbm(p + 3.4 * r);

    vec3 night  = vec3(0.012, 0.003, 0.008);
    vec3 deep   = vec3(0.075, 0.012, 0.035);
    vec3 cloudA = mix(deep, uPrimary * 0.55, 0.65);
    vec3 cloudB = mix(deep, uAccent * 0.55, 0.65);

    float body = smoothstep(0.30, 0.95, f);
    float ridge = smoothstep(0.55, 0.9, f) * smoothstep(0.35, 0.8, length(q));
    vec3 col = night;
    col = mix(col, cloudA, body * 0.55 * uIntensity * uBreath);
    col = mix(col, cloudB, smoothstep(0.4, 1.0, r.x) * 0.26 * uIntensity);
    col += mix(uPrimary, uAccent, 0.5) * ridge * 0.10 * uIntensity;

    float vig = smoothstep(1.25, 0.15, length(uv * vec2(0.9, 1.15)));
    col *= mix(0.22, 1.0, vig);

    // Blue-noise-ish dither keeps the dark gradients free of banding.
    col += (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) / 160.0;

    gl_FragColor = vec4(max(col, 0.0) * uReveal, 1.0);
    #include <colorspace_fragment>
  }
`

// Hero stars: GPU twinkle, temperature tint and diffraction spikes. HDR output so bloom catches the cores.
const STAR_VERT = /* glsl */ `
  attribute float aSize, aPhase, aFade, aTemp;
  uniform float uTime, uPixelRatio, uBoost, uReveal;
  varying float vReveal;
  varying float vTw, vFade, vTemp, vSize, vPhase;

  void main(){
    float tw = 0.76 + 0.24 * sin(uTime * (0.45 + aTemp * 0.5) + aPhase * 6.2831);
    tw *= 0.93 + 0.07 * sin(uTime * 1.3 + aPhase * 17.0);
    vReveal = uReveal;
    vTw = tw; vFade = aFade; vTemp = aTemp; vSize = aSize; vPhase = aPhase;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * 15.0 * uPixelRatio * (8.0 / max(1.5, -mv.z)) * (0.8 + 0.3 * tw) * uBoost, 2.0, 120.0);
    gl_Position = projectionMatrix * mv;
  }
`

const STAR_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uPrimary, uAccent;
  varying float vReveal;
  varying float vTw, vFade, vTemp, vSize, vPhase;

  void main(){
    vec2 c = gl_PointCoord - 0.5;
    float r = length(c);
    float box = max(abs(c.x), abs(c.y));

    float core = exp(-r * 26.0);
    float halo = exp(-r * 7.0) * 0.30;
    float big = smoothstep(1.6, 4.0, vSize);

    float s1 = exp(-abs(c.x) * 85.0) * exp(-abs(c.y) * 5.5) + exp(-abs(c.y) * 85.0) * exp(-abs(c.x) * 5.5);
    vec2 d = vec2(c.x + c.y, c.x - c.y) * 0.7071;
    float s2 = (exp(-abs(d.x) * 110.0) * exp(-abs(d.y) * 9.0) + exp(-abs(d.y) * 110.0) * exp(-abs(d.x) * 9.0)) * 0.45;
    float spikes = (s1 + s2) * big * 0.9;

    vec3 cool = vec3(1.00, 0.68, 0.76);
    vec3 warm = vec3(1.00, 0.88, 0.74);
    vec3 col = mix(cool, warm, smoothstep(0.55, 1.0, vTemp));
    col = mix(col, mix(uPrimary, uAccent, fract(vPhase * 3.7)) * 1.4, 0.22 * step(vTemp, 0.55));
    col = mix(col, vec3(1.0), core);

    float a = (core + halo + spikes) * vTw * vFade * smoothstep(0.5, 0.32, box) * vReveal;
    gl_FragColor = vec4(col * (1.0 + core * 2.2 + spikes), a);
    #include <colorspace_fragment>
  }
`

// Far dust: thousands of motes, drifted entirely on the GPU, with depth parallax.
const DUST_VERT = /* glsl */ `
  attribute float aSize, aPhase, aDepth;
  uniform float uTime, uPixelRatio, uReveal;
  uniform vec2 uCam;
  varying float vA;

  void main(){
    vec3 p = position;
    p.x = mod(p.x + uTime * 0.03 * aDepth + 9.0, 18.0) - 9.0;
    p.xy += uCam * (0.4 + aDepth * 0.9);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float tw = 0.7 + 0.3 * sin(uTime * 0.4 + aPhase * 6.2831);
    vA = uReveal * tw * (0.25 + aDepth * 0.5) * smoothstep(9.0, 6.0, abs(p.x));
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

// Constellation threads: per-segment fade plus a light pulse travelling along each line.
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
    float head = fract(uTime * 0.07 + vPh);
    float pulse = exp(-abs(vU - head) * 9.0);
    vec3 base = mix(vec3(1.0, 0.60, 0.70), mix(uPrimary, uAccent, vU), 0.35);
    vec3 col = base * (0.5 + pulse * 1.6);
    gl_FragColor = vec4(col, vAlpha * (0.5 + pulse * 0.6) * uReveal);
    #include <colorspace_fragment>
  }
`

// Out-of-focus lights far behind the stars: the quiet depth that makes the scene feel expensive.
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
    vec3 col = mix(uPrimary, uAccent, vMix) * 0.9 + 0.1;
    gl_FragColor = vec4(col, disc * 0.16 * soft * uBreath * uReveal);
    #include <colorspace_fragment>
  }
`

// Shooting star: a tapered streak, bright at the head.
const METEOR_VERT = /* glsl */ `
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`
const METEOR_FRAG = /* glsl */ `
  precision highp float;
  uniform float uAlpha;
  varying vec2 vUv;
  void main(){
    float along = pow(vUv.x, 2.6);
    float across = 1.0 - smoothstep(0.0, 1.0, abs(vUv.y * 2.0 - 1.0));
    float head = smoothstep(0.93, 1.0, vUv.x) * 2.0;
    vec3 col = mix(vec3(1.0, 0.72, 0.78), vec3(1.0, 0.96, 0.94), head);
    gl_FragColor = vec4(col * (1.4 + head * 2.0), (along + head) * across * uAlpha);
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

const HALF_W = 6.5
const HALF_H = 3.6
const MAX_METEORS = 2
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/* ───────────────────────── Scene ───────────────────────── */

export default function StarScene({ palette, intensity, isPlaying, reducedMotion, lowPerformance }: SceneProps) {
  const { camera, size, viewport } = useThree()
  const starGeom = useRef<THREE.BufferGeometry>(null)
  const lineGeom = useRef<THREE.BufferGeometry>(null)
  const meteorRefs = useRef<(THREE.Mesh | null)[]>([])

  const phaseRef = useRef(0)
  const motionRef = useRef(0.45)
  const nextMeteor = useRef(9)
  const revealRef = useRef(0)
  const meteors = useRef<Meteor[]>(Array.from({ length: MAX_METEORS }, () => ({ active: false, t: 0, dur: 1, x: 0, y: 0, dx: 1, dy: -0.4, len: 1.6 })))

  const starCount = lowPerformance ? 75 : 130
  const dustCount = lowPerformance ? 320 : 900
  const nBokeh = lowPerformance ? 5 : 10
  const maxSegs = lowPerformance ? 200 : 420
  const connect = lowPerformance ? 1.8 : 2.0
  const connectSq = connect * connect
  const octaves = lowPerformance ? 2 : 3

  // Wine is the house colour; the track's artwork only nudges it (18%) so every song still feels like itself.
  const primary = useMemo(() => new THREE.Color('#8a1538').lerp(new THREE.Color(palette.primary), 0.18), [palette.primary])
  const accent = useMemo(() => new THREE.Color('#d6385f').lerp(new THREE.Color(palette.accent), 0.18), [palette.accent])

  // Uniform objects are stable across renders; values are lerped toward the palette every frame.
  const U = useMemo(() => {
    const reveal = { value: 0 }
    const breath = { value: 1 }
    const shared = { uReveal: reveal, uTime: { value: 0 }, uPrimary: { value: new THREE.Color('#8a1538') }, uAccent: { value: new THREE.Color('#d6385f') } }
    return {
      sky: { ...shared, uBreath: breath, uAspect: { value: 1 }, uIntensity: { value: 1 }, uCam: { value: new THREE.Vector2() } },
      star: { ...shared, uPixelRatio: { value: 1 }, uBoost: { value: 1 } },
      bokeh: { uTime: shared.uTime, uReveal: reveal, uBreath: breath, uPixelRatio: { value: 1 }, uCam: { value: new THREE.Vector2() }, uPrimary: shared.uPrimary, uAccent: shared.uAccent },
      dust: { uReveal: reveal, uTime: shared.uTime, uPixelRatio: { value: 1 }, uCam: { value: new THREE.Vector2() }, uTint: { value: new THREE.Color('#ffb0bd') } },
      line: shared,
      meteors: Array.from({ length: MAX_METEORS }, () => ({ uAlpha: { value: 0 } })),
    }
  }, [])

  const data = useMemo(() => {
    const r = rng(1337)
    const seeds: StarSeed[] = []
    const pos = new Float32Array(starCount * 3)
    const sizes = new Float32Array(starCount)
    const phases = new Float32Array(starCount)
    const fades = new Float32Array(starCount).fill(1)
    const temps = new Float32Array(starCount)
    for (let i = 0; i < starCount; i++) {
      const bx = (r() - 0.5) * 12.5
      const by = (r() - 0.5) * 6.8
      const bz = (r() - 0.5) * 4.5 - 1.0
      const phase = r()
      seeds.push({ bx, by, bz, vx: (r() - 0.5) * 0.28, vy: (r() - 0.5) * 0.18, phase: phase * Math.PI * 2, orbitR: 0.25 + r() * 0.65, orbitSpeed: 0.2 + r() * 0.35 })
      pos.set([bx, by, bz], i * 3)
      sizes[i] = 0.9 + Math.pow(r(), 2.4) * 3.4 // few bright giants, many small stars
      phases[i] = phase
      temps[i] = r()
    }

    const dPos = new Float32Array(dustCount * 3)
    const dSize = new Float32Array(dustCount)
    const dPhase = new Float32Array(dustCount)
    const dDepth = new Float32Array(dustCount)
    for (let i = 0; i < dustCount; i++) {
      dPos.set([(r() - 0.5) * 18, (r() - 0.5) * 11, -2 - r() * 7], i * 3)
      dDepth[i] = r()
      dSize[i] = 0.6 + r() * 1.3
      dPhase[i] = r()
    }

    const bPos = new Float32Array(nBokeh * 3)
    const bSize = new Float32Array(nBokeh)
    const bPhase = new Float32Array(nBokeh)
    const bDepth = new Float32Array(nBokeh)
    for (let i = 0; i < nBokeh; i++) {
      bPos.set([(r() - 0.5) * 16, (r() - 0.5) * 8.5, -3.5 - r() * 3.5], i * 3)
      bSize[i] = 22 + r() * 34
      bPhase[i] = r()
      bDepth[i] = r()
    }
    const lineU = new Float32Array(maxSegs * 2)
    for (let i = 0; i < maxSegs; i++) lineU[i * 2 + 1] = 1
    return {
      seeds, bPos, bSize, bPhase, bDepth, pos, sizes, phases, fades, temps, dPos, dSize, dPhase, dDepth,
      linePos: new Float32Array(maxSegs * 6),
      lineAlpha: new Float32Array(maxSegs * 2),
      linePh: new Float32Array(maxSegs * 2),
      lineU,
    }
  }, [starCount, dustCount, maxSegs, nBokeh])

  const dustPink = useMemo(() => new THREE.Color('#ffc9d1'), [])

  useEffect(() => {
    // Hand the dust a tint that matches the artwork without re-creating the material.
    U.dust.uTint.value.copy(primary).lerp(dustPink, 0.7)
  }, [primary, U, dustPink])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const targetMotion = reducedMotion ? 0.1 : (isPlaying ? 0.5 : 0.22) * intensity
    const damp = 1 - Math.exp(-1.6 * dt)
    motionRef.current = THREE.MathUtils.lerp(motionRef.current, targetMotion, damp)
    phaseRef.current += dt * motionRef.current
    const p = phaseRef.current

    // Slow fade-in from black, then a resting-breath rhythm (~9 s per cycle)
    revealRef.current = Math.min(1, revealRef.current + dt / 3.2)
    const rv = revealRef.current
    U.sky.uReveal.value = 1 - Math.pow(1 - rv, 3)
    U.sky.uBreath.value = reducedMotion ? 1 : 0.92 + 0.08 * Math.sin(state.clock.elapsedTime * 0.7)

    // Uniforms
    const pr = Math.min(state.gl.getPixelRatio(), 2)
    U.sky.uTime.value = p
    U.sky.uAspect.value = size.width / size.height
    U.sky.uIntensity.value = 0.95 + 0.4 * intensity
    U.sky.uPrimary.value.lerp(primary, damp * 0.35)
    U.sky.uAccent.value.lerp(accent, damp * 0.35)
    U.star.uPixelRatio.value = pr
    U.dust.uPixelRatio.value = pr
    U.star.uBoost.value = 0.9 + 0.2 * intensity + (reducedMotion ? 0 : Math.sin(state.clock.elapsedTime * 0.7) * 0.04)
    U.bokeh.uPixelRatio.value = pr

    // Stars: drift, soft wrap with edge fade (no popping when a star re-enters)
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
      fades[i] = smooth(0, 1.1, HALF_W - Math.abs(x)) * smooth(0, 0.8, HALF_H - Math.abs(y))
    }
    if (starGeom.current) {
      ; (starGeom.current.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
        ; (starGeom.current.getAttribute('aFade') as THREE.BufferAttribute).needsUpdate = true
    }

    // Constellation threads (with fast axis-aligned rejection before squared distance)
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
        const alpha = fade * fade * 0.42 * (fi < fades[j] ? fi : fades[j])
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
        ; (g.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
        ; (g.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true
        ; (g.getAttribute('aPh') as THREE.BufferAttribute).needsUpdate = true
      g.setDrawRange(0, seg * 2)
    }

    // Shooting stars (only while music is playing)
    if (!reducedMotion && !lowPerformance) {
      nextMeteor.current -= dt * (isPlaying ? 1 : 0)
      if (nextMeteor.current <= 0) {
        const m = meteors.current.find((x) => !x.active)
        if (m) {
          const ang = (-0.25 - Math.random() * 0.35) * Math.PI
          Object.assign(m, { active: true, t: 0, dur: 2.4 + Math.random() * 1.2, x: -3 + Math.random() * 7, y: 1.2 + Math.random() * 2.2, dx: Math.cos(ang), dy: Math.sin(ang), len: 1.2 + Math.random() * 1.2 })
        }
        nextMeteor.current = (16 + Math.random() * 16) / Math.max(0.5, intensity)
      }
    }
    meteors.current.forEach((m, i) => {
      const mesh = meteorRefs.current[i]
      if (!mesh) return
      if (!m.active) { mesh.visible = false; return }
      m.t += dt / m.dur
      if (m.t >= 1) { m.active = false; mesh.visible = false; return }
      const travel = m.t * 4.2
      mesh.visible = true
      mesh.position.set(m.x + m.dx * travel, m.y + m.dy * travel, -1.5)
      mesh.rotation.z = Math.atan2(m.dy, m.dx)
      mesh.scale.set(m.len, 0.045, 1)
        ; (mesh.material as THREE.ShaderMaterial).uniforms.uAlpha.value = Math.pow(Math.sin(m.t * Math.PI), 1.5) * 0.6
    })

    // Camera: pointer parallax + slow breathing sway
    const camDamp = 1 - Math.exp(-1.2 * dt)
    const px = reducedMotion ? 0 : state.pointer.x * 0.28 * intensity
    const py = reducedMotion ? 0 : state.pointer.y * 0.18 * intensity
    camera.position.x = THREE.MathUtils.lerp(camera.position.x, px + (reducedMotion ? 0 : Math.sin(p * 0.08) * 0.12), camDamp)
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, py + (reducedMotion ? 0 : Math.cos(p * 0.06) * 0.07), camDamp)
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
