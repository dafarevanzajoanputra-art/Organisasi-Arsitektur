export function fmtGB(gb, digits = 1) {
  if (!Number.isFinite(gb)) return '—'
  if (gb >= 1000) return `${(gb / 1000).toFixed(2)} TB`
  return `${gb.toFixed(digits)} GB`
}

export function fmtCount(n) {
  if (!Number.isFinite(n)) return '—'
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)} jt`
  if (n >= 1e3) return `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)} rb`
  return `${Math.round(n)}`
}

export function fmtTime(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—'
  if (seconds < 1e-6) return `${(seconds * 1e9).toFixed(0)} ns`
  if (seconds < 1e-3) return `${(seconds * 1e6).toFixed(1)} µs`
  if (seconds < 1) return `${(seconds * 1e3).toFixed(seconds < 0.01 ? 2 : 1)} ms`
  if (seconds < 60) return `${seconds.toFixed(2)} s`
  const m = Math.floor(seconds / 60)
  const s = seconds - m * 60
  return `${m}m ${s.toFixed(1)}s`
}

export function fmtTps(n) {
  if (!Number.isFinite(n)) return '—'
  if (n >= 10000) return `${fmtCount(n)} tok/s`
  if (n >= 100) return `${Math.round(n)} tok/s`
  return `${n.toFixed(1)} tok/s`
}

export function fmtPct(n, digits = 1) {
  if (!Number.isFinite(n)) return '—'
  return `${n >= 100 ? Math.round(n) : n.toFixed(digits)}%`
}

export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n))
}
