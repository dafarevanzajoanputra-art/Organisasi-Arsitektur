import React, { useEffect, useRef } from 'react'

const MONO = 'ui-monospace, "Cascadia Mono", "Consolas", monospace'

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

function formatMs(sec) {
  if (sec < 0.001) return `${(sec * 1e6).toFixed(0)} µs`
  if (sec < 1) return `${(sec * 1e3).toFixed(1)} ms`
  return `${sec.toFixed(2)} s`
}

function buildLayout(w, h) {
  const narrow = w < 640
  const padX = narrow ? 14 : 24
  const gap = 12
  const top = narrow ? 24 : 32
  const bottom = narrow ? 18 : 24
  const available = Math.max(120, h - top - bottom - gap)
  const laneH = Math.max(82, Math.min(150, available / 2))
  const y0 = top + Math.max(0, (available - laneH * 2) / 2)
  const lanes = [0, 1].map((i) => {
    const y = y0 + i * (laneH + gap)
    return { x: padX, y, w: w - padX * 2, h: laneH }
  })
  const trackPad = narrow ? 58 : 92
  return {
    narrow,
    lanes: lanes.map((lane, i) => {
      const x1 = lane.x + trackPad
      const x2 = lane.x + lane.w - trackPad
      return {
        ...lane,
        i,
        x1,
        x2,
        cy: lane.y + lane.h * (narrow ? 0.56 : 0.62),
        nodeSize: narrow ? 36 : 44
      }
    })
  }
}

function drawStatic(ctx, layout, w, h, pathKey, reduced) {
  ctx.clearRect(0, 0, w, h)
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.7)
  bg.addColorStop(0, 'rgba(56, 189, 248, 0.045)')
  bg.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)

  ctx.fillStyle = 'rgba(148,163,184,.06)'
  const step = 26
  for (let x = step / 2; x < w; x += step) for (let y = step / 2; y < h; y += step) ctx.fillRect(x, y, 1, 1)

  const data = [
    { from: 'HBM', to: pathKey === 'hbm' ? 'SM' : pathKey === 'pcie' ? 'VRAM' : 'GPU B' },
    { from: 'HBM', to: pathKey === 'hbm' ? 'SM' : pathKey === 'pcie' ? 'VRAM' : 'GPU B' }
  ]
  const labels = pathKey === 'hbm' ? ['HBM', 'L2', 'SM'] : pathKey === 'pcie' ? ['HOST', 'PCIe', 'VRAM'] : ['GPU A', 'NVLink', 'GPU B']

  layout.lanes.forEach((lane, i) => {
    const accent = i === 0 ? '56,189,248' : '94,234,212'
    ctx.fillStyle = 'rgba(11, 17, 24, 0.78)'
    roundRect(ctx, lane.x, lane.y, lane.w, lane.h, 8)
    ctx.fill()
    ctx.strokeStyle = `rgba(${accent}, .2)`
    ctx.lineWidth = 1
    roundRect(ctx, lane.x, lane.y, lane.w, lane.h, 8)
    ctx.stroke()

    // source / destination nodes
    const nodeY = lane.y + lane.h * 0.5 - lane.nodeSize / 2
    const sx = lane.x + 12
    const dx = lane.x + lane.w - 12 - lane.nodeSize
    for (const [nx, label, active] of [
      [sx, data[i].from, false],
      [dx, data[i].to, true]
    ]) {
      ctx.fillStyle = 'rgba(15, 27, 38, .95)'
      roundRect(ctx, nx, nodeY, lane.nodeSize, lane.nodeSize, 6)
      ctx.fill()
      ctx.strokeStyle = `rgba(${accent}, ${active ? 0.55 : 0.24})`
      roundRect(ctx, nx, nodeY, lane.nodeSize, lane.nodeSize, 6)
      ctx.stroke()
      ctx.font = `700 ${layout.narrow ? 7 : 8}px ${MONO}`
      ctx.fillStyle = `rgba(${accent}, ${active ? 0.95 : 0.7})`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(label, nx + lane.nodeSize / 2, nodeY + lane.nodeSize / 2)
    }

    // lane label
    ctx.font = `600 ${layout.narrow ? 9 : 10}px ${MONO}`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillStyle = `rgba(${accent}, .85)`
    ctx.fillText(i === 0 ? 'H100 SXM' : 'H200 SXM', lane.x + 12, lane.y + 9)
    ctx.textAlign = 'right'
    ctx.fillStyle = 'rgba(148,163,184,.55)'
    ctx.font = `500 ${layout.narrow ? 8 : 9}px ${MONO}`
    const bw = i === 0 ? '3.35 TB/s' : '4.8 TB/s'
    ctx.fillText(pathKey === 'hbm' ? bw : pathKey === 'pcie' ? 'PCIe 5.0 · 64 GB/s' : 'NVLink · 450 GB/s', lane.x + lane.w - 12, lane.y + 10)

    // track rail
    ctx.fillStyle = 'rgba(148,163,184,.09)'
    roundRect(ctx, lane.x1, lane.cy - 2, lane.x2 - lane.x1, 4, 2)
    ctx.fill()

    // intermediate ticks
    const mids = [0.34, 0.67]
    mids.forEach((m, mi) => {
      const x = lane.x1 + (lane.x2 - lane.x1) * m
      ctx.fillStyle = 'rgba(148,163,184,.22)'
      ctx.fillRect(x - 0.5, lane.cy - 8, 1, 16)
      if (!layout.narrow) {
        ctx.font = `500 8px ${MONO}`
        ctx.fillStyle = 'rgba(148,163,184,.42)'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'top'
        ctx.fillText(labels[mi + 1], x, lane.cy + 10)
      }
    })

    // axis labels
    ctx.font = `500 8px ${MONO}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    ctx.fillStyle = 'rgba(148,163,184,.35)'
    if (!layout.narrow) {
      ctx.fillText(labels[0], (lane.x1 + lane.x2) / 2, lane.cy - 12)
      ctx.fillStyle = 'rgba(148,163,184,.22)'
      ctx.fillText('0%', lane.x1, lane.cy + 22)
      ctx.textAlign = 'right'
      ctx.fillText('100%', lane.x2, lane.cy + 22)
    }
  })

  if (reduced) {
    ctx.font = `500 8px ${MONO}`
    ctx.textAlign = 'left'
    ctx.fillStyle = 'rgba(148,163,184,.4)'
    ctx.fillText('MOTION REDUCED', 14, h - 8)
  }
}

export default function TransferRace({ raceSpec, onFinish, pathKey }) {
  const canvasRef = useRef(null)
  const specRef = useRef(raceSpec)
  const finishRef = useRef(onFinish)
  specRef.current = raceSpec
  finishRef.current = onFinish

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d', { alpha: true, desynchronized: true })
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const state = {
      w: 1,
      h: 1,
      layout: null,
      staticCanvas: null,
      start: 0,
      elapsed: 0,
      seenRun: 0,
      finished: false,
      running: false,
      lastNow: 0,
      raf: 0,
      lastDraw: 0,
      visible: true
    }

    function build() {
      const rect = canvas.getBoundingClientRect()
      const w = Math.max(1, Math.round(rect.width))
      const h = Math.max(1, Math.round(rect.height))
      state.w = w
      state.h = h
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      state.layout = buildLayout(w, h)
      const off = document.createElement('canvas')
      off.width = Math.round(w * dpr)
      off.height = Math.round(h * dpr)
      const offCtx = off.getContext('2d')
      offCtx.setTransform(dpr, 0, 0, dpr, 0, 0)
      drawStatic(offCtx, state.layout, w, h, specRef.current?.pathKey || 'hbm', reduced)
      state.staticCanvas = off
      // Compose immediately: resizing clears the canvas and the loop may be
      // paused when the panel is off-screen.
      draw(performance.now())
    }

    function draw(now) {
      if (!state.layout) return
      const spec = specRef.current
      if (!spec) return
      const dt = Math.min(0.06, (now - (state.lastNow || now)) / 1000)
      state.lastNow = now
      const { w, h } = state

      if (spec.runId !== state.seenRun) {
        state.seenRun = spec.runId
        state.start = now
        state.elapsed = 0
        state.finished = false
        state.running = spec.runId > 0
      }

      const elapsedWall = state.running ? (now - state.start) / 1000 : state.elapsed
      const maxSim = Math.max(spec.times.H100, spec.times.H200, 1e-9)
      const raceWall = reduced ? 0.9 : 5.2
      const finishes = {}
      const progress = {}
      for (const key of ['H100', 'H200']) {
        const share = spec.times[key] / maxSim
        const finishWall = raceWall * share
        progress[key] = state.running || state.finished ? Math.min(1, elapsedWall / finishWall) : 0
        finishes[key] = finishWall
      }
      const wallMax = Math.max(finishes.H100, finishes.H200)
      const done = state.running && elapsedWall >= wallMax
      if (state.running && !reduced) {
        state.lastDraw = now
      }

      ctx.clearRect(0, 0, w, h)
      if (state.staticCanvas) ctx.drawImage(state.staticCanvas, 0, 0, w, h)

      state.layout.lanes.forEach((lane, i) => {
        const key = i === 0 ? 'H100' : 'H200'
        const p = progress[key]
        const accent = i === 0 ? '56,189,248' : '94,234,212'
        const trackLen = lane.x2 - lane.x1

        // completed track
        if (p > 0) {
          const grad = ctx.createLinearGradient(lane.x1, 0, lane.x1 + trackLen, 0)
          grad.addColorStop(0, `rgba(${accent}, .15)`)
          grad.addColorStop(1, `rgba(${accent}, .75)`)
          ctx.save()
          ctx.beginPath()
          roundRect(ctx, lane.x1, lane.cy - 3, trackLen * p, 6, 3)
          ctx.clip()
          ctx.fillStyle = grad
          ctx.fillRect(lane.x1, lane.cy - 3, Math.max(1, trackLen * p), 6)
          ctx.restore()

          // packets
          const spacing = lane.h > 90 ? 20 : 15
          const offset = (now / 1000) * (i === 0 ? 62 : 88)
          const end = trackLen * p
          for (let d = (offset % spacing) + spacing; d < end; d += spacing) {
            const alpha = 0.18 + 0.5 * (1 - d / Math.max(1, end))
            ctx.fillStyle = `rgba(${accent}, ${alpha.toFixed(2)})`
            const size = i === 0 ? 2.4 : 3.1
            ctx.fillRect(lane.x1 + d - size / 2, lane.cy - size / 2, size, size)
          }

          // head glow
          const hx = lane.x1 + end
          const glow = ctx.createRadialGradient(hx, lane.cy, 0, hx, lane.cy, 18)
          glow.addColorStop(0, `rgba(${accent}, .85)`)
          glow.addColorStop(0.3, `rgba(${accent}, .28)`)
          glow.addColorStop(1, `rgba(${accent}, 0)`)
          ctx.fillStyle = glow
          ctx.beginPath()
          ctx.arc(hx, lane.cy, 18, 0, Math.PI * 2)
          ctx.fill()
          ctx.fillStyle = `rgba(${accent}, 1)`
          ctx.beginPath()
          ctx.arc(hx, lane.cy, 3.4, 0, Math.PI * 2)
          ctx.fill()
        }

        // readout — anchored under the bandwidth label so it never covers the SM node
        const simElapsed = Math.min(spec.times[key], spec.times[key] * (p || 0))
        const readoutX = lane.x + lane.w - 12
        ctx.textAlign = 'right'
        ctx.textBaseline = 'top'
        ctx.font = `600 ${state.layout.narrow ? 10 : 12}px ${MONO}`
        ctx.fillStyle = p >= 1 ? `rgba(${accent}, 1)` : 'rgba(203, 213, 225, .9)'
        ctx.fillText(formatMs(state.running || state.finished ? simElapsed : spec.times[key]), readoutX, lane.y + (state.layout.narrow ? 22 : 24))
        ctx.font = `500 ${state.layout.narrow ? 7 : 8}px ${MONO}`
        ctx.fillStyle = 'rgba(148,163,184,.5)'
        ctx.fillText(p >= 1 && (state.running || state.finished) ? 'SELESAI' : `${Math.round(p * 100)}%`, readoutX, lane.y + (state.layout.narrow ? 36 : 40))

        // done badge
        if (p >= 1 && (state.running || state.finished)) {
          const bx = lane.x + lane.w - 112
          const by = lane.y + lane.h - 24
          ctx.fillStyle = `rgba(${accent}, .12)`
          roundRect(ctx, bx, by, 100, 16, 4)
          ctx.fill()
          ctx.strokeStyle = `rgba(${accent}, .4)`
          roundRect(ctx, bx, by, 100, 16, 4)
          ctx.stroke()
          ctx.font = `700 7px ${MONO}`
          ctx.fillStyle = `rgba(${accent}, .95)`
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText('TRANSFER SELESAI', bx + 50, by + 8)
        }

        // idle label
        if (!state.running && !state.finished) {
          ctx.font = `500 8px ${MONO}`
          ctx.fillStyle = 'rgba(148,163,184,.45)'
          ctx.textAlign = 'left'
          ctx.textBaseline = 'middle'
          ctx.fillText('SIAP', lane.x + lane.nodeSize + 22, lane.cy)
        }
      })

      if (done && !state.finished) {
        state.finished = true
        state.running = false
        state.elapsed = elapsedWall
        const winner =
          spec.times.H100 === spec.times.H200 ? 'tie' : spec.times.H100 < spec.times.H200 ? 'H100' : 'H200'
        finishRef.current?.({
          finished: true,
          winner,
          times: { ...spec.times },
          ratio: Math.max(spec.times.H100, spec.times.H200) / Math.min(spec.times.H100, spec.times.H200)
        })
      }

      if (!state.running && state.finished) {
        ctx.font = `600 9px ${MONO}`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'bottom'
        const winner = spec.times.H100 < spec.times.H200 ? 'H200' : spec.times.H100 > spec.times.H200 ? 'H100' : null
        if (winner) {
          ctx.fillStyle = winner === 'H200' ? 'rgba(94,234,212,.85)' : 'rgba(56,189,248,.85)'
          ctx.fillText(
            `${winner} LEBIH CEPAT ${(Math.max(spec.times.H100, spec.times.H200) / Math.min(spec.times.H100, spec.times.H200)).toFixed(2)}×`,
            w / 2,
            h - 7
          )
        } else {
          ctx.fillStyle = 'rgba(148,163,184,.7)'
          ctx.fillText('SERI — jalur ini sama untuk kedua GPU', w / 2, h - 7)
        }
      }
    }

    function loop(now) {
      state.raf = 0
      if (!state.visible) return
      const interval = state.running ? (reduced ? 300 : 0) : 220
      if (now - state.lastDraw < interval) {
        state.raf = requestAnimationFrame(loop)
        return
      }
      state.lastDraw = now
      draw(now)
      state.raf = requestAnimationFrame(loop)
    }

    function start() {
      if (state.raf) return
      state.lastDraw = 0
      state.raf = requestAnimationFrame(loop)
    }
    function stop() {
      if (state.raf) cancelAnimationFrame(state.raf)
      state.raf = 0
    }

    const ro = new ResizeObserver(() => {
      build()
      if (reduced) draw(performance.now())
    })
    ro.observe(canvas)
    const io = new IntersectionObserver(
      (entries) => {
        state.visible = !!entries[0]?.isIntersecting
        if (state.visible && !document.hidden) start()
        else stop()
      },
      { threshold: 0.02 }
    )
    io.observe(canvas)
    const onVis = () => {
      if (document.hidden || !state.visible) stop()
      else start()
    }
    document.addEventListener('visibilitychange', onVis)

    build()
    start()

    return () => {
      stop()
      ro.disconnect()
      io.disconnect()
      document.removeEventListener('visibilitychange', onVis)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathKey])

  return <canvas ref={canvasRef} className="race-canvas" role="img" aria-label="Animasi transfer data H100 dan H200" />
}
