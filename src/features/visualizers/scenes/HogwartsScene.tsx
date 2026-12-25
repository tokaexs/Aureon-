import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { ArtworkPalette, HogwartsHouseId } from '@/types/cleflyric';
import { audioEngine } from '@/utils/audioAnalyser';
import type { HogwartsHouseProfile } from '@/utils/hogwartsHouses';
import { getCachedHogwartsCastle } from '../hogwarts/buildCastle';

interface HogwartsSceneProps {
  palette: ArtworkPalette;
  intensity: number;
  isPlaying: boolean;
  reducedMotion: boolean;
  lowPerformance: boolean;
  beatSync?: boolean;
  energy?: number;
  trackId?: string;
  particleDensity?: number;
  house: HogwartsHouseProfile;
}

interface HouseAtmosphereColors {
  skyTop: string;
  skyHorizon: string;
  skyBottom: string;
  fog: string;
  hemiSky: string;
  hemiGround: string;
  key: string;
  rim: string;
  windowEmissive: string;
  greenhouseEmissive: string;
  ribbonA: string;
  ribbonB: string;
  candleFlame: string;
  moteColor: string;
  windowBaseInt: number;
  greenhouseInt: number;
}

const HOUSE_ATMOS: Record<HogwartsHouseId, HouseAtmosphereColors> = {
  gryffindor: {
    skyTop: '#0d060e',
    skyHorizon: '#2a121b',
    skyBottom: '#080407',
    fog: '#1c0f15',
    hemiSky: '#f0b89e',
    hemiGround: '#2f1c14',
    key: '#ffd6a3',
    rim: '#ef4444',
    windowEmissive: '#ffaa45',
    greenhouseEmissive: '#f59e0b',
    ribbonA: '#ef4444',
    ribbonB: '#fcd34d',
    candleFlame: '#ffd580',
    moteColor: '#fde68a',
    windowBaseInt: 1.55,
    greenhouseInt: 0.65,
  },
  slytherin: {
    skyTop: '#030d0c',
    skyHorizon: '#0d2621',
    skyBottom: '#020606',
    fog: '#091b18',
    hemiSky: '#7dd3b5',
    hemiGround: '#10201a',
    key: '#c4f1e1',
    rim: '#10b981',
    windowEmissive: '#4ade80',
    greenhouseEmissive: '#34d399',
    ribbonA: '#10b981',
    ribbonB: '#cbd5e1',
    candleFlame: '#a7f3d0',
    moteColor: '#6ee7b7',
    windowBaseInt: 1.45,
    greenhouseInt: 0.85,
  },
  ravenclaw: {
    skyTop: '#040818',
    skyHorizon: '#14264f',
    skyBottom: '#02050f',
    fog: '#0c1934',
    hemiSky: '#9ec5fe',
    hemiGround: '#141d30',
    key: '#cfe3ff',
    rim: '#60a5fa',
    windowEmissive: '#fbbf64',
    greenhouseEmissive: '#60a5fa',
    ribbonA: '#3b82f6',
    ribbonB: '#dbeafe',
    candleFlame: '#dbeafe',
    moteColor: '#93c5fd',
    windowBaseInt: 1.42,
    greenhouseInt: 0.72,
  },
  hufflepuff: {
    skyTop: '#120d06',
    skyHorizon: '#352610',
    skyBottom: '#090704',
    fog: '#21180b',
    hemiSky: '#fde68a',
    hemiGround: '#2e2212',
    key: '#ffe7ad',
    rim: '#facc15',
    windowEmissive: '#fcd34d',
    greenhouseEmissive: '#bef264',
    ribbonA: '#facc15',
    ribbonB: '#fef08a',
    candleFlame: '#fef08a',
    moteColor: '#fde047',
    windowBaseInt: 1.6,
    greenhouseInt: 0.95,
  },
};

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uBottom;
  uniform vec3 uGlow;
  uniform float uTime;
  uniform float uSurge;
  varying vec3 vDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  void main() {
    float h = vDir.y;
    vec3 col = mix(uHorizon, uTop, smoothstep(-0.04, 0.56, h));
    col = mix(col, uBottom, smoothstep(-0.04, -0.45, h));

    // Subtle magical horizon band behind the castle
    float band = exp(-pow((h - 0.08) * 5.2, 2.0));
    col += uGlow * band * (0.16 + uSurge * 0.14);

    // Crisp twinkling stars above horizon
    if (h > 0.02) {
      vec2 grid = floor(vec2(atan(vDir.z, vDir.x) * 44.0, asin(clamp(h, -1.0, 1.0)) * 56.0));
      float rnd = hash(grid);
      if (rnd > 0.986) {
        float tw = 0.55 + 0.45 * sin(uTime * (1.2 + rnd * 2.5) + rnd * 62.0);
        float starMask = smoothstep(0.02, 0.24, h);
        col += vec3(0.95, 0.96, 1.0) * tw * starMask * 0.85;
      }
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

const RIBBON_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RIBBON_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uBeat;
  uniform float uPhase;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying vec2 vUv;

  void main() {
    float stream1 = pow(0.5 + 0.5 * sin((vUv.x * 18.0) - uTime * 2.1 + uPhase), 5.0);
    float stream2 = pow(0.5 + 0.5 * sin((vUv.x * 9.0) - uTime * 1.35 + uPhase * 1.7), 3.0);
    float ends = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
    float energy = (stream1 * 0.82 + stream2 * 0.38) * ends * (0.68 + uBeat * 0.52);
    vec3 col = mix(uColorA, uColorB, stream1);
    col += vec3(1.0, 0.98, 0.92) * pow(stream1, 3.0) * 0.35;
    gl_FragColor = vec4(col * energy, energy * 0.82);
  }
`;

const MOTE_VERT = /* glsl */ `
  attribute float aScale;
  attribute float aPhase;
  uniform float uTime;
  uniform float uBeat;
  varying float vAlpha;

  void main() {
    vec3 p = position;
    float rise = mod(p.y + uTime * (0.75 + aScale * 0.35) + 14.0, 44.0) - 14.0;
    p.y = rise;
    p.x += sin(uTime * 0.55 + aPhase) * 1.8;
    p.z += cos(uTime * 0.48 + aPhase * 1.3) * 1.6;

    float fadeY = smoothstep(-14.0, -7.0, p.y) * smoothstep(30.0, 21.0, p.y);
    vAlpha = fadeY * (0.48 + 0.52 * sin(uTime * 2.2 + aPhase * 3.1)) * (0.78 + uBeat * 0.35);

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = clamp((24.0 * aScale * (1.0 + uBeat * 0.28)) * (26.0 / max(8.0, -mv.z)), 1.5, 16.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const MOTE_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uColor;
  varying float vAlpha;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r = length(c);
    if (r > 0.5) discard;
    float core = exp(-r * 10.0);
    float halo = smoothstep(0.5, 0.0, r) * 0.55;
    float a = (core + halo) * vAlpha;
    vec3 col = mix(uColor, vec3(1.0, 0.99, 0.94), core * 0.65);
    gl_FragColor = vec4(col, a);
  }
`;

// GPU golden/house-colored ember surge orbiting each floating candle on bar downbeats
const CANDLE_EMBER_VERT = /* glsl */ `
  attribute vec4 aOrbit;
  attribute vec4 aMeta;
  uniform float uTime;
  uniform float uSurge;
  uniform float uMotion;
  varying float vAlpha;
  varying float vMix;

  void main() {
    float ang = aOrbit.x + uTime * aOrbit.w * uMotion;
    float bob = sin(uTime * 1.45 + aMeta.x) * 0.75 * uMotion;
    vec3 flame = vec3(
      cos(ang) * aOrbit.y,
      aOrbit.z + bob + 1.0 * aMeta.y,
      sin(ang) * aOrbit.y
    );

    float burst = 1.0 - clamp(uSurge, 0.0, 1.35);
    float spin = aMeta.z * 6.2831 + burst * 4.2 + uTime * 1.4;
    float radial = (0.28 + max(0.0, burst) * 2.15) * aMeta.w;
    vec3 offset = vec3(
      cos(spin) * radial,
      max(0.0, burst) * (0.65 + 2.35 * aMeta.w) + sin(uTime * 3.1 + aMeta.z * 12.0) * 0.25,
      sin(spin) * radial
    );

    vec4 mv = modelViewMatrix * vec4(flame + offset, 1.0);
    float twinkle = 0.65 + 0.35 * sin(uTime * 8.0 + aMeta.z * 21.0);
    vAlpha = smoothstep(0.0, 0.22, uSurge) * min(1.0, uSurge * 1.15) * twinkle;
    vMix = fract(aMeta.z * 3.7);
    gl_PointSize = clamp((18.0 * aMeta.w * (0.7 + min(1.2, uSurge) * 0.75)) * (26.0 / max(8.0, -mv.z)), 1.5, 16.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const CANDLE_EMBER_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uHouseColor;
  varying float vAlpha;
  varying float vMix;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r = length(c);
    if (r > 0.5) discard;
    float core = exp(-r * 13.0);
    float halo = smoothstep(0.5, 0.0, r) * 0.58;
    vec3 gold = vec3(1.0, 0.86, 0.44);
    vec3 col = mix(gold, uHouseColor, 0.35 + 0.45 * vMix);
    col = mix(col, vec3(1.0, 0.97, 0.88), core * 0.68);
    gl_FragColor = vec4(col, (core + halo) * vAlpha);
  }
`;

interface OwlRig {
  root: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  dispose: () => void;
}

function buildFlyingOwl(): OwlRig {
  const root = new THREE.Group();
  root.name = 'hedwig-flying-owl';
  const geos: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };

  const whiteMat = new THREE.MeshStandardMaterial({
    color: '#f5f7fb',
    roughness: 0.72,
    metalness: 0.04,
    emissive: '#bcd2f2',
    emissiveIntensity: 0.28,
  });
  const tipMat = new THREE.MeshStandardMaterial({
    color: '#c9d4e3',
    roughness: 0.78,
    metalness: 0.02,
    emissive: '#8faad4',
    emissiveIntensity: 0.14,
  });
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#fbbf24' });
  const beakMat = new THREE.MeshStandardMaterial({ color: '#1f2329', roughness: 0.4 });

  // Torso
  const body = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.42, 12, 10)), whiteMat);
  body.scale.set(0.76, 0.68, 1.55);
  root.add(body);

  // Head
  const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.29, 12, 10)), whiteMat);
  head.position.set(0, 0.14, 0.58);
  root.add(head);

  // Golden eyes + dark beak
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.055, 8, 6)), eyeMat);
    eye.position.set(sx * 0.12, 0.19, 0.8);
    root.add(eye);
  }
  const beak = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.06, 0.18, 6)), beakMat);
  beak.rotation.x = Math.PI * 0.55;
  beak.position.set(0, 0.11, 0.88);
  root.add(beak);

  // Fanning Tail
  const tail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.44, 0.05, 0.72)), tipMat);
  tail.position.set(0, 0.0, -0.84);
  tail.rotation.x = -0.1;
  root.add(tail);

  const makeWing = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.24, 0.12, 0.12);

    const inner = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.15, 0.07, 0.62)), whiteMat);
    inner.position.set(side * 0.56, 0, -0.05);
    inner.rotation.y = side * -0.12;
    pivot.add(inner);

    const outer = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 0.05, 0.44)), tipMat);
    outer.position.set(side * 1.48, 0.04, -0.18);
    outer.rotation.y = side * -0.26;
    pivot.add(outer);

    const feathers = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.035, 0.24)), whiteMat);
    feathers.position.set(side * 2.02, 0.06, -0.28);
    feathers.rotation.y = side * -0.36;
    pivot.add(feathers);

    return pivot;
  };

  const leftWing = makeWing(-1);
  const rightWing = makeWing(1);
  root.add(leftWing);
  root.add(rightWing);
  root.scale.setScalar(1.35);

  const dispose = () => {
    geos.forEach((g) => g.dispose());
    whiteMat.dispose();
    tipMat.dispose();
    eyeMat.dispose();
    beakMat.dispose();
  };

  return { root, leftWing, rightWing, dispose };
}

function createSpellCurves(): THREE.TubeGeometry[] {
  const curves: THREE.CatmullRomCurve3[] = [
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-28, 3, 14),
      new THREE.Vector3(-19, 14, 15),
      new THREE.Vector3(-4, 22, 12),
      new THREE.Vector3(10, 29, 4),
      new THREE.Vector3(24, 18, -6),
    ]),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(26, 2, 14),
      new THREE.Vector3(14, 16, 13),
      new THREE.Vector3(-2, 11, 16),
      new THREE.Vector3(-16, 24, 5),
      new THREE.Vector3(-24, 15, -10),
    ]),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-22, 6, -12),
      new THREE.Vector3(-10, 26, -12),
      new THREE.Vector3(5, 34, -8),
      new THREE.Vector3(18, 22, -10),
      new THREE.Vector3(26, 9, 4),
    ]),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-26, -2, 6),
      new THREE.Vector3(-11, 7, 17),
      new THREE.Vector3(6, 5, 18),
      new THREE.Vector3(21, 12, 11),
      new THREE.Vector3(25, 21, -2),
    ]),
  ];
  return curves.map((c) => new THREE.TubeGeometry(c, 52, 0.24, 6, false));
}

export default function HogwartsScene({
  intensity,
  isPlaying,
  reducedMotion,
  lowPerformance,
  beatSync = true,
  energy = 0.85,
  trackId,
  particleDensity = 1,
  house,
}: HogwartsSceneProps) {
  const { camera, scene } = useThree();

  const castle = useMemo(() => getCachedHogwartsCastle(), []);
  const owl = useMemo(() => buildFlyingOwl(), []);
  const ribbonGeos = useMemo(() => createSpellCurves(), []);

  const hemiRef = useRef<THREE.HemisphereLight | null>(null);
  const keyRef = useRef<THREE.DirectionalLight | null>(null);
  const rimRef = useRef<THREE.DirectionalLight | null>(null);
  const candlesWaxRef = useRef<THREE.InstancedMesh | null>(null);
  const candlesFlameRef = useRef<THREE.InstancedMesh | null>(null);

  const fogRef = useRef<THREE.FogExp2 | null>(null);
  const elapsedRef = useRef(0);
  const orbitRef = useRef(0);
  const downbeatSurgeRef = useRef(0);
  const windowSurgeRef = useRef(0);
  const lastDownbeatBeatRef = useRef(-1);
  const tmpEmberHouseRef = useRef(new THREE.Color());
  const dummy = useMemo(() => new THREE.Object3D(), []);

  // Static mount-time atmosphere snapshot so JSX lights never recreate/snap on house change
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const initialAtmos = useMemo(() => HOUSE_ATMOS[house.id], []);
  const windowBaseRef = useRef(initialAtmos.windowBaseInt);
  const greenhouseBaseRef = useRef(initialAtmos.greenhouseInt);

  // Precomputed target color objects for zero-allocation ~700ms crossfades
  const targetAtmosColors = useMemo(() => {
    const a = HOUSE_ATMOS[house.id];
    return {
      skyTop: new THREE.Color(a.skyTop),
      skyHorizon: new THREE.Color(a.skyHorizon),
      skyBottom: new THREE.Color(a.skyBottom),
      glow: new THREE.Color(a.rim),
      fog: new THREE.Color(a.fog),
      hemiSky: new THREE.Color(a.hemiSky),
      hemiGround: new THREE.Color(a.hemiGround),
      key: new THREE.Color(a.key),
      rim: new THREE.Color(a.rim),
      windowEmissive: new THREE.Color(a.windowEmissive),
      greenhouseEmissive: new THREE.Color(a.greenhouseEmissive),
      ribbonA: new THREE.Color(a.ribbonA),
      ribbonB: new THREE.Color(a.ribbonB),
      candleFlame: new THREE.Color(a.candleFlame),
      moteColor: new THREE.Color(a.moteColor),
    };
  }, [house.id]);

  // Smoothly interpolated live atmosphere colors
  const cTop = useMemo(() => new THREE.Color(initialAtmos.skyTop), [initialAtmos]);
  const cHorizon = useMemo(() => new THREE.Color(initialAtmos.skyHorizon), [initialAtmos]);
  const cBottom = useMemo(() => new THREE.Color(initialAtmos.skyBottom), [initialAtmos]);
  const cGlow = useMemo(() => new THREE.Color(initialAtmos.rim), [initialAtmos]);
  const cFog = useMemo(() => new THREE.Color(initialAtmos.fog), [initialAtmos]);
  const cHemiSky = useMemo(() => new THREE.Color(initialAtmos.hemiSky), [initialAtmos]);
  const cHemiGround = useMemo(() => new THREE.Color(initialAtmos.hemiGround), [initialAtmos]);
  const cKey = useMemo(() => new THREE.Color(initialAtmos.key), [initialAtmos]);
  const cRim = useMemo(() => new THREE.Color(initialAtmos.rim), [initialAtmos]);
  const cWin = useMemo(() => new THREE.Color(initialAtmos.windowEmissive), [initialAtmos]);
  const cGh = useMemo(() => new THREE.Color(initialAtmos.greenhouseEmissive), [initialAtmos]);
  const cRibA = useMemo(() => new THREE.Color(initialAtmos.ribbonA), [initialAtmos]);
  const cRibB = useMemo(() => new THREE.Color(initialAtmos.ribbonB), [initialAtmos]);
  const cFlame = useMemo(() => new THREE.Color(initialAtmos.candleFlame), [initialAtmos]);
  const cMote = useMemo(() => new THREE.Color(initialAtmos.moteColor), [initialAtmos]);

  useEffect(() => {
    lastDownbeatBeatRef.current = -1;
  }, [trackId, isPlaying, beatSync]);

  const skyMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uTop: { value: cTop.clone() },
          uHorizon: { value: cHorizon.clone() },
          uBottom: { value: cBottom.clone() },
          uGlow: { value: cGlow.clone() },
          uTime: { value: 0 },
          uSurge: { value: 0 },
        },
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
      }),
    [cTop, cHorizon, cBottom, cGlow]
  );

  const ribbonMats = useMemo(
    () =>
      ribbonGeos.map(
        (_, i) =>
          new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
            uniforms: {
              uTime: { value: 0 },
              uBeat: { value: 0 },
              uPhase: { value: i * 1.55 },
              uColorA: { value: cRibA.clone() },
              uColorB: { value: cRibB.clone() },
            },
            vertexShader: RIBBON_VERT,
            fragmentShader: RIBBON_FRAG,
          })
      ),
    [ribbonGeos, cRibA, cRibB]
  );

  const moteCount = Math.max(
    60,
    Math.round((lowPerformance ? 110 : 260) * Math.max(0.5, Math.min(1.5, particleDensity)))
  );

  const moteGeo = useMemo(() => {
    const pos = new Float32Array(moteCount * 3);
    const scale = new Float32Array(moteCount);
    const phase = new Float32Array(moteCount);
    for (let i = 0; i < moteCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = 10 + Math.random() * 34;
      pos[i * 3] = Math.cos(ang) * rad;
      pos[i * 3 + 1] = -14 + Math.random() * 44;
      pos[i * 3 + 2] = Math.sin(ang) * rad;
      scale[i] = 0.45 + Math.random() * 0.95;
      phase[i] = Math.random() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aScale', new THREE.BufferAttribute(scale, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    return geo;
  }, [moteCount]);

  const moteMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uBeat: { value: 0 },
          uColor: { value: cMote.clone() },
        },
        vertexShader: MOTE_VERT,
        fragmentShader: MOTE_FRAG,
      }),
    [cMote]
  );

  const candleCount = lowPerformance ? 16 : 32;
  const candleSeeds = useMemo(() => {
    const arr: Array<{ angle: number; radius: number; y: number; speed: number; bobPhase: number; scale: number }> = [];
    for (let i = 0; i < candleCount; i++) {
      const angle = (i / candleCount) * Math.PI * 2;
      const radius = 25 + (i % 4) * 5.2;
      const y = 3 + ((i * 7.3) % 19);
      const speed = 0.04 + (i % 3) * 0.015;
      const bobPhase = i * 1.13;
      const scale = 0.72 + (i % 3) * 0.22;
      arr.push({ angle, radius, y, speed, bobPhase, scale });
    }
    return arr;
  }, [candleCount]);

  const candleWaxGeo = useMemo(() => new THREE.CylinderGeometry(0.16, 0.19, 1.4, 8), []);
  const candleFlameGeo = useMemo(() => new THREE.ConeGeometry(0.18, 0.62, 6), []);
  const candleWaxMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#f8f0dc',
        emissive: '#ffd996',
        emissiveIntensity: 0.35,
        roughness: 0.65,
      }),
    []
  );
  const candleFlameMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: cFlame.clone(),
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    [cFlame]
  );

  const embersPerCandle = lowPerformance ? 3 : 6;
  const candleEmberGeo = useMemo(() => {
    const total = candleSeeds.length * embersPerCandle;
    const pos = new Float32Array(total * 3);
    const orbit = new Float32Array(total * 4);
    const meta = new Float32Array(total * 4);
    let idx = 0;
    for (let i = 0; i < candleSeeds.length; i++) {
      const s = candleSeeds[i];
      for (let e = 0; e < embersPerCandle; e++) {
        const seed = (i * 31 + e * 17 + 7) * 0.6180339;
        const frac = seed - Math.floor(seed);
        orbit[idx * 4] = s.angle;
        orbit[idx * 4 + 1] = s.radius;
        orbit[idx * 4 + 2] = s.y;
        orbit[idx * 4 + 3] = s.speed;
        meta[idx * 4] = s.bobPhase;
        meta[idx * 4 + 1] = s.scale;
        meta[idx * 4 + 2] = frac;
        meta[idx * 4 + 3] = 0.55 + ((i * 7 + e * 13) % 9) / 10;
        idx++;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aOrbit', new THREE.BufferAttribute(orbit, 4));
    geo.setAttribute('aMeta', new THREE.BufferAttribute(meta, 4));
    return geo;
  }, [candleSeeds, embersPerCandle]);

  const candleEmberMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uSurge: { value: 0 },
          uMotion: { value: 1 },
          uHouseColor: { value: cMote.clone() },
        },
        vertexShader: CANDLE_EMBER_VERT,
        fragmentShader: CANDLE_EMBER_FRAG,
      }),
    [cMote]
  );

  // Set up camera projection & scene fog for Hogwarts scale, restoring cleanly on unmount
  useEffect(() => {
    const persp = camera as THREE.PerspectiveCamera;
    const prevFog = scene.fog;
    const fog = new THREE.FogExp2(initialAtmos.fog, 0.0052);
    fogRef.current = fog;
    scene.fog = fog;

    if (persp.isPerspectiveCamera) {
      persp.fov = 38;
      persp.near = 0.4;
      persp.far = 360;
      persp.updateProjectionMatrix();
    }
    persp.position.set(-28, 22, 74);
    persp.lookAt(0, 7.5, 0);

    return () => {
      scene.fog = prevFog;
      fogRef.current = null;
    };
  }, [camera, scene, initialAtmos]);

  // Dispose scene-local geometries & materials cleanly on unmount (never dispose cached castle!)
  useEffect(() => () => owl.dispose(), [owl]);
  useEffect(() => () => moteGeo.dispose(), [moteGeo]);
  useEffect(() => () => candleEmberGeo.dispose(), [candleEmberGeo]);
  useEffect(() => {
    return () => {
      skyMat.dispose();
      ribbonGeos.forEach((g) => g.dispose());
      ribbonMats.forEach((m) => m.dispose());
      moteMat.dispose();
      candleWaxGeo.dispose();
      candleFlameGeo.dispose();
      candleWaxMat.dispose();
      candleFlameMat.dispose();
      candleEmberMat.dispose();
    };
  }, [
    skyMat,
    ribbonGeos,
    ribbonMats,
    moteMat,
    candleWaxGeo,
    candleFlameGeo,
    candleWaxMat,
    candleFlameMat,
    candleEmberMat,
  ]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = (elapsedRef.current += dt);

    const frame = audioEngine.sample(dt, energy, trackId, isPlaying);
    const reactive = beatSync && !reducedMotion;
    const beatPulse = reactive ? frame.beatPulse : 0;
    const atmos = HOUSE_ATMOS[house.id];
    const k = 1 - Math.exp(-4.3 * dt); // ~700ms crossfade to 95%
    const intensityScale = Math.min(1.35, Math.max(0.35, intensity));

    if (reactive && isPlaying && frame.isBarDownbeat && frame.beatIndex !== lastDownbeatBeatRef.current) {
      lastDownbeatBeatRef.current = frame.beatIndex;
      downbeatSurgeRef.current = 1;
      windowSurgeRef.current = 1;
    }
    downbeatSurgeRef.current *= Math.exp(-2.8 * dt);
    if (downbeatSurgeRef.current < 0.001) downbeatSurgeRef.current = 0;
    windowSurgeRef.current *= Math.exp(-2.3 * dt);
    if (windowSurgeRef.current < 0.001) windowSurgeRef.current = 0;

    const emberSurge = reactive ? downbeatSurgeRef.current * intensityScale : 0;
    const windowSurge = reactive ? windowSurgeRef.current * intensityScale : 0;

    // Smoothly transition house atmosphere colors (zero per-frame allocations)
    cTop.lerp(targetAtmosColors.skyTop, k);
    cHorizon.lerp(targetAtmosColors.skyHorizon, k);
    cBottom.lerp(targetAtmosColors.skyBottom, k);
    cGlow.lerp(targetAtmosColors.glow, k);
    cFog.lerp(targetAtmosColors.fog, k);
    cHemiSky.lerp(targetAtmosColors.hemiSky, k);
    cHemiGround.lerp(targetAtmosColors.hemiGround, k);
    cKey.lerp(targetAtmosColors.key, k);
    cRim.lerp(targetAtmosColors.rim, k);
    cWin.lerp(targetAtmosColors.windowEmissive, k);
    cGh.lerp(targetAtmosColors.greenhouseEmissive, k);
    cRibA.lerp(targetAtmosColors.ribbonA, k);
    cRibB.lerp(targetAtmosColors.ribbonB, k);
    cFlame.lerp(targetAtmosColors.candleFlame, k);
    cMote.lerp(targetAtmosColors.moteColor, k);

    windowBaseRef.current = THREE.MathUtils.lerp(windowBaseRef.current, atmos.windowBaseInt, k);
    greenhouseBaseRef.current = THREE.MathUtils.lerp(greenhouseBaseRef.current, atmos.greenhouseInt, k);

    skyMat.uniforms.uTop.value.copy(cTop);
    skyMat.uniforms.uHorizon.value.copy(cHorizon);
    skyMat.uniforms.uBottom.value.copy(cBottom);
    skyMat.uniforms.uGlow.value.copy(cGlow);
    skyMat.uniforms.uTime.value = t;
    skyMat.uniforms.uSurge.value = emberSurge;

    if (fogRef.current) {
      fogRef.current.color.copy(cFog);
    }
    if (hemiRef.current) {
      hemiRef.current.color.copy(cHemiSky);
      hemiRef.current.groundColor.copy(cHemiGround);
    }
    if (keyRef.current) {
      keyRef.current.color.copy(cKey);
      keyRef.current.intensity = 1.65 + (beatPulse * 0.25 + windowSurge * 0.2) * intensity;
    }
    if (rimRef.current) {
      rimRef.current.color.copy(cRim);
      rimRef.current.intensity = 1.35 + (beatPulse * 0.85 + emberSurge * 0.45) * intensity;
    }

    // Castle materials & ticking Clock Tower hands
    castle.materials.windowGlass.emissive.copy(cWin);
    castle.materials.windowGlass.emissiveIntensity =
      windowBaseRef.current + (beatPulse * 0.55 + windowSurge * 0.95) * intensity;
    castle.materials.greenhouseGlass.emissive.copy(cGh);
    castle.materials.greenhouseGlass.emissiveIntensity =
      greenhouseBaseRef.current + (beatPulse * 0.32 + windowSurge * 0.52) * intensity;
    castle.update(dt, t);

    // Spell energy ribbons
    for (let i = 0; i < ribbonMats.length; i++) {
      const m = ribbonMats[i];
      m.uniforms.uTime.value = t;
      m.uniforms.uBeat.value = beatPulse * intensity;
      m.uniforms.uColorA.value.copy(cRibA);
      m.uniforms.uColorB.value.copy(cRibB);
    }

    // Rising magic motes
    moteMat.uniforms.uTime.value = t;
    moteMat.uniforms.uBeat.value = beatPulse * intensity;
    moteMat.uniforms.uColor.value.copy(cMote);

    // Candle downbeat ember surge
    candleWaxMat.emissiveIntensity = 0.35 + emberSurge * 0.42;
    candleEmberMat.uniforms.uTime.value = t;
    candleEmberMat.uniforms.uSurge.value = emberSurge;
    candleEmberMat.uniforms.uMotion.value = reducedMotion ? 0 : 1;
    tmpEmberHouseRef.current.copy(cMote).lerp(cRim, 0.35);
    candleEmberMat.uniforms.uHouseColor.value.copy(tmpEmberHouseRef.current);

    // Instanced floating enchanted candles
    candleFlameMat.color.copy(cFlame);
    if (candlesWaxRef.current && candlesFlameRef.current) {
      for (let i = 0; i < candleSeeds.length; i++) {
        const s = candleSeeds[i];
        const a = s.angle + (reducedMotion ? 0 : t * s.speed);
        const bob = reducedMotion ? 0 : Math.sin(t * 1.45 + s.bobPhase) * 0.75;
        const cx = Math.cos(a) * s.radius;
        const cz = Math.sin(a) * s.radius;
        const cy = s.y + bob;

        dummy.position.set(cx, cy, cz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(s.scale);
        dummy.updateMatrix();
        candlesWaxRef.current.setMatrixAt(i, dummy.matrix);

        const flick = 0.85 + 0.15 * Math.sin(t * 9.5 + s.bobPhase * 2.1) + beatPulse * 0.3 + emberSurge * 0.28;
        dummy.position.set(cx, cy + 1.0 * s.scale, cz);
        dummy.scale.set(s.scale * flick, s.scale * (0.95 + flick * 0.2), s.scale * flick);
        dummy.updateMatrix();
        candlesFlameRef.current.setMatrixAt(i, dummy.matrix);
      }
      candlesWaxRef.current.instanceMatrix.needsUpdate = true;
      candlesFlameRef.current.instanceMatrix.needsUpdate = true;
    }

    // Flying Snowy Owl (Hedwig) circling high around the spires
    if (!reducedMotion) {
      const owlT = t * 0.28;
      const ox = Math.sin(owlT) * 28;
      const oz = Math.cos(owlT * 0.5) * 18 + 2;
      const oy = 18 + Math.sin(owlT * 2.0) * 3.8;
      const nx = Math.sin(owlT + 0.04) * 28;
      const nz = Math.cos((owlT + 0.04) * 0.5) * 18 + 2;
      const ny = 18 + Math.sin((owlT + 0.04) * 2.0) * 3.8;
      owl.root.position.set(ox, oy, oz);
      owl.root.lookAt(nx, ny, nz);
      const bank = Math.sin(owlT) * 0.28;
      owl.root.rotateZ(bank);
      const flap = Math.sin(t * 6.2) * 0.56;
      owl.leftWing.rotation.z = flap;
      owl.rightWing.rotation.z = -flap;
    }

    // Smooth majestic cinematic orbit around Hogwarts Castle
    if (reducedMotion) {
      camera.position.set(-26, 20, 72);
    } else {
      orbitRef.current += dt * (isPlaying ? 0.085 : 0.032);
      const ang = -0.38 + Math.sin(orbitRef.current) * 0.65;
      const dist = 70 + Math.cos(orbitRef.current * 0.7) * 6;
      const camY = 19 + Math.sin(orbitRef.current * 0.85) * 5.2;
      camera.position.set(Math.sin(ang) * dist, camY, Math.cos(ang) * dist);
    }
    camera.lookAt(0, 7.2, 0);
  });

  return (
    <group>
      {/* Dynamic Starry Sky Dome */}
      <mesh material={skyMat}>
        <sphereGeometry args={[190, 24, 16]} />
      </mesh>

      {/* Atmospheric Multi-Light Rig */}
      <hemisphereLight ref={hemiRef} args={[initialAtmos.hemiSky, initialAtmos.hemiGround, 0.72]} />
      <directionalLight ref={keyRef} position={[34, 48, 38]} intensity={1.7} color={initialAtmos.key} />
      <directionalLight ref={rimRef} position={[-38, 28, -32]} intensity={1.4} color={initialAtmos.rim} />
      <directionalLight position={[-18, 12, 34]} intensity={0.45} color="#dbe4f0" />

      {/* Cached 3D Hogwarts Castle */}
      <group position={[0, -4.5, 0]}>
        <primitive object={castle.rootGroup} />

        {/* 3D Flowing Magical Spell Ribbons Around the Spires */}
        {ribbonGeos.map((geo, idx) => (
          <mesh key={idx} geometry={geo} material={ribbonMats[idx]} />
        ))}

        {/* Instanced Floating Enchanted Candles (2 draw calls total) */}
        <instancedMesh
          ref={candlesWaxRef}
          args={[candleWaxGeo, candleWaxMat, candleCount]}
          frustumCulled={false}
        />
        <instancedMesh
          ref={candlesFlameRef}
          args={[candleFlameGeo, candleFlameMat, candleCount]}
          frustumCulled={false}
        />

        {/* Downbeat Golden / House-Colored Candle Ember Surge */}
        <points geometry={candleEmberGeo} material={candleEmberMat} frustumCulled={false} />

        {/* GPU Magical Motes / Embers */}
        <points geometry={moteGeo} material={moteMat} frustumCulled={false} />

        {/* Flying Snowy Owl (Hedwig) */}
        <primitive object={owl.root} />
      </group>
    </group>
  );
}
