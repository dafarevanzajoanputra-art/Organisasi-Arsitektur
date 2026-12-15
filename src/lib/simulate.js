import { GPUS, PRECISIONS } from '../data/gpus.js'
import { clamp } from './format.js'

// ---------------------------------------------------------------------------
// Model estimasi edukatif — bukan benchmark hardware.
//
// Inference LLM disederhanakan menjadi:
//   1. prefill  : komputasi 2 x parameter x token prompt (compute-bound)
//   2. decode   : tiap langkah membaca ulang seluruh bobot dari HBM
//                 (memory-bound), KV cache tumbuh seiring konteks.
//
// KV cache memakai heuristik ~0.0185 MB per token per miliar parameter.
// Rumus asli: 2 x layer x kv_head x head_dim x byte. Contoh Llama-2-70B (GQA, 8 kv head,
// FP16) ~0,33 MB/token, sedangkan MHA penuh ~2,6 MB/token. Heuristik ini (70B -> ~1,3 MB/token)
// berada di antaranya sebagai pendekatan kasar. Semua nilai bukan prediksi presisi.
// ---------------------------------------------------------------------------

export function getPrecision(key) {
  return PRECISIONS.find((p) => p.key === key) ?? PRECISIONS[0]
}

export function analyze(params, gpuKey) {
  const gpu = GPUS[gpuKey]
  const prec = getPrecision(params.precision)
  const modelB = clamp(params.modelB, 1, 180)
  const batch = Math.max(1, Math.round(params.batch))
  const context = Math.max(128, Math.round(params.context))
  const output = Math.max(1, Math.round(params.output))
  const efficiency = clamp(params.efficiency, 0.3, 1)

  // --- Kapasitas memori -----------------------------------------------------
  const weightGB = modelB * prec.bytes
  const kvPerTokenMB = 0.0185 * modelB
  const kvGB = (kvPerTokenMB * (context + output) * batch) / 1024
  const activationGB = Math.max(0.05, modelB * 0.0012 * batch * (context / 2048))
  const overheadGB = 1.1 + weightGB * 0.02
  const totalGB = weightGB + kvGB + activationGB + overheadGB
  const freeGB = gpu.memoryGB - totalGB
  const fits = totalGB <= gpu.memoryGB
  const usagePct = (totalGB / gpu.memoryGB) * 100

  const segments = [
    { key: 'weights', label: 'Bobot model', gb: weightGB, color: 'weights' },
    { key: 'kv', label: 'KV cache', gb: kvGB, color: 'kv' },
    { key: 'act', label: 'Aktivasi', gb: activationGB, color: 'act' },
    { key: 'overhead', label: 'Runtime & overhead', gb: overheadGB, color: 'overhead' }
  ]

  // --- Waktu & throughput ---------------------------------------------------
  const effBandwidthTBps = gpu.bandwidthTBps * efficiency
  const effBandwidthGBps = effBandwidthTBps * 1000
  const denseTflops = gpu[prec.tflopsKey]
  const effTflops = denseTflops * efficiency

  const prefillFlops = 2 * modelB * 1e9 * context * batch
  const prefillSec = prefillFlops / (effTflops * 1e12)

  // Decode: memory-bound. Seluruh bobot dibaca dari HBM per langkah.
  const decodeBytesGB = weightGB + kvGB
  const decodeMemorySec = decodeBytesGB / effBandwidthGBps
  const decodeFlops = 2 * modelB * 1e9 * batch
  const decodeComputeSec = decodeFlops / (effTflops * 1e12)
  const decodeSec = Math.max(decodeMemorySec, decodeComputeSec)
  const memoryBound = decodeMemorySec >= decodeComputeSec

  const tokensPerSec = batch / decodeSec
  const outputSec = output * decodeSec
  const requestSec = prefillSec + outputSec

  const modelLoadSec = weightGB / effBandwidthGBps
  const weightTrafficTB = (weightGB * (1 + output)) / 1000 // dibaca prefill + tiap token
  const kvTrafficTB = (kvGB * (1 + output)) / 1000
  const totalTrafficTB = weightTrafficTB + kvTrafficTB

  // --- Transfer alternatif --------------------------------------------------
  const payloadGB = weightGB
  const pcieSec = payloadGB / gpu.pcieGBps
  const nvlinkSec = payloadGB / (gpu.nvlinkGBps / 2)

  // --- Batas batch karena kapasitas ----------------------------------------
  const kvPerBatchGB = (kvPerTokenMB * (context + output)) / 1024
  const actPerBatchGB = Math.max(0.05, modelB * 0.0012 * (context / 2048))
  const fixedGB = weightGB + overheadGB
  const availablePerBatchGB = gpu.memoryGB - fixedGB
  const maxBatch =
    availablePerBatchGB <= 0
      ? 0
      : Math.max(0, Math.floor(availablePerBatchGB / (kvPerBatchGB + actPerBatchGB)))

  return {
    gpu,
    gpuKey,
    precision: prec,
    params: { modelB, batch, context, output, efficiency },
    weightGB,
    kvGB,
    activationGB,
    overheadGB,
    totalGB,
    freeGB,
    fits,
    usagePct,
    segments,
    effBandwidthTBps,
    effBandwidthGBps,
    denseTflops,
    prefillSec,
    decodeSec,
    decodeMemorySec,
    decodeComputeSec,
    memoryBound,
    tokensPerSec,
    outputSec,
    requestSec,
    modelLoadSec,
    weightTrafficTB,
    kvTrafficTB,
    totalTrafficTB,
    payloadGB,
    pcieSec,
    nvlinkSec,
    maxBatch,
    kvPerBatchGB
  }
}

export function analyzeBoth(params) {
  return {
    H100: analyze(params, 'H100'),
    H200: analyze(params, 'H200')
  }
}

// Kurva throughput decode terhadap batch, dipakai untuk grafik.
// Hanya titik yang muat di VRAM yang dianggap valid.
export function batchCurve(params, gpuKey, max = 64) {
  const points = []
  for (let batch = 1; batch <= max; batch++) {
    const r = analyze({ ...params, batch }, gpuKey)
    points.push({
      batch,
      value: r.fits ? r.tokensPerSec : null,
      fits: r.fits,
      totalGB: r.totalGB
    })
  }
  return points
}

// Kebutuhan memori sebagai fungsi panjang konteks (batch tetap).
export function contextCurve(params, gpuKey, maxContext = 16384, steps = 12) {
  const points = []
  for (let i = 0; i <= steps; i++) {
    const context = Math.round((maxContext / steps) * i) + 128
    const r = analyze({ ...params, context }, gpuKey)
    points.push({ context, value: r.totalGB, fits: r.fits })
  }
  return points
}

// Saran presisi dengan fidelitas tertinggi yang masih membuat model muat.
export function fitSuggestion(params, gpuKey) {
  const gpu = GPUS[gpuKey]
  const order = ['FP16', 'FP8', 'INT8', 'INT4']
  for (const precision of order) {
    const r = analyze({ ...params, precision }, gpuKey)
    if (r.totalGB <= gpu.memoryGB) {
      return { precision, totalGB: r.totalGB }
    }
  }
  return null
}
