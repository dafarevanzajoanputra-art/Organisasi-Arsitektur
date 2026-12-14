import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  ArrowRight,
  CircleAlert,
  Cpu,
  Gauge,
  HardDrive,
  Layers,
  Play,
  RotateCcw,
  Zap
} from 'lucide-react'
import { GPUS, MODEL_PRESETS } from '../data/gpus.js'
import { fmtGB, fmtPct, fmtTime, fmtTps } from '../lib/format.js'
import { fitSuggestion } from '../lib/simulate.js'
import DieStage from './DieStage.jsx'
import VramGauge, { SEG_COLORS } from './VramGauge.jsx'
import { PageHead, PrecisionPicker, RangeField } from './ui.jsx'

const PHASES = [
  { key: 'load', label: 'Stream bobot' },
  { key: 'prefill', label: 'Prefill' },
  { key: 'decode', label: 'Decode' }
]

const STEPS = [
  {
    key: 'hbm',
    num: '01',
    title: 'HBM',
    desc: 'Bobot, KV cache, dan aktivasi disimpan di memori HBM.',
    color: '#38bdf8'
  },
  {
    key: 'l2',
    num: '02',
    title: 'L2 Cache',
    desc: 'Cache 50 MB menjembatani HBM dan SM dengan latensi lebih rendah.',
    color: '#22d3ee'
  },
  {
    key: 'sm',
    num: '03',
    title: 'SM + Tensor Core',
    desc: '132 SM mengeksekusi matriks attention dan feed-forward.',
    color: '#c084fc'
  },
  {
    key: 'out',
    num: '04',
    title: 'Token output',
    desc: 'Hasil diubah menjadi token, satu langkah demi satu langkah.',
    color: '#34d399'
  }
]

function statusLabel(phase, running) {
  if (phase === 'load') return 'STREAMING'
  if (phase === 'prefill') return 'PREFILL'
  if (phase === 'decode') return 'DECODE'
  if (phase === 'done') return 'SELESAI'
  return 'IDLE'
}

function inspectData(id, gpu, plan) {
  if (!id) {
    return {
      tag: 'INSPECT',
      title: 'Pilih komponen di dalam die',
      text: 'Klik tumpukan HBM, L2 cache, atau blok GPC untuk memahami perannya. Animasi partikel menunjukkan aliran data selama inferensi.',
      stat: 'HBM → L2 → SM → Tensor Core'
    }
  }
  if (id.startsWith('hbm')) {
    const n = Number(id.split('-')[1]) + 1
    return {
      tag: `HBM STACK ${n}`,
      title: `${gpu.memoryType} · ${gpu.stackGB} GB`,
      text: `Tumpukan memori ${n} dari ${gpu.stacks}. Bobot model dan KV cache berada di sini. Setiap token decode membaca ulang seluruh bobot dari HBM — pada model besar, inilah bottleneck utama.`,
      stat: `${gpu.stacks} stack · ${gpu.memoryGB} GB · ${gpu.bandwidthTBps} TB/s`
    }
  }
  if (id === 'l2') {
    return {
      tag: 'L2 CACHE',
      title: '50 MB cache bersama',
      text: 'Data dari HBM singgah di L2 sebelum didistribusikan ke SM. Kapasitasnya kecil dibanding HBM, tetapi bandwidth dan latensinya lebih baik. Tile matriks yang dipakai berulang bisa tetap dekat dengan compute.',
      stat: '50 MB · shared across 132 SM'
    }
  }
  if (id.startsWith('gpc')) {
    const n = Number(id.split('-')[1]) + 1
    return {
      tag: `GPC ${n} / 8`,
      title: 'Streaming Multiprocessor',
      text: 'Satu GPC berisi sekumpulan SM. Setiap SM menggabungkan CUDA core, Tensor Core, register file, dan shared memory. Tensor Core melakukan operasi matriks yang mendominasi attention dan feed-forward.',
      stat: `${gpu.smCount} SM total · Tensor Core FP16 ${gpu.fp16Tflops} TFLOPS`
    }
  }
  return {
    tag: 'GPU DIE',
    title: gpu.name,
    text: 'Hopper GH100 menggabungkan GPC, L2 cache, dan pengendali memori dalam satu die. Kapasitas dan bandwidth memori adalah pembeda utama H100 dan H200; compute-nya sama.',
    stat: `${gpu.memoryGB} GB ${gpu.memoryType} · ${gpu.bandwidthTBps} TB/s`
  }
}

function DonutLegend({ segments }) {
  return (
    <div className="gauge-legend">
      {segments.map((s) => (
        <div key={s.key}>
          <span className="legend-swatch" style={{ background: SEG_COLORS[s.color] }} />
          <span>{s.label}</span>
          <b>{s.gb.toFixed(2)} GB</b>
        </div>
      ))}
    </div>
  )
}

export default function SimulatorView({ gpuKey, onGpu, params, onParam, onReset, results, onTab }) {
  const selected = results[gpuKey]
  const gpu = selected.gpu
  const other = results[gpuKey === 'H100' ? 'H200' : 'H100']
  const [phase, setPhase] = useState('idle')
  const [running, setRunning] = useState(false)
  const [inspectId, setInspectId] = useState(null)
  const runRef = useRef({ phase: 'idle', progress: 0, tokenProgress: 0, running: false })
  const phaseRef = useRef('idle')
  const rafRef = useRef(0)
  const barRef = useRef(null)
  const tokenRef = useRef(null)
  const planRef = useRef(selected)
  planRef.current = selected

  const inspect = useMemo(() => inspectData(inspectId, gpu, selected), [inspectId, gpu, selected])
  const suggestion = useMemo(
    () => (selected.fits ? null : fitSuggestion(params, gpuKey)),
    [selected.fits, params, gpuKey]
  )

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [])

  useEffect(() => {
    // GPU berganti: hentikan run dan bersihkan pilihan.
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    rafRef.current = 0
    runRef.current = { phase: 'idle', progress: 0, tokenProgress: 0, running: false }
    phaseRef.current = 'idle'
    setPhase('idle')
    setRunning(false)
    setInspectId(null)
    if (barRef.current) barRef.current.style.transform = 'scaleX(0)'
    if (tokenRef.current) tokenRef.current.textContent = `0 / ${params.output}`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gpuKey])

  const setPhaseOnce = (p) => {
    if (phaseRef.current === p) return
    phaseRef.current = p
    runRef.current.phase = p
    setPhase(p)
  }

  const stopRun = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    rafRef.current = 0
    runRef.current.running = false
    if (barRef.current) barRef.current.style.transform = 'scaleX(0)'
    if (tokenRef.current) tokenRef.current.textContent = `0 / ${planRef.current.params.output}`
    phaseRef.current = 'idle'
    runRef.current.phase = 'idle'
    setPhase('idle')
    setRunning(false)
  }

  const start = () => {
    if (!planRef.current.fits) return
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    const output = planRef.current.params.output
    const d1 = 1800
    const d2 = 1500
    const d3 = 3200
    const total = d1 + d2 + d3
    const t0 = performance.now()
    runRef.current = { phase: 'load', progress: 0, tokenProgress: 0, running: true }
    setRunning(true)
    setPhaseOnce('load')
    if (tokenRef.current) tokenRef.current.textContent = `0 / ${output}`
    const tick = (now) => {
      const elapsed = now - t0
      let ph = 'load'
      let local = 0
      if (elapsed < d1) {
        ph = 'load'
        local = elapsed / d1
      } else if (elapsed < d1 + d2) {
        ph = 'prefill'
        local = (elapsed - d1) / d2
      } else if (elapsed < total) {
        ph = 'decode'
        local = (elapsed - d1 - d2) / d3
      } else {
        ph = 'done'
        local = 1
      }
      setPhaseOnce(ph)
      runRef.current.progress = Math.min(1, elapsed / total)
      runRef.current.tokenProgress = ph === 'decode' ? local : ph === 'done' ? 1 : 0
      if (barRef.current) barRef.current.style.transform = `scaleX(${Math.min(1, elapsed / total)})`
      if (tokenRef.current) {
        const done = Math.round(output * (ph === 'decode' ? local : ph === 'done' ? 1 : 0))
        tokenRef.current.textContent = `${done} / ${output}`
      }
      if (elapsed >= total) {
        runRef.current.running = false
        rafRef.current = 0
        setRunning(false)
        setPhase('done')
        phaseRef.current = 'done'
        runRef.current.phase = 'done'
        return
      }
      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
  }

  const handleGpu = (key) => {
    if (key === gpuKey) return
    onGpu(key)
  }

  const handleReset = () => {
    stopRun()
    setInspectId(null)
    onReset()
  }

  const speedGain =
    selected.requestSec > 0 ? ((other.requestSec - selected.requestSec) / other.requestSec) * 100 : 0
  const ratio =
    selected.requestSec > 0 && other.requestSec > 0
      ? Math.max(selected.requestSec, other.requestSec) / Math.min(selected.requestSec, other.requestSec)
      : 0

  return (
    <div className="view">
      <PageHead
        eyebrow="INTERACTIVE DIE EXPLORER"
        title="Bagaimana GPU AI memindahkan data."
        desc="Pilih akselerator, atur model, lalu jalankan satu siklus inferensi. Partikel pada die merepresentasikan aliran bobot, KV cache, dan aktivasi."
      >
        <span className={`head-badge ${selected.fits ? 'ok' : 'bad'}`}>
          <i />
          {selected.fits ? 'MUAT DI VRAM' : 'VRAM TIDAK CUKUP'}
        </span>
        <button className="ghost-btn" onClick={handleReset} title="Kembalikan parameter awal">
          <RotateCcw size={14} /> Reset
        </button>
      </PageHead>

      <div className="sim-layout">
        <aside className="control-rail panel">
          <div className="panel-head">
            <span className="eyebrow">KONFIGURASI</span>
            <span className="head-meta">AKSELERATOR</span>
          </div>

          <div className="gpu-switch">
            {Object.values(GPUS).map((g) => {
              const r = results[g.key]
              return (
                <button
                  key={g.key}
                  className={`gpu-option ${gpuKey === g.key ? 'is-active' : ''}`}
                  onClick={() => handleGpu(g.key)}
                  style={{ '--accent': g.accent, '--accent-soft': `rgba(${g.accentRgb}, .1)` }}
                >
                  <span className="gpu-option-top">
                    <b>{g.short}</b>
                    <span className={`fit-dot ${r.fits ? 'ok' : 'bad'}`} />
                  </span>
                  <span className="gpu-option-spec">
                    {g.memoryGB} GB · {g.bandwidthTBps} TB/s
                  </span>
                  <span className="gpu-option-sub">{g.memoryType} SXM · 989 TFLOPS</span>
                </button>
              )
            })}
          </div>

          <div className="rail-section">
            <RangeField
              label="Ukuran model"
              value={params.modelB}
              min={1}
              max={180}
              onChange={(v) => onParam('modelB', v)}
              display={`${params.modelB}B`}
              presets={MODEL_PRESETS.map((m) => ({ value: m, label: `${m}B` }))}
            />
            <div className="precision-block">
              <span className="field-label">Presisi bobot</span>
              <PrecisionPicker value={params.precision} onChange={(v) => onParam('precision', v)} />
            </div>
          </div>

          <div className="rail-section rail-grid">
            <RangeField
              label="Batch"
              value={params.batch}
              min={1}
              max={64}
              onChange={(v) => onParam('batch', v)}
              display={params.batch}
            />
            <RangeField
              label="Konteks"
              value={params.context}
              min={256}
              max={8192}
              step={256}
              onChange={(v) => onParam('context', v)}
              display={params.context >= 1024 ? `${(params.context / 1024).toFixed(1)}K` : params.context}
            />
            <RangeField
              label="Token output"
              value={params.output}
              min={32}
              max={512}
              step={32}
              onChange={(v) => onParam('output', v)}
              display={params.output}
            />
            <RangeField
              label="Efisiensi"
              value={params.efficiency}
              min={0.5}
              max={0.95}
              step={0.05}
              onChange={(v) => onParam('efficiency', v)}
              display={`${Math.round(params.efficiency * 100)}%`}
            />
          </div>

          <div className={`rail-status ${selected.fits ? 'ok' : 'bad'}`}>
            {selected.fits ? (
              <>
                <span><i />Muatan muat</span>
                <b>Sisa {selected.freeGB.toFixed(1)} GB</b>
              </>
            ) : (
              <>
                <span><i />Overflow VRAM</span>
                <b>{Math.abs(selected.freeGB).toFixed(1)} GB lebih</b>
              </>
            )}
          </div>

          <p className="rail-note">
            Presisi lebih rendah memperkecil bobot, tetapi juga mengubah throughput compute. Angka adalah estimasi
            edukatif, bukan hasil benchmark.
          </p>

          <button className="ghost-btn wide" onClick={handleReset}>
            <RotateCcw size={14} /> Reset parameter
          </button>
        </aside>

        <div className="stage-col">
          <div className="stage panel">
            <div className="stage-head">
              <div className="stage-title">
                <span className="eyebrow">GPU DIE · TOP VIEW</span>
                <h2>
                  {gpu.name} <span className="stage-slash">/</span> GH100
                </h2>
              </div>
              <div className="stage-chips">
                <span className="spec-chip">{gpu.memoryType} · {gpu.bandwidthTBps} TB/s</span>
                <span className="spec-chip">{gpu.smCount} SM</span>
                <span className={`live-state ${running ? 'is-live' : ''}`}>
                  <i />
                  {statusLabel(phase, running)}
                </span>
              </div>
            </div>

            <div className="canvas-wrap">
              <DieStage
                gpuKey={gpuKey}
                gpu={gpu}
                plan={selected}
                runtime={runRef.current}
                selectedId={inspectId}
                onSelect={setInspectId}
              />
              <div className="canvas-hint">klik komponen untuk inspeksi</div>
            </div>

            <div className="die-legend">
              <div className="legend-flow">
                <span><i className="p-weight" /> Bobot</span>
                <span><i className="p-kv" /> KV cache</span>
                <span><i className="p-act" /> Aktivasi</span>
              </div>
              <div className="inspect-buttons">
                <button className={inspectId?.startsWith('hbm') ? 'is-on' : ''} onClick={() => setInspectId('hbm-0')}>
                  HBM
                </button>
                <button className={inspectId === 'l2' ? 'is-on' : ''} onClick={() => setInspectId('l2')}>
                  L2
                </button>
                <button className={inspectId?.startsWith('gpc') ? 'is-on' : ''} onClick={() => setInspectId('gpc-0')}>
                  SM / Tensor
                </button>
              </div>
            </div>

            <div className="inspect-strip">
              <div className="inspect-tag">{inspect.tag}</div>
              <div className="inspect-copy">
                <b>{inspect.title}</b>
                <p>{inspect.text}</p>
              </div>
              <div className="inspect-stat">{inspect.stat}</div>
            </div>

            <div className="run-bar">
              <button
                className={`run-btn ${running ? 'is-running' : ''}`}
                onClick={start}
                disabled={running || !selected.fits}
              >
                {running ? <span className="spinner" /> : <Play size={15} fill="currentColor" />}
                {running ? 'Memproses…' : !selected.fits ? 'VRAM tidak cukup' : phase === 'done' ? 'Jalankan ulang' : 'Jalankan inference'}
              </button>
              <div className="phase-steps">
                {PHASES.map((p) => {
                  const order = PHASES.findIndex((x) => x.key === p.key)
                  const current =
                    phase === 'done' ? 3 : PHASES.findIndex((x) => x.key === phase)
                  const cls = current === order ? 'is-active' : current > order ? 'is-done' : ''
                  return (
                    <span key={p.key} className={`phase-step ${cls}`}>
                      <i />
                      {p.label}
                    </span>
                  )
                })}
              </div>
              <div className="token-counter">
                <span>TOKEN</span>
                <b ref={tokenRef}>0 / {params.output}</b>
              </div>
            </div>
            <div className="progress-track">
              <span ref={barRef} className="progress-fill" style={{ background: gpu.accent }} />
            </div>
            <p className="run-note">
              Durasi animasi dinormalisasi agar setiap fase terlihat. Angka waktu sesungguhnya ada di panel telemetri.
            </p>

            {!selected.fits && (
              <div className="overflow-tip">
                <CircleAlert size={16} />
                <div>
                  <b>Model tidak muat di {gpu.short}.</b>
                  <span>
                    {suggestion ? `Coba presisi ${suggestion.precision} (${fmtGB(suggestion.totalGB)}, muat).` : 'Kurangi batch atau ukuran model.'}
                    {selected.maxBatch < params.batch && selected.maxBatch > 0
                      ? ` Batch maksimum untuk skenario ini: ${selected.maxBatch}.`
                      : ''}
                  </span>
                </div>
                <div className="tip-actions">
                  {suggestion && (
                    <button onClick={() => onParam('precision', suggestion.precision)}>Pakai {suggestion.precision}</button>
                  )}
                  {selected.maxBatch > 0 && selected.maxBatch < params.batch && (
                    <button onClick={() => onParam('batch', selected.maxBatch)}>Batch {selected.maxBatch}</button>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="pipeline panel">
            <div className="pipeline-head">
              <span className="eyebrow">ALUR DATA</span>
              <span className="pipeline-note">HBM → L2 → SM → output</span>
            </div>
            <div className="pipeline-grid">
              {STEPS.map((s, i) => (
                <button
                  key={s.key}
                  className={`pipe-step ${inspectId?.startsWith(s.key === 'sm' ? 'gpc' : s.key) ? 'is-active' : ''}`}
                  onClick={() =>
                    setInspectId(
                      s.key === 'hbm' ? 'hbm-0' : s.key === 'sm' ? 'gpc-0' : s.key === 'l2' ? 'l2' : null
                    )
                  }
                >
                  <span className="pipe-num" style={{ color: s.color }}>{s.num}</span>
                  <span className="pipe-body">
                    <b style={{ color: s.color }}>{s.title}</b>
                    <span>{s.desc}</span>
                  </span>
                  {i < STEPS.length - 1 && <ArrowRight size={13} className="pipe-arrow" />}
                </button>
              ))}
            </div>
          </div>
        </div>

        <aside className="telemetry">
          <div className="panel telemetry-card">
            <div className="panel-head">
              <span className="eyebrow">TELEMETRI VRAM</span>
              <span className={`mini-badge ${selected.fits ? 'ok' : 'bad'}`}>
                {selected.fits ? 'FIT' : 'OVERFLOW'}
              </span>
            </div>
            <VramGauge plan={selected} accent={gpu.accent} />
            <DonutLegend segments={selected.segments} />
            <div className="gauge-footer">
              <span className="legend-swatch" style={{ background: 'rgba(148,163,184,.25)' }} />
              <span>Kosong</span>
              <b>{Math.max(0, selected.freeGB).toFixed(1)} GB</b>
            </div>
          </div>

          <div className="panel telemetry-card">
            <div className="panel-head">
              <span className="eyebrow">ESTIMASI KINERJA</span>
              <Zap size={13} className="head-icon" />
            </div>
            <div className="metric-list">
              <div>
                <span><Gauge size={13} /> Prefill</span>
                <b>{fmtTime(selected.prefillSec)}</b>
              </div>
              <div>
                <span><Activity size={13} /> Decode / step</span>
                <b>{fmtTime(selected.decodeSec)}</b>
              </div>
              <div>
                <span><Cpu size={13} /> Throughput</span>
                <b>{fmtTps(selected.tokensPerSec)}</b>
              </div>
              <div>
                <span><Play size={13} /> Total request</span>
                <b>{fmtTime(selected.requestSec)}</b>
              </div>
              <div>
                <span><HardDrive size={13} /> Batch maks.</span>
                <b>{selected.maxBatch}</b>
              </div>
            </div>
            <div className={`bound-note ${selected.memoryBound ? 'memory' : 'compute'}`}>
              <span className="bound-dot" />
              {selected.memoryBound ? (
                <>
                  <b>Memory-bound.</b> Decode dibatasi bandwidth HBM, bukan Tensor Core.
                </>
              ) : (
                <>
                  <b>Compute-bound.</b> Decode dibatasi oleh throughput compute.
                </>
              )}
            </div>
            <div className="micro-stats">
              <div>
                <span>Bandwidth efektif</span>
                <b>{selected.effBandwidthTBps.toFixed(2)} TB/s</b>
              </div>
              <div>
                <span>Bobot per token</span>
                <b>{fmtGB(selected.weightGB)}</b>
              </div>
              <div>
                <span>Total dibaca / request</span>
                <b>{selected.totalTrafficTB >= 1 ? `${selected.totalTrafficTB.toFixed(1)} TB` : fmtGB(selected.totalTrafficTB * 1000)}</b>
              </div>
            </div>
            <p className="tele-note">
              Model edukasi: throughput memakai efisiensi efektif {Math.round(params.efficiency * 100)}%. Bukan
              prediksi benchmark.
            </p>
          </div>

          <div className="panel telemetry-card model-summary">
            <div className="panel-head">
              <span className="eyebrow">RINGKASAN MODEL</span>
              <Layers size={13} className="head-icon" />
            </div>
            <div className="summary-row">
              <span>Parameter</span>
              <b>{params.modelB}B</b>
            </div>
            <div className="summary-row">
              <span>Presisi</span>
              <b>{params.precision}</b>
            </div>
            <div className="summary-row">
              <span>Konteks + output</span>
              <b>{params.context} + {params.output} tok</b>
            </div>
            <div className="summary-row">
              <span>KV cache</span>
              <b>{fmtGB(selected.kvGB)}</b>
            </div>
            <div className="summary-row">
              <span>Utilisasi</span>
              <b>{fmtPct(selected.usagePct)}</b>
            </div>
            <p className="tele-note">
              {gpu.short} vs {gpuKey === 'H100' ? 'H200' : 'H100'}:{' '}
              {ratio > 0 ? `${ratio.toFixed(2)}× total request` : '—'} · bandwidth{' '}
              {(GPUS.H200.bandwidthTBps / GPUS.H100.bandwidthTBps).toFixed(2)}×.
            </p>
          </div>
        </aside>
      </div>

      <div className="scenario-compare panel">
        <div className="scenario-compare-head">
          <div>
            <span className="eyebrow">SKENARIO AKTIF</span>
            <h3>{params.modelB}B {params.precision} · batch {params.batch} · konteks {params.context}</h3>
          </div>
          <div className="scenario-gain">
            <span>H200 vs H100</span>
            <b>{Math.abs(speedGain).toFixed(1)}% <small>{speedGain > 0 ? 'lebih cepat' : 'lebih lambat'}</small></b>
          </div>
        </div>
        <div className="compare-pair">
          {['H100', 'H200'].map((key) => {
            const r = results[key]
            const active = gpuKey === key
            return (
              <button
                key={key}
                className={`scenario-card ${active ? 'is-active' : ''}`}
                style={{ '--accent': r.gpu.accent, '--accent-soft': `rgba(${r.gpu.accentRgb}, .08)` }}
                onClick={() => handleGpu(key)}
              >
                <div className="scenario-card-top">
                  <span className="scenario-gpu"><i />{key} SXM</span>
                  <span className={`mini-badge ${r.fits ? 'ok' : 'bad'}`}>{r.fits ? 'FIT' : 'OVER'}</span>
                </div>
                <div className="scenario-time">{fmtTime(r.requestSec)}</div>
                <div className="scenario-caption">total request · {params.output} token</div>
                <div className="scenario-bars">
                  <div>
                    <span>Throughput</span>
                    <b>{fmtTps(r.tokensPerSec)}</b>
                  </div>
                  <div>
                    <span>VRAM</span>
                    <b>{fmtPct(r.usagePct)}</b>
                  </div>
                  <div>
                    <span>Waktu muat</span>
                    <b>{fmtTime(r.modelLoadSec)}</b>
                  </div>
                </div>
                <div className="scenario-bar">
                  <span
                    style={{
                      width: `${Math.min(100, (r.requestSec / Math.max(results.H100.requestSec, results.H200.requestSec, 0.0001)) * 100)}%`,
                      background: r.gpu.accent
                    }}
                  />
                </div>
              </button>
            )
          })}
        </div>
      </div>

      <div className="footnote">
        <CircleAlert size={14} />
        <p>
          <b>Catatan:</b> bobot H100/H200 sama-sama 989 TFLOPS FP16 dense; pembeda utamanya kapasitas HBM dan
          bandwidth. Model ini memakai heuristik memori dan waktu, bukan pengukuran fisik. Klik angka{' '}
          <button className="inline-link" onClick={() => onTab('compare')}>bandingkan</button> untuk melihat asumsi
          lengkapnya.
        </p>
      </div>
    </div>
  )
}
