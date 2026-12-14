import re, shutil, sys

path = sys.argv[1]
s = open(path, encoding='utf-8').read()

def sub(a, b):
    """Replace one match, ignoring indentation and line endings."""
    global s
    rx = r'\s+'.join(map(re.escape, a.split()))
    s, c = re.subn(rx, lambda m: b, s)
    if c != 1:
        sys.exit(f'Nothing changed. Expected 1 match, found {c}: {a[:70]}')

sub("import * as THREE from 'three';", "import * as THREE from 'three';\nimport { Bloom, EffectComposer, Noise, Vignette } from '@react-three/postprocessing';")

# Colour space: identical with or without post-processing
sub("gl_FragColor = vec4(pow(aces(col), vec3(0.4545)), 1.0);", "gl_FragColor = vec4(aces(col), 1.0);\n  #include <colorspace_fragment>")
sub("gl_FragColor = vec4(pow(col, vec3(0.4545)), 1.0);", "gl_FragColor = vec4(col, 1.0);\n  #include <colorspace_fragment>")
sub("gl_FragColor = vec4(rgb, alpha);", "gl_FragColor = vec4(pow(rgb, vec3(2.2)), alpha);\n  #include <colorspace_fragment>")
sub("gl_FragColor = vec4(uColor * 1.4, alpha);", "gl_FragColor = vec4(pow(uColor * 1.15, vec3(2.2)), alpha);\n  #include <colorspace_fragment>")

# Core: thin-film iridescence and two long studio strip lights
sub("col *= 0.88 + uBeat * 0.28 + uBass * 0.22;", """vec3 film = 0.5 + 0.5 * cos(6.2831853 * (ndv * 1.4 + r.y * 0.25 + vec3(0.0, 0.33, 0.67)));
  col += film * mix(uC1, uC2, ndv) * pow(1.0 - ndv, 1.6) * 0.7;
  float stripA = smoothstep(0.05, 0.0, abs(r.x - 0.55)) * smoothstep(-0.1, 0.5, r.y);
  float stripB = smoothstep(0.025, 0.0, abs(r.x + 0.68)) * smoothstep(-0.3, 0.4, r.y);
  col += vec3(0.95, 0.97, 1.0) * (stripA * 0.9 + stripB * 0.55);
  col *= 0.86 + uBeat * 0.18 + uBass * 0.16;""")

# Finer jewellery: true wire cage, hairline rings
sub("transparent opacity={0.1} depthWrite={false}", "wireframe\n            transparent\n            opacity={0.07}\n            depthWrite={false}")
sub("args={[2.15 + i * 0.35, 0.016, 12, 160]}", "args={[2.15 + i * 0.35, 0.007, 12, 220]}")

# Less clutter: drop the third spectrum ring, halve lasers and shards
sub("""<RadialBars audio={audio} cols={cols} count={lowPerformance ? 72 : 120} radius={4.1}
      width={0.07} maxH={0.7} bandStart={16} bandSpan={48} reflectionOpacity={0.12} />""", "")
sub("count={lowPerformance ? 56 : 96}", "count={lowPerformance ? 72 : 144}")
sub("width={0.12}", "width={0.055}")
sub("count={lowPerformance ? 6 : 12}", "count={lowPerformance ? 4 : 6}")
sub("count={lowPerformance ? 14 : 30}", "count={lowPerformance ? 8 : 14}")
sub("new THREE.Color('#ff6fd0')", "new THREE.Color('#ffffff')")
sub("new THREE.Color('#7ff3ff')", "new THREE.Color('#9fb4ff')")

# Cinematic camera: slow drift, mouse parallax, eased
sub("useFrame(({ clock }) => { const t = clock.elapsedTime; camera.position.set(", """useFrame(({ clock, pointer }, delta) => {
    const t = clock.elapsedTime;
    const k = 1 - Math.exp(-Math.min(delta, 0.05) * 3);
    const goal = new THREE.Vector3(""")
sub("Math.sin(t * 0.15) * 1.4 * move,", "Math.sin(t * 0.09) * 1.6 * move + pointer.x * 0.9 * move,")
sub("2.6 + Math.sin(t * 0.11) * 0.25 * move,", "2.3 + Math.sin(t * 0.07) * 0.3 * move + pointer.y * 0.5 * move,")
sub("11.8 - audio.current.beat * 0.1 * move, ); camera.lookAt(0, 0.35, 0);", """11.4 - audio.current.beat * 0.18 * move,
    );
    camera.position.lerp(goal, k);
    camera.lookAt(0, 0.45, 0);""")

# Lens finish (skipped in low-performance mode)
sub("<Stardust audio={audio} count={lowPerformance ? 120 : 280} move={move} />", """<Stardust audio={audio} count={lowPerformance ? 120 : 280} move={move} />

      {!lowPerformance && (
        <EffectComposer multisampling={4}>
          <Bloom mipmapBlur intensity={reducedMotion ? 0.5 : 0.95} luminanceThreshold={0.32} luminanceSmoothing={0.2} radius={0.75} />
          <Vignette offset={0.22} darkness={0.78} />
          <Noise premultiply opacity={0.35} />
        </EffectComposer>
      )}""")

shutil.copy(path, path + '.bak')
open(path, 'w', encoding='utf-8').write(s)
print('Upgraded. Backup at', path + '.bak')
