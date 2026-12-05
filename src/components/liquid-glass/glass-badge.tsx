import { useEffect, useRef } from 'react'

import { drawDom } from './dom-snapshot'
import { GlassStyles } from './glass-layer'
import { getGlassEngine, rgbCss, surfaceColorOf, type GlassView, type Rgb } from './engine'

export type GlassBadgeProps = {
  children: string
  /** Separator colour (CSS). Default: the text colour. */
  dotColor?: string
  /** Loops per second at rest. */
  speed?: number
  /** Opacity of the tint over the backdrop (0–1). */
  tint?: number
  className?: string
}

const OPTION_UNITS = 80
const OPTICS = (OPTION_UNITS * 1.35) / 120

export function GlassBadge({ children, dotColor: _dotColor, speed: _speed, tint = 0.82, className = '' }: GlassBadgeProps) {
  void _dotColor
  void _speed
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const host = canvas?.parentElement
    const ctx = canvas?.getContext('2d')
    const engine = getGlassEngine()
    if (!canvas || !host || !ctx || !engine) return

    let w = 0
    let h = 0
    let surface: Rgb = [1, 1, 1]
    let paint = 'blue'
    let ink = 'white'
    let font = '600 12px sans-serif'
    const snap = { canvas: document.createElement('canvas'), small: document.createElement('canvas'), stale: true, at: 0 }

    const measure = () => {
      w = host.offsetWidth
      h = host.offsetHeight
      const s = engine.resolveColor(surfaceColorOf(host.parentElement))
      surface = [s[0], s[1], s[2]]
      const had = 'glassReady' in host.dataset
      if (had) delete host.dataset.glassReady
      const st = getComputedStyle(host)
      const p = engine.resolveColor(st.backgroundColor)
      if (had) host.dataset.glassReady = ''
      paint = rgbCss([p[0], p[1], p[2]])
      ink = st.color
      font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`
      snap.stale = true
    }

    const view: GlassView = {
      canvas,
      ctx,
      dirty: true,
      visible: false,
      step: () => false,
      lens: (refresh) => {
        if (refresh || !w) measure()
        if (w < 2 || h < 2) return null
        const padX = 6
        const padTop = 8
        const padBottom = Math.round(h * 0.9 + 6)
        const box = host.getBoundingClientRect()
        return {
          left: -padX,
          top: -padTop,
          width: w + 2 * padX,
          height: h + padTop + padBottom,
          unit: h / OPTION_UNITS,
          cx: padX + w / 2,
          cy: padTop + h / 2,
          hx: w / 2,
          hy: h / 2,
          radius: 999,
          bodyX: 0,
          bevel: OPTION_UNITS * 0.42,
          shadow: 0.1,
          shadowSoftness: 30 * OPTICS,
          shadowOffset: 12 * OPTICS,
          strength: 1,
          color: surface,
          surface,
          edgeClear: 0,
          refraction: {
            paint: (back) => {
              const dpr = back.getTransform().a
              back.translate(padX, padTop)
              // What sits behind the badge, painted at a quarter resolution: a cheap blur.
              const now = performance.now()
              const W = back.canvas.width
              const H = back.canvas.height
              if (snap.stale || now - snap.at > 500) {
                snap.stale = false
                snap.at = now
                const sw = Math.max(1, Math.round(W / 4))
                const sh = Math.max(1, Math.round(H / 4))
                snap.small.width = sw
                snap.small.height = sh
                const sc = snap.small.getContext('2d')
                if (sc) {
                  sc.setTransform(dpr / 4, 0, 0, dpr / 4, (padX * dpr) / 4, (padTop * dpr) / 4)
                  sc.fillStyle = rgbCss(surface)
                  sc.fillRect(-padX, -padTop, W, H)
                  const root = host.offsetParent ?? document.body
                  drawDom(sc, root, {
                    origin: { left: box.left, top: box.top },
                    region: { left: box.left - padX, top: box.top - padTop, right: box.right + padX, bottom: box.bottom + padBottom },
                    skip: (el) => el === host,
                    onStale: () => {
                      snap.stale = true
                      view.dirty = true
                      engine.wake()
                    },
                  })
                }
              }
              back.save()
              back.setTransform(1, 0, 0, 1, 0, 0)
              back.imageSmoothingQuality = 'high'
              back.drawImage(snap.small, 0, 0, W, H)
              back.restore()
              back.globalAlpha = tint
              back.fillStyle = paint
              back.fillRect(-padX, -padTop, w + 2 * padX, h + padTop + padBottom)
              back.globalAlpha = 1
              back.font = font
              back.textBaseline = 'middle'
              back.fillStyle = ink
              const mid = h / 2 + 0.5
              back.textAlign = 'center'
              back.fillText(children, w / 2, mid)
            },
            refract: 14 * OPTICS,
            magnify: 0.06,
            dispersion: 0.04,
            blurCenter: 0,
            blurEdge: 1.8,
            frost: 0,
          },
          cursorLight: false,
          pointerLight: false,
          reflection: undefined,
          screenX: box.left + w / 2,
          screenY: box.top + h / 2,
        }
      },
      drawn: () => {
        host.dataset.glassReady = ''
      },
      lost: () => {
        delete host.dataset.glassReady
      },
    }

    const dirty = () => {
      view.dirty = true
      engine.wake()
    }
    const io = new IntersectionObserver(([entry]) => {
      view.visible = entry.isIntersecting
      dirty()
    })
    io.observe(host)
    const ro = new ResizeObserver(dirty)
    ro.observe(host)
    const parent = host.offsetParent
    if (parent) ro.observe(parent)
    engine.add(view)
    return () => {
      engine.remove(view)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      io.disconnect()
      ro.disconnect()
      delete host.dataset.glassReady
    }
  }, [children, tint])

  return (
    <span
      data-glass-host=""
      className={`pointer-events-none inline-flex h-[24px] px-3 items-center justify-center overflow-visible rounded-full bg-emerald-600/85 text-[11px] leading-none font-semibold tracking-wide [:where(&)]:text-white ${className}`}
    >
      <GlassStyles />
      <canvas
        ref={canvasRef}
        aria-hidden
        style={{ position: 'absolute', maxWidth: 'none', pointerEvents: 'none', width: 0, height: 0 }}
      />
      <span className="sr-only">{children}</span>
      <span aria-hidden data-glass-fallback="" className="w-full text-center">
        {children}
      </span>
    </span>
  )
}

export default GlassBadge
