import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { GPU_KEYS, GPUS } from '../data/gpus.js'
import { fmtGB, fmtTime } from '../lib/format.js'
import { PageHead, ScenarioBar } from './ui.jsx'

const PKT = 7
const C = { ram: '#38bdf8', cpu: '#c084fc', pcie: '#fbbf24', l2: '#fb923c', out: '#34d399' }

// Jalur partikel (koordinat viewBox 900 x 500).
const P = {
  ramCpu: [[95, 300], [95, 222]],
  pcieIn: [[160, 155], [230, 155], [230, 115], [315, 115]],
  hbmIn: [[315, 115], [315, 205]],
  hbmInR: [[830, 115], [830, 205]],
  hbmL2: [[345, 115], [380, 100]],
  hbmL2R: [[800, 115], [775, 100]],
  l2Sm: [420, 500, 580, 660, 740].map((x) => [[x, 118], [x, 150]]),
  write: [[460, 200], [372, 200], [345, 255]],
  pcieOut: [[315, 240], [225, 240], [225, 190], [160, 190]]
}

const STEPS = [
  { t: 'CPU mengambil data dari RAM', d: 'Program menyiapkan masukan dan bobot di RAM sistem. CPU membacanya dan bersiap mengirim ke GPU. CPU bertugas sebagai manajer, bukan pekerja komputasi.', paths: [P.ramCpu], c: C.ram, hot: ['ram', 'cpu'] },
  { t: 'Transfer lewat PCIe ke GPU', d: 'Bobot dikirim sekali lewat PCIe 5.0 x16, jalur tersempit di seluruh perjalanan. Karena itu model dimuat sekali lalu dibiarkan di VRAM. Kecepatan sama di H100 dan H200.', paths: [P.pcieIn], c: C.pcie, hot: ['cpu', 'pcie'], telemetry: 'pcie' },
  { t: 'Data mendarat di HBM (VRAM)', d: 'Bobot disimpan di HBM yang menempel di sebelah die. Kapasitas menentukan apakah model muat. H200 punya stack lebih banyak dan lebih besar.', paths: [P.hbmIn, P.hbmInR], c: C.pcie, hot: ['hbm'], speed: 'hbm', telemetry: 'fit' },
  { t: 'HBM mengalirkan data ke cache L2', d: 'Tiap token baru membaca hampir seluruh bobot dari HBM. Pada decode inilah bottleneck terjadi, sehingga bandwidth lebih besar langsung mempercepat.', paths: [P.hbmL2, P.hbmL2R], c: C.l2, hot: ['hbm', 'l2'], speed: 'hbm', telemetry: 'read' },
  { t: 'L2 membagikan data ke SM', d: 'L2 membagi potongan data ke ratusan SM agar dikerjakan paralel. Tiap SM menarik potongannya ke register dan shared memory.', paths: P.l2Sm, c: C.l2, hot: ['l2', 'sm'], telemetry: 'l2' },
  { t: 'Tensor Core menghitung', d: 'Tensor Core mengalikan matriks bobot dengan aktivasi. Compute H100 dan H200 identik, jadi pada decode unit ini sering menunggu data dari HBM.', paths: [], c: C.out, hot: ['sm'], calc: true, telemetry: 'calc' },
  { t: 'Hasil ditulis kembali ke HBM', d: 'Aktivasi dan KV cache baru ditulis kembali ke HBM. KV cache tumbuh tiap token dan ikut memakan kapasitas VRAM.', paths: [P.write], c: C.out, hot: ['sm', 'hbm'], speed: 'hbm', telemetry: 'kv' },
  { t: 'Token hasil dikirim ke CPU', d: 'Yang kembali lewat PCIe hanya token hasil, ukurannya kecil. Bobot tidak ikut dipindah. Siklus ini berulang untuk tiap token.', paths: [P.pcieOut], c: C.out, hot: ['cpu', 'pcie'], telemetry: 'out' }
]

function pointAt(path, f) {
  const lens = []
  let total = 0
  for (let i = 1; i < path.length; i++) {
    const l = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1])
    lens.push(l)
    total += l
  }
  let d = f * total
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i] || i === lens.length - 1) {
      const k = Math.min(1, d / lens[i])
      return [path[i][0] + (path[i + 1][0] - path[i][0]) * k, path[i][1] + (path[i + 1][1] - path[i][1]) * k]
    }
    d -= lens[i]
  }
  return path[0]
}

function telemetry(kind, plan) {
  switch (kind) {
    case 'pcie': return ['Waktu muat bobot', fmtTime(plan.pcieSec), `${fmtGB(plan.weightGB)} ÷ ${plan.gpu.pcieGBps} GB/s`]
    case 'fit': return ['Kebutuhan VRAM', fmtGB(plan.totalGB), plan.fits ? `muat di ${plan.gpu.memoryGB} GB` : `tidak muat di ${plan.gpu.memoryGB} GB`]
    case 'read': return ['Baca bobot + KV per token', fmtTime(plan.decodeMemorySec), `${plan.effBandwidthTBps.toFixed(2)} TB/s efektif`]
    case 'l2': return ['Cache L2', `${plan.gpu.l2MB} MB`, `${plan.gpu.smCount} SM menerima potongan`]
    case 'calc': return ['Waktu hitung per token', fmtTime(plan.decodeComputeSec), plan.memoryBound ? 'jauh lebih kecil dari waktu baca: memory-bound' : 'lebih besar dari waktu baca: compute-bound']
    case 'kv': return ['KV cache', fmtGB(plan.kvGB), 'tumbuh sesuai konteks dan batch']
    default: return ['Data kembali', 'beberapa KB', 'hanya token, bukan bobot']
  }
}

function Diagram({ gpu, step, playing }) {
  const dotRefs = useRef([])
  const s = STEPS[step]
  const ratio = gpu.bandwidthTBps / GPUS.H100.bandwidthTBps
  const pkts = useMemo(() => s.paths.flatMap((path, pi) => Array.from({ length: PKT }, (_, k) => ({ path, pi, k }))), [step])
  const on = (id) => s.hot.includes(id)
  const slots = [[290, 60], [290, 180], [290, 300], [805, 60], [805, 180], [805, 300]]

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const travel = (s.speed === 'hbm' ? 1500 / ratio : s.hot.includes('pcie') || s.hot.includes('cpu') ? 2200 : 1500)
    let raf
    const t0 = performance.now()
    const tick = (now) => {
      const el = now - t0
      pkts.forEach((q, i) => {
        const node = dotRefs.current[i]
        if (!node) return
        const f = (el - q.k * travel * 0.22) / travel
        if (f < 0 || f > 1) { node.setAttribute('opacity', reduce ? 0.9 : 0); return }
        const [x, y] = pointAt(q.path, reduce ? 0.5 : f)
        node.setAttribute('cx', x); node.setAttribute('cy', y); node.setAttribute('opacity', 1)
      })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [step, gpu.key])

  return (
    <svg className="flow-svg" viewBox="0 0 900 500" role="img" aria-label={`Diagram aliran data motherboard dan GPU ${gpu.short}`}>
      <rect width="900" height="500" rx="14" className="flow-board" />
      <text x="18" y="26" className="flow-tag">MOTHERBOARD</text>
      <g className={`flow-blk ${on('ram') ? 'is-hot' : ''}`}><rect x="30" y="300" width="130" height="110" rx="8" fill="#10283a" stroke={C.ram} /><text x="95" y="350" className="flow-lbl">RAM DDR5</text><text x="95" y="370" className="flow-sub">memori sistem</text></g>
      <g className={`flow-blk ${on('cpu') ? 'is-hot' : ''}`}><rect x="30" y="90" width="130" height="130" rx="8" fill="#241838" stroke={C.cpu} /><text x="95" y="150" className="flow-lbl big">CPU</text><text x="95" y="170" className="flow-sub">manajer: siapkan dan kirim</text></g>
      <path d="M160 155H230V115H290M290 235H225V190H160" className={`flow-lane ${on('pcie') ? 'is-hot' : ''}`} />
      <text x="195" y="270" className="flow-sub amber">PCIe 5.0 x16</text>
      <text x="195" y="285" className="flow-sub amber">≈ {gpu.pcieGBps} GB/s per arah</text>

      <rect x="270" y="30" width="600" height="440" rx="12" className="flow-pkg" style={{ stroke: gpu.accent }} />
      <text x="285" y="50" className="flow-tag" style={{ fill: gpu.accent }}>{gpu.name.toUpperCase()}</text>
      {slots.map(([x, y], i) => {
        const active = i < gpu.stacks
        return (
          <g key={i} className={`flow-blk ${active && on('hbm') ? 'is-hot' : ''} ${active ? '' : 'is-off'}`}>
            <rect x={x} y={y} width="60" height="110" rx="6" fill="#33182b" stroke="#f472b6" />
            <text x={x + 30} y={y + 50} className="flow-lbl sm">HBM</text>
            <text x={x + 30} y={y + 68} className="flow-sub">{active ? `${gpu.stackGB} GB` : 'tidak aktif'}</text>
          </g>
        )
      })}
      <rect x="365" y="60" width="425" height="350" rx="10" className="flow-die" />
      <text x="578" y="76" className="flow-sub">DIE GPU</text>
      <g className={`flow-blk ${on('l2') ? 'is-hot' : ''}`}><rect x="380" y="84" width="395" height="34" rx="6" fill="#3a2410" stroke={C.l2} /><text x="578" y="106" className="flow-lbl sm">Cache L2 · {gpu.l2MB} MB</text></g>
      <g className={`flow-sms ${on('sm') ? 'is-hot' : ''} ${s.calc && playing ? 'is-calc' : ''}`}>
        {Array.from({ length: 32 }, (_, i) => <rect key={i} x={382 + (i % 8) * 49} y={152 + Math.floor(i / 8) * 46} width="42" height="38" rx="5" />)}
      </g>
      <text x="578" y="356" className="flow-sub lime">SM · Tensor Core ({gpu.smCount} SM, digambar 32)</text>
      <text x="578" y="376" className="flow-sub">tiap SM punya register dan shared memory</text>
      <rect x="365" y="424" width="425" height="34" rx="6" className="flow-nvl" />
      <text x="578" y="446" className="flow-sub">NVLink {gpu.nvlinkGBps} GB/s dua arah → GPU lain</text>
      {pkts.map((q, i) => <circle key={`${step}-${i}`} ref={(n) => (dotRefs.current[i] = n)} r="5" fill={s.c} opacity="0" className="flow-dot" />)}
    </svg>
  )
}

export default function FlowView({ gpuKey, onGpu, params, onParam, results }) {
  const [step, setStep] = useState(0)
  const [playing, setPlaying] = useState(() => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  const plan = results[gpuKey]
  const s = STEPS[step]
  const [tl, tv, tn] = telemetry(s.telemetry, plan)

  useEffect(() => {
    if (!playing) return undefined
    const id = setTimeout(() => setStep((v) => (v + 1) % STEPS.length), s.speed === 'hbm' ? 3300 / (plan.gpu.bandwidthTBps / GPUS.H100.bandwidthTBps) : 3600)
    return () => clearTimeout(id)
  }, [playing, step, gpuKey])

  return (
    <div className="view">
      <PageHead
        eyebrow="LAB 01 / ALUR DATA"
        title="Satu siklus, dari RAM sampai kembali ke CPU."
        desc="Ikuti data yang bergerak: CPU menyiapkan, PCIe mengirim, HBM menyimpan, L2 dan SM menghitung, lalu hasil kembali. Ganti GPU untuk melihat apa yang berubah dan apa yang tetap."
      >
        <span className="head-chip">animasi dinormalisasi · waktu = estimasi</span>
      </PageHead>

      <ScenarioBar params={params} onParam={onParam} />

      <div className="panel flow-panel">
        <div className="flow-bar">
          <div className="seg" role="group" aria-label="Pilih GPU">
            {GPU_KEYS.map((k) => (
              <button key={k} type="button" className={gpuKey === k ? 'is-active' : ''} onClick={() => onGpu(k)}>{k}</button>
            ))}
          </div>
          <div className="flow-ctrl">
            <button type="button" aria-label="Langkah sebelumnya" onClick={() => setStep((v) => (v + STEPS.length - 1) % STEPS.length)}><SkipBack size={15} /></button>
            <button type="button" className="is-main" onClick={() => setPlaying((v) => !v)}>{playing ? <Pause size={15} /> : <Play size={15} />}{playing ? 'Jeda' : 'Putar'}</button>
            <button type="button" aria-label="Langkah berikutnya" onClick={() => setStep((v) => (v + 1) % STEPS.length)}><SkipForward size={15} /></button>
          </div>
        </div>

        <Diagram gpu={plan.gpu} step={step} playing={playing} />

        <div className="flow-steps">
          {STEPS.map((x, i) => (
            <button key={x.t} type="button" className={i === step ? 'is-on' : ''} onClick={() => setStep(i)} aria-label={x.t}>{i + 1}</button>
          ))}
        </div>

        <div className="flow-info">
          <div className="flow-copy">
            <span className="eyebrow">LANGKAH {step + 1} DARI {STEPS.length}</span>
            <h3>{s.t}</h3>
            <p>{s.d}</p>
          </div>
          <div className="flow-tele">
            <span className="eyebrow">TELEMETRI · {plan.gpu.short}</span>
            <small>{tl}</small>
            <b style={{ color: plan.gpu.accent }}>{tv}</b>
            <em>{tn}</em>
          </div>
        </div>
      </div>

      <p className="flow-note">
        Diagram konseptual: hanya 32 dari {plan.gpu.smCount} SM yang digambar. Kecepatan partikel pada langkah yang melewati HBM mengikuti rasio
        bandwidth, sedangkan PCIe dan compute sama untuk kedua GPU. Angka waktu berasal dari skenario aktif dan bukan hasil pengukuran.
      </p>
    </div>
  )
}
