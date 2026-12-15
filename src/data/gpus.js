// Referensi: NVIDIA H100 SXM & H200 SXM (varian SXM, bukan PCIe).
// Angka compute adalah peak dense tensor core. Asterisk & disclaimer ada di UI.
export const GPUS = {
  H100: {
    key: 'H100',
    name: 'NVIDIA H100 SXM',
    short: 'H100',
    arch: 'Hopper GH100',
    memoryGB: 80,
    memoryType: 'HBM3',
    bandwidthTBps: 3.35,
    busBits: 5120,
    stacks: 5,
    stackGB: 16,
    l2MB: 50,
    smCount: 132,
    fp16Tflops: 989,
    fp8Tflops: 1979,
    int8Tops: 1979,
    tdp: 700,
    nvlinkGBps: 900,
    pcieGBps: 64,
    accent: '#38bdf8',
    accentRgb: '56, 189, 248',
    tint: '#0b1c28'
  },
  H200: {
    key: 'H200',
    name: 'NVIDIA H200 SXM',
    short: 'H200',
    arch: 'Hopper GH100',
    memoryGB: 141,
    memoryType: 'HBM3e',
    bandwidthTBps: 4.8,
    busBits: 6144,
    stacks: 6,
    stackGB: 24,
    l2MB: 50,
    smCount: 132,
    fp16Tflops: 989,
    fp8Tflops: 1979,
    int8Tops: 1979,
    tdp: 700,
    nvlinkGBps: 900,
    pcieGBps: 64,
    accent: '#5eead4',
    accentRgb: '94, 234, 212',
    tint: '#0a211f'
  }
}

export const GPU_KEYS = ['H100', 'H200']

export const PRECISIONS = [
  { key: 'FP16', label: 'FP16', sub: 'BF16 · 2 B', bytes: 2, tflopsKey: 'fp16Tflops' },
  { key: 'FP8', label: 'FP8', sub: 'E4M3 · 1 B', bytes: 1, tflopsKey: 'fp8Tflops' },
  { key: 'INT8', label: 'INT8', sub: '1 B', bytes: 1, tflopsKey: 'int8Tops' },
  { key: 'INT4', label: 'INT4', sub: 'weight-only · 0.5 B', bytes: 0.5, tflopsKey: 'fp16Tflops' }
]

export const MODEL_PRESETS = [7, 13, 34, 70, 120]

export const DEFAULT_PARAMS = {
  modelB: 34,
  precision: 'FP16',
  batch: 2,
  context: 2048,
  output: 256,
  efficiency: 0.8
}

export const TRANSFER_PATHS = {
  hbm: {
    key: 'hbm',
    label: 'HBM → SM',
    short: 'HBM → SM',
    from: 'HBM',
    to: 'Tensor Core',
    desc: 'Streaming bobot dan KV cache dari memori HBM ke streaming multiprocessor di dalam die.',
    perGpu: true
  },
  pcie: {
    key: 'pcie',
    label: 'Host RAM → VRAM',
    short: 'PCIe 5.0',
    from: 'Host RAM',
    to: 'VRAM',
    desc: 'Memuat checkpoint dari CPU ke memori GPU melalui PCIe 5.0 x16 (~64 GB/s). Sama untuk kedua GPU.',
    perGpu: false
  },
  nvlink: {
    key: 'nvlink',
    label: 'GPU → GPU',
    short: 'NVLink 4',
    from: 'GPU A',
    to: 'GPU B',
    desc: 'Transfer antar-GPU melalui NVLink 4 (900 GB/s bidirectional, ≈450 GB/s per arah). Sama untuk kedua GPU.',
    perGpu: false
  }
}
