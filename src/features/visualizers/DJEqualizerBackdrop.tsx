import { useEffect, useRef } from 'react';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { audioEngine } from '@/utils/audioAnalyser';

interface Props {
  isPlaying: boolean;
  strobe?: boolean;
}

const COLS_PER_SIDE = 22;
const ROWS = 20;

interface Spark {
  x: number;
  y: number;
  r: number;
  speed: number;
  phase: number;
  bokeh: boolean;
}

function makeSparks(count: number): Spark[] {
  const out: Spark[] = [];
  for (let i = 0; i < count; i++) {
    out.push({
      x: Math.random(),
      y: Math.random() * 0.72,
      r: i % 5 === 0 ? 4 + Math.random() * 14 : 1 + Math.random() * 2.2,
      speed: 0.008 + Math.random() * 0.018,
      phase: Math.random() * Math.PI * 2,
      bokeh: i % 5 === 0,
    });
  }
  return out;
}

function rowColor(rowFrac: number, alpha = 1): string {
  // Exact cyan -> royal blue -> violet -> hot magenta ramp matching the reference image
  const t = Math.max(0, Math.min(1, rowFrac));
  let r: number;
  let g: number;
  let b: number;
  if (t < 0.35) {
    const k = t / 0.35;
    r = Math.round(14 + k * 42);
    g = Math.round(215 - k * 85);
    b = 255;
  } else if (t < 0.7) {
    const k = (t - 0.35) / 0.35;
    r = Math.round(56 + k * 148);
    g = Math.round(130 - k * 90);
    b = Math.round(255 - k * 5);
  } else {
    const k = (t - 0.7) / 0.3;
    r = Math.round(204 + k * 51);
    g = Math.round(40 + k * 25);
    b = Math.round(250 - k * 20);
  }
  return `rgba(${r},${g},${b},${alpha})`;
}

export function DJEqualizerBackdrop({ isPlaying, strobe = false }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const performanceMode = useCleflyricStore((s) => s.settings.performanceMode);
  const reducedMotion = useCleflyricStore((s) => s.settings.reducedMotion);
  const animationIntensity = useCleflyricStore((s) => s.settings.animationIntensity);
  const metadataReactivity = useCleflyricStore((s) => s.settings.metadataReactivity);
  const effectiveIntensity = reducedMotion ? 0 : animationIntensity * (metadataReactivity === 'calm' ? 0.6 : 1);
  const liveRef = useRef({ isPlaying, strobe, performanceMode, reducedMotion, effectiveIntensity });
  liveRef.current = { isPlaying, strobe, performanceMode, reducedMotion, effectiveIntensity };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const heights = new Float32Array(COLS_PER_SIDE);
    const sparks = makeSparks(performanceMode === 'low' ? 16 : performanceMode === 'balanced' ? 28 : 48);
    let rafId = 0;
    let last = performance.now();
    let elapsed = 0;
    let hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';

    const resize = () => {
      const { performanceMode: mode } = liveRef.current;
      const cap = mode === 'low' ? 1 : mode === 'balanced' ? 1.25 : 1.5;
      const dpr = Math.min(window.devicePixelRatio || 1, cap);
      const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    const startLoop = () => {
      if (!rafId && !hidden) {
        last = performance.now();
        rafId = requestAnimationFrame(frame);
      }
    };
    const onVisibility = () => {
      hidden = document.visibilityState === 'hidden';
      if (hidden && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      } else {
        startLoop();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    const drawQuad = (
      x0: number,
      y0t: number,
      y0b: number,
      x1: number,
      y1t: number,
      y1b: number,
      fill: string
    ) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(x0, y0t);
      ctx.lineTo(x1, y1t);
      ctx.lineTo(x1, y1b);
      ctx.lineTo(x0, y0b);
      ctx.closePath();
      ctx.fill();
    };

    const frame = (now: number) => {
      rafId = 0;
      if (hidden) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const { isPlaying: playing, strobe: strobeOn, reducedMotion: still, effectiveIntensity: intensity } = liveRef.current;
      elapsed += still ? 0 : dt * Math.max(0.25, intensity);

      const sample = audioEngine.sample(dt, 1, undefined, playing && !still);
      const bands = sample.bands;

      const w = canvas.width;
      const h = canvas.height;
      const cx = w * 0.5;
      const horizonY = h * 0.78;
      const halfW = w * 0.52;

      // Update smoothed column heights with frame-rate-independent exponential damping
      for (let i = 0; i < COLS_PER_SIDE; i++) {
        // i=0 center corner -> i=COLS_PER_SIDE-1 outer wing
        const bIdx = Math.min(
          bands.length - 1,
          Math.floor(((COLS_PER_SIDE - 1 - i) / COLS_PER_SIDE) * (bands.length * 0.72))
        );
        const raw = playing && !still ? (bands[bIdx] ?? 0) / 255 : 0.18 + 0.08 * Math.sin(elapsed * 1.4 + i * 0.5);
        const target = Math.max(0.16, Math.min(0.95, raw * (0.65 + 0.55 * intensity) + 0.14 * (i / COLS_PER_SIDE)));
        const rate = target > heights[i] ? 16 : 6;
        heights[i] += (target - heights[i]) * (1 - Math.exp(-dt * rate));
      }

      // 1. Deep cobalt-midnight sky backdrop
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#01040f');
      bg.addColorStop(0.55, '#041236');
      bg.addColorStop(0.78, '#08205a');
      bg.addColorStop(1, '#020716');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // 2. Center vertical electric blue light beam rising from V-corner
      const beamW = w * (0.045 + sample.bass * 0.02);
      const beam = ctx.createLinearGradient(cx - beamW, 0, cx + beamW, 0);
      beam.addColorStop(0, 'rgba(30,110,255,0)');
      beam.addColorStop(0.5, `rgba(90,185,255,${0.28 + sample.beatPulse * 0.25})`);
      beam.addColorStop(1, 'rgba(30,110,255,0)');
      ctx.fillStyle = beam;
      ctx.fillRect(cx - beamW, h * 0.12, beamW * 2, horizonY - h * 0.12);

      // 3. Diagonal stage light streaks
      const streakAlpha = 0.18 + sample.bass * 0.22 + (strobeOn && sample.beatPulse > 0.5 ? 0.2 : 0);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const side of [-1, 1]) {
        const g = ctx.createLinearGradient(cx + side * w * 0.28, horizonY, cx + side * w * 0.16, h * 0.36);
        g.addColorStop(0, `rgba(110,235,255,${streakAlpha})`);
        g.addColorStop(1, 'rgba(110,235,255,0)');
        ctx.strokeStyle = g;
        ctx.lineWidth = Math.max(2, w * 0.004);
        ctx.beginPath();
        ctx.moveTo(cx + side * w * 0.28, horizonY);
        ctx.lineTo(cx + side * w * 0.16, h * 0.36);
        ctx.stroke();
      }
      ctx.restore();

      // 4. Floating bokeh & sparkling stars
      for (const s of sparks) {
        const sy = ((s.y - elapsed * s.speed * 0.25) % 0.72 + 0.72) % 0.72;
        const twinkle = 0.45 + 0.55 * Math.sin(elapsed * 2.6 + s.phase);
        const sx = s.x * w;
        const py = sy * h;
        const rad = s.r * (w / 1280);
        if (s.bokeh) {
          const rg = ctx.createRadialGradient(sx, py, 0, sx, py, rad * 2.2);
          rg.addColorStop(0, `rgba(60,150,255,${0.22 * twinkle})`);
          rg.addColorStop(1, 'rgba(60,150,255,0)');
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.arc(sx, py, rad * 2.2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = `rgba(155,220,255,${0.75 * twinkle})`;
          ctx.beginPath();
          ctx.arc(sx, py, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 5. Symmetrical perspective V-shaped LED equalizer walls + mirror reflection
      for (const side of [-1, 1]) {
        for (let c = 0; c < COLS_PER_SIDE; c++) {
          const u0 = c / COLS_PER_SIDE;
          const u1 = (c + 0.84) / COLS_PER_SIDE;

          // Non-linear perspective spacing (tighter near center corner, wider at edges)
          const p0 = Math.pow(u0, 1.38);
          const p1 = Math.pow(u1, 1.38);
          const x0 = cx + side * p0 * halfW;
          const x1 = cx + side * p1 * halfW;

          // Wall height grows toward outer screen edges
          const colMaxH0 = h * (0.28 + p0 * 0.52);
          const colMaxH1 = h * (0.28 + p1 * 0.52);
          const floorDrop0 = p0 * h * 0.24;
          const floorDrop1 = p1 * h * 0.24;
          const base0 = horizonY + floorDrop0;
          const base1 = horizonY + floorDrop1;

          const litRows = Math.round(heights[c] * ROWS);

          for (let r = 0; r < ROWS; r++) {
            const rf0 = r / ROWS;
            const rf1 = (r + 0.8) / ROWS;

            // Main wall tile
            const y0b = base0 - rf0 * colMaxH0;
            const y0t = base0 - rf1 * colMaxH0;
            const y1b = base1 - rf0 * colMaxH1;
            const y1t = base1 - rf1 * colMaxH1;

            if (r < litRows) {
              const boost = r === litRows - 1 ? 1.0 : 0.88 + 0.12 * sample.beatPulse;
              drawQuad(x0, y0t, y0b, x1, y1t, y1b, rowColor(rf0, boost));
            } else {
              // Subtle unlit ghost tile matrix
              drawQuad(x0, y0t, y0b, x1, y1t, y1b, 'rgba(35,55,120,0.14)');
            }

            // Mirror floor reflection below base line (only lower tiles for speed & fade)
            if (r < Math.min(litRows, 10)) {
              const fade = (1 - r / 10) * 0.36;
              const ry0t = base0 + rf0 * colMaxH0 * 0.55;
              const ry0b = base0 + rf1 * colMaxH0 * 0.55;
              const ry1t = base1 + rf0 * colMaxH1 * 0.55;
              const ry1b = base1 + rf1 * colMaxH1 * 0.55;
              drawQuad(x0, ry0t, ry0b, x1, ry1t, ry1b, rowColor(rf0, fade));
            }
          }
        }
      }

      // Soft center corner glow where the two walls meet
      const cornerGlow = ctx.createRadialGradient(cx, horizonY, 0, cx, horizonY, w * 0.22);
      cornerGlow.addColorStop(0, `rgba(180,245,255,${0.32 + sample.beatPulse * 0.2})`);
      cornerGlow.addColorStop(0.45, 'rgba(40,140,255,0.12)');
      cornerGlow.addColorStop(1, 'rgba(40,140,255,0)');
      ctx.fillStyle = cornerGlow;
      ctx.fillRect(0, horizonY - w * 0.22, w, w * 0.44);

      if (!still) {
        rafId = requestAnimationFrame(frame);
      }
    };

    startLoop();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
      ro.disconnect();
    };
  }, [performanceMode, reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 h-full w-full block"
    />
  );
}
