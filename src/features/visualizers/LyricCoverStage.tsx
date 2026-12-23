import { useEffect, useMemo, useRef, useState } from 'react';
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
  const track = useCleflyricStore((s) => s.playback.track);
  const isPlaying = useCleflyricStore((s) => s.playback.isPlaying);
  const palette = useCleflyricStore((s) => s.palette);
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
      if (elapsedRef.current) elapsedRef.current.textContent = formatDuration(progressMs);
      if (progressFillRef.current) {
        const ratio = Math.min(1, Math.max(0, progressMs / Math.max(1, track?.durationMs ?? 1)));
        progressFillRef.current.style.transform = `scaleX(${ratio})`;
      }
    };

    return subscribePlaybackClock(updateProgress);
  }, [isPlaying, track?.durationMs]);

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

    let w = canvas.clientWidth || 1280;
    let h = canvas.clientHeight || 720;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      w = canvas.clientWidth || 1280;
      h = canvas.clientHeight || 720;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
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
    let inFlightMask = new Uint8Array(0);
    let spawnCursor = 0;
    let prevProgress = -1;
    let flyingShards: FlyingShard[] = [];
    let heroWords: HeroFlyingWord[] = [];
    let flashes: ImpactFlash[] = [];
    let sparks: SpaceSpark[] = [];
    let dirCounter = 0;
    let lastHeroNonce = 0;
    let coverSizeSmooth = Math.min(w * 0.44, h * 0.52);

    const resetLockedBuffer = (g: MosaicGrid, mode: BuildMode, upToProgress: number) => {
      if (!lockedCtx) return;
      lockedCtx.clearRect(0, 0, LOCKED_BUFFER_SIZE, LOCKED_BUFFER_SIZE);
      const total = g.cells.length;
      lockedMask = new Uint8Array(total);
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
        reducedMotion: rm,
        durationMs,
        primary,
        secondary,
        accent,
      } = liveRef.current;

      const sample = audioEngine.sample(dt, 1, undefined, playing);
      const bp = playing && !rm ? sample.beatPulse * 0.7 + sample.bass * 0.3 : 0;
      t += dt * (rm ? 0.2 : 1);

      const targetProgress = Math.max(0, Math.min(1, getLiveProgressMs() / durationMs));

      const targetCoverSize = hudHidden
        ? Math.min(w * 0.54, h * 0.62)
        : Math.min(w * 0.44, h * 0.52);
      coverSizeSmooth += (targetCoverSize - coverSizeSmooth) * Math.min(1, dt * 7);
      const coverSize = coverSizeSmooth * (1 + bp * 0.018);

      const floatY = rm ? 0 : Math.sin(t * 1.15) * 11;
      const tilt = rm ? 0 : Math.sin(t * 0.72) * 0.028;
      const centerX = w * 0.5;
      const baseCenterY = hudHidden ? h * 0.48 : h * 0.44;
      const coverY = baseCenterY + floatY;

      // Handle grid / mode initialization & seeks
      if (g) {
        const sorted =
          mode === 'vortex' ? g.sortedVortex : mode === 'bloom' ? g.sortedBloom : g.sortedSwarm;

        if (g !== lastGridRef || mode !== lastModeRef) {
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

      // Multi-color pulsing ambient halo behind floating cover
      const haloR = coverSize * (0.95 + bp * 0.12);
      const haloGrad = ctx.createRadialGradient(centerX, coverY, coverSize * 0.18, centerX, coverY, haloR);
      haloGrad.addColorStop(0, `${primary}44`);
      haloGrad.addColorStop(0.55, `${accent}22`);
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

      // Blit pre-rendered locked lyric mosaic buffer
      ctx.drawImage(lockedCanvas, -half, -half, coverSize, coverSize);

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

      // Crisp holographic glass edge highlight + subtle corner ticks
      drawRoundedRectPath(ctx, -half, -half, coverSize, coverSize, cornerR);
      const rimGrad = ctx.createLinearGradient(-half, -half, half, half);
      rimGrad.addColorStop(0, 'rgba(255,255,255,0.42)');
      rimGrad.addColorStop(0.5, `${primary}55`);
      rimGrad.addColorStop(1, `${secondary}66`);
      ctx.strokeStyle = rimGrad;
      ctx.lineWidth = 1.6;
      ctx.stroke();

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
        trailGrad.addColorStop(1, `rgba(${sh.r},${sh.g},${sh.b},${(sh.ejecting ? 0.55 * (1 - p) : 0.72).toFixed(3)})`);
        ctx.strokeStyle = trailGrad;
        ctx.lineWidth = sh.ejecting ? 2 : 2.2 * (1 - p * 0.45);
        ctx.beginPath();
        ctx.moveTo(prevX, prevY);
        ctx.lineTo(x, y);
        ctx.stroke();

        // Bright starlight tint shifting into exact album RGB pixel color on landing
        const whiteMix = sh.ejecting ? 0.5 : Math.pow(1 - ep, 1.8) * 0.85;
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

      {/* Current playing lyric cleanly positioned above the bottom player */}
      <div
        className={`pointer-events-none absolute inset-x-0 bottom-[178px] z-20 flex flex-col items-center px-4 transition-[opacity,transform] duration-300 ${
          hideHud ? 'opacity-0 translate-y-3' : 'opacity-100 translate-y-0'
        }`}
      >
        <div className="flex min-h-[28px] max-w-2xl flex-col items-center justify-center gap-1 text-center">
          {activeLyricText ? (
            <p
              className="line-clamp-2 font-display text-sm sm:text-base font-semibold leading-[1.45] tracking-wide text-white py-0.5"
              style={{
                textShadow: `0 2px 12px rgba(0,0,0,0.95), 0 0 18px ${palette.primary}88`,
              }}
            >
              {activeLyricText}
            </p>
          ) : (
            <p className="text-xs uppercase tracking-[0.22em] text-white/45">
              {track ? `${track.title} • ${track.artist}` : 'Play a track to assemble its floating cover'}
            </p>
          )}
          {track && (
            <div className="flex items-center gap-2 font-mono text-[9.5px] tabular-nums tracking-[0.12em] text-white/45">
              <span ref={elapsedRef} className="text-white/70">{formatDuration(getLiveProgressMs())}</span>
              <span className="h-[1.5px] w-14 overflow-hidden rounded-full bg-white/15">
                <span
                  ref={progressFillRef}
                  className="block h-full origin-left rounded-full"
                  style={{
                    width: '100%',
                    transform: `scaleX(${Math.min(1, Math.max(0, getLiveProgressMs() / Math.max(1, track.durationMs)))})`,
                    backgroundColor: palette.primary || '#a78bfa',
                  }}
                />
              </span>
              <span>{formatDuration(track.durationMs)}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
