import React from 'react'
import { PRECISIONS, MODEL_PRESETS } from '../data/gpus.js'

export function PageHead({ eyebrow, title, desc, children }) {
  return (
    <div className="page-head">
      <div className="page-head-copy">
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        {desc && <p>{desc}</p>}
      </div>
      {children && <div className="page-head-actions">{children}</div>}
    </div>
  )
}

export function RangeField({ label, value, min, max, step = 1, onChange, display, hint, presets }) {
  return (
    <label className="range-field">
      <span className="field-label">
        {label}
        <b>{display ?? value}</b>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ '--fill': `${((value - min) / (max - min)) * 100}%` }}
      />
      {(presets || hint) && (
        <span className="range-foot">
          {presets ? (
            <span className="preset-row">
              {presets.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  className={Number(value) === p.value ? 'is-on' : ''}
                  onClick={() => onChange(p.value)}
                >
                  {p.label}
                </button>
              ))}
            </span>
          ) : (
            <small>{hint}</small>
          )}
        </span>
      )}
    </label>
  )
}

export function PrecisionPicker({ value, onChange, compact = false }) {
  return (
    <div className={`precision-picker ${compact ? 'is-compact' : ''}`} role="group" aria-label="Presisi numerik">
      {PRECISIONS.map((p) => (
        <button
          key={p.key}
          type="button"
          className={value === p.key ? 'is-active' : ''}
          onClick={() => onChange(p.key)}
          title={p.sub}
        >
          <b>{p.label}</b>
          <small>{p.sub}</small>
        </button>
      ))}
    </div>
  )
}

export function SelectField({ label, value, onChange, options }) {
  return (
    <label className="select-field">
      <span className="field-label">{label}</span>
      <select value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}

const BATCH_OPTIONS = [1, 2, 4, 8, 16, 32, 64].map((v) => ({ value: v, label: String(v) }))
const CONTEXT_OPTIONS = [512, 1024, 2048, 4096, 8192].map((v) => ({
  value: v,
  label: v >= 1024 ? `${v / 1024}K` : String(v)
}))
const OUTPUT_OPTIONS = [64, 128, 256, 512].map((v) => ({ value: v, label: `${v} tok` }))

export function ScenarioBar({ params, onParam }) {
  return (
    <div className="scenario panel">
      <div className="scenario-head">
        <span className="eyebrow">SKENARIO AKTIF</span>
        <span className="scenario-note">Parameter dibagi ke semua lab</span>
      </div>
      <div className="scenario-grid">
        <RangeField
          label="Ukuran model"
          value={params.modelB}
          min={1}
          max={180}
          onChange={(v) => onParam('modelB', v)}
          display={`${params.modelB}B`}
          presets={MODEL_PRESETS.map((m) => ({ value: m, label: `${m}B` }))}
        />
        <div className="precision-cell">
          <span className="field-label">Presisi bobot</span>
          <PrecisionPicker compact value={params.precision} onChange={(v) => onParam('precision', v)} />
        </div>
        <div className="scenario-selects">
          <SelectField label="Batch" value={params.batch} onChange={(v) => onParam('batch', v)} options={BATCH_OPTIONS} />
          <SelectField label="Konteks" value={params.context} onChange={(v) => onParam('context', v)} options={CONTEXT_OPTIONS} />
          <SelectField label="Output" value={params.output} onChange={(v) => onParam('output', v)} options={OUTPUT_OPTIONS} />
        </div>
        <RangeField
          label="Efisiensi efektif"
          value={params.efficiency}
          min={0.5}
          max={0.95}
          step={0.05}
          onChange={(v) => onParam('efficiency', v)}
          display={`${Math.round(params.efficiency * 100)}%`}
          hint="Asumsi pemanfaatan bandwidth / compute puncak."
        />
      </div>
    </div>
  )
}

export function CapacityBar({ segments, capacity, used, compact = false }) {
  const overflow = Math.max(0, used - capacity)
  const scaleMax = Math.max(capacity, used)
  return (
    <div className={`capacity ${compact ? 'is-compact' : ''}`}>
      <div className="capacity-track">
        {segments.map((s) => (
          <span
            key={s.key}
            className={`cap-seg cap-${s.color}`}
            style={{ width: `${(s.gb / scaleMax) * 100}%` }}
            title={`${s.label}: ${s.gb.toFixed(1)} GB`}
          />
        ))}
        {overflow > 0 && <span className="cap-seg cap-overflow" style={{ width: `${(overflow / scaleMax) * 100}%` }} />}
        <span className="capacity-marker" style={{ left: `${(capacity / scaleMax) * 100}%` }} />
      </div>
      {!compact && (
        <div className="capacity-foot">
          <span>{used.toFixed(1)} GB dibutuhkan</span>
          <span>{capacity} GB kapasitas</span>
        </div>
      )}
    </div>
  )
}

export function SegRow({ options, value, onChange, label }) {
  return (
    <div className="seg-field">
      {label && <span className="field-label">{label}</span>}
      <div className="seg" role="group">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            className={value === o.value ? 'is-active' : ''}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function Meter({ label, value, max, color, valueText }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100))
  return (
    <div className="meter">
      <div className="meter-head">
        <span>{label}</span>
        <b style={{ color }}>{valueText}</b>
      </div>
      <div className="meter-track">
        <span style={{ width: `${pct}%`, background: color }} />
      </div>
    </div>
  )
}
