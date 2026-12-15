import React from 'react'

const TABS = [
  ['flow', 'Alur Data', '01'],
  ['simulator', 'Simulator', '02'],
  ['memory', 'Memori', '03'],
  ['transfer', 'Transfer', '04'],
  ['compare', 'Bandingkan', '05']
]

function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 40 40" aria-hidden="true">
      <defs>
        <linearGradient id="bm" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#173f3a" />
          <stop offset="1" stopColor="#0c161d" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="38" height="38" rx="10" fill="url(#bm)" stroke="#2b7468" />
      <rect x="11" y="11" width="18" height="18" rx="3" fill="#0a1117" stroke="#5eead4" strokeWidth="1.2" />
      <path d="M16 11v-4M24 11v-4M16 33v-4M24 33v-4M11 16H7M11 24H7M33 16h-4M33 24h-4" stroke="#5eead4" strokeOpacity=".55" strokeWidth="1.2" />
      <rect x="15.5" y="15.5" width="9" height="9" rx="1.5" fill="#122b26" stroke="#9df5e6" strokeOpacity=".5" />
      <path d="M18 20h4" stroke="#9df5e6" strokeWidth="1.1" />
    </svg>
  )
}

export default function TopBar({ tab, onTab, gpu }) {
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <button className="brand" onClick={() => onTab('simulator')} aria-label="Hopper Lab">
          <BrandMark />
          <span className="brand-text">
            <b>Hopper<span>Lab</span></b>
            <small>H100 / H200 · GPU MODEL</small>
          </span>
        </button>

        <nav className="tabs" aria-label="Navigasi utama">
          {TABS.map(([id, label, index]) => (
            <button
              key={id}
              className={`tab ${tab === id ? 'is-active' : ''}`}
              onClick={() => onTab(id)}
            >
              <span className="tab-index">{index}</span>
              {label}
            </button>
          ))}
        </nav>

        <div className="topbar-right">
          <span className="engine-status"><i />MODEL ENGINE</span>
          <span className="gpu-chip">
            <span className="gpu-chip-dot" style={{ background: gpu.accent }} />
            {gpu.short}
            <em>{gpu.memoryGB} GB</em>
          </span>
        </div>
      </div>
    </header>
  )
}
