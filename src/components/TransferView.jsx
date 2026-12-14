import React, { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  ArrowRightLeft,
  CircleAlert,
  Cpu,
  Database,
  Play,
  RotateCcw,
  Trophy,
  Zap
} from 'lucide-react'
import { TRANSFER_PATHS } from '../data/gpus.js'
import { batchCurve } from '../lib/simulate.js'
import { fmtGB, fmtTime } from '../lib/format.js'
import TransferRace from './TransferRace.jsx'
import { PageHead, ScenarioBar } from './ui.jsx'

function transferTime(plan, pathKey, payloadGB, efficiency) {
  if (pathKey === 'pcie') return payloadGB / plan.gpu.pcieGBps
  if (pathKey === 'nvlink') return payloadGB / (plan.gpu.nvlinkGBps / 2)
  return payloadGB / (plan.gpu.bandwidthTBps * efficiency * 1000)
}

function transferBandwidth(plan, pathKey, efficiency) {
  if (pathKey === 'pcie') return plan.gpu.pcieGBps
  if (pathKey === 'nvlink') return plan.gpu.nvlinkGBps / 2
  return plan.gpu.bandwidthTBps * efficiency * 1000
}

function PathIcon({ pathKey }) {
  if (pathKey === 'hbm') return <Database size={16} />
  if (pathKey === 'pcie') return <ArrowRightLeft size={16} />
  return <Cpu size={16} />
}

function BatchChart({ params, onParam }) {
  const [hover, setHover] = useState(null)
  const W = 740
  const H = 300
  const pad = { l: 48, r: 18, t: 20, b: 38 }
  const maxBatch = 64
  const data = useMemo(
    () => ({
      H100: batchCurve(params, 'H100', maxBatch),
      H200: batchCurve(params, 'H200', maxBatch)
    }),
    [params]
  )
  const allValid = [...data.H100, ...data.H200].filter((p) => p.value != null)
  const maxY = Math.max(10, ...allValid.map((p) => p.value)) * 1.12
  const x = (batch) => pad.l + (Math.log2(batch) / Math.log2(maxBatch)) * (W - pad.l - pad.r)
  const y = (v) => H - pad.b - (v / maxY) * (H - pad.t - pad.b)
  const xTicks = [1, 2, 4, 8, 16, 32, 64]
  const yTicks = 4
  const currentX = x(params.batch > maxBatch ? maxBatch : Math.max(1, params.batch))

  const line = (arr) => {
    const valid = arr.filter((p) => p.value != null)
    return valid.map((p, i) => `${i ? 'L' : 'M'}${x(p.batch).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')
  }
  const area = (arr, color) => {
    const valid = arr.filter((p) => p.value != null)
    if (!valid.length) return null
    const d = `${line(arr)} L${x(valid[valid.length - 1].batch).toFixed(1)},${H - pad.b} L${x(valid[0].batch).toFixed(1)},${H - pad.b} Z`
    return d
  }
  const lastFit = (arr) => arr.filter((p) => p.fits).slice(-1)[0]

  const pointer = (e, commit) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - rect.left) / rect.width) * W
    const ratio = Math.max(0, Math.min(1, (px - pad.l) / (W - pad.l - pad.r)))
    const batch = Math.max(1, Math.min(maxBatch, Math.round(Math.pow(2, ratio * 6))))
    if (commit) onParam('batch', batch)
    else setHover(batch)
  }

  const hoverPoint = hover ? data.H100.find((p) => p.batch === hover) : null
  const hoverPoint2 = hover ? data.H200.find((p) => p.batch === hover) : null

  return (
    <div className="chart-wrap">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="batch-chart"
        onPointerMove={(e) => pointer(e, false)}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => pointer(e, true)}
        role="img"
        aria-label="Throughput decode terhadap batch untuk H100 dan H200"
      >
        <defs>
          <linearGradient id="area-h100" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#38bdf8" stopOpacity=".2" />
            <stop offset="1" stopColor="#38bdf8" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="area-h200" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#5eead4" stopOpacity=".2" />
            <stop offset="1" stopColor="#5eead4" stopOpacity="0" />
          </linearGradient>
        </defs>
        {Array.from({ length: yTicks + 1 }).map((_, i) => {
          const v = (maxY / yTicks) * i
          return (
            <g key={i}>
              <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="rgba(148,163,184,.1)" strokeDasharray="3 5" />
              <text x={pad.l - 8} y={y(v) + 3} textAnchor="end" className="chart-axis">
                {v >= 1000 ? `${(v / 1000).toFixed(1)}K` : Math.round(v)}
              </text>
            </g>
          )
        })}
        {xTicks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={H - pad.b} y2={H - pad.b + 4} stroke="rgba(148,163,184,.25)" />
            <text x={x(t)} y={H - 16} textAnchor="middle" className="chart-axis">{t}</text>
          </g>
        ))}
        <text x={pad.l} y={pad.t - 6} className="chart-title">TOKENS / DETIK</text>
        <text x={W - pad.r} y={H - 4} textAnchor="end" className="chart-title">BATCH</text>

        <path d={area(data.H100, '#38bdf8') || ''} fill="url(#area-h100)" />
        <path d={area(data.H200, '#5eead4') || ''} fill="url(#area-h200)" />
        <path d={line(data.H100)} fill="none" stroke="#38bdf8" strokeWidth="2" />
        <path d={line(data.H200)} fill="none" stroke="#5eead4" strokeWidth="2" />

        {['H100', 'H200'].map((key) => {
          const last = lastFit(data[key])
          if (!last) return null
          return (
            <g key={`fit-${key}`}>
              <circle cx={x(last.batch)} cy={y(last.value)} r="3" fill={key === 'H100' ? '#38bdf8' : '#5eead4'} />
              <line
                x1={x(last.batch)}
                x2={x(last.batch)}
                y1={y(last.value)}
                y2={H - pad.b}
                stroke={key === 'H100' ? 'rgba(56,189,248,.3)' : 'rgba(94,234,212,.3)'}
                strokeDasharray="2 4"
              />
              <text
                x={x(last.batch) - 4}
                y={H - pad.b - 6}
                textAnchor="end"
                className="chart-axis"
                fill={key === 'H100' ? '#7dd3fc' : '#5eead4'}
              >
                {key} penuh · b{last.batch}
              </text>
            </g>
          )
        })}

        <line x1={currentX} x2={currentX} y1={pad.t} y2={H - pad.b} stroke="rgba(226,232,240,.45)" strokeDasharray="2 4" />
        <circle
          cx={currentX}
          cy={y((data.H100.find((p) => p.batch === Math.min(params.batch, 64)) || {}).value || 0)}
          r="3.5"
          fill="#38bdf8"
          stroke="#0b1119"
          strokeWidth="1.5"
        />
        <circle
          cx={currentX}
          cy={y((data.H200.find((p) => p.batch === Math.min(params.batch, 64)) || {}).value || 0)}
          r="3.5"
          fill="#5eead4"
          stroke="#0b1119"
          strokeWidth="1.5"
        />

        {hover && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="rgba(148,163,184,.35)" />
            <rect x={Math.min(W - 190, Math.max(pad.l, x(hover) + 8))} y={pad.t + 6} width="176" height="62" rx="5" fill="#0c1520" stroke="rgba(148,163,184,.25)" />
            <text x={Math.min(W - 190, Math.max(pad.l, x(hover) + 8)) + 10} y={pad.t + 23} className="chart-axis" fill="#cbd5e1">Batch {hover}</text>
            <text x={Math.min(W - 190, Math.max(pad.l, x(hover) + 8)) + 10} y={pad.t + 39} className="chart-axis" fill="#7dd3fc">
              H100 {hoverPoint?.value != null ? `${Math.round(hoverPoint.value)} tok/s` : 'VRAM penuh'}
            </text>
            <text x={Math.min(W - 190, Math.max(pad.l, x(hover) + 8)) + 10} y={pad.t + 55} className="chart-axis" fill="#5eead4">
              H200 {hoverPoint2?.value != null ? `${Math.round(hoverPoint2.value)} tok/s` : 'VRAM penuh'}
            </text>
          </g>
        )}
      </svg>
      <div className="chart-legend">
        <span><i style={{ background: '#38bdf8' }} />H100</span>
        <span><i style={{ background: '#5eead4' }} />H200</span>
        <span className="chart-legend-note">klik grafik untuk memilih batch</span>
      </div>
    </div>
  )
}

export default function TransferView({ params, onParam, results, gpuKey, onGpu }) {
  const [pathKey, setPathKey] = useState('hbm')
  const [runId, setRunId] = useState(0)
  const [raceResult, setRaceResult] = useState(null)
  const [racing, setRacing] = useState(false)

  const payloadGB = results.H100.payloadGB
  const path = TRANSFER_PATHS[pathKey]

  const times = useMemo(
    () => ({
      H100: transferTime(results.H100, pathKey, payloadGB, params.efficiency),
      H200: transferTime(results.H200, pathKey, payloadGB, params.efficiency)
    }),
    [results, pathKey, payloadGB, params.efficiency]
  )
  const bws = useMemo(
    () => ({
      H100: transferBandwidth(results.H100, pathKey, params.efficiency),
      H200: transferBandwidth(results.H200, pathKey, params.efficiency)
    }),
    [results, pathKey, params.efficiency]
  )

  useEffect(() => {
    setRunId(0)
    setRaceResult(null)
    setRacing(false)
  }, [pathKey, params.modelB, params.precision, params.efficiency])

  const start = () => {
    if (racing) return
    setRaceResult(null)
    setRacing(true)
    setRunId((n) => n + 1)
  }

  const finish = (result) => {
    setRacing(false)
    setRaceResult(result)
  }

  const raceSpec = {
    runId,
    pathKey,
    times,
    payloadGB
  }

  const winnerText = useMemo(() => {
    if (!raceResult) return null
    if (raceResult.winner === 'tie') return { title: 'SERI', sub: 'Jalur ini tidak dibedakan oleh H100 atau H200.' }
    const loser = raceResult.winner === 'H100' ? 'H200' : 'H100'
    const diff = raceResult.times[loser] - raceResult.times[raceResult.winner]
    return {
      title: `${raceResult.winner} unggul`,
      sub: `${fmtTime(diff)} lebih cepat · ${raceResult.ratio.toFixed(2)}× dari ${loser}`
    }
  }, [raceResult])

  const tokenTrafficTB = (results.H100.weightGB * 100) / 1000

  return (
    <div className="view">
      <PageHead
        eyebrow="LAB 03 / DATA TRANSFER"
        title="Data menghabiskan waktu di jalan."
        desc="Model LLM inference sangat bergantung pada perpindahan byte. Lihat bagaimana bobot mengalir dari HBM ke SM, dan mengapa bandwidth memori adalah pembeda utama H100 dan H200."
      >
        <span className="head-chip">animasi dinormalisasi · waktu = estimasi</span>
      </PageHead>

      <ScenarioBar params={params} onParam={onParam} />

      <div className="path-grid">
        {Object.values(TRANSFER_PATHS).map((p) => {
          const t100 = transferTime(results.H100, p.key, payloadGB, params.efficiency)
          const t200 = transferTime(results.H200, p.key, payloadGB, params.efficiency)
          const bw100 = transferBandwidth(results.H100, p.key, params.efficiency)
          const bw200 = transferBandwidth(results.H200, p.key, params.efficiency)
          return (
            <button
              key={p.key}
              className={`path-card panel ${pathKey === p.key ? 'is-active' : ''}`}
              onClick={() => setPathKey(p.key)}
            >
              <span className="path-icon"><PathIcon pathKey={p.key} /></span>
              <span className="path-copy">
                <b>{p.label}</b>
                <span>{p.desc}</span>
              </span>
              <span className="path-stats">
                <em>{p.perGpu ? `${(bw100 / 1000).toFixed(2)} → ${(bw200 / 1000).toFixed(2)} TB/s` : `${(bw100 / 1000).toFixed(2)} TB/s`}</em>
                <b>{p.perGpu ? `${fmtTime(t100)} → ${fmtTime(t200)}` : fmtTime(t100)}</b>
                <small>{fmtGB(payloadGB)} payload</small>
              </span>
            </button>
          )
        })}
      </div>

      <div className="panel race-panel">
        <div className="race-head">
          <div>
            <span className="eyebrow">TRANSFER RACE · {path.short}</span>
            <h3>{fmtGB(payloadGB)} bobot model {params.modelB}B {params.precision} · {path.label}</h3>
          </div>
          <div className="race-actions">
            <span className="payload-chip">
              <Database size={13} /> payload {fmtGB(payloadGB)}
            </span>
            <button className="primary-btn" onClick={start} disabled={racing}>
              {raceResult ? <RotateCcw size={14} /> : <Play size={14} fill="currentColor" />}
              {racing ? 'Memproses…' : raceResult ? 'Transfer ulang' : 'Mulai transfer'}
            </button>
          </div>
        </div>

        <div className="race-canvas-wrap">
          <TransferRace raceSpec={raceSpec} onFinish={finish} pathKey={pathKey} />
        </div>

        <div className={`race-result ${raceResult ? (raceResult.winner === 'tie' ? 'tie' : 'has-winner') : ''}`}>
          <div className="race-result-icon">
            {raceResult ? <Trophy size={17} /> : <Activity size={17} />}
          </div>
          <div className="race-result-copy">
            {winnerText ? (
              <>
                <b>{winnerText.title}</b>
                <span>{winnerText.sub}</span>
              </>
            ) : (
              <>
                <b>{raceResult ? 'Transfer seri' : 'Rasio siap diuji'}</b>
                <span>
                  {raceResult
                    ? 'PCIe dan NVLink tidak menjadi lebih cepat pada H200; keduanya memakai jalur host/interconnect yang sama.'
                    : 'Tekan mulai untuk melihat kedua GPU memindahkan payload yang sama. Durasi animasi dinormalisasi.'}
                </span>
              </>
            )}
          </div>
          <div className="race-result-times">
            {['H100', 'H200'].map((key) => (
              <span key={key} style={{ color: results[key].gpu.accent }}>
                {key} <b>{fmtTime(times[key])}</b>
              </span>
            ))}
          </div>
        </div>

        <div className="race-summary">
          {['H100', 'H200'].map((key) => {
            const r = results[key]
            const t = times[key]
            const otherKey = key === 'H100' ? 'H200' : 'H100'
            const faster = times[otherKey] > t
            return (
              <button
                key={key}
                className={`race-gpu-card ${gpuKey === key ? 'is-active' : ''}`}
                style={{ '--accent': r.gpu.accent, '--accent-soft': `rgba(${r.gpu.accentRgb}, .06)` }}
                onClick={() => onGpu(key)}
              >
                <div className="race-gpu-top">
                  <span className="scenario-gpu"><i />{key} SXM</span>
                  <span className="mini-badge">{faster ? 'LEBIH CEPAT' : times[otherKey] === t ? 'SERI' : 'LEBIH LAMBAT'}</span>
                </div>
                <div className="race-gpu-time">{fmtTime(t)}</div>
                <div className="race-gpu-meta">
                  <span>Efektif</span>
                  <b>{(bws[key] / 1000).toFixed(2)} TB/s</b>
                </div>
                <div className="race-gpu-meta">
                  <span>Payload</span>
                  <b>{fmtGB(payloadGB)}</b>
                </div>
                <div className="race-gpu-meta">
                  <span>Sumber</span>
                  <b>{path.perGpu ? 'HBM → SM' : path.short}</b>
                </div>
              </button>
            )
          })}
        </div>

        <p className="race-note">
          <CircleAlert size={13} /> Animasi berjalan sekitar 5 detik; angka waktu sesungguhnya adalah estimasi
          payload ÷ bandwidth efektif. Efisiensi HBM {Math.round(params.efficiency * 100)}%.
        </p>
      </div>

      <div className="two-col transfer-split">
        <div className="panel chart-panel">
          <div className="panel-head">
            <span className="eyebrow">BATCH SCALING</span>
            <span className="head-meta">model {params.modelB}B · {params.precision}</span>
          </div>
          <BatchChart params={params} onParam={onParam} />
          <p className="chart-hint">
            Decode bersifat memory-bound: menambah batch memakai bandwidth HBM yang sama untuk lebih banyak token.
            Kurva berhenti ketika KV cache tidak lagi muat di VRAM — H200 dapat menampung batch lebih besar.
          </p>
        </div>

        <div className="panel token-cost">
          <div className="panel-head">
            <span className="eyebrow">BIAYA TRANSFER PER TOKEN</span>
            <Zap size={13} className="head-icon" />
          </div>
          <div className="token-cost-big">
            {fmtGB(results.H100.weightGB)}<span>dibaca ulang per token decode</span>
          </div>
          <div className="token-cost-rows">
            <div>
              <span>100 token decode</span>
              <b>{tokenTrafficTB.toFixed(1)} TB</b>
            </div>
            <div>
              <span>Waktu H100</span>
              <b>{fmtTime((results.H100.weightGB * 100) / (results.H100.effBandwidthGBps))}</b>
            </div>
            <div>
              <span>Waktu H200</span>
              <b>{fmtTime((results.H200.weightGB * 100) / (results.H200.effBandwidthGBps))}</b>
            </div>
            <div>
              <span>Penghematan H200</span>
              <b className="good">{(100 - ((results.H200.weightGB / results.H200.effBandwidthGBps) / (results.H100.weightGB / results.H100.effBandwidthGBps)) * 100).toFixed(1)}%</b>
            </div>
          </div>
          <div className="token-cost-equation">
            <Cpu size={14} />
            <p>
              Decode = baca bobot dari HBM untuk setiap token. Pada model 70B FP16, satu request 512 token memindahkan
              puluhan terabyte di dalam GPU. Itulah alasan H200 unggul tanpa menambah Tensor Core.
            </p>
          </div>
          <button className="text-btn" onClick={() => onParam('modelB', 70)}>
            Coba model 70B <ArrowRightLeft size={13} />
          </button>
        </div>
      </div>

      <div className="footnote">
        <CircleAlert size={14} />
        <p>
          <b>Asumsi transfer:</b> HBM memakai bandwidth efektif = puncak × efisiensi; PCIe 5.0 x16 64 GB/s; NVLink 4
          900 GB/s bidirectional (≈450 GB/s satu arah). Transfer nyata dipengaruhi packet overhead, kontensi, dan
          implementasi runtime.
        </p>
      </div>
    </div>
  )
}
