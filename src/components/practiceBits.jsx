// Shared practice-visibility UI bits (step A) — used by the manager + admin
// Practice pages and the rep-detail Practice tab so they render levels, progress,
// and trends identically. The score math is all server-side
// (app/services/practice_stats.py); this file only formats what comes back.
import { fmtDate } from './ui'

// Skill keys (practice_stats.SKILLS, in display order) + friendly labels.
export const SKILLS = [
  'rapport_discovery',
  'product_knowledge_value',
  'objection_handling',
  'payment_conversation',
  'closing_next_step',
]
export const SKILL_LABELS = {
  rapport_discovery: 'Rapport & discovery',
  product_knowledge_value: 'Product knowledge & value',
  objection_handling: 'Objection handling',
  payment_conversation: 'Payment conversation',
  closing_next_step: 'Closing & next step',
  overall: 'Overall',
}
export function skillLabel(key) {
  return SKILL_LABELS[key] || key
}

// The "Not enough sessions yet" rule is a NULL level from the backend (n < 3).
export const NOT_ENOUGH = 'Not enough sessions yet'

// A level is a 0–10 score, 1 decimal, or null → "Not enough sessions yet".
export function Level({ value, small }) {
  if (value === null || value === undefined) {
    return <span className="muted" style={{ fontSize: small ? 11 : 12 }}>{NOT_ENOUGH}</span>
  }
  return (
    <strong style={{ fontFamily: 'Syne, sans-serif', fontSize: small ? 14 : 18 }}>
      {value.toFixed(1)}<span className="muted" style={{ fontWeight: 400, fontSize: 11 }}> /10</span>
    </strong>
  )
}

// Progress is a signed delta (mean recent − mean early); null when n < 4 → hidden.
export function Progress({ value }) {
  if (value === null || value === undefined) return <span className="muted">—</span>
  const up = value >= 0
  return (
    <span
      className={`badge ${up ? 'badge-green' : 'badge-red'}`}
      title="Improvement across this rep's full practice history"
    >
      {up ? '▲' : '▼'} {up ? '+' : ''}{value.toFixed(1)}
    </span>
  )
}

export function fmtPct(rate) {
  if (rate === null || rate === undefined) return '—'
  return `${Math.round(rate * 100)}%`
}

// Difficulty chip shown next to scores. Never changes the numbers (design rule).
export function Difficulty({ value }) {
  if (!value) return null
  const map = { easy: 'badge-green', medium: 'badge-amber', hard: 'badge-red' }
  return <span className={`badge ${map[value] || ''}`}>{value}</span>
}

// Tiny inline-SVG line chart for a metric trend. `points` = [{date, value}] in
// time order; value is a 0–10 score. No chart library — just an SVG polyline.
export function Sparkline({ points, width = 220, height = 48, color = 'var(--blue)' }) {
  const pts = (points || []).filter((p) => p && p.value !== null && p.value !== undefined)
  if (pts.length === 0) return <span className="muted" style={{ fontSize: 12 }}>No data</span>
  const pad = 4
  const w = width - pad * 2
  const h = height - pad * 2
  const n = pts.length
  // X spreads evenly; Y maps a fixed 0–10 scale so charts are comparable.
  const x = (i) => (n === 1 ? w / 2 : (i / (n - 1)) * w) + pad
  const y = (v) => pad + h - (Math.max(0, Math.min(10, v)) / 10) * h
  const line = pts.map((p, i) => `${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')
  const last = pts[n - 1]
  return (
    <svg width={width} height={height} role="img" aria-label="score trend" style={{ display: 'block' }}>
      {/* baseline + midline for scale context */}
      <line x1={pad} y1={y(0)} x2={width - pad} y2={y(0)} stroke="var(--border)" strokeWidth="1" />
      <line x1={pad} y1={y(5)} x2={width - pad} y2={y(5)} stroke="var(--border)" strokeWidth="1" strokeDasharray="3 3" />
      {n > 1 && <polyline points={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />}
      {pts.map((p, i) => (
        <circle key={i} cx={x(i)} cy={y(p.value)} r={i === n - 1 ? 3.5 : 2} fill={color} />
      ))}
      <text x={x(n - 1)} y={Math.max(pad + 10, y(last.value) - 6)} fontSize="10" fill={color} textAnchor="end" fontWeight="700">
        {last.value.toFixed(1)}
      </text>
    </svg>
  )
}

// ── Window (time-range) control ──────────────────────────────
// Counts (sessions/shares/tools) follow the selected window; levels/progress are
// always full history (server-side). Default (no since/until) = this calendar
// month UTC, the backend default. Presets widen it for a fuller picture.
function daysAgoISO(n) {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d.toISOString().slice(0, 10)
}
function monthStartISO() {
  const d = new Date()
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString().slice(0, 10)
}
const WIN_PRESETS = [
  { label: 'This month', since: () => monthStartISO() },
  { label: '30d', since: () => daysAgoISO(30) },
  { label: '90d', since: () => daysAgoISO(90) },
]

export function WindowControls({ since, until, onSince, onUntil }) {
  const activePreset = (p) => !until && since === p.since()
  return (
    <div className="row" style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
      {WIN_PRESETS.map((p) => (
        <button
          key={p.label}
          className={`btn btn-sm ${activePreset(p) ? 'btn-navy' : 'btn-ghost'}`}
          onClick={() => { onSince(p.since()); onUntil('') }}
        >
          {p.label}
        </button>
      ))}
      <input className="input" type="date" style={{ width: 140 }} value={since}
        onChange={(e) => onSince(e.target.value)} aria-label="Since" />
      <span className="muted" style={{ fontSize: 12 }}>→</span>
      <input className="input" type="date" style={{ width: 140 }} value={until}
        onChange={(e) => onUntil(e.target.value)} aria-label="Until" />
      {(since || until) && (
        <button className="btn btn-ghost btn-sm" onClick={() => { onSince(''); onUntil('') }}>Clear</button>
      )}
    </div>
  )
}

// Renders a server window object {since, until} as "Mon D → Mon D" in UTC.
export function WindowLabel({ window }) {
  if (!window) return null
  return (
    <span className="muted" style={{ fontSize: 12 }}>
      {fmtDate(window.since)} → {fmtDate(window.until)}
    </span>
  )
}

// Vehicle title from year/make/model/trim parts (make is often lowercased).
export function carTitle(c) {
  const title = (make) => make ? make.charAt(0).toUpperCase() + make.slice(1) : make
  return [c.year, title(c.make), c.model, c.trim].filter(Boolean).join(' ') || '—'
}

export function fmtPrice(price) {
  if (price == null || price === '') return '—'
  const digits = String(price).replace(/[^\d.]/g, '')
  if (!digits) return String(price)
  const n = Number(digits)
  return isNaN(n) ? String(price) : `$${n.toLocaleString()}`
}
