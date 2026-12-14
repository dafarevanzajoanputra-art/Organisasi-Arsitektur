import React, { useEffect, useRef } from 'react'

const MONO = 'ui-monospace, "Cascadia Mono", "Consolas", monospace'
const SANS = 'system-ui, "Segoe UI", sans-serif'

const PARTICLE_TYPES = {
  weight: { color: '#38bdf8', size: 6.5 },
  kv: { color: '#34d399', size: 5.5 },
  act: { color: '#c084fc', size: 5 }
}

function rgba(accentRgb, a) {
  return `rgba(${accentRgb}, ${a})`
}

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

function makePath(points) {
  const segs = []
  let total = 0
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i - 1]
    const [x2, y2] = points[i]
    const len = Math.hypot(x2 - x1, y2 - y1)
    if (len < 0.01) continue
    segs.push({ x1, y1, x2, y2, start: total, len })
    total += len
  }
  return { points, segs, total }
}

function pointOnPath(path, t) {
  if (!path || path.total <= 0) return null
  const d = Math.max(0, Math.min(1, t)) * path.total
  for (const s of path.segs) {
    if (d <= s.start + s.len) {
      const k = (d - s.start) / s.len
      return [s.x1 + (s.x2 - s.x1) * k, s.y1 + (s.y2 - s.y1) * k]
    }
  }
  const last = path.segs[path.segs.length - 1]
  return last ? [last.x2, last.y2] : null
}

function seed(i) {
  const x = Math.sin(i * 78.233 + 12.9898) * 43758.5453
  return x - Math.floor(x)
}

function buildLayout(w, h, gpu) {
  const wide = w / h > 1.28
  const inset = Math.max(7, Math.min(12, Math.min(w, h) * 0.018))
  const die = wide
    ? { x: w * 0.265, y: h * 0.085, w: w * 0.47, h: h * 0.83 }
    : { x: w * 0.055, y: h * 0.255, w: w * 0.89, h: h * 0.7 }
  const layout = {
    wide,
    die,
    stacks: [],
    gpc: [],
    smCells: [],
    regions: [],
    l2: null,
    paths: { inbound: [], outbound: [], short: [] }
  }

  let l2
  let gpcArea
  if (wide) {
    l2 = { x: die.x + inset * 1.4, y: die.y + die.h * 0.735, w: die.w - inset * 2.8, h: die.h * 0.175 }
    gpcArea = {
      x: die.x + inset * 1.4,
      y: die.y + die.h * 0.095,
      w: die.w - inset * 2.8,
      h: die.h * 0.565
    }
  } else {
    l2 = { x: die.x + inset * 1.2, y: die.y + die.h * 0.1, w: die.w - inset * 2.4, h: die.h * 0.175 }
    gpcArea = {
      x: die.x + inset * 1.2,
      y: die.y + die.h * 0.36,
      w: die.w - inset * 2.4,
      h: die.h * 0.54
    }
  }
  layout.l2 = l2

  const cols = 4
  const rows = 2
  const gap = Math.max(4, Math.min(9, gpcArea.w * 0.014))
  const gw = (gpcArea.w - gap * (cols - 1)) / cols
  const gh = (gpcArea.h - gap * (rows - 1)) / rows
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const g = {
        id: `gpc-${r * cols + c}`,
        index: r * cols + c,
        x: gpcArea.x + c * (gw + gap),
        y: gpcArea.y + r * (gh + gap),
        w: gw,
        h: gh
      }
      g.cx = g.x + g.w / 2
      g.cy = g.y + g.h / 2
      layout.gpc.push(g)
      layout.regions.push({ id: g.id, kind: 'gpc', rect: g, index: g.index })

      const cellGap = Math.max(1.2, Math.min(3, gw * 0.045))
      const cellW = (g.w * 0.82 - cellGap * 3) / 4
      const cellH = (g.h * 0.76 - cellGap * 3) / 4
      const startX = g.x + g.w * 0.09
      const startY = g.y + g.h * 0.17
      for (let sy = 0; sy < 4; sy++) {
        for (let sx = 0; sx < 4; sx++) {
          layout.smCells.push({
            x: startX + sx * (cellW + cellGap),
            y: startY + sy * (cellH + cellGap),
            w: cellW,
            h: cellH,
            gpc: g.index,
            seed: seed(g.index * 16 + sy * 4 + sx)
          })
        }
      }
    }
  }

  // HBM stacks: kolom kiri/kanan (wide) atau baris atas (narrow)
  const slots = 6
  if (wide) {
    const sw = Math.min(w * 0.113, h * 0.23)
    const sh = Math.min(h * 0.195, (h * 0.84 - (slots / 2 - 1) * 10) / 3)
    const colGap = (h - sh * 3) / 4
    const leftX = Math.max(w * 0.025, die.x - sw - w * 0.07)
    const rightX = Math.min(w - sw - w * 0.025, die.x + die.w + w * 0.07)
    for (let i = 0; i < slots; i++) {
      const col = i < 3 ? 0 : 1
      const row = i % 3
      const s = {
        id: `hbm-${i}`,
        index: i,
        x: col === 0 ? leftX : rightX,
        y: colGap + row * (sh + colGap),
        w: sw,
        h: sh,
        active: i < gpu.stacks,
        side: col === 0 ? 'left' : 'right'
      }
      layout.stacks.push(s)
      if (s.active) layout.regions.push({ id: s.id, kind: 'hbm', rect: s, index: i })
    }
  } else {
    const sw = Math.min((w - 20 - 5 * 5) / slots, 64)
    const sh = Math.min(h * 0.11, 46)
    const totalW = sw * slots + 5 * (w * 0.012)
    const startX = (w - totalW) / 2
    const gapX = w * 0.012
    const y = Math.max(6, h * 0.045)
    for (let i = 0; i < slots; i++) {
      const s = {
        id: `hbm-${i}`,
        index: i,
        x: startX + i * (sw + gapX),
        y,
        w: sw,
        h: sh,
        active: i < gpu.stacks,
        side: 'top'
      }
      layout.stacks.push(s)
      if (s.active) layout.regions.push({ id: s.id, kind: 'hbm', rect: s, index: i })
    }
  }

  layout.regions.push({ id: 'l2', kind: 'l2', rect: l2 })

  // --- Jalur data ---------------------------------------------------------
  const l2cy = l2.y + l2.h / 2
  for (let i = 0; i < layout.stacks.length; i++) {
    const s = layout.stacks[i]
    if (!s.active) continue
    const variants =
      s.side === 'top' ? [s.index % 4, (s.index % 4) + 4] : [s.index % 4, (s.index + 2) % 4]
    for (let v = 0; v < variants.length; v++) {
      const g = layout.gpc[variants[v] + (s.side === 'top' ? 0 : s.index >= 3 ? 4 : 0)]
      if (!g) continue
      let pts
      if (s.side === 'top') {
        const sx = s.x + s.w / 2
        pts = [
          [sx, s.y + s.h],
          [sx, l2.y + l2.h * 0.55],
          [g.cx, l2.y + l2.h * 0.55],
          [g.cx, g.y]
        ]
      } else {
        const sy = s.y + s.h / 2
        const edgeX = s.side === 'left' ? die.x : die.x + die.w
        const dir = s.side === 'left' ? 1 : -1
        const l2Edge = s.side === 'left' ? l2.x : l2.x + l2.w
        pts = [
          [s.side === 'left' ? s.x + s.w : s.x, sy],
          [edgeX, sy],
          [edgeX + dir * inset * 1.1, sy],
          [edgeX + dir * inset * 1.1, l2cy],
          [l2Edge, l2cy],
          [g.cx, l2cy],
          [g.cx, l2.y],
          [g.cx, g.y + g.h]
        ]
      }
      layout.paths.inbound.push({ path: makePath(pts), gpc: g.index, stack: i })
      layout.paths.outbound.push({ path: makePath([...pts].reverse()), gpc: g.index, stack: i })
      layout.paths.short.push({ path: makePath(pts.slice(-2)), gpc: g.index })
    }
  }
  return layout
}

function drawStatic(ctx, layout, gpu, w, h, reduced) {
  const { die, l2, stacks, gpc } = layout
  const accent = gpu.accentRgb
  ctx.clearRect(0, 0, w, h)

  // background
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.65)
  bg.addColorStop(0, rgba(accent, 0.075))
  bg.addColorStop(0.55, 'rgba(5, 9, 13, 0.04)')
  bg.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)

  // dot grid
  ctx.fillStyle = 'rgba(148, 163, 184, 0.075)'
  const step = Math.max(18, Math.min(30, w / 32))
  for (let x = step / 2; x < w; x += step) {
    for (let y = step / 2; y < h; y += step) {
      ctx.fillRect(x, y, 1, 1)
    }
  }

  // static bus traces
  ctx.lineWidth = 1
  for (const p of layout.paths.inbound) {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)'
    ctx.beginPath()
    p.path.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.stroke()
  }
  for (const p of layout.paths.short) {
    ctx.strokeStyle = rgba(accent, 0.14)
    ctx.beginPath()
    p.path.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.stroke()
  }

  // die package
  const packPad = Math.max(5, insetFor(w, h) * 0.8)
  ctx.save()
  ctx.shadowColor = rgba(accent, 0.25)
  ctx.shadowBlur = 28
  const dieGrad = ctx.createLinearGradient(die.x, die.y, die.x, die.y + die.h)
  dieGrad.addColorStop(0, '#0b141d')
  dieGrad.addColorStop(1, '#080e15')
  ctx.fillStyle = dieGrad
  roundRect(ctx, die.x - packPad, die.y - packPad, die.w + packPad * 2, die.h + packPad * 2, 10)
  ctx.fill()
  ctx.restore()

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.17)'
  ctx.lineWidth = 1
  roundRect(ctx, die.x - packPad, die.y - packPad, die.w + packPad * 2, die.h + packPad * 2, 10)
  ctx.stroke()

  const inGrad = ctx.createLinearGradient(die.x, die.y, die.x + die.w, die.y + die.h)
  inGrad.addColorStop(0, rgba(accent, 0.07))
  inGrad.addColorStop(0.55, 'rgba(10, 17, 24, 0.65)')
  inGrad.addColorStop(1, 'rgba(8, 13, 19, 0.8)')
  ctx.fillStyle = inGrad
  roundRect(ctx, die.x, die.y, die.w, die.h, 6)
  ctx.fill()
  ctx.strokeStyle = rgba(accent, 0.33)
  roundRect(ctx, die.x, die.y, die.w, die.h, 6)
  ctx.stroke()

  // corner brackets
  ctx.strokeStyle = rgba(accent, 0.7)
  ctx.lineWidth = 1.4
  const b = Math.min(12, die.w * 0.05)
  const corners = [
    [die.x, die.y, 1, 1],
    [die.x + die.w, die.y, -1, 1],
    [die.x, die.y + die.h, 1, -1],
    [die.x + die.w, die.y + die.h, -1, -1]
  ]
  for (const [x, y, dx, dy] of corners) {
    ctx.beginPath()
    ctx.moveTo(x + dx * b, y)
    ctx.lineTo(x, y)
    ctx.lineTo(x, y + dy * b)
    ctx.stroke()
  }

  // die label
  ctx.font = `500 ${Math.max(7, Math.min(9, w * 0.01))}px ${MONO}`
  ctx.fillStyle = 'rgba(148, 163, 184, 0.55)'
  ctx.textBaseline = 'top'
  ctx.textAlign = 'left'
  ctx.fillText('GH100 DIE', die.x + 9, die.y + 7)
  ctx.textAlign = 'right'
  ctx.fillStyle = rgba(accent, 0.7)
  const stackText = `${gpu.stacks} × ${gpu.memoryType}`
  if (die.w > 330) ctx.fillText(stackText, die.x + die.w - 9, die.y + 7)

  // GPC blocks
  for (const g of gpc) {
    ctx.fillStyle = 'rgba(15, 27, 38, 0.92)'
    roundRect(ctx, g.x, g.y, g.w, g.h, 3.5)
    ctx.fill()
    ctx.strokeStyle = 'rgba(94, 130, 154, 0.28)'
    ctx.lineWidth = 1
    roundRect(ctx, g.x, g.y, g.w, g.h, 3.5)
    ctx.stroke()

    if (g.w > 54) {
      ctx.font = `600 7.5px ${MONO}`
      ctx.fillStyle = 'rgba(125, 155, 178, 0.65)'
      ctx.textAlign = 'left'
      ctx.fillText(`GPC ${g.index}`, g.x + g.w * 0.09, g.y + g.h * 0.055)
      ctx.textAlign = 'right'
      ctx.fillStyle = 'rgba(125, 155, 178, 0.35)'
      ctx.fillText('16 SM', g.x + g.w * 0.91, g.y + g.h * 0.055)
    }
  }

  // SM cells base
  for (const c of layout.smCells) {
    ctx.fillStyle = 'rgba(25, 41, 55, 0.85)'
    ctx.fillRect(c.x, c.y, c.w, c.h)
    ctx.fillStyle = 'rgba(94, 130, 154, 0.22)'
    ctx.fillRect(c.x, c.y, c.w, 0.8)
  }

  // L2
  ctx.fillStyle = 'rgba(11, 29, 38, 0.95)'
  roundRect(ctx, l2.x, l2.y, l2.w, l2.h, 3)
  ctx.fill()
  ctx.strokeStyle = rgba(accent, 0.35)
  ctx.lineWidth = 1
  roundRect(ctx, l2.x, l2.y, l2.w, l2.h, 3)
  ctx.stroke()
  const slices = 16
  const sliceGap = 2
  const sliceW = (l2.w - 10 - sliceGap * (slices - 1)) / slices
  for (let i = 0; i < slices; i++) {
    ctx.fillStyle = rgba(accent, 0.1 + (i % 3) * 0.025)
    ctx.fillRect(l2.x + 5 + i * (sliceW + sliceGap), l2.y + l2.h * 0.3, sliceW, l2.h * 0.4)
  }
  ctx.font = `600 8px ${MONO}`
  ctx.fillStyle = rgba(accent, 0.85)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText('L2', l2.x + 7, l2.y + l2.h * 0.5)
  ctx.textAlign = 'right'
  ctx.fillStyle = 'rgba(159, 190, 210, 0.7)'
  const l2Label = l2.w > 280 ? 'L2 CACHE · 50 MB · 132 SM · SHARED' : 'L2 · 50 MB'
  ctx.fillText(l2Label, l2.x + l2.w - 7, l2.y + l2.h * 0.5)

  // HBM stacks
  for (const s of stacks) {
    drawStackStatic(ctx, s, gpu, w, h, layout.wide)
  }

  // bottom note
  ctx.font = `500 7px ${MONO}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'bottom'
  ctx.fillStyle = 'rgba(100, 116, 139, 0.5)'
  ctx.fillText('TOP VIEW · SKEMATIK, BUKAN SKALA', 12, h - 7)
  ctx.textAlign = 'right'
  const footer = reduced ? 'MOTION REDUCED' : 'DATA FLOW ACTIVE'
  ctx.fillStyle = rgba(accent, 0.5)
  ctx.fillText(footer, w - 12, h - 7)
}

function insetFor(w, h) {
  return Math.max(7, Math.min(12, Math.min(w, h) * 0.018))
}

function drawStackStatic(ctx, s, gpu, w, h, wide) {
  const accent = gpu.accentRgb
  const r = Math.min(5, s.w * 0.1)
  if (!s.active) {
    ctx.save()
    ctx.setLineDash([4, 4])
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.25)'
    ctx.lineWidth = 1
    roundRect(ctx, s.x, s.y, s.w, s.h, r)
    ctx.stroke()
    ctx.restore()
    ctx.font = `500 7px ${MONO}`
    ctx.fillStyle = 'rgba(94, 234, 212, 0.4)'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('EXTRA', s.x + s.w / 2, s.y + s.h / 2 - 4)
    ctx.fillText('H200', s.x + s.w / 2, s.y + s.h / 2 + 4)
    return
  }

  const grad = ctx.createLinearGradient(s.x, s.y, s.x, s.y + s.h)
  grad.addColorStop(0, 'rgba(18, 32, 43, 0.96)')
  grad.addColorStop(1, 'rgba(9, 17, 24, 0.96)')
  ctx.fillStyle = grad
  roundRect(ctx, s.x, s.y, s.w, s.h, r)
  ctx.fill()
  ctx.strokeStyle = rgba(accent, 0.4)
  ctx.lineWidth = 1
  roundRect(ctx, s.x, s.y, s.w, s.h, r)
  ctx.stroke()

  // stacked layer lines
  const innerPad = Math.min(7, s.w * 0.1)
  const layers = 7
  const layerTop = s.y + s.h * 0.22
  const layerH = s.h * 0.66
  for (let i = 0; i < layers; i++) {
    const ly = layerTop + (layerH / layers) * i
    ctx.fillStyle = rgba(accent, 0.055 + (i % 2) * 0.03)
    ctx.fillRect(s.x + innerPad, ly, s.w - innerPad * 2, Math.max(1, layerH / layers - 1.4))
  }

  // inner frame
  ctx.strokeStyle = rgba(accent, 0.14)
  ctx.strokeRect(s.x + innerPad, layerTop - 1, s.w - innerPad * 2, layerH + 1)

  // label
  const tiny = s.w < 68
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.font = `700 ${tiny ? 6.5 : 7.5}px ${MONO}`
  ctx.fillStyle = rgba(accent, 0.9)
  ctx.fillText(tiny ? `H${s.index + 1}` : `HBM3${gpu.memoryType === 'HBM3e' ? 'e' : ''} · ${s.index + 1}`, s.x + s.w / 2, s.y + s.h * 0.075)

  if (!tiny) {
    ctx.font = `500 7px ${MONO}`
    ctx.fillStyle = 'rgba(159, 190, 210, 0.65)'
    ctx.fillText(`${gpu.stackGB} GB`, s.x + s.w / 2, s.y + s.h * 0.9)
  }
}

function hexToRgb(hex) {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function makeSprite(color) {
  const c = document.createElement('canvas')
  c.width = 48
  c.height = 48
  const g = c.getContext('2d')
  const [r, gr, b] = hexToRgb(color)
  const grad = g.createRadialGradient(24, 24, 0, 24, 24, 24)
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)')
  grad.addColorStop(0.2, color)
  grad.addColorStop(0.5, `rgba(${r}, ${gr}, ${b}, 0.35)`)
  grad.addColorStop(1, `rgba(${r}, ${gr}, ${b}, 0)`)
  g.fillStyle = grad
  g.fillRect(0, 0, 48, 48)
  return c
}

function drawGlow(ctx, sprite, x, y, size, alpha) {
  ctx.globalAlpha = alpha
  ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size)
  ctx.globalAlpha = 1
}

export default function DieStage({ gpuKey, gpu, plan, runtime, selectedId, onSelect }) {
  const canvasRef = useRef(null)
  const planRef = useRef(plan)
  const runtimeRef = useRef(runtime)
  const selectedRef = useRef(selectedId)
  const selectRef = useRef(onSelect)
  planRef.current = plan
  runtimeRef.current = runtime
  selectedRef.current = selectedId
  selectRef.current = onSelect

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
      packets: [],
      sprites: {},
      hoverId: null,
      last: performance.now(),
      lastDraw: 0,
      spawnAcc: 0,
      time: 0,
      raf: 0,
      running: false
    }
    const maxParticles = reduced ? 24 : window.innerWidth < 720 ? 90 : 170

    function makeLayout() {
      const rect = canvas.getBoundingClientRect()
      const w = Math.max(1, Math.round(rect.width))
      const h = Math.max(1, Math.round(rect.height))
      state.w = w
      state.h = h
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      state.layout = buildLayout(w, h, gpu)
      const off = document.createElement('canvas')
      off.width = Math.round(w * dpr)
      off.height = Math.round(h * dpr)
      const offCtx = off.getContext('2d')
      offCtx.setTransform(dpr, 0, 0, dpr, 0, 0)
      drawStatic(offCtx, state.layout, gpu, w, h, reduced)
      state.staticCanvas = off
      state.packets = []
      state.sprites = {}
      // Resizing clears the visible buffer. Recompose the static layer right
      // away so the die never flashes empty while the loop is paused off-screen.
      ctx.clearRect(0, 0, w, h)
      ctx.drawImage(off, 0, 0, w, h)
    }

    function sprite(color) {
      if (!state.sprites[color]) state.sprites[color] = makeSprite(color)
      return state.sprites[color]
    }

    function spawn() {
      const rt = runtimeRef.current || {}
      const phase = rt.phase || 'idle'
      const types = phase === 'load'
        ? [['weight', 0.86], ['act', 0.14]]
        : phase === 'prefill'
          ? [['weight', 0.35], ['act', 0.55], ['kv', 0.1]]
          : phase === 'decode'
            ? [['weight', 0.7], ['kv', 0.24], ['act', 0.06]]
            : [['weight', 0.6], ['act', 0.25], ['kv', 0.15]]
      let r = Math.random()
      let type = 'weight'
      for (const [key, weight] of types) {
        if (r < weight) {
          type = key
          break
        }
        r -= weight
      }
      const layout = state.layout
      if (!layout) return
      let pathInfo
      if (type === 'kv') {
        pathInfo = pick(layout.paths.outbound)
      } else if (type === 'act') {
        pathInfo = pick(layout.paths.short)
      } else {
        pathInfo = pick(layout.paths.inbound)
      }
      if (!pathInfo) return
      const fast = type === 'act'
      state.packets.push({
        type,
        path: pathInfo.path,
        t: fast ? 0 : Math.random() * 0.08,
        speed: fast ? 0.8 + Math.random() * 0.6 : 0.34 + Math.random() * 0.3
      })
    }

    function pick(arr) {
      return arr.length ? arr[(Math.random() * arr.length) | 0] : null
    }

    function targetActive(phase, fits) {
      if (!fits) return 0.06
      if (reduced) return 0.4
      if (phase === 'prefill') return 0.94
      if (phase === 'decode') return 0.58
      if (phase === 'load') return 0.2
      return 0.12
    }

    function draw(now) {
      const layout = state.layout
      if (!layout) return
      const dt = Math.min(0.05, Math.max(0.001, (now - state.last) / 1000))
      state.last = now
      state.time += reduced ? 0 : dt
      const { w, h } = state
      const rt = runtimeRef.current || {}
      const phase = rt.phase || 'idle'
      const planNow = planRef.current
      const fits = planNow ? planNow.fits : true
      const usage = planNow ? Math.min(1, planNow.usagePct / 100) : 0.4

      ctx.clearRect(0, 0, w, h)
      if (state.staticCanvas) ctx.drawImage(state.staticCanvas, 0, 0, w, h)

      const accent = gpu.accentRgb

      // HBM usage fill + activity
      const intensity =
        phase === 'load' ? 1 : phase === 'decode' ? 0.9 : phase === 'prefill' ? 0.65 : reduced ? 0.2 : 0.32
      for (const s of layout.stacks) {
        if (!s.active) continue
        const fillH = s.h * 0.66 * usage
        if (fillH > 0.5) {
          const y = s.y + s.h * 0.88 - fillH
          ctx.fillStyle = rgba(accent, 0.1)
          ctx.fillRect(s.x + 4, y, s.w - 8, fillH)
        }
        const pulse = 0.5 + 0.5 * Math.sin(state.time * 2.2 + s.index * 1.4)
        ctx.fillStyle = rgba(accent, 0.1 + pulse * 0.16 * intensity)
        ctx.fillRect(s.x, s.y + s.h - 3, s.w, 2)
      }

      // SM activity
      const target = targetActive(phase, fits)
      const cellColors = ['rgba(56, 189, 248,', 'rgba(129, 140, 248,', 'rgba(94, 234, 212,']
      for (let i = 0; i < layout.smCells.length; i++) {
        const c = layout.smCells[i]
        const wave = 0.5 + 0.5 * Math.sin(state.time * (2.1 + (i % 5) * 0.13) + c.seed * 12)
        const activity = c.seed < target ? 0.32 + wave * 0.55 : 0.04
        if (activity < 0.1) continue
        const ci = (c.gpc + (i % 3)) % 3
        ctx.fillStyle = `${cellColors[ci]} ${activity.toFixed(2)})`
        ctx.fillRect(c.x + 0.5, c.y + 0.5, c.w - 1, c.h - 1)
        if (activity > 0.5) {
          ctx.fillStyle = 'rgba(240, 253, 250, 0.5)'
          ctx.fillRect(c.x + c.w * 0.18, c.y + c.h * 0.46, c.w * 0.64, Math.max(1, c.h * 0.14))
        }
      }

      // L2 activity scan
      const l2 = layout.l2
      const scanX = l2.x + ((state.time * 0.12) % 1) * l2.w
      const scanGrad = ctx.createLinearGradient(scanX - 40, 0, scanX + 6, 0)
      scanGrad.addColorStop(0, rgba(accent, 0))
      scanGrad.addColorStop(1, rgba(accent, 0.16 * intensity))
      ctx.fillStyle = scanGrad
      ctx.fillRect(Math.max(l2.x, scanX - 40), l2.y + 2, Math.min(46, l2.x + l2.w - (scanX - 40)), l2.h - 4)

      // particles
      if (!reduced) {
        const rate =
          phase === 'load' ? 78 : phase === 'prefill' ? 52 : phase === 'decode' ? 46 : phase === 'done' ? 10 : 13
        state.spawnAcc += dt * rate
        while (state.spawnAcc >= 1) {
          state.spawnAcc -= 1
          if (state.packets.length < maxParticles) spawn()
        }
        ctx.save()
        ctx.globalCompositeOperation = 'lighter'
        for (let i = state.packets.length - 1; i >= 0; i--) {
          const p = state.packets[i]
          p.t += dt * p.speed
          if (p.t >= 1) {
            state.packets.splice(i, 1)
            continue
          }
          const info = PARTICLE_TYPES[p.type]
          const pos = pointOnPath(p.path, p.t)
          if (!pos) continue
          const sp = sprite(info.color)
          const fade = Math.min(1, p.t / 0.08, (1 - p.t) / 0.12)
          drawGlow(ctx, sp, pos[0], pos[1], info.size * 2.6, 0.55 * fade)
          drawGlow(ctx, sp, pos[0], pos[1], info.size * 1.15, 0.9 * fade)
          const prev = pointOnPath(p.path, Math.max(0, p.t - 0.035))
          if (prev) {
            ctx.strokeStyle = info.color
            ctx.lineWidth = 1.3
            ctx.globalAlpha = 0.28 * fade
            ctx.beginPath()
            ctx.moveTo(prev[0], prev[1])
            ctx.lineTo(pos[0], pos[1])
            ctx.stroke()
            ctx.globalAlpha = 1
          }
        }
        ctx.restore()
      }

      // hover + selected outlines
      const hover = state.layout.regions.find((r) => r.id === state.hoverId)
      if (hover) outline(ctx, hover.rect, rgba(accent, 0.5), false)
      const sel = state.layout.regions.find((r) => r.id === selectedRef.current)
      if (sel) {
        const pulse = reduced ? 0.8 : 0.6 + 0.35 * Math.sin(state.time * 3)
        outline(ctx, sel.rect, rgba(accent, pulse), true)
      }
    }

    function outline(ctx, r, color, strong) {
      ctx.save()
      ctx.strokeStyle = color
      ctx.lineWidth = strong ? 1.6 : 1
      if (!strong) ctx.setLineDash([3, 3])
      roundRect(ctx, r.x - 2, r.y - 2, r.w + 4, r.h + 4, 5)
      ctx.stroke()
      if (strong) {
        const accent = rgba(gpu.accentRgb, 0.85)
        ctx.strokeStyle = accent
        ctx.setLineDash([])
        const b = Math.min(6, r.w * 0.2)
        const cs = [
          [r.x - 2, r.y - 2, 1, 1],
          [r.x + r.w + 2, r.y - 2, -1, 1],
          [r.x - 2, r.y + r.h + 2, 1, -1],
          [r.x + r.w + 2, r.y + r.h + 2, -1, -1]
        ]
        ctx.lineWidth = 2
        for (const [x, y, dx, dy] of cs) {
          ctx.beginPath()
          ctx.moveTo(x + dx * b, y)
          ctx.lineTo(x, y)
          ctx.lineTo(x, y + dy * b)
          ctx.stroke()
        }
      }
      ctx.restore()
    }

    function loop(now) {
      state.raf = 0
      if (!state.running) return
      if (reduced && now - state.lastDraw < 250) {
        state.raf = requestAnimationFrame(loop)
        return
      }
      state.lastDraw = now
      draw(now)
      state.raf = requestAnimationFrame(loop)
    }

    function start() {
      if (state.running) return
      state.running = true
      state.last = performance.now()
      state.raf = requestAnimationFrame(loop)
    }

    function stop() {
      state.running = false
      if (state.raf) cancelAnimationFrame(state.raf)
      state.raf = 0
    }

    function hitTest(x, y) {
      const regs = state.layout?.regions || []
      for (let i = regs.length - 1; i >= 0; i--) {
        const r = regs[i].rect
        if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return regs[i].id
      }
      return null
    }

    function pointerMove(e) {
      const rect = canvas.getBoundingClientRect()
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top
      const id = hitTest(x, y)
      if (id !== state.hoverId) {
        state.hoverId = id
        canvas.style.cursor = id ? 'pointer' : 'default'
      }
    }

    function pointerLeave() {
      state.hoverId = null
      canvas.style.cursor = 'default'
    }

    function pointerUp(e) {
      const rect = canvas.getBoundingClientRect()
      const id = hitTest(e.clientX - rect.left, e.clientY - rect.top)
      if (id) selectRef.current?.(id)
    }

    const ro = new ResizeObserver(() => {
      makeLayout()
      if (reduced) draw(performance.now())
    })
    ro.observe(canvas)

    let onScreen = true
    const io = new IntersectionObserver(
      (entries) => {
        onScreen = !!entries[0]?.isIntersecting
        if (onScreen && !document.hidden) start()
        else stop()
      },
      { threshold: 0.02 }
    )
    io.observe(canvas)

    const onVis = () => {
      if (document.hidden || !onScreen) stop()
      else start()
    }

    makeLayout()
    start()
    canvas.addEventListener('pointermove', pointerMove)
    canvas.addEventListener('pointerleave', pointerLeave)
    canvas.addEventListener('pointerup', pointerUp)
    document.addEventListener('visibilitychange', onVis)

    return () => {
      stop()
      ro.disconnect()
      io.disconnect()
      canvas.removeEventListener('pointermove', pointerMove)
      canvas.removeEventListener('pointerleave', pointerLeave)
      canvas.removeEventListener('pointerup', pointerUp)
      document.removeEventListener('visibilitychange', onVis)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gpuKey])

  return (
    <canvas
      ref={canvasRef}
      className="die-canvas"
      role="img"
      aria-label={`Diagram die ${gpu.name}. Klik area HBM, L2, atau GPC untuk inspeksi.`}
    />
  )
}
