import React from 'react'

const SEG_COLORS = {
  weights: '#38bdf8',
  kv: '#34d399',
  act: '#c084fc',
  overhead: '#64748b'
}

export default function VramGauge({ plan, size = 168, accent }) {
  const stroke = 9
  const r = 54
  const c = 2 * Math.PI * r
  const cap = plan.gpu.memoryGB
  const usage = Math.min(100, plan.usagePct)
  const gap = 3.2
  let offset = 0
  const arcs = []

  for (const s of plan.segments) {
    const len = (s.gb / cap) * c
    if (len <= 0.5) continue
    const drawLen = Math.max(0.8, Math.min(len, c - offset) - gap)
    if (drawLen <= 0) break
    arcs.push({ key: s.key, color: SEG_COLORS[s.color], len: drawLen, off: offset })
    offset += len
  }

  return (
    <div className={`vram-gauge ${plan.fits ? '' : 'is-over'}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 132 132" width={size} height={size}>
        <circle cx="66" cy="66" r={r} fill="none" stroke="rgba(148,163,184,.12)" strokeWidth={stroke} />
        <g transform="rotate(-90 66 66)">
          {arcs.map((a) => (
            <circle
              key={a.key}
              cx="66"
              cy="66"
              r={r}
              fill="none"
              stroke={a.color}
              strokeWidth={stroke}
              strokeDasharray={`${a.len} ${c - a.len}`}
              strokeDashoffset={-a.off}
              opacity={plan.fits ? 1 : 0.5}
            />
          ))}
        </g>
        <circle
          cx="66"
          cy="66"
          r={r - stroke / 2 - 4}
          fill="none"
          stroke={plan.fits ? 'rgba(148,163,184,.08)' : 'rgba(248,113,113,.25)'}
          strokeWidth="1"
        />
      </svg>
      <div className="vram-center">
        <span className="vram-pct" style={{ color: plan.fits ? accent : '#f87171' }}>
          {plan.fits ? `${usage < 10 ? usage.toFixed(1) : Math.round(usage)}%` : 'OVER'}
        </span>
        <span className="vram-label">VRAM terpakai</span>
        <span className="vram-gb">
          {plan.totalGB.toFixed(1)} / {cap} GB
        </span>
      </div>
    </div>
  )
}

export { SEG_COLORS }
