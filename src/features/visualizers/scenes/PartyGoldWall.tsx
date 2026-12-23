import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { ArtworkPalette } from '@/types/cleflyric';
import { getSongThemeProfile } from '@/utils/songThemeProfile';
import { samplePartyAudio } from './choreo';

interface PrismProps {
  palette?: ArtworkPalette;
  intensity: number;
  isPlaying: boolean;
  reducedMotion: boolean;
  lowPerformance: boolean;
  beatSync?: boolean;
  trackId?: string;
}

const RADIUS = 5.2;
const SEG_LEN = 3.6;
const SEG_COUNT = 18;
const TUNNEL_LEN = SEG_LEN * SEG_COUNT;

function boostColor(hex: string, fallback: string): THREE.Color {
  const c = new THREE.Color(hex || fallback);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, Math.max(hsl.s, 0.92), Math.min(Math.max(hsl.l, 0.52), 0.62));
  return c;
}

/**
 * Generates a pure channel-separated shattered mirror glass texture:
 * R = pure Shard Set A (no G bleed), G = pure Shard Set B (no R bleed),
 * B = razor-sharp diamond edge glints & specular facet highlights.
 */
function createPrismGlassTexture(): THREE.CanvasTexture {
  const S = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  let seed = 4219;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, S, S);

  // Additive RGB drawing keeps R, G, and B channels 100% pure & razor sharp
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 380; i++) {
    const cx = rnd() * S;
    const cy = rnd() * S;
    const w = 16 + rnd() * 72;
    const h = 48 + rnd() * 170;
    const ang = (rnd() - 0.5) * 1.1 + (i % 2 === 0 ? 0.42 : -0.42);
    const isA = i % 2 === 0;
    const bright = 0.42 + rnd() * 0.58;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);

    const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    if (isA) {
      g.addColorStop(0, `rgba(255,0,0,${bright})`);
      g.addColorStop(0.55, `rgba(210,0,0,${bright * 0.85})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
    } else {
      g.addColorStop(0, `rgba(0,255,0,${bright})`);
      g.addColorStop(0.55, `rgba(0,210,0,${bright * 0.85})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-w * 0.42, -h * 0.5);
    ctx.lineTo(w * 0.5, -h * 0.35);
    ctx.lineTo(w * 0.36, h * 0.5);
    ctx.lineTo(-w * 0.5, h * 0.3);
    ctx.closePath();
    ctx.fill();

    // Pure blue channel = crisp diamond facet specular edge
    ctx.strokeStyle = `rgba(0,0,255,${0.38 + rnd() * 0.62})`;
    ctx.lineWidth = 1.4 + rnd() * 2.0;
    ctx.stroke();

    ctx.restore();
  }

  // Layer 2: Obsidian shattered-mirror blackout veins for ultra-high glossy contrast
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#000000';
  for (let i = 0; i < 145; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 10 + rnd() * 32;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rnd() * Math.PI);
    ctx.beginPath();
    ctx.moveTo(-r * 1.4, -r * 0.35);
    ctx.lineTo(-r * 0.2, -r * 0.7);
    ctx.lineTo(r * 1.2, -r * 0.2);
    ctx.lineTo(r * 0.9, r * 0.65);
    ctx.lineTo(-r * 0.5, r * 0.45);
    ctx.lineTo(-r * 1.5, r * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Layer 3: Sharp dark architectural truss shadow lines etched into each wall
  ctx.strokeStyle = 'rgba(0,0,0,0.92)';
  ctx.lineWidth = 6;
  for (let y = 0; y <= S; y += S / 4) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(S, y);
    ctx.stroke();
  }
  ctx.lineWidth = 4;
  for (let x = 0; x <= S; x += S / 2) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, S);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function triangleVerts(radius: number): [THREE.Vector3, THREE.Vector3, THREE.Vector3] {
  const a0 = Math.PI / 2; // Apex straight up
  const a1 = a0 + (Math.PI * 2) / 3;
  const a2 = a0 + (Math.PI * 4) / 3;
  return [
    new THREE.Vector3(Math.cos(a0) * radius, Math.sin(a0) * radius, 0),
    new THREE.Vector3(Math.cos(a1) * radius, Math.sin(a1) * radius, 0),
    new THREE.Vector3(Math.cos(a2) * radius, Math.sin(a2) * radius, 0),
  ];
}

function createWallMeshGeometry(radius: number, length: number, sideIndex: number): THREE.BufferGeometry {
  const verts = triangleVerts(radius);
  const vA = verts[sideIndex];
  const vB = verts[(sideIndex + 1) % 3];
  const edge = new THREE.Vector3().subVectors(vB, vA);
  const width = edge.length();
  const mid = new THREE.Vector3().addVectors(vA, vB).multiplyScalar(0.5);
  const angle = Math.atan2(edge.y, edge.x);

  const g = new THREE.PlaneGeometry(width, length, 1, 1);
  // Plane starts in XY facing +Z; tilt flat along Z axis
  g.rotateX(-Math.PI / 2);
  g.rotateZ(angle);
  g.translate(mid.x, mid.y, -length / 2);
  return g;
}

function createTriangleFrameGeo(radius: number, tube: number): THREE.TubeGeometry {
  const verts = triangleVerts(radius);
  const path = new THREE.CurvePath<THREE.Vector3>();
  path.add(new THREE.LineCurve3(verts[0], verts[1]));
  path.add(new THREE.LineCurve3(verts[1], verts[2]));
  path.add(new THREE.LineCurve3(verts[2], verts[0]));
  return new THREE.TubeGeometry(path, 3, tube, 6, true);
}

/**
 * True 3D realistic equilateral triangular prism corridor with shattered stained-glass
 * mirror walls, heavy dark steel struts, glowing neon corner rails, nested frames,
 * continuous 360° rotation, and full theme blending.
 */
export function PartyGoldWall({
  palette,
  intensity,
  isPlaying,
  reducedMotion,
  lowPerformance,
  beatSync = true,
  trackId,
}: PrismProps) {
  const { camera } = useThree();
  const tunnelGroupRef = useRef<THREE.Group>(null);
  const ringsGroupRef = useRef<THREE.Group>(null);
  const railMatsRef = useRef<THREE.MeshBasicMaterial[]>([]);
  const apexMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const steelInstRef = useRef<THREE.InstancedMesh>(null);
  const neonInstRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tmpColor = useMemo(() => new THREE.Color(), []);
  const activeSegCount = lowPerformance ? 12 : SEG_COUNT;

  const rollRef = useRef(0);
  const travelRef = useRef(0);
  const beatAge = useRef(1);
  const flickerRef = useRef(0);

  const themePreset = useCleflyricStore((s) => s.settings.themePreset);
  const mood = useCleflyricStore((s) => s.vibe.mood);
  const vibeEnergy = useCleflyricStore((s) => s.vibe.energy);
  const profile = useMemo(() => getSongThemeProfile(trackId, vibeEnergy), [trackId, vibeEnergy]);

  const [targetA, targetB, targetCore] = useMemo<[THREE.Color, THREE.Color, THREE.Color]>(() => {
    if (themePreset === 'red-black') {
      return [
        new THREE.Color('#ff0033'),
        new THREE.Color('#ff4800'),
        new THREE.Color('#fff2f5'),
      ];
    }
    if (themePreset === 'party-prism') {
      return [
        new THREE.Color('#ff0055'),
        new THREE.Color('#00f0ff'),
        new THREE.Color('#ffffff'),
      ];
    }
    if (themePreset === 'auto') {
      if (mood === 'pop-party') {
        return profile.seed % 3 === 0
          ? [new THREE.Color('#ff0055'), new THREE.Color('#00f0ff'), new THREE.Color('#ffffff')]
          : [new THREE.Color('#ff0033'), new THREE.Color('#ff5200'), new THREE.Color('#fff0f3')];
      }
      if (mood === 'romantic') {
        return [
          new THREE.Color('#ff2e7a'),
          new THREE.Color('#b44cff'),
          new THREE.Color('#fff2f8'),
        ];
      }
      if (mood === 'sad') {
        return [
          new THREE.Color('#38e8ff'),
          new THREE.Color('#4f6bff'),
          new THREE.Color('#eef7ff'),
        ];
      }
    }
    return [
      boostColor(palette?.primary || '#ff0055', '#ff0055'),
      boostColor(palette?.accent || '#00f0ff', '#00f0ff'),
      new THREE.Color('#ffffff'),
    ];
  }, [themePreset, mood, profile.seed, palette]);

  const curARef = useRef(targetA.clone());
  const curBRef = useRef(targetB.clone());

  const glassTex = useMemo(() => createPrismGlassTexture(), []);
  useEffect(() => () => glassTex.dispose(), [glassTex]);

  const wallGeos = useMemo(
    () => [0, 1, 2].map((i) => createWallMeshGeometry(RADIUS, TUNNEL_LEN, i)),
    []
  );
  useEffect(() => () => wallGeos.forEach((g) => g.dispose()), [wallGeos]);

  const steelFrameGeo = useMemo(() => createTriangleFrameGeo(RADIUS - 0.04, 0.085), []);
  const neonFrameGeo = useMemo(() => createTriangleFrameGeo(RADIUS - 0.14, 0.032), []);
  useEffect(
    () => () => {
      steelFrameGeo.dispose();
      neonFrameGeo.dispose();
    },
    [steelFrameGeo, neonFrameGeo]
  );

  // 3 heavy dark steel corner struts + 3 razor-sharp neon corner LED tubes
  const cornerVerts = useMemo(() => triangleVerts(RADIUS - 0.06), []);
  const railGeo = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.045, 0.045, TUNNEL_LEN, 8);
    g.rotateX(Math.PI / 2);
    g.translate(0, 0, -TUNNEL_LEN / 2);
    return g;
  }, []);
  const steelRailGeo = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.11, 0.11, TUNNEL_LEN, 8);
    g.rotateX(Math.PI / 2);
    g.translate(0, 0, -TUNNEL_LEN / 2);
    return g;
  }, []);
  useEffect(
    () => () => {
      railGeo.dispose();
      steelRailGeo.dispose();
    },
    [railGeo, steelRailGeo]
  );

  // Custom emissive shattered-glass mirror shader scrolled seamlessly along the 3D walls
  const wallMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTex: { value: glassTex },
          uScroll: { value: 0 },
          uPulse: { value: 0 },
          uColA: { value: new THREE.Color('#ff2244') },
          uColB: { value: new THREE.Color('#00e5ff') },
          uCore: { value: new THREE.Color('#ffffff') },
        },
        side: THREE.DoubleSide,
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying float vDist;
          void main() {
            vUv = uv;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vDist = -mv.z;
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D uTex;
          uniform float uScroll;
          uniform float uPulse;
          uniform vec3 uColA;
          uniform vec3 uColB;
          uniform vec3 uCore;
          varying vec2 vUv;
          varying float vDist;

          void main() {
            vec2 uv = vec2(vUv.x * 1.15, vUv.y * 8.5 + uScroll);
            vec3 t = texture2D(uTex, uv).rgb;
            vec3 t2 = texture2D(uTex, vec2(1.0 - uv.x, uv.y * 0.65 - uScroll * 0.35)).rgb;

            // Pure channel-separated glass shard masks (zero muddy color mixing)
            float maskA = clamp(max(t.r, t2.r * 0.4), 0.0, 1.0);
            float maskB = clamp(max(t.g, t2.g * 0.4), 0.0, 1.0);
            float glint = pow(clamp(max(t.b, t2.b * 0.5), 0.0, 1.0), 1.3);

            // Dominant-winner sharpen so A and B stay vivid & jewel-like instead of muddy brown
            float domA = maskA * smoothstep(0.05, 0.42, maskA - maskB * 0.35);
            float domB = maskB * smoothstep(0.05, 0.42, maskB - maskA * 0.35);

            // Liquid-chrome specular gloss sweep down the prism walls
            float sheen1 = pow(max(0.0, sin(vUv.x * 6.2831 + vUv.y * 14.0 - uScroll * 1.8)), 10.0);
            float sheen2 = pow(max(0.0, sin(vUv.x * 12.566 - vUv.y * 9.0 + uScroll * 1.1)), 14.0);
            float mirrorGloss = (sheen1 * 0.85 + sheen2 * 0.65) * (maskA + maskB + glint * 0.6);

            vec3 col = uColA * domA * 1.05 + uColB * domB * 1.05;
            // Subtle crisp crystal edge glints & silky gloss sheen (never whites out the design)
            col += uCore * glint * (0.28 + uPulse * 0.16);
            col += uCore * mirrorGloss * (0.2 + uPulse * 0.12);
            col *= (0.86 + uPulse * 0.18);

            // Subtle crisp fog fade near vanishing point without washing out blacks
            float fog = smoothstep(74.0, 6.0, vDist);
            col *= fog;

            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    [glassTex]
  );
  useEffect(() => () => wallMat.dispose(), [wallMat]);

  useLayoutEffect(() => {
    const c = camera as THREE.PerspectiveCamera;
    c.position.set(0, 0, 1.2);
    c.lookAt(0, 0, -40);
    c.fov = 78;
    c.far = 140;
    c.updateProjectionMatrix();
  }, [camera]);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = clock.elapsedTime;
    const sample = samplePartyAudio(dt, intensity, trackId, isPlaying, beatSync, reducedMotion, vibeEnergy);
    const moving = isPlaying && !reducedMotion;

    const curA = curARef.current;
    const curB = curBRef.current;
    const ck = Math.min(1, dt * 3.5);
    curA.lerp(targetA, ck);
    curB.lerp(targetB, ck);

    if (sample.beatActive && sample.beatHit) {
      beatAge.current = 0;
      flickerRef.current = (sample.isBarDownbeat ? 0.35 : 0.2) * sample.strobeScale;
    } else {
      beatAge.current += dt;
    }
    flickerRef.current *= Math.exp(-dt * 8);

    // Gentle smooth beat pulse (softened on low-energy tracks, zero when !beatActive)
    const pulse = sample.beatActive
      ? Math.min(0.45, sample.beatPulse * 0.25 * (0.45 + 0.55 * sample.energyNorm) + flickerRef.current)
      : 0;

    const bpmScale = Math.max(0.7, Math.min(1.5, sample.bpm / 116));

    // Continuous 360° prism cathedral rotation (smooth cruising when !beatSync)
    const spinSpeed = reducedMotion
      ? 0
      : !isPlaying
        ? 0.12
        : sample.beatActive
          ? (0.34 + sample.bass * 0.22) * bpmScale
          : 0.34 * bpmScale;
    rollRef.current = (rollRef.current + dt * spinSpeed) % (Math.PI * 2);

    // Seamless forward rush through the infinite 3D corridor (smooth cruising when !beatSync)
    const flySpeed = reducedMotion
      ? 1.2
      : !isPlaying
        ? 2.5
        : sample.beatActive
          ? (9 + sample.bass * 9 + sample.beatPulse * 6) * bpmScale
          : 9.5 * bpmScale;
    travelRef.current = (travelRef.current + dt * flySpeed) % SEG_LEN;

    if (tunnelGroupRef.current) {
      tunnelGroupRef.current.rotation.z = rollRef.current;
    }
    if (ringsGroupRef.current) {
      ringsGroupRef.current.position.z = travelRef.current;
    }

    // Scroll stained-glass mirror shader at matching speed
    wallMat.uniforms.uScroll.value = (wallMat.uniforms.uScroll.value + dt * flySpeed * 0.11) % 100;
    wallMat.uniforms.uPulse.value = pulse * (0.75 + 0.25 * intensity);
    wallMat.uniforms.uColA.value.copy(curA);
    wallMat.uniforms.uColB.value.copy(curB);
    wallMat.uniforms.uCore.value.copy(targetCore);

    // Crisp instanced neon triangle frames (1 draw call instead of 48!)
    const nInst = neonInstRef.current;
    if (nInst) {
      const boost = 0.92 + pulse * 0.42;
      for (let i = 0; i < activeSegCount; i++) {
        tmpColor.copy(i % 2 === 0 ? curA : curB).lerp(targetCore, 0.16).multiplyScalar(boost);
        nInst.setColorAt(i, tmpColor);
      }
      if (nInst.instanceColor) nInst.instanceColor.needsUpdate = true;
    }

    // Crisp corner neon LED rails
    railMatsRef.current.forEach((mat, i) => {
      if (!mat) return;
      const col = i === 0 ? curB : i === 1 ? curA : targetCore;
      mat.color.copy(col).lerp(targetCore, 0.2).multiplyScalar(1.22 + pulse * 0.42);
    });

    if (apexMatRef.current) {
      apexMatRef.current.color.copy(targetCore).multiplyScalar(1.35 + pulse * 0.5);
    }

    // Subtle dynamic FOV punch on beats (disabled when !beatActive)
    const cam = camera as THREE.PerspectiveCamera;
    const targetFov = 78 + (sample.beatActive ? sample.beatPulse * 4.5 + sample.bass * 3.5 : 0);
    if (Math.abs(cam.fov - targetFov) > 0.05) {
      cam.fov += (targetFov - cam.fov) * Math.min(1, dt * 11);
      cam.updateProjectionMatrix();
    }
    cam.position.x = moving ? Math.sin(t * 0.3) * 0.14 : reducedMotion ? 0 : Math.sin(t * 0.18) * 0.06;
    cam.position.y = moving ? Math.cos(t * 0.24) * 0.12 : reducedMotion ? 0 : Math.cos(t * 0.14) * 0.05;
  });

  useLayoutEffect(() => {
    const s = steelInstRef.current;
    const n = neonInstRef.current;
    if (!s || !n) return;
    for (let i = 0; i < activeSegCount; i++) {
      dummy.position.set(0, 0, -i * SEG_LEN);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      s.setMatrixAt(i, dummy.matrix);
      n.setMatrixAt(i, dummy.matrix);
      n.setColorAt(i, i % 2 === 0 ? targetA : targetB);
    }
    s.instanceMatrix.needsUpdate = true;
    n.instanceMatrix.needsUpdate = true;
    if (n.instanceColor) n.instanceColor.needsUpdate = true;
  }, [activeSegCount, dummy, targetA, targetB]);

  return (
    <>
      <color attach="background" args={['#010104']} />
      <fog attach="fog" args={['#020107', 22, 74]} />

      <group ref={tunnelGroupRef}>
        {/* 3 Real 3D Shattered Stained-Glass Prism Mirror Walls */}
        {wallGeos.map((geo, i) => (
          <mesh key={`wall-${i}`} geometry={geo} material={wallMat} />
        ))}

        {/* 3 Heavy Dark Steel Structural Corner Struts + Blazing Neon Corner LED Rails */}
        {cornerVerts.map((v, i) => (
          <group key={`corner-${i}`} position={[v.x, v.y, 0]}>
            <mesh geometry={steelRailGeo}>
              <meshBasicMaterial color="#06060b" />
            </mesh>
            <mesh geometry={railGeo} position={[v.x * -0.02, v.y * -0.02, 0]}>
              <meshBasicMaterial
                ref={(el) => {
                  if (el) railMatsRef.current[i] = el;
                }}
                toneMapped={false}
              />
            </mesh>
          </group>
        ))}

        {/* Infinite Scrolling Nested Steel Truss + Glowing Neon Triangle Frames (Instanced = 2 draw calls) */}
        <group ref={ringsGroupRef}>
          <instancedMesh
            ref={steelInstRef}
            args={[steelFrameGeo, undefined, activeSegCount]}
            frustumCulled={false}
          >
            <meshBasicMaterial color="#05050a" />
          </instancedMesh>
          <instancedMesh
            ref={neonInstRef}
            args={[neonFrameGeo, undefined, activeSegCount]}
            frustumCulled={false}
          >
            <meshBasicMaterial toneMapped={false} />
          </instancedMesh>
        </group>

        {/* Blazing Triangular Portal Core at Vanishing Point */}
        <mesh position={[0, 0, -TUNNEL_LEN + 4]}>
          <circleGeometry args={[1.35, 3]} />
          <meshBasicMaterial ref={apexMatRef} color="#ffffff" toneMapped={false} />
        </mesh>
      </group>
    </>
  );
}
