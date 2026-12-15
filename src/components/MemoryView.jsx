import React, { useMemo } from 'react'
import { ArrowUpRight, CircleAlert, Database, Sparkles } from 'lucide-react'
import { GPUS, MODEL_PRESETS, PRECISIONS } from '../data/gpus.js'
import { analyze } from '../lib/simulate.js'
import { fmtPct, fmtTime, fmtTps } from '../lib/format.js'
import VramGauge, { SEG_COLORS } from './VramGauge.jsx'
import { CapacityBar, PageHead, PrecisionPicker, ScenarioBar } from './ui.jsx'

function HbmRack({ gpu, usage, accent }) {
  const fill = Math.min(100, usage)
  const over = usage > 100
  return (
    <div className="hbm-rack">
      <div className="hbm-chips">
        {Array.from({ length: gpu.stacks }).map((_, i) => (
          <div
            className={`hbm-chip ${over ? 'is-over' : ''}`}
            key={i}
            style={{ '--accent': accent }}
            title={`Stack ${i + 1} · ${gpu.stackGB} GB`}
          >
            <div className="hbm-chip-grid">
              {Array.from({ length: 7 }).map((__, j) => (
                <i key={j} />
              ))}
            </div>
            <div className="hbm-chip-fill" style={{ height: `${fill}%` }} />
            <span>{i + 1}</span>
          </div>
        ))}
      </div>
      <div className="hbm-rack-meta">
        <b>{gpu.stacks} × {gpu.stackGB} GB {gpu.memoryType}</b>
        <span>{gpu.busBits}-bit bus · {gpu.bandwidthTBps} TB/s</span>
        <em>{gpu.memoryGB} GB dapat dipakai</em>
      </div>
    </div>
  )
}

function SegLegend({ segments }) {
  return (
    <div className="seg-legend">
      {segments.map((s) => (
        <div key={s.key}>
          <i style={{ background: SEG_COLORS[s.color] }} />
          <span>{s.label}</span>
          <b>{s.gb.toFixed(2)} GB</b>
        </div>
      ))}
    </div>
  )
}

function MemoryCard({ plan }) {
  const gpu = plan.gpu
  return (
    <div className="mem-card panel" style={{ '--accent': gpu.accent, '--accent-soft': `rgba(${gpu.accentRgb}, .06)` }}>
      <div className="mem-card-head">
        <div>
          <span className="eyebrow">{gpu.short} SXM</span>
          <h3>{gpu.name}</h3>
        </div>
        <span className={`mini-badge ${plan.fits ? 'ok' : 'bad'}`}>{plan.fits ? 'MUAT' : 'OVERFLOW'}</span>
      </div>

      <div className="mem-usage-row">
        <VramGauge plan={plan} size={138} accent={gpu.accent} />
        <div className="mem-usage-copy">
          <div className="mem-big">
            {plan.totalGB.toFixed(1)} <small>GB dibutuhkan</small>
          </div>
          <div className="mem-sub">
            dari {gpu.memoryGB} GB kapasitas · {fmtPct(plan.usagePct)} terpakai
          </div>
          <div className={`mem-headroom ${plan.fits ? 'ok' : 'bad'}`}>
            {plan.fits ? `${plan.freeGB.toFixed(1)} GB tersisa` : `${Math.abs(plan.freeGB).toFixed(1)} GB melebihi kapasitas`}
          </div>
        </div>
        <div className="mem-side-stats">
          <div>
            <span>KV cache</span>
            <b>{plan.kvGB.toFixed(2)} GB</b>
          </div>
          <div>
            <span>Max batch</span>
            <b>{plan.maxBatch > 0 ? plan.maxBatch : '—'}</b>
          </div>
          <div>
            <span>Throughput</span>
            <b>{fmtTps(plan.tokensPerSec)}</b>
          </div>
        </div>
      </div>

      <CapacityBar segments={plan.segments} capacity={gpu.memoryGB} used={plan.totalGB} />
      <SegLegend segments={plan.segments} />

      <HbmRack gpu={gpu} usage={plan.usagePct} accent={gpu.accent} />
    </div>
  )
}

function ContextChart({ params, onParam }) {
  const W = 720
  const H = 240
  const pad = { l: 42, r: 16, t: 18, b: 28 }
  const maxCtx = 8192
  const steps = 20
  const series = []
  let maxY = 0
  for (let i = 0; i <= steps; i++) {
    const context = 256 + ((maxCtx - 256) / steps) * i
    const r = analyze({ ...params, context }, 'H100')
    series.push({ context, value: r.totalGB })
    if (r.totalGB > maxY) maxY = r.totalGB
  }
  maxY = Math.max(maxY, 160) * 1.08
  const x = (ctx) => pad.l + ((ctx - 256) / (maxCtx - 256)) * (W - pad.l - pad.r)
  const y = (v) => H - pad.b - (v / maxY) * (H - pad.t - pad.b)
  const path = series.map((p, i) => `${i ? 'L' : 'M'}${x(p.context).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')
  const area = `${path} L${x(maxCtx).toFixed(1)},${H - pad.b} L${x(256).toFixed(1)},${H - pad.b} Z`
  const xticks = [1024, 2048, 4096, 8192]
  const yStep = maxY > 320 ? 80 : maxY > 200 ? 60 : 40
  const yticks = []
  for (let v = 0; v <= maxY; v += yStep) yticks.push(v)
  const currentX = x(Math.min(maxCtx, Math.max(256, params.context)))

  const click = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - rect.left) / rect.width) * W
    const ratio = Math.max(0, Math.min(1, (px - pad.l) / (W - pad.l - pad.r)))
    const ctx = Math.round((256 + ratio * (maxCtx - 256)) / 256) * 256
    onParam('context', Math.max(256, Math.min(8192, ctx)))
  }

  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="context-chart" onClick={click} role="img" aria-label="Kebutuhan VRAM terhadap panjang konteks">
        <defs>
          <linearGradient id="ctx-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#c084fc" stopOpacity=".22" />
            <stop offset="1" stopColor="#c084fc" stopOpacity="0" />
          </linearGradient>
        </defs>
        {yticks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="rgba(148,163,184,.1)" strokeDasharray="3 5" />
            <text x={pad.l - 8} y={y(v) + 3} textAnchor="end" className="chart-axis">{v} GB</text>
          </g>
        ))}
        {xticks.map((v) => (
          <text key={v} x={x(v)} y={H - 9} textAnchor="middle" className="chart-axis">
            {v >= 1024 ? `${v / 1024}K` : v}
          </text>
        ))}
        <line x1={pad.l} x2={W - pad.r} y1={y(GPUS.H100.memoryGB)} y2={y(GPUS.H100.memoryGB)} stroke="#38bdf8" strokeDasharray="5 4" opacity=".65" />
        <text x={W - pad.r - 3} y={y(GPUS.H100.memoryGB) - 5} textAnchor="end" className="chart-line-label" fill="#7dd3fc">H100 · 80 GB</text>
        <line x1={pad.l} x2={W - pad.r} y1={y(GPUS.H200.memoryGB)} y2={y(GPUS.H200.memoryGB)} stroke="#5eead4" strokeDasharray="5 4" opacity=".65" />
        <text x={W - pad.r - 3} y={y(GPUS.H200.memoryGB) - 5} textAnchor="end" className="chart-line-label" fill="#5eead4">H200 · 141 GB</text>
        <path d={area} fill="url(#ctx-area)" />
        <path d={path} fill="none" stroke="#c084fc" strokeWidth="2" />
        <line x1={currentX} x2={currentX} y1={pad.t} y2={H - pad.b} stroke="rgba(192,132,252,.5)" strokeDasharray="2 4" />
        <circle cx={currentX} cy={y(Math.min(maxY, series.reduce((best, p) => (Math.abs(p.context - params.context) < Math.abs(best.context - params.context) ? p : best)).value))} r="4" fill="#c084fc" stroke="#0b1119" strokeWidth="2" />
        <text x={pad.l} y={pad.t - 4} className="chart-title">KEBUTUHAN VRAM (GB) vs KONTEKS</text>
      </svg>
      <p className="chart-hint">Klik grafik untuk mengubah panjang konteks. Garis putus-putus = kapasitas HBM.</p>
    </div>
  )
}

export default function MemoryView({ params, onParam, results, gpuKey, onGpu }) {
  const models = useMemo(
    () => MODEL_PRESETS.map((m) => ({ model: m, H100: analyze({ ...params, modelB: m }, 'H100'), H200: analyze({ ...params, modelB: m }, 'H200') })),
    [params]
  )
  const quant = useMemo(
    () => PRECISIONS.map((p) => ({ p, H100: analyze({ ...params, precision: p.key }, 'H100'), H200: analyze({ ...params, precision: p.key }, 'H200') })),
    [params]
  )
  const currentGpu = results[gpuKey]
  const h100 = results.H100
  const h200 = results.H200

  return (
    <div className="view">
      <PageHead
        eyebrow="LAB 02 / MEMORY CAPACITY"
        title="Kapasitas memori adalah batas pertama."
        desc="Sebelum GPU bisa menghitung, bobot model, KV cache, dan workspace harus muat di HBM. Bandingkan kebutuhan skenario aktif dengan kapasitas kedua akselerator."
      >
        <span className="head-chip">HBM3 80 GB → HBM3e 141 GB</span>
      </PageHead>

      <ScenarioBar params={params} onParam={onParam} />

      <div className="stats-strip">
        <div className="stat panel">
          <span className="eyebrow">KAPASITAS H200</span>
          <b>+{h200.gpu.memoryGB - h100.gpu.memoryGB} GB <small>/ +76.3%</small></b>
          <p>Ruangan ekstra untuk model lebih besar, konteks lebih panjang, atau batch lebih tinggi.</p>
        </div>
        <div className="stat panel">
          <span className="eyebrow">KEBUTUHAN AKTIF</span>
          <b>{currentGpu.totalGB.toFixed(1)} GB <small>/ {currentGpu.gpu.short}</small></b>
          <p>{currentGpu.fits ? `${currentGpu.freeGB.toFixed(1)} GB masih tersisa.` : `Kelebihan ${Math.abs(currentGpu.freeGB).toFixed(1)} GB — perlu presisi/batch lebih rendah.`}</p>
        </div>
        <div className="stat panel">
          <span className="eyebrow">KV CACHE</span>
          <b>{currentGpu.kvGB.toFixed(2)} GB <small>/ batch {params.batch}</small></b>
          <p>KV cache tumbuh linear dengan konteks dan batch; bobot tetap selama inferensi.</p>
        </div>
        <div className="stat panel">
          <span className="eyebrow">MODEL LOAD</span>
          <b>{fmtTime(currentGpu.modelLoadSec)} <small>{currentGpu.gpu.short}</small></b>
          <p>Waktu streaming bobot dari HBM pada bandwidth efektif {currentGpu.effBandwidthTBps.toFixed(2)} TB/s.</p>
        </div>
      </div>

      <div className="mem-grid">
        <MemoryCard plan={h100} />
        <MemoryCard plan={h200} />
      </div>

      <div className="two-col">
        <div className="panel chart-panel">
          <div className="panel-head">
            <span className="eyebrow">KONTEKS &amp; MEMORI</span>
            <span className="head-meta">model {params.modelB}B · batch {params.batch}</span>
          </div>
          <ContextChart params={params} onParam={onParam} />
        </div>

        <div className="panel formula-panel">
          <div className="panel-head">
            <span className="eyebrow">DARI MANA ANGKA INI?</span>
            <Database size={13} className="head-icon" />
          </div>
          <div className="formula-list">
            <div>
              <b>Bobot</b>
              <code>params × byte/presisi</code>
              <span>{params.modelB}B × {PRECISIONS.find((p) => p.key === params.precision)?.bytes} B = {currentGpu.weightGB.toFixed(1)} GB</span>
            </div>
            <div>
              <b>KV cache</b>
              <code>0.0185 MB × B × token × batch</code>
              <span>≈ {currentGpu.kvGB.toFixed(2)} GB untuk {params.context + params.output} token</span>
            </div>
            <div>
              <b>Overhead</b>
              <code>1.1 GB + 2% bobot</code>
              <span>CUDA context, kernel, workspace, fragmentasi</span>
            </div>
          </div>
          <div className="formula-note">
            <CircleAlert size={14} />
            <p>
              Heuristik ini tidak memasukkan optimizer, activation checkpointing, multi-GPU sharding, atau
              implementasi quantization tertentu. Gunakan sebagai intuisi, bukan anggaran memori produksi.
            </p>
          </div>
        </div>
      </div>

      <div className="panel fit-matrix">
        <div className="panel-head">
          <span className="eyebrow">FIT MATRIX · {params.precision} · BATCH {params.batch}</span>
          <span className="head-meta">klik baris untuk memilih model</span>
        </div>
        <div className="matrix-table">
          <div className="matrix-row matrix-head">
            <span>Model</span>
            <span>H100 · 80 GB</span>
            <span>H200 · 141 GB</span>
          </div>
          {models.map((row) => (
            <button
              key={row.model}
              className={`matrix-row ${params.modelB === row.model ? 'is-active' : ''}`}
              onClick={() => onParam('modelB', row.model)}
            >
              <span className="matrix-model">{row.model}B <em>{PRECISIONS.find((p) => p.key === params.precision)?.label}</em></span>
              <span className={`matrix-cell ${row.H100.fits ? 'ok' : 'bad'}`}>
                <i>{row.H100.fits ? '✓' : '✕'}</i>
                {row.H100.totalGB.toFixed(1)} GB
                <small>{row.H100.fits ? 'muat' : 'overflow'}</small>
              </span>
              <span className={`matrix-cell ${row.H200.fits ? 'ok' : 'bad'}`}>
                <i>{row.H200.fits ? '✓' : '✕'}</i>
                {row.H200.totalGB.toFixed(1)} GB
                <small>{row.H200.fits ? 'muat' : 'overflow'}</small>
              </span>
            </button>
          ))}
        </div>
        <p className="matrix-note">
          Konteks {params.context}, output {params.output}, batch {params.batch}. Angka termasuk KV cache dan overhead.
        </p>
      </div>

      <div className="panel quant-panel">
        <div className="panel-head">
          <span className="eyebrow">QUANTIZATION · MODEL {params.modelB}B</span>
          <Sparkles size={13} className="head-icon" />
        </div>
        <div className="quant-grid">
          {quant.map(({ p, H100, H200 }) => (
            <button
              key={p.key}
              className={`quant-card ${params.precision === p.key ? 'is-active' : ''}`}
              onClick={() => onParam('precision', p.key)}
            >
              <div className="quant-top">
                <b>{p.label}</b>
                <span>{p.bytes} B / param</span>
              </div>
              <div className="quant-weight">{H100.weightGB.toFixed(1)} <small>GB bobot</small></div>
              <div className="quant-fits">
                <span className={H100.fits ? 'ok' : 'bad'}>H100 {H100.fits ? 'muat' : 'over'}</span>
                <span className={H200.fits ? 'ok' : 'bad'}>H200 {H200.fits ? 'muat' : 'over'}</span>
              </div>
            </button>
          ))}
        </div>
        <div className="quant-caption">
          <ArrowUpRight size={13} />
          Presisi lebih rendah memangkas bobot secara linear. Compute Tensor Core juga berubah: FP8 dan INT8 ≈ 2× FP16 (peak dense).
          INT4 hanya menghemat memori: Hopper tidak punya Tensor Core INT4, jadi bobot di-dequantize dan dihitung di FP16.
        </div>
      </div>
    </div>
  )
}
