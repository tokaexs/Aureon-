import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useSyncedLyricIndex } from '@/hooks/useSyncedLyricIndex';
import { getElectronAPI } from '@/services/electronBridge';
import { selectShouldHideFullscreenHud, useCleflyricStore } from '@/store/useCleflyricStore';
import { audioEngine } from '@/utils/audioAnalyser';
import { formatDuration } from '@/utils/format';
import { getLiveProgressMs, subscribePlaybackClock } from '@/utils/playbackClock';

type BuildMode = 'swarm' | 'vortex' | 'bloom';

interface MosaicCell {
  idx: number;
  col: number;
  row: number;
  r: number;
  g: number;
  b: number;
  lum: number;
  orderSwarm: number;
  orderVortex: number;
  orderBloom: number;
  charSwarm: string;
  charVortex: string;
  charBloom: string;
}

interface MosaicGrid {
  cols: number;
  rows: number;
  cells: MosaicCell[];
  resolvedArtSrc: string | null;
  artImg: HTMLImageElement | null;
  sortedSwarm: number[];
  sortedVortex: number[];
  sortedBloom: number[];
}

interface FlyingShard {
  cellIdx: number;
  glyph: string;
  r: number;
  g: number;
  b: number;
  startX: number;
  startY: number;
  ctrlX: number;
  ctrlY: number;
  elapsed: number;
  duration: number;
  spin: number;
  ejecting?: boolean;
  ejectTargetX?: number;
  ejectTargetY?: number;
}

interface HeroFlyingWord {
  text: string;
  startX: number;
  startY: number;
  ctrlX: number;
  ctrlY: number;
  targetOffsetX: number;
  targetOffsetY: number;
  delay: number;
  elapsed: number;
  duration: number;
  color: string;
  burstDone: boolean;
}

interface ImpactFlash {
  nx: number; // normalized 0..1 inside cover
  ny: number;
  r: number;
  g: number;
  b: number;
  life: number;
  maxLife: number;
}

interface SpaceSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  r: number;
  g: number;
  b: number;
  size: number;
}

interface AmbientDust {
  x: number;
  y: number;
  speed: number;
  size: number;
  alpha: number;
  phase: number;
}

function hash01(n: number): number {
  const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function easeOutCubic(t: number): number {
  const inv = 1 - Math.max(0, Math.min(1, t));
  return 1 - inv * inv * inv;
}

function boostColor(r: number, g: number, b: number): { r: number; g: number; b: number; lum: number } {
  const avg = (r + g + b) / 3;
  let br = avg + (r - avg) * 1.24;
  let bg = avg + (g - avg) * 1.24;
  let bb = avg + (b - avg) * 1.24;
  const floor = 24;
  const maxC = Math.max(br, bg, bb);
  if (maxC < floor) {
    const lift = floor - maxC;
    br += lift;
    bg += lift;
    bb += lift;
  }
  br = Math.max(0, Math.min(255, Math.round(br)));
  bg = Math.max(0, Math.min(255, Math.round(bg)));
  bb = Math.max(0, Math.min(255, Math.round(bb)));
  const lum = (0.2126 * br + 0.7152 * bg + 0.0722 * bb) / 255;
  return { r: br, g: bg, b: bb, lum };
}

function drawProceduralCover(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  primary: string,
  secondary: string,
  accent: string
): void {
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, 2, w * 0.5, h * 0.5, w * 0.65);
  bg.addColorStop(0, accent || '#fb7185');
  bg.addColorStop(0.45, primary || '#8b5cf6');
  bg.addColorStop(1, secondary || '#0f172a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = Math.max(1, w * 0.04);
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.5, w * 0.28, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(10,10,18,0.85)';
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.5, w * 0.12, 0, Math.PI * 2);
  ctx.fill();
}

function loadImage(src: string, crossOrigin?: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin) img.crossOrigin = crossOrigin;
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = src;
  });
}

function buildCharStream(
  lines: string[],
  fallbackTitle?: string,
  fallbackArtist?: string,
  fallbackAlbum?: string
): string {
  const joined = lines.map((l) => l.trim()).filter(Boolean).join(' • ');
  if (joined.length >= 12) return joined.replace(/\s+/g, ' ');
  const fb = [fallbackTitle, fallbackArtist, fallbackAlbum]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join(' • ');
  return fb.length > 0 ? fb : 'CLEFLYRIC • YOUR MUSIC • YOUR VISUAL UNIVERSE • ';
}

function getOffscreenOrigin(dirIdx: number, w: number, h: number, seed: number): { x: number; y: number } {
  const pad = 110;
  const r = hash01(seed * 3.17);
  const side = dirIdx % 8;
  switch (side) {
    case 0: // Left
      return { x: -pad, y: h * (0.12 + r * 0.76) };
    case 1: // Right
      return { x: w + pad, y: h * (0.12 + r * 0.76) };
    case 2: // Top
      return { x: w * (0.12 + r * 0.76), y: -pad };
    case 3: // Bottom
      return { x: w * (0.12 + r * 0.76), y: h + pad };
    case 4: // Top-Left corner
      return { x: -pad * (0.7 + r * 0.5), y: -pad * (0.6 + r * 0.6) };
    case 5: // Top-Right corner
      return { x: w + pad * (0.7 + r * 0.5), y: -pad * (0.6 + r * 0.6) };
    case 6: // Bottom-Left corner
      return { x: -pad * (0.7 + r * 0.5), y: h + pad * (0.6 + r * 0.6) };
    default: // Bottom-Right corner
      return { x: w + pad * (0.7 + r * 0.5), y: h + pad * (0.6 + r * 0.6) };
  }
}

function paintCellToLocked(
  ctx: CanvasRenderingContext2D,
  cell: MosaicCell,
  cols: number,
  rows: number,
  bufferSize: number,
  glyph: string
): void {
  const cellW = bufferSize / cols;
  const cellH = bufferSize / rows;
  const x = (cell.col + 0.5) * cellW;
  const y = (cell.row + 0.5) * cellH;
  const fontSize = Math.max(7, Math.min(cellW, cellH) * (0.86 + cell.lum * 0.28));

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${cell.lum > 0.48 ? 700 : 600} ${fontSize.toFixed(1)}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.fillStyle = `rgb(${cell.r},${cell.g},${cell.b})`;
  ctx.fillText(glyph, x, y);
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

const LOCKED_BUFFER_SIZE = 720;

export function LyricCoverStage() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const elapsedRef = useRef<HTMLSpanElement | null>(null);
  const progressFillRef = useRef<HTMLSpanElement | null>(null);
  const progressHeadRef = useRef<HTMLSpanElement | null>(null);
  const track = useCleflyricStore((s) => s.playback.track);
  const trackId = track?.id;
  const isPlaying = useCleflyricStore((s) => s.playback.isPlaying);
  const palette = useCleflyricStore((s) => s.palette);
  const vibeEnergy = useCleflyricStore((s) => s.vibe.energy);
  const beatSync = useCleflyricStore((s) => s.beatSync);
  const animationIntensity = useCleflyricStore((s) => s.settings.animationIntensity);
  const performanceMode = useCleflyricStore((s) => s.settings.performanceMode);
  const reducedMotion = useCleflyricStore((s) => s.settings.reducedMotion);
  const hideHud = useCleflyricStore(selectShouldHideFullscreenHud);
  const api = getElectronAPI();

  const { lyrics, activeIndex } = useSyncedLyricIndex();

  const buildMode = 'swarm' as BuildMode;
  const [grid, setGrid] = useState<MosaicGrid | null>(null);
  useEffect(() => {
    const updateProgress = () => {
      const progressMs = getLiveProgressMs();
      const ratio = Math.min(1, Math.max(0, progressMs / Math.max(1, track?.durationMs ?? 1)));
      if (elapsedRef.current) elapsedRef.current.textContent = formatDuration(progressMs);
      if (progressFillRef.current) {
        progressFillRef.current.style.transform = `scaleX(${ratio})`;
      }
      if (progressHeadRef.current) {
        progressHeadRef.current.style.transform = `translate3d(${(ratio - 1) * 100}%, 0, 0)`;
      }
    };

    return subscribePlaybackClock(updateProgress);
  }, [isPlaying, track?.durationMs, track?.id]);

  const dims = useMemo(() => {
    if (performanceMode === 'low') return { cols: 40, rows: 30 };
    if (performanceMode === 'balanced') return { cols: 50, rows: 38 };
    return { cols: 60, rows: 46 };
  }, [performanceMode]);

  const charStream = useMemo(() => {
    const rawLines = lyrics?.lines?.map((l) => l.text) ?? [];
    return buildCharStream(rawLines, track?.title, track?.artist, track?.album);
  }, [lyrics, track?.title, track?.artist, track?.album]);

  // ONLY the currently playing lyric
  const activeLyricText = useMemo(() => {
    if (!lyrics?.lines?.length || activeIndex < 0) return '';
    return lyrics.lines[activeIndex]?.text?.trim() || '';
  }, [lyrics, activeIndex]);

  const pendingHeroWordsRef = useRef<{ text: string; nonce: number } | null>(null);
  const heroNonceRef = useRef(0);
  useEffect(() => {
    if (!activeLyricText) return;
    heroNonceRef.current += 1;
    pendingHeroWordsRef.current = { text: activeLyricText, nonce: heroNonceRef.current };
  }, [activeLyricText, track?.id]);

  // Sample album artwork with CORS proxy fallback
  useEffect(() => {
    let cancelled = false;

    const sampleArtwork = async () => {
      const { cols, rows } = dims;
      const offscreen = document.createElement('canvas');
      offscreen.width = cols;
      offscreen.height = rows;
      const ctx = offscreen.getContext('2d');
      if (!ctx) return;

      let resolvedSrc: string | null = null;
      let loadedImg: HTMLImageElement | null = null;

      if (track?.albumArtUrl) {
        try {
          loadedImg = await loadImage(track.albumArtUrl, 'anonymous');
          resolvedSrc = track.albumArtUrl;
        } catch {
          if (api?.system?.fetchImageDataUrl) {
            try {
              const res = await api.system.fetchImageDataUrl(track.albumArtUrl);
              if (res.ok && res.dataUrl) {
                loadedImg = await loadImage(res.dataUrl);
                resolvedSrc = res.dataUrl;
              }
            } catch {
              // Procedural fallback below
            }
          }
        }
      }

      if (cancelled) return;

      let imgData: ImageData | null = null;
      if (loadedImg) {
        try {
          const iw = loadedImg.naturalWidth || loadedImg.width || 1;
          const ih = loadedImg.naturalHeight || loadedImg.height || 1;
          const side = Math.min(iw, ih);
          ctx.drawImage(loadedImg, (iw - side) * 0.5, (ih - side) * 0.5, side, side, 0, 0, cols, rows);
          imgData = ctx.getImageData(0, 0, cols, rows);
        } catch {
          imgData = null;
          if (track?.albumArtUrl && api?.system?.fetchImageDataUrl) {
            try {
              const res = await api.system.fetchImageDataUrl(track.albumArtUrl);
              if (res.ok && res.dataUrl) {
                const safeImg = await loadImage(res.dataUrl);
                const iw = safeImg.naturalWidth || safeImg.width || 1;
                const ih = safeImg.naturalHeight || safeImg.height || 1;
                const side = Math.min(iw, ih);
                ctx.drawImage(safeImg, (iw - side) * 0.5, (ih - side) * 0.5, side, side, 0, 0, cols, rows);
                imgData = ctx.getImageData(0, 0, cols, rows);
                loadedImg = safeImg;
                resolvedSrc = res.dataUrl;
              }
            } catch {
              imgData = null;
            }
          }
        }
      }

      if (!imgData) {
        drawProceduralCover(ctx, cols, rows, palette.primary, palette.secondary, palette.accent);
        imgData = ctx.getImageData(0, 0, cols, rows);
        loadedImg = null;
      }

      if (cancelled) return;

      const total = cols * rows;
      const data = imgData.data;
      const cx = (cols - 1) * 0.5;
      const cy = (rows - 1) * 0.5;

      const cells: MosaicCell[] = new Array(total);
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const idx = row * cols + col;
          const px = idx * 4;
          const boosted = boostColor(data[px], data[px + 1], data[px + 2]);
          cells[idx] = {
            idx,
            col,
            row,
            r: boosted.r,
            g: boosted.g,
            b: boosted.b,
            lum: boosted.lum,
            orderSwarm: 0,
            orderVortex: 0,
            orderBloom: 0,
            charSwarm: '•',
            charVortex: '•',
            charBloom: '•',
          };
        }
      }

      // 1) 360° Swarm order — organic scattered clusters so lyrics form the entire cover from all directions
      const sortedSwarm = Array.from({ length: total }, (_, i) => i);
      sortedSwarm.sort((a, b) => {
        const ha = hash01(a * 1.73 + 11.4);
        const hb = hash01(b * 1.73 + 11.4);
        return ha - hb;
      });
      for (let rank = 0; rank < total; rank++) {
        cells[sortedSwarm[rank]].orderSwarm = rank / total;
      }

      // 2) Vortex Pull order — swirling inward/outward
      const sortedVortex = Array.from({ length: total }, (_, i) => i);
      sortedVortex.sort((a, b) => {
        const ca = cells[a];
        const cb = cells[b];
        const da = Math.hypot((ca.col - cx) / cols, (ca.row - cy) / rows);
        const db = Math.hypot((cb.col - cx) / cols, (cb.row - cy) / rows);
        const aa = Math.atan2(ca.row - cy, ca.col - cx);
        const ab = Math.atan2(cb.row - cy, cb.col - cx);
        const sa = da + Math.sin(aa * 2 + da * 8) * 0.08;
        const sb = db + Math.sin(ab * 2 + db * 8) * 0.08;
        return sa - sb;
      });
      for (let rank = 0; rank < total; rank++) {
        cells[sortedVortex[rank]].orderVortex = rank / total;
      }

      // 3) Prism Bloom order — brightest/most iconic pixels land first, shadows fill in toward 100%
      const sortedBloom = Array.from({ length: total }, (_, i) => i);
      sortedBloom.sort((a, b) => cells[b].lum - cells[a].lum);
      for (let rank = 0; rank < total; rank++) {
        cells[sortedBloom[rank]].orderBloom = rank / total;
      }

      // Assign lyric glyphs
      const stream = charStream.length > 0 ? charStream : 'CLEFLYRIC ';
      const sLen = stream.length;
      for (let rank = 0; rank < total; rank++) {
        const ch = stream[rank % sLen];
        const glyph = ch === ' ' ? '·' : ch.toUpperCase();
        cells[sortedSwarm[rank]].charSwarm = glyph;
        cells[sortedVortex[rank]].charVortex = glyph;
        cells[sortedBloom[rank]].charBloom = glyph;
      }

      setGrid({
        cols,
        rows,
        cells,
        resolvedArtSrc: resolvedSrc,
        artImg: loadedImg,
        sortedSwarm,
        sortedVortex,
        sortedBloom,
      });
    };

    void sampleArtwork();
    return () => {
      cancelled = true;
    };
  }, [track?.albumArtUrl, dims, charStream, palette.primary, palette.secondary, palette.accent, api]);

  const liveRef = useRef({
    grid,
    buildMode,
    hideHud,
    isPlaying,
    trackId,
    vibeEnergy,
    beatSync,
    animationIntensity,
    performanceMode,
    reducedMotion,
    durationMs: Math.max(1000, track?.durationMs ?? 180_000),
    primary: palette.primary || '#8b5cf6',
    secondary: palette.secondary || '#06b6d4',
    accent: palette.accent || '#fb7185',
  });
  liveRef.current = {
    grid,
    buildMode,
    hideHud,
    isPlaying,
    trackId,
    vibeEnergy,
    beatSync,
    animationIntensity,
    performanceMode,
    reducedMotion,
    durationMs: Math.max(1000, track?.durationMs ?? 180_000),
    primary: palette.primary || '#8b5cf6',
    secondary: palette.secondary || '#06b6d4',
    accent: palette.accent || '#fb7185',
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const lockedCanvas = document.createElement('canvas');
    lockedCanvas.width = LOCKED_BUFFER_SIZE;
    lockedCanvas.height = LOCKED_BUFFER_SIZE;
    const lockedCtx = lockedCanvas.getContext('2d');

    const prevLockedCanvas = document.createElement('canvas');
    prevLockedCanvas.width = LOCKED_BUFFER_SIZE;
    prevLockedCanvas.height = LOCKED_BUFFER_SIZE;
    const prevLockedCtx = prevLockedCanvas.getContext('2d');

    const getMaxDpr = (mode: typeof liveRef.current.performanceMode) => {
      if (mode === 'low') return 1;
      if (mode === 'balanced') return 1.25;
      return Math.min(window.devicePixelRatio || 1, 1.5);
    };

    let w = canvas.clientWidth || 1280;
    let h = canvas.clientHeight || 720;
    let dpr = getMaxDpr(liveRef.current.performanceMode);

    const resize = () => {
      w = canvas.clientWidth || 1280;
      h = canvas.clientHeight || 720;
      dpr = getMaxDpr(liveRef.current.performanceMode);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    // Ambient floating deep-space dust
    const dust: AmbientDust[] = Array.from({ length: 92 }, (_, i) => ({
      x: hash01(i * 4.1) * 1,
      y: hash01(i * 7.3) * 1,
      speed: 0.008 + hash01(i * 2.9) * 0.02,
      size: 0.9 + hash01(i * 5.7) * 2.1,
      alpha: 0.16 + hash01(i * 9.1) * 0.45,
      phase: hash01(i * 3.3) * Math.PI * 2,
    }));

    let lastGridRef: MosaicGrid | null = null;
    let lastModeRef: BuildMode = liveRef.current.buildMode;
    let lockedMask = new Uint8Array(0);
    let lockedIndices: number[] = [];
    let inFlightMask = new Uint8Array(0);
    let spawnCursor = 0;
    let prevProgress = -1;
    let flyingShards: FlyingShard[] = [];
    let heroWords: HeroFlyingWord[] = [];
    let flashes: ImpactFlash[] = [];
    let sparks: SpaceSpark[] = [];
    let dirCounter = 0;
    let lastHeroNonce = 0;
    let coverSizeSmooth = liveRef.current.hideHud
      ? Math.min(w * 0.50, h * 0.58)
      : Math.min(w * 0.44, h * 0.52);
    let centerYRatioSmooth = liveRef.current.hideHud ? 0.43 : 0.44;
    let crossfadeAlpha = 0;
    let smoothBass = 0;
    let smoothMid = 0;
    let smoothHigh = 0;
    let smoothBeat = 0;
    let ripplePhase = 0;

    const resetLockedBuffer = (g: MosaicGrid, mode: BuildMode, upToProgress: number) => {
      if (!lockedCtx) return;
      lockedCtx.clearRect(0, 0, LOCKED_BUFFER_SIZE, LOCKED_BUFFER_SIZE);
      const total = g.cells.length;
      lockedMask = new Uint8Array(total);
      lockedIndices = [];
      inFlightMask = new Uint8Array(total);
      const sorted =
        mode === 'vortex' ? g.sortedVortex : mode === 'bloom' ? g.sortedBloom : g.sortedSwarm;
      spawnCursor = 0;

      for (let rank = 0; rank < sorted.length; rank++) {
        const cellIdx = sorted[rank];
        const cell = g.cells[cellIdx];
        const order =
          mode === 'vortex'
            ? cell.orderVortex
            : mode === 'bloom'
              ? cell.orderBloom
              : cell.orderSwarm;
        if (order <= upToProgress) {
          lockedMask[cellIdx] = 1;
          lockedIndices.push(cellIdx);
          const glyph =
            mode === 'vortex'
              ? cell.charVortex
              : mode === 'bloom'
                ? cell.charBloom
                : cell.charSwarm;
          paintCellToLocked(lockedCtx, cell, g.cols, g.rows, LOCKED_BUFFER_SIZE, glyph);
          spawnCursor = rank + 1;
        } else {
          break;
        }
      }
    };

    const spawnShardForCell = (
      g: MosaicGrid,
      mode: BuildMode,
      cellIdx: number,
      coverCenterX: number,
      coverCenterY: number,
      coverSize: number
    ) => {
      const cell = g.cells[cellIdx];
      const glyph =
        mode === 'vortex' ? cell.charVortex : mode === 'bloom' ? cell.charBloom : cell.charSwarm;
      const origin = getOffscreenOrigin(dirCounter++, w, h, cellIdx + dirCounter * 0.37);
      const tx = coverCenterX - coverSize * 0.5 + ((cell.col + 0.5) / g.cols) * coverSize;
      const ty = coverCenterY - coverSize * 0.5 + ((cell.row + 0.5) / g.rows) * coverSize;

      // Sweeping curved arc across viewport
      const mx = (origin.x + tx) * 0.5;
      const my = (origin.y + ty) * 0.5;
      const dx = tx - origin.x;
      const dy = ty - origin.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      const perpSign = dirCounter % 2 === 0 ? 1 : -1;
      const curveMag = (0.14 + hash01(cellIdx * 2.13) * 0.24) * len * perpSign;
      const ctrlX = mx + (-dy / len) * curveMag;
      const ctrlY = my + (dx / len) * curveMag;

      inFlightMask[cellIdx] = 1;
      flyingShards.push({
        cellIdx,
        glyph,
        r: cell.r,
        g: cell.g,
        b: cell.b,
        startX: origin.x,
        startY: origin.y,
        ctrlX,
        ctrlY,
        elapsed: 0,
        duration: 0.62 + hash01(cellIdx * 5.19) * 0.43,
        spin: (hash01(cellIdx * 8.4) - 0.5) * Math.PI * 1.4,
      });
    };

    let rafId = 0;
    let lastNow = performance.now();
    let t = 0;
    let hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';

    const frame = (now: number) => {
      rafId = 0;
      if (hidden) return;
      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;

      const {
        grid: g,
        buildMode: mode,
        hideHud: hudHidden,
        isPlaying: playing,
        trackId: curTrackId,
        vibeEnergy: curVibeEnergy,
        beatSync: curBeatSync,
        animationIntensity: curAnimIntensity,
        performanceMode: perfMode,
        reducedMotion: rm,
        durationMs,
        primary,
        secondary,
        accent,
      } = liveRef.current;

      const targetDpr = getMaxDpr(perfMode);
      if (Math.abs(targetDpr - dpr) > 0.01) resize();

      const sample = audioEngine.sample(dt, curVibeEnergy, curTrackId, playing);
      const animScale = Math.min(1.5, Math.max(0.25, curAnimIntensity));
      const reactive = playing && curBeatSync && !rm;

      const bassTarget = reactive ? Math.min(1.35, sample.bass * animScale) : 0;
      const midTarget = reactive ? Math.min(1.35, sample.mid * animScale) : 0;
      const highTarget = reactive ? Math.min(1.35, sample.high * animScale) : 0;
      const beatTarget = reactive ? Math.min(1.35, sample.beatPulse * animScale) : 0;

      const bassRate = bassTarget > smoothBass ? 12 : 5.5;
      const highRate = highTarget > smoothHigh ? 14 : 6.5;
      smoothBass += (bassTarget - smoothBass) * (1 - Math.exp(-bassRate * dt));
      smoothMid += (midTarget - smoothMid) * (1 - Math.exp(-7.5 * dt));
      smoothHigh += (highTarget - smoothHigh) * (1 - Math.exp(-highRate * dt));
      smoothBeat += (beatTarget - smoothBeat) * (1 - Math.exp(-9 * dt));

      const bp = Math.min(1.2, smoothBeat * 0.65 + smoothBass * 0.35);
      t += dt * (rm ? 0.2 : 1);
      if (!rm) {
        ripplePhase += dt * (2.6 + smoothMid * 3.8);
      }
      if (crossfadeAlpha > 0) {
        crossfadeAlpha = Math.max(0, crossfadeAlpha - dt / 0.65);
      }

      const targetProgress = Math.max(0, Math.min(1, getLiveProgressMs() / durationMs));

      const targetCoverSize = hudHidden
        ? Math.min(w * 0.50, h * 0.58)
        : Math.min(w * 0.44, h * 0.52);
      const targetCenterYRatio = hudHidden ? 0.43 : 0.44;
      const layoutLerp = rm ? 1 : 1 - Math.exp(-7 * dt);
      coverSizeSmooth += (targetCoverSize - coverSizeSmooth) * layoutLerp;
      centerYRatioSmooth += (targetCenterYRatio - centerYRatioSmooth) * layoutLerp;
      const coverSize = coverSizeSmooth * (1 + Math.min(0.06, smoothBass * 0.036 + smoothBeat * 0.014));

      const floatY = rm ? 0 : Math.sin(t * 1.15) * 11;
      const tilt = rm ? 0 : Math.sin(t * 0.72) * 0.028;
      const centerX = w * 0.5;
      const baseCenterY = h * centerYRatioSmooth;
      const coverY = baseCenterY + floatY;

      // Handle grid / mode initialization & seeks
      if (g) {
        const sorted =
          mode === 'vortex' ? g.sortedVortex : mode === 'bloom' ? g.sortedBloom : g.sortedSwarm;

        if (g !== lastGridRef || mode !== lastModeRef) {
          if (lastGridRef !== null && prevLockedCtx) {
            prevLockedCtx.clearRect(0, 0, LOCKED_BUFFER_SIZE, LOCKED_BUFFER_SIZE);
            prevLockedCtx.drawImage(lockedCanvas, 0, 0);
            crossfadeAlpha = 1;
          }
          lastGridRef = g;
          lastModeRef = mode;
          flyingShards = [];
          flashes = [];
          const instantUpTo = rm ? targetProgress : Math.max(0, targetProgress - 0.045);
          resetLockedBuffer(g, mode, instantUpTo);
          prevProgress = targetProgress;
        } else if (prevProgress >= 0 && targetProgress < prevProgress - 0.025) {
          // Backward seek: rebuild buffer and gently eject a few shards outward
          const oldLocked = lockedMask;
          resetLockedBuffer(g, mode, targetProgress);
          if (!rm) {
            let ejected = 0;
            for (let i = 0; i < oldLocked.length && ejected < 28; i += 17) {
              if (oldLocked[i] === 1 && lockedMask[i] === 0) {
                const cell = g.cells[i];
                const out = getOffscreenOrigin(dirCounter++, w, h, i + 99);
                const glyph =
                  mode === 'vortex'
                    ? cell.charVortex
                    : mode === 'bloom'
                      ? cell.charBloom
                      : cell.charSwarm;
                flyingShards.push({
                  cellIdx: i,
                  glyph,
                  r: cell.r,
                  g: cell.g,
                  b: cell.b,
                  startX: centerX - coverSize * 0.5 + ((cell.col + 0.5) / g.cols) * coverSize,
                  startY: coverY - coverSize * 0.5 + ((cell.row + 0.5) / g.rows) * coverSize,
                  ctrlX: (centerX + out.x) * 0.5,
                  ctrlY: (coverY + out.y) * 0.5 - 40,
                  elapsed: 0,
                  duration: 0.55,
                  spin: 1.5,
                  ejecting: true,
                  ejectTargetX: out.x,
                  ejectTargetY: out.y,
                });
                ejected++;
              }
            }
          }
          prevProgress = targetProgress;
        } else if (targetProgress > prevProgress + 0.08) {
          // Large forward seek: lock older cells immediately & fly in the frontier from all directions
          const lockTo = rm ? targetProgress : Math.max(0, targetProgress - 0.05);
          resetLockedBuffer(g, mode, lockTo);
          if (!rm) {
            let burstCount = 0;
            while (spawnCursor < sorted.length && burstCount < 160) {
              const cellIdx = sorted[spawnCursor];
              const cell = g.cells[cellIdx];
              const order =
                mode === 'vortex'
                  ? cell.orderVortex
                  : mode === 'bloom'
                    ? cell.orderBloom
                    : cell.orderSwarm;
              if (order > targetProgress) break;
              if (!lockedMask[cellIdx] && !inFlightMask[cellIdx]) {
                spawnShardForCell(g, mode, cellIdx, centerX, coverY, coverSize);
                burstCount++;
              }
              spawnCursor++;
            }
          }
          prevProgress = targetProgress;
        } else {
          // Normal playback: spawn flying shards from all 8 directions
          const maxActiveShards = rm ? 0 : 260;
          while (spawnCursor < sorted.length) {
            const cellIdx = sorted[spawnCursor];
            const cell = g.cells[cellIdx];
            const order =
              mode === 'vortex'
                ? cell.orderVortex
                : mode === 'bloom'
                  ? cell.orderBloom
                  : cell.orderSwarm;
            if (order > targetProgress) break;

            if (rm) {
              if (!lockedMask[cellIdx] && lockedCtx) {
                lockedMask[cellIdx] = 1;
                lockedIndices.push(cellIdx);
                const glyph =
                  mode === 'vortex'
                    ? cell.charVortex
                    : mode === 'bloom'
                      ? cell.charBloom
                      : cell.charSwarm;
                paintCellToLocked(lockedCtx, cell, g.cols, g.rows, LOCKED_BUFFER_SIZE, glyph);
              }
              spawnCursor++;
              continue;
            }

            if (flyingShards.length >= maxActiveShards) {
              // Immediately lock overflow cells during intense bursts so progress stays exact
              if (!lockedMask[cellIdx] && !inFlightMask[cellIdx] && lockedCtx) {
                lockedMask[cellIdx] = 1;
                lockedIndices.push(cellIdx);
                const glyph =
                  mode === 'vortex'
                    ? cell.charVortex
                    : mode === 'bloom'
                      ? cell.charBloom
                      : cell.charSwarm;
                paintCellToLocked(lockedCtx, cell, g.cols, g.rows, LOCKED_BUFFER_SIZE, glyph);
              }
            } else if (!lockedMask[cellIdx] && !inFlightMask[cellIdx]) {
              spawnShardForCell(g, mode, cellIdx, centerX, coverY, coverSize);
            }
            spawnCursor++;
          }
          prevProgress = targetProgress;
        }
      }

      // Layer B trigger: spawn dramatic Hero Flying Words from ALL directions on current lyric change
      const pending = pendingHeroWordsRef.current;
      if (pending && pending.nonce !== lastHeroNonce && !rm) {
        lastHeroNonce = pending.nonce;
        const words = pending.text.split(/\s+/).filter(Boolean).slice(0, 12);
        const wordColors = ['#ffffff', primary, secondary, accent];
        words.forEach((word, i) => {
          const origin = getOffscreenOrigin(dirCounter + i * 3, w, h, pending.nonce + i * 1.9);
          const toX = (hash01(pending.nonce * 3.1 + i) - 0.5) * coverSize * 0.55;
          const toY = (hash01(pending.nonce * 5.7 + i) - 0.5) * coverSize * 0.55;
          const mx = (origin.x + centerX + toX) * 0.5;
          const my = (origin.y + coverY + toY) * 0.5;
          const sign = i % 2 === 0 ? 1 : -1;
          heroWords.push({
            text: word,
            startX: origin.x,
            startY: origin.y,
            ctrlX: mx + sign * (90 + hash01(i * 4.3) * 110),
            ctrlY: my - sign * (60 + hash01(i * 2.7) * 90),
            targetOffsetX: toX,
            targetOffsetY: toY,
            delay: Math.min(i * 0.085, 0.72),
            elapsed: 0,
            duration: 0.95 + hash01(i * 6.2) * 0.35,
            color: wordColors[i % wordColors.length],
            burstDone: false,
          });
        });
        if (heroWords.length > 28) {
          heroWords = heroWords.slice(-28);
        }
      }

      // ============== DRAW FRAME ==============
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Ambient drifting deep-space dust
      for (let i = 0; i < dust.length; i++) {
        const d = dust[i];
        d.y -= d.speed * dt * (rm ? 0.15 : 1 + bp * 0.5);
        if (d.y < -0.02) {
          d.y = 1.02;
          d.x = Math.random();
        }
        const tw = 0.55 + 0.45 * Math.sin(t * 1.8 + d.phase);
        ctx.fillStyle = `rgba(235,232,255,${(d.alpha * tw * (0.7 + bp * 0.4)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(d.x * w, d.y * h, d.size * (1 + bp * 0.2), 0, Math.PI * 2);
        ctx.fill();
      }

      // Multi-color pulsing ambient halo behind floating cover (bass-driven bloom)
      const haloR = coverSize * (0.95 + smoothBass * 0.16);
      const haloAlpha0 = Math.round(Math.min(0.62, 0.27 + smoothBass * 0.24) * 255)
        .toString(16)
        .padStart(2, '0');
      const haloAlpha1 = Math.round(Math.min(0.4, 0.13 + smoothBass * 0.14) * 255)
        .toString(16)
        .padStart(2, '0');
      const haloGrad = ctx.createRadialGradient(centerX, coverY, coverSize * 0.18, centerX, coverY, haloR);
      haloGrad.addColorStop(0, `${primary}${haloAlpha0}`);
      haloGrad.addColorStop(0.55, `${accent}${haloAlpha1}`);
      haloGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(centerX, coverY, haloR, 0, Math.PI * 2);
      ctx.fill();

      // Levitation floor shadow / glow reflection beneath the floating cover
      const shadowScale = 1 - (floatY / 11) * 0.14;
      const shadowY = baseCenterY + coverSize * 0.58 + 26;
      const shGrad = ctx.createRadialGradient(
        centerX,
        shadowY,
        4,
        centerX,
        shadowY,
        coverSize * 0.52 * shadowScale
      );
      shGrad.addColorStop(0, `${primary}52`);
      shGrad.addColorStop(0.55, 'rgba(0,0,0,0.45)');
      shGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save();
      ctx.translate(centerX, shadowY);
      ctx.scale(1, 0.2);
      ctx.fillStyle = shGrad;
      ctx.beginPath();
      ctx.arc(0, 0, coverSize * 0.52 * shadowScale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Completion halo ring when cover nears 100%
      if (targetProgress >= 0.98) {
        const ringAlpha = Math.min(1, (targetProgress - 0.98) / 0.02) * (0.45 + bp * 0.35);
        ctx.save();
        ctx.translate(centerX, coverY);
        ctx.rotate(t * 0.35);
        ctx.strokeStyle = primary;
        ctx.globalAlpha = ringAlpha;
        ctx.lineWidth = 2.4;
        ctx.setLineDash([18, 10]);
        drawRoundedRectPath(ctx, -coverSize * 0.54, -coverSize * 0.54, coverSize * 1.08, coverSize * 1.08, 30);
        ctx.stroke();
        ctx.restore();
      }

      // Floating 2.5D Album Cover Frame
      ctx.save();
      ctx.translate(centerX, coverY);
      ctx.rotate(tilt);
      const half = coverSize * 0.5;
      const cornerR = 24;

      // Dark glass backing + drop shadow
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.88)';
      ctx.shadowBlur = 55;
      ctx.shadowOffsetY = 24;
      drawRoundedRectPath(ctx, -half, -half, coverSize, coverSize, cornerR);
      ctx.fillStyle = 'rgba(8, 7, 18, 0.72)';
      ctx.fill();
      ctx.restore();

      // Clip inside floating frame
      ctx.save();
      drawRoundedRectPath(ctx, -half, -half, coverSize, coverSize, cornerR);
      ctx.clip();

      // Subtle blueprint dot grid waiting to be formed
      if (g) {
        ctx.fillStyle = 'rgba(255,255,255,0.065)';
        const stepX = coverSize / g.cols;
        const stepY = coverSize / g.rows;
        for (let row = 0; row < g.rows; row += 2) {
          for (let col = 0; col < g.cols; col += 2) {
            ctx.fillRect(-half + (col + 0.5) * stepX - 1, -half + (row + 0.5) * stepY - 1, 2, 2);
          }
        }
      }

      // Blit pre-rendered locked lyric mosaic buffer with mid-band wave ripple & zero-flash crossfade
      const drawMosaicBuffer = (buf: HTMLCanvasElement, alpha: number) => {
        if (alpha <= 0.001) return;
        ctx.save();
        ctx.globalAlpha = alpha;
        if (smoothMid > 0.02 && !rm) {
          const slices = perfMode === 'low' ? 6 : perfMode === 'balanced' ? 10 : 16;
          const ampX = Math.min(7.5, smoothMid * 5.2);
          const ampY = Math.min(1.6, smoothMid * 1.1);
          const srcSliceH = LOCKED_BUFFER_SIZE / slices;
          const dstSliceH = coverSize / slices;
          for (let s = 0; s < slices; s++) {
            const u = (s + 0.5) / slices;
            const feather = Math.sin(u * Math.PI);
            const dx = Math.sin(u * Math.PI * 3.0 - ripplePhase) * ampX * feather;
            const dy = Math.cos(u * Math.PI * 2.0 + ripplePhase * 0.7) * ampY * feather;
            ctx.drawImage(
              buf,
              0,
              s * srcSliceH,
              LOCKED_BUFFER_SIZE,
              srcSliceH,
              -half + dx,
              -half + s * dstSliceH + dy,
              coverSize,
              dstSliceH + 0.7
            );
          }
        } else {
          ctx.drawImage(buf, -half, -half, coverSize, coverSize);
        }
        ctx.restore();
      };

      if (crossfadeAlpha > 0.001) {
        const smoothFade = crossfadeAlpha * crossfadeAlpha * (3 - 2 * crossfadeAlpha);
        drawMosaicBuffer(prevLockedCanvas, smoothFade);
        drawMosaicBuffer(lockedCanvas, 1 - smoothFade * 0.45);
      } else {
        drawMosaicBuffer(lockedCanvas, 1);
      }

      // Mid-band travelling typographic wave highlight inside the cover
      if (smoothMid > 0.04 && !rm) {
        const waveU = 0.5 + 0.46 * Math.sin(ripplePhase * 0.35);
        const waveY = -half + waveU * coverSize;
        const bandH = coverSize * 0.16;
        const bandGrad = ctx.createLinearGradient(0, waveY - bandH, 0, waveY + bandH);
        bandGrad.addColorStop(0, 'rgba(255,255,255,0)');
        bandGrad.addColorStop(0.5, `rgba(255,255,255,${Math.min(0.11, smoothMid * 0.085).toFixed(3)})`);
        bandGrad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = bandGrad;
        ctx.fillRect(-half, waveY - bandH, coverSize, bandH * 2);
      }

      // High-frequency crisp shimmer glints on active locked mosaic characters
      if (smoothHigh > 0.04 && g && lockedIndices.length > 0) {
        const maxGlints = perfMode === 'low' ? 10 : perfMode === 'balanced' ? 18 : 28;
        const stride = Math.max(1, Math.floor(lockedIndices.length / (maxGlints * 2.2)));
        const cellW = coverSize / g.cols;
        const cellH = coverSize / g.rows;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        let drawn = 0;
        for (let i = 0; i < lockedIndices.length && drawn < maxGlints; i += stride) {
          const cellIdx = lockedIndices[i];
          const twinkle = Math.sin(t * 5.2 + cellIdx * 1.618);
          if (twinkle <= 0.58) continue;
          const cell = g.cells[cellIdx];
          const strength = Math.min(1, ((twinkle - 0.58) / 0.42) * smoothHigh);
          const gx = -half + (cell.col + 0.5) * cellW;
          const gy = -half + (cell.row + 0.5) * cellH;
          const cr = Math.min(255, Math.round(cell.r + (255 - cell.r) * 0.72));
          const cg = Math.min(255, Math.round(cell.g + (255 - cell.g) * 0.72));
          const cb = Math.min(255, Math.round(cell.b + (255 - cell.b) * 0.72));
          const arm = 2.4 + strength * 4.2;

          ctx.strokeStyle = `rgba(${cr},${cg},${cb},${(strength * 0.85).toFixed(3)})`;
          ctx.lineWidth = 1.0 + strength * 0.45;
          ctx.beginPath();
          ctx.moveTo(gx - arm, gy);
          ctx.lineTo(gx + arm, gy);
          ctx.moveTo(gx, gy - arm);
          ctx.lineTo(gx, gy + arm);
          ctx.stroke();

          ctx.fillStyle = `rgba(255,255,255,${(strength * 0.92).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(gx, gy, 0.9 + strength * 1.2, 0, Math.PI * 2);
          ctx.fill();
          drawn++;
        }
        ctx.restore();
      }

      // Animated subtle holographic specular sweep across floating glass cover
      const sweepPos = ((t * 0.16) % 2.4) - 0.7;
      const sx = -half + sweepPos * coverSize;
      const sheen = ctx.createLinearGradient(sx - 90, -half, sx + 90, half);
      sheen.addColorStop(0, 'rgba(255,255,255,0)');
      sheen.addColorStop(0.5, 'rgba(255,255,255,0.08)');
      sheen.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(-half, -half, coverSize, coverSize);

      // Impact flashes & micro-rings on landed lyric glyphs
      for (let i = flashes.length - 1; i >= 0; i--) {
        const fl = flashes[i];
        fl.life += dt;
        if (fl.life >= fl.maxLife) {
          flashes.splice(i, 1);
          continue;
        }
        const f = 1 - fl.life / fl.maxLife;
        const fx = -half + fl.nx * coverSize;
        const fy = -half + fl.ny * coverSize;
        ctx.strokeStyle = `rgba(${fl.r},${fl.g},${fl.b},${(f * 0.85).toFixed(3)})`;
        ctx.lineWidth = 1.6 * f;
        ctx.beginPath();
        ctx.arc(fx, fy, (1 - f) * 18 + 3, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore(); // end clip

      // Crisp holographic glass edge highlight + bass-reactive outer bloom
      ctx.save();
      drawRoundedRectPath(ctx, -half, -half, coverSize, coverSize, cornerR);
      const rimGrad = ctx.createLinearGradient(-half, -half, half, half);
      rimGrad.addColorStop(0, `rgba(255,255,255,${(0.42 + smoothBass * 0.28).toFixed(3)})`);
      rimGrad.addColorStop(0.5, `${primary}${Math.round(Math.min(0.95, 0.34 + smoothBass * 0.5) * 255).toString(16).padStart(2, '0')}`);
      rimGrad.addColorStop(1, `${secondary}${Math.round(Math.min(0.95, 0.4 + smoothBass * 0.45) * 255).toString(16).padStart(2, '0')}`);
      if (smoothBass > 0.02 && !rm) {
        ctx.shadowColor = primary;
        ctx.shadowBlur = 8 + smoothBass * 28;
        ctx.lineWidth = 1.6 + smoothBass * 1.4;
      } else {
        ctx.lineWidth = 1.6;
      }
      ctx.strokeStyle = rimGrad;
      ctx.stroke();
      ctx.restore();

      ctx.restore(); // end floating cover transform

      // ============== LAYER A: MULTI-DIRECTIONAL FLYING LYRIC SHARDS ==============
      ctx.globalCompositeOperation = 'lighter';
      for (let i = flyingShards.length - 1; i >= 0; i--) {
        const sh = flyingShards[i];
        sh.elapsed += dt;
        const p = sh.elapsed / sh.duration;

        if (!g || p >= 1) {
          if (g && !sh.ejecting) {
            const cell = g.cells[sh.cellIdx];
            inFlightMask[sh.cellIdx] = 0;
            if (!lockedMask[sh.cellIdx] && lockedCtx) {
              lockedMask[sh.cellIdx] = 1;
              lockedIndices.push(sh.cellIdx);
              paintCellToLocked(lockedCtx, cell, g.cols, g.rows, LOCKED_BUFFER_SIZE, sh.glyph);
              if (flashes.length < 48) {
                flashes.push({
                  nx: (cell.col + 0.5) / g.cols,
                  ny: (cell.row + 0.5) / g.rows,
                  r: sh.r,
                  g: sh.g,
                  b: sh.b,
                  life: 0,
                  maxLife: 0.28,
                });
              }
            }
          }
          flyingShards.splice(i, 1);
          continue;
        }

        const cell = g.cells[sh.cellIdx];
        const tx = sh.ejecting
          ? (sh.ejectTargetX ?? centerX)
          : centerX - half + ((cell.col + 0.5) / g.cols) * coverSize;
        const ty = sh.ejecting
          ? (sh.ejectTargetY ?? coverY)
          : coverY - half + ((cell.row + 0.5) / g.rows) * coverSize;

        const ep = easeOutCubic(p);
        const inv = 1 - ep;
        const x = inv * inv * sh.startX + 2 * inv * ep * sh.ctrlX + ep * ep * tx;
        const y = inv * inv * sh.startY + 2 * inv * ep * sh.ctrlY + ep * ep * ty;

        // Tail position slightly earlier on the curve
        const tp = Math.max(0, easeOutCubic(Math.max(0, p - 0.14)));
        const tinv = 1 - tp;
        const prevX = tinv * tinv * sh.startX + 2 * tinv * tp * sh.ctrlX + tp * tp * tx;
        const prevY = tinv * tinv * sh.startY + 2 * tinv * tp * sh.ctrlY + tp * tp * ty;

        // Luminous tapered comet trail
        const trailGrad = ctx.createLinearGradient(prevX, prevY, x, y);
        trailGrad.addColorStop(0, `rgba(${sh.r},${sh.g},${sh.b},0)`);
        trailGrad.addColorStop(
          1,
          `rgba(${sh.r},${sh.g},${sh.b},${(sh.ejecting ? 0.55 * (1 - p) : Math.min(1, 0.72 + smoothHigh * 0.22)).toFixed(3)})`
        );
        ctx.strokeStyle = trailGrad;
        ctx.lineWidth = sh.ejecting ? 2 : 2.2 * (1 - p * 0.45);
        ctx.beginPath();
        ctx.moveTo(prevX, prevY);
        ctx.lineTo(x, y);
        ctx.stroke();

        // Bright starlight tint shifting into exact album RGB pixel color on landing (lifted slightly by high-band)
        const whiteMix = sh.ejecting ? 0.5 : Math.min(1, Math.pow(1 - ep, 1.8) * 0.85 + smoothHigh * 0.22);
        const rr = Math.min(255, Math.round(sh.r + (255 - sh.r) * whiteMix));
        const gg = Math.min(255, Math.round(sh.g + (255 - sh.g) * whiteMix));
        const bb = Math.min(255, Math.round(sh.b + (255 - sh.b) * whiteMix));

        const baseSize = Math.max(8, (coverSize / g.cols) * 0.95);
        const scale = sh.ejecting ? 1 + ep * 1.4 : 2.35 - ep * 1.35;
        const rot = sh.ejecting ? sh.spin * ep : sh.spin * (1 - ep);

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.font = `700 ${(baseSize * scale).toFixed(1)}px "JetBrains Mono", ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = `rgba(${rr},${gg},${bb},${(sh.ejecting ? 1 - p : 0.95).toFixed(3)})`;
        ctx.fillText(sh.glyph, 0, 0);
        ctx.restore();
      }

      // ============== LAYER B: HERO FLYING LYRIC WORDS ==============
      for (let i = heroWords.length - 1; i >= 0; i--) {
        const hw = heroWords[i];
        hw.elapsed += dt;
        const activeT = hw.elapsed - hw.delay;
        if (activeT < 0) continue;
        const p = activeT / hw.duration;
        if (p >= 1) {
          heroWords.splice(i, 1);
          continue;
        }

        const tx = centerX + hw.targetOffsetX;
        const ty = coverY + hw.targetOffsetY;
        const ep = easeOutCubic(p);
        const inv = 1 - ep;
        const x = inv * inv * hw.startX + 2 * inv * ep * hw.ctrlX + ep * ep * tx;
        const y = inv * inv * hw.startY + 2 * inv * ep * hw.ctrlY + ep * ep * ty;

        // Burst colored sparks as the flying word dives into the album cover
        if (p >= 0.78 && !hw.burstDone) {
          hw.burstDone = true;
          for (let s = 0; s < 10 && sparks.length < 140; s++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 70 + Math.random() * 165;
            sparks.push({
              x,
              y,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              life: 0,
              maxLife: 0.4 + Math.random() * 0.35,
              r: 235,
              g: 230,
              b: 255,
              size: 1.5 + Math.random() * 1.8,
            });
          }
        }

        const alpha = p < 0.14 ? p / 0.14 : p > 0.7 ? (1 - p) / 0.3 : 1;
        const scale = 1.45 - ep * 0.9;

        ctx.save();
        ctx.translate(x, y);
        ctx.scale(scale, scale);
        ctx.font = `700 28px "Bricolage Grotesque", "Syne", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha * 0.92));
        ctx.shadowColor = hw.color;
        ctx.shadowBlur = 18;
        ctx.fillStyle = hw.color;
        ctx.fillText(hw.text, 0, 0);
        ctx.restore();
      }

      // Impact sparks from flying hero words
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          sparks.splice(i, 1);
          continue;
        }
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vx *= Math.exp(-3.2 * dt);
        sp.vy *= Math.exp(-3.2 * dt);
        const f = 1 - sp.life / sp.maxLife;
        ctx.fillStyle = `rgba(${sp.r},${sp.g},${sp.b},${(f * 0.9).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size * f, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalCompositeOperation = 'source-over';
      rafId = requestAnimationFrame(frame);
    };

    const startLoop = () => {
      if (!rafId && !hidden) {
        lastNow = performance.now();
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
    startLoop();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
      ro.disconnect();
    };
  }, []);

  const primaryHex = palette.primary || '#8b5cf6';
  const secondaryHex = palette.secondary || '#06b6d4';
  const accentHex = palette.accent || '#fb7185';
  const initialProgressRatio = track
    ? Math.min(1, Math.max(0, getLiveProgressMs() / Math.max(1, track.durationMs)))
    : 0;
  const transitionDuration = reducedMotion ? 'duration-0' : 'duration-500';

  return (
    <div className="pointer-events-auto relative h-full w-full overflow-hidden bg-[#040308] select-none">
      {/* Ambient blurred palette background */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(circle at 20% 22%, ${palette.primary}32 0%, transparent 52%), radial-gradient(circle at 80% 76%, ${palette.accent}2c 0%, transparent 54%), radial-gradient(circle at 50% 48%, ${palette.secondary}26 0%, #030207 78%)`,
        }}
      />

      {/* Full-viewport 60fps floating album cover + multi-directional flying lyrics canvas */}
      <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full" />

      {/* Current playing lyric & song timing — stays visible and integrates seamlessly in fullscreen immersive mode */}
      <div
        className={`pointer-events-none absolute inset-x-0 z-20 flex flex-col items-center px-6 transition-[bottom] ease-[cubic-bezier(0.22,1,0.36,1)] ${transitionDuration} ${
          hideHud ? 'bottom-[clamp(2.25rem,5.5vh,4.5rem)]' : 'bottom-[178px]'
        }`}
      >
        <div
          className={`relative flex flex-col items-center justify-center text-center transition-[gap,max-width] ease-[cubic-bezier(0.22,1,0.36,1)] ${transitionDuration} ${
            hideHud ? 'max-w-3xl gap-2.5' : 'max-w-2xl gap-1'
          }`}
        >
          {/* Frameless atmospheric scrim for crisp contrast when flying shards pass underneath */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-x-16 -inset-y-5 -z-10 rounded-full"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(4, 3, 10, 0.72) 0%, rgba(4, 3, 10, 0.28) 52%, transparent 78%)',
            }}
          />

          <div
            className={`flex items-center justify-center ${
              hideHud ? 'min-h-[36px] sm:min-h-[42px]' : 'min-h-[26px]'
            }`}
          >
            <AnimatePresence mode="wait" initial={false}>
              {activeLyricText ? (
                <motion.p
                  key={`lyric-${track?.id ?? 'idle'}-${activeIndex}`}
                  initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 7, scale: 0.985 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.99 }}
                  transition={{ duration: reducedMotion ? 0.12 : 0.28, ease: [0.22, 1, 0.36, 1] }}
                  className={`line-clamp-2 font-display font-semibold leading-[1.4] text-white py-0.5 will-change-[transform,opacity] ${
                    hideHud
                      ? 'text-lg sm:text-2xl tracking-[0.025em]'
                      : 'text-sm sm:text-base tracking-wide'
                  }`}
                  style={{
                    textShadow: hideHud
                      ? `0 2px 14px rgba(0,0,0,0.95), 0 0 24px ${primaryHex}80, 0 0 46px ${secondaryHex}38`
                      : `0 2px 12px rgba(0,0,0,0.95), 0 0 18px ${primaryHex}88`,
                  }}
                >
                  {activeLyricText}
                </motion.p>
              ) : (
                <motion.p
                  key={`fallback-${track?.id ?? 'idle'}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reducedMotion ? 0.12 : 0.25 }}
                  className={`font-mono uppercase ${
                    hideHud
                      ? 'text-xs sm:text-sm tracking-[0.26em] text-white/60'
                      : 'text-[11px] tracking-[0.22em] text-white/45'
                  }`}
                  style={{
                    textShadow: `0 2px 12px rgba(0,0,0,0.9), 0 0 18px ${primaryHex}44`,
                  }}
                >
                  {track ? `${track.title} • ${track.artist}` : 'Play a track to assemble its floating cover'}
                </motion.p>
              )}
            </AnimatePresence>
          </div>

          {track && (
            <div
              className={`flex items-center font-mono tabular-nums transition-[gap,font-size,letter-spacing,color] ease-[cubic-bezier(0.22,1,0.36,1)] ${transitionDuration} ${
                hideHud
                  ? 'gap-3.5 text-[11px] tracking-[0.18em] text-white/50'
                  : 'gap-2.5 text-[9.5px] tracking-[0.14em] text-white/45'
              }`}
            >
              <span ref={elapsedRef} className={hideHud ? 'text-white/80' : 'text-white/70'}>
                {formatDuration(getLiveProgressMs())}
              </span>
              <span
                className={`relative block rounded-full bg-white/[0.12] transition-[width,height] ease-[cubic-bezier(0.22,1,0.36,1)] ${transitionDuration} ${
                  hideHud ? 'h-[2px] w-36 sm:w-48' : 'h-[1.5px] w-16'
                }`}
              >
                <span className="absolute inset-0 overflow-hidden rounded-full">
                  <span
                    ref={progressFillRef}
                    className="block h-full origin-left rounded-full will-change-transform"
                    style={{
                      width: '100%',
                      transform: `scaleX(${initialProgressRatio})`,
                      backgroundImage: `linear-gradient(90deg, ${secondaryHex}, ${primaryHex}, ${accentHex})`,
                      boxShadow: `0 0 10px ${primaryHex}aa`,
                    }}
                  />
                </span>
                <span
                  ref={progressHeadRef}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 will-change-transform"
                  style={{
                    transform: `translate3d(${(initialProgressRatio - 1) * 100}%, 0, 0)`,
                  }}
                >
                  <span
                    className={`absolute right-0 top-1/2 block -translate-y-1/2 translate-x-1/2 rounded-full bg-white transition-[width,height,opacity] ease-[cubic-bezier(0.22,1,0.36,1)] ${transitionDuration} ${
                      hideHud ? 'h-[5px] w-[5px] opacity-95' : 'h-[3.5px] w-[3.5px] opacity-80'
                    }`}
                    style={{
                      boxShadow: `0 0 8px rgba(255,255,255,0.95), 0 0 14px ${primaryHex}`,
                    }}
                  />
                </span>
              </span>
              <span>{formatDuration(track.durationMs)}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
