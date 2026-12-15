import React, { useMemo } from 'react'
import { CircleAlert, Cpu, Layers, MemoryStick, Sparkles, Zap } from 'lucide-react'
import { GPUS, PRECISIONS } from '../data/gpus.js'
import { fmtGB, fmtPct, fmtTime, fmtTps } from '../lib/format.js'
import { PageHead, ScenarioBar } from './ui.jsx'

const SPEC_ROWS = [
  ['Memori HBM', (g) => `${g.memoryGB} GB`, 'memory'],
  ['Tipe memori', (g) => g.memoryType, 'memory'],
  ['Bandwidth', (g) => `${g.bandwidthTBps} TB/s`, 'memory'],
  ['Bus memori', (g) => `${g.busBits}-bit`, 'memory'],
  ['Tumpukan HBM', (g) => `${g.stacks} × ${g.stackGB} GB${g.stacks * g.stackGB !== g.memoryGB ? ` (${g.memoryGB} usable)` : ''}`, 'memory'],
  ['L2 cache', (g) => `${g.l2MB} MB`, 'same'],
  ['Streaming Multiprocessor', (g) => `${g.smCount} SM`, 'same'],
  ['FP16 / BF16 (dense)', (g) => `${g.fp16Tflops.toLocaleString('en-US')} TFLOPS`, 'same'],
  ['FP8 (dense)', (g) => `${g.fp8Tflops.toLocaleString('en-US')} TFLOPS`, 'same'],
  ['INT8 (dense)', (g) => `${g.int8Tops.toLocaleString('en-US')} TOPS`, 'same'],
  ['TDP maksimum', (g) => `${g.tdp} W`, 'same'],
  ['NVLink 4', (g) => `${g.nvlinkGBps} GB/s`, 'same'],
  ['PCIe Gen5 x16', (g) => `${g.pcieGBps} GB/s`, 'same']
]

function MetricBars({ label, h100, h200, format, max, unit, hint }) {
  const m = max ?? Math.max(h100, h200, 0.0001)
  const betterH200 = h200 > h100
  return (
    <div className="metric-bar-row">
      <div className="metric-bar-label">
        <span>{label}</span>
        <small>{hint}</small>
      </div>
      <div className="metric-bar-value">
        <span className="bar-gpu">H100</span>
        <b>{format(h100)}</b>
        <div className="metric-bar-track">
          <span style={{ width: `${Math.min(100, (h100 / m) * 100)}%`, background: '#38bdf8' }} />
        </div>
      </div>
      <div className="metric-bar-value">
        <span className="bar-gpu">H200</span>
        <b>{format(h200)}</b>
        <div className="metric-bar-track">
          <span style={{ width: `${Math.min(100, (h200 / m) * 100)}%`, background: '#5eead4' }} />
        </div>
      </div>
    </div>
  )
}

export default function CompareView({ params, onParam, results, gpuKey, onGpu, onTab }) {
  const h100 = results.H100
  const h200 = results.H200
  const bothFit = h100.fits && h200.fits
  const onlyH200 = !h100.fits && h200.fits
  const noneFit = !h100.fits && !h200.fits
  const timeRatio = Math.max(h100.requestSec, h200.requestSec) / Math.max(0.000001, Math.min(h100.requestSec, h200.requestSec))
  const winner = h200.requestSec < h100.requestSec ? 'H200' : 'H100'

  const verdict = useMemo(() => {
    if (onlyH200) {
      return {
        tag: 'H200 MEMBUKA SKENARIO',
        title: 'Hanya H200 yang muat.',
        text: `Pada ${params.modelB}B ${params.precision}, H100 kelebihan ${Math.abs(h100.freeGB).toFixed(1)} GB, sementara H200 menyisakan ${h200.freeGB.toFixed(1)} GB. Kapasitas, bukan compute, menjadi faktor penentu.`
      }
    }
    if (noneFit) {
      return {
        tag: 'PERLU PENYESUAIAN',
        title: 'Keduanya belum muat.',
        text: `Skenario ${params.modelB}B ${params.precision} membutuhkan ${h100.totalGB.toFixed(1)} GB. Turunkan presisi, batch, atau panjang konteks; H200 tetap memberi headroom kapasitas yang lebih besar.`
      }
    }
    if (bothFit && timeRatio > 1.05) {
      return {
        tag: 'H200 LEBIH CEPAT',
        title: `${winner} unggul ${timeRatio.toFixed(2)}× pada skenario ini.`,
        text: `Keduanya muat, tetapi decode ${h100.memoryBound ? 'dibatasi bandwidth HBM' : 'dibatasi compute'}. H200 memindahkan setiap byte bobot ${(GPUS.H200.bandwidthTBps / GPUS.H100.bandwidthTBps).toFixed(2)}× lebih cepat, jadi request selesai lebih dulu.`
      }
    }
    return {
      tag: 'KOMPUTASI SETARA',
      title: 'Perbedaan waktu kecil.',
      text: 'Kedua GPU memakai die GH100 dan Tensor Core dengan throughput compute yang sama. Jika workload sudah sepenuhnya compute-bound, bandwidth memori yang lebih besar tidak banyak menolong.'
    }
  }, [onlyH200, noneFit, bothFit, params, h100, h200, winner, timeRatio])

  return (
    <div className="view">
      <PageHead
        eyebrow="LAB 04 / COMPARATIVE ANALYSIS"
        title="Dua kapasitas, satu arsitektur."
        desc="H100 dan H200 berbagi compute Hopper yang sama. Perbedaannya ada pada memori: H200 membawa HBM3e 141 GB dengan bandwidth 4.8 TB/s."
      >
        <span className={`head-badge ${bothFit ? 'ok' : onlyH200 ? '' : 'bad'}`}>
          <i />
          {onlyH200 ? 'HANYA H200 MUAT' : noneFit ? 'KEDUANYA OVERFLOW' : 'KEDUANYA MUAT'}
        </span>
      </PageHead>

      <ScenarioBar params={params} onParam={onParam} />

      <div className="delta-grid">
        <div className="delta-card panel">
          <span className="eyebrow">BANDWIDTH HBM</span>
          <b className="delta-number">1.43× <small>H200</small></b>
          <div className="delta-line"><span style={{ width: '70%', background: '#38bdf8' }} /><span style={{ width: '100%', background: '#5eead4' }} /></div>
          <span className="delta-sub">3.35 TB/s → 4.8 TB/s <em>+43.3%</em></span>
        </div>
        <div className="delta-card panel">
          <span className="eyebrow">KAPASITAS HBM</span>
          <b className="delta-number">1.76× <small>H200</small></b>
          <div className="delta-line"><span style={{ width: '56.7%', background: '#38bdf8' }} /><span style={{ width: '100%', background: '#5eead4' }} /></div>
          <span className="delta-sub">80 GB → 141 GB <em>+76.25%</em></span>
        </div>
        <div className="delta-card panel">
          <span className="eyebrow">COMPUTE FP16 DENSE</span>
          <b className="delta-number">1.00× <small>sama</small></b>
          <div className="delta-line"><span style={{ width: '100%', background: '#38bdf8' }} /><span style={{ width: '100%', background: '#5eead4' }} /></div>
          <span className="delta-sub">989 TFLOPS <em>keduanya</em></span>
        </div>
        <div className="delta-card panel">
          <span className="eyebrow">HASIL SKENARIO AKTIF</span>
          <b className="delta-number">{timeRatio.toFixed(2)}× <small>{winner}</small></b>
          <div className="delta-line"><span style={{ width: `${(h100.requestSec / Math.max(h100.requestSec, h200.requestSec)) * 100}%`, background: '#38bdf8' }} /><span style={{ width: `${(h200.requestSec / Math.max(h100.requestSec, h200.requestSec)) * 100}%`, background: '#5eead4' }} /></div>
          <span className="delta-sub">{fmtTime(h100.requestSec)} vs {fmtTime(h200.requestSec)} <em>total request</em></span>
        </div>
      </div>

      <div className="compare-layout">
        <div className="panel verdict-panel">
          <div className="verdict-tag">{verdict.tag}</div>
          <h3>{verdict.title}</h3>
          <p>{verdict.text}</p>
          <div className="verdict-stats">
            <span className="verdict-stats-label">H100 / H200</span>
            <div>
              <span>Memory digunakan</span>
              <b>{fmtPct(h100.usagePct)} <small>/ {fmtPct(h200.usagePct)}</small></b>
            </div>
            <div>
              <span>Throughput</span>
              <b>{fmtTps(h100.tokensPerSec)} <small>/ {fmtTps(h200.tokensPerSec)}</small></b>
            </div>
            <div>
              <span>Batch maksimum</span>
              <b>{h100.maxBatch} <small>/ {h200.maxBatch}</small></b>
            </div>
            <div>
              <span>KV cache</span>
              <b>{fmtGB(h100.kvGB)} <small>/ {fmtGB(h200.kvGB)}</small></b>
            </div>
          </div>
          <div className={`bound-callout ${h100.memoryBound ? 'memory' : 'compute'}`}>
            <Zap size={14} />
            <span>
              Decode {h100.memoryBound ? 'memory-bound' : 'compute-bound'} · bobot per token {fmtGB(h100.weightGB)} ·
              bandwidth efektif {h100.effBandwidthTBps.toFixed(2)} / {h200.effBandwidthTBps.toFixed(2)} TB/s
            </span>
          </div>
          <button
            className="primary-btn"
            onClick={() => {
              onGpu('H200')
              onTab?.('simulator')
            }}
          >
            Buka H200 di simulator
          </button>
        </div>

        <div className="panel spec-panel">
          <div className="panel-head">
            <span className="eyebrow">SPESIFIKASI REFERENSI · SXM</span>
            <span className="head-meta">peak dense · bukan benchmark</span>
          </div>
          <div className="spec-table">
            <div className="spec-row spec-head">
              <span>Spesifikasi</span>
              <span>H100</span>
              <span>H200</span>
            </div>
            {SPEC_ROWS.map(([label, fn, kind]) => (
              <div className={`spec-row ${kind === 'same' ? 'is-same' : ''}`} key={label}>
                <span>{label}</span>
                <b>{fn(GPUS.H100)}</b>
                <b style={{ color: kind === 'memory' ? '#5eead4' : undefined }}>{fn(GPUS.H200)}</b>
              </div>
            ))}
          </div>
          <p className="spec-note">
            Sumber angka: lembar spesifikasi NVIDIA untuk H100 SXM dan H200 SXM. Compute adalah peak dense; angka
            “with sparsity” dua kali lipat. Bukan hasil benchmark.
          </p>
        </div>
      </div>

      <div className="two-col">
        <div className="panel chart-panel">
          <div className="panel-head">
            <span className="eyebrow">PERBANDINGAN SKENARIO</span>
            <span className="head-meta">bar lebih panjang = nilai lebih besar</span>
          </div>
          <div className="metric-bars">
            <MetricBars label="Total request" hint="prefill + decode" h100={h100.requestSec} h200={h200.requestSec} format={fmtTime} />
            <MetricBars label="Decode per step" hint="satu langkah batch" h100={h100.decodeSec} h200={h200.decodeSec} format={fmtTime} />
            <MetricBars label="Throughput" hint={`batch ${params.batch}`} h100={h100.tokensPerSec} h200={h200.tokensPerSec} format={fmtTps} />
            <MetricBars label="Waktu muat bobot" hint="HBM → SM" h100={h100.modelLoadSec} h200={h200.modelLoadSec} format={fmtTime} />
            <MetricBars label="VRAM terpakai" hint={`${params.modelB}B ${params.precision}`} h100={h100.usagePct} h200={h200.usagePct} format={(v) => fmtPct(v)} max={Math.max(h100.usagePct, h200.usagePct)} />
          </div>
          <p className="chart-hint">
            Waktu lebih rendah lebih baik, tetapi bar menunjukkan besaran relatif. Throughput H200 unggul selama
            decode masih memory-bound; pada batch sangat besar compute bisa menjadi batas.
          </p>
        </div>

        <div className="panel choose-panel">
          <div className="panel-head">
            <span className="eyebrow">PANDUAN MEMILIH</span>
            <Sparkles size={13} className="head-icon" />
          </div>
          <div className="choose-card">
            <div className="choose-icon" style={{ color: '#38bdf8' }}><Cpu size={15} /></div>
            <div>
              <b>H100 cukup jika…</b>
              <p>Model muat di 80 GB, batch kecil, dan workload sudah compute-bound. Compute FP16 sama dengan H200.</p>
            </div>
          </div>
          <div className="choose-card">
            <div className="choose-icon" style={{ color: '#5eead4' }}><MemoryStick size={15} /></div>
            <div>
              <b>H200 menang jika…</b>
              <p>Model besar, konteks panjang, batch tinggi, atau decode memory-bound. Kapasitas ekstra juga membuka model yang tidak muat di H100.</p>
            </div>
          </div>
          <div className="choose-card">
            <div className="choose-icon" style={{ color: '#c084fc' }}><Layers size={15} /></div>
            <div>
              <b>Jangan lupa software…</b>
              <p>TensorRT-LLM, flash attention, quantization, dan sharding dapat mengubah batas jauh lebih besar daripada perbedaan hardware ini.</p>
            </div>
          </div>
        </div>
      </div>

      <div className="note-panel">
        <CircleAlert size={16} />
        <div>
          <b>Tentang model angka ini</b>
          <p>
            Bobot = parameter × byte per presisi. KV cache memakai heuristik MHA; decode mengasumsikan seluruh bobot
            dibaca ulang tiap token dan waktu = max(memory, compute). Prefill memakai 2 FLOPs/parameter/token. Semua
            nilai memakai efisiensi efektif {Math.round(params.efficiency * 100)}%. Tidak ada pengukuran fisik,
            komunikasi multi-GPU, atau tuning kernel di dalamnya.
          </p>
        </div>
      </div>
    </div>
  )
}
