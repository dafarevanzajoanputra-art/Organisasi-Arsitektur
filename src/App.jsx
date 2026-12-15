import React, { useCallback, useEffect, useMemo, useState } from 'react'
import TopBar from './components/TopBar.jsx'
import SimulatorView from './components/SimulatorView.jsx'
import MemoryView from './components/MemoryView.jsx'
import TransferView from './components/TransferView.jsx'
import CompareView from './components/CompareView.jsx'
import FlowView from './components/FlowView.jsx'
import { DEFAULT_PARAMS } from './data/gpus.js'
import { analyzeBoth } from './lib/simulate.js'

const TABS = ['flow', 'simulator', 'memory', 'transfer', 'compare']

function readTab() {
  const key = window.location.hash.slice(1)
  return TABS.includes(key) ? key : 'simulator'
}

export default function App() {
  const [tab, setTab] = useState(readTab)
  const [gpuKey, setGpuKey] = useState('H100')
  const [params, setParams] = useState(DEFAULT_PARAMS)

  useEffect(() => {
    const onHash = () => setTab(readTab())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const goTab = useCallback((next) => {
    if (window.location.hash.slice(1) === next) setTab(next)
    else window.location.hash = next
  }, [])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [tab])

  const results = useMemo(() => analyzeBoth(params), [params])
  const setParam = useCallback((key, value) => {
    setParams((prev) => ({ ...prev, [key]: value }))
  }, [])
  const reset = useCallback(() => setParams(DEFAULT_PARAMS), [])

  return (
    <div className="app">
      <TopBar tab={tab} onTab={goTab} gpu={results[gpuKey].gpu} />
      <main className="main">
        {tab === 'flow' && (
          <FlowView gpuKey={gpuKey} onGpu={setGpuKey} params={params} onParam={setParam} results={results} />
        )}
        {tab === 'simulator' && (
          <SimulatorView
            gpuKey={gpuKey}
            onGpu={setGpuKey}
            params={params}
            onParam={setParam}
            onReset={reset}
            results={results}
            onTab={goTab}
          />
        )}
        {tab === 'memory' && (
          <MemoryView params={params} onParam={setParam} results={results} onGpu={setGpuKey} gpuKey={gpuKey} />
        )}
        {tab === 'transfer' && (
          <TransferView params={params} onParam={setParam} results={results} onGpu={setGpuKey} gpuKey={gpuKey} />
        )}
        {tab === 'compare' && (
          <CompareView
            params={params}
            onParam={setParam}
            results={results}
            gpuKey={gpuKey}
            onGpu={setGpuKey}
            onTab={goTab}
          />
        )}
        <footer className="footer">
          <span className="footer-brand"><b>Hopper Lab</b> · interactive GPU model</span>
          <span>
            Model edukasi, bukan benchmark fisik. Spesifikasi: NVIDIA H100 SXM &amp; H200 SXM.
          </span>
        </footer>
      </main>
    </div>
  )
}
