import { useEffect, useState, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { Notice, Spinner, errText, fmtDate } from './ui'
import { voiceLabel } from './shared'
import { managerApi, adminApi } from '../api'
import VideosSentView from './VideosSentView'
import {
  SKILLS, skillLabel, Level, Progress, Sparkline, Difficulty, WindowControls, WindowLabel,
} from './practiceBits'

// Shared per-salesperson detail, rendered by BOTH the manager drill-down
// (/manager/team/:id) and the admin user detail (/admin/users/:id). `fetcher` is
// the activity call — (params) => Promise<data> — identical shape for both (the
// get_user_activity service). `mode` ('manager' | 'admin') + `userId` pick the
// step-A endpoints for the Practice / Videos sent / Tools tabs. The Activity tab
// is the original view, unchanged.
export default function SalespersonDetail({ fetcher, backTo, backLabel, mode, userId }) {
  const [since, setSince] = useState('')
  const [until, setUntil] = useState('')
  const [data, setData] = useState(null)
  const [err, setErr] = useState(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState('activity')

  const load = useCallback(async (s, u) => {
    setLoading(true); setErr(null)
    try {
      const params = {}
      if (s) params.since = s
      if (u) params.until = u
      setData(await fetcher(params))
    } catch (e) {
      setErr(errText(e))
    } finally {
      setLoading(false)
    }
  }, [fetcher])

  useEffect(() => { load(since, until) }, [since, until, load])

  // The admin shares endpoint needs a dealership_id (from the activity data);
  // the manager one is scoped server-side. Resolved once the header has loaded.
  const api = mode === 'admin' ? adminApi : managerApi
  const sharesFetcher = useCallback((params) => {
    if (mode === 'admin') {
      return adminApi.dealershipShares(data?.dealership_id, { ...params, user_id: userId })
    }
    return managerApi.shares({ ...params, user_id: userId })
  }, [mode, userId, data?.dealership_id])

  return (
    <div className="stack">
      <div><Link to={backTo} className="muted">← {backLabel}</Link></div>

      <Notice kind="error">{err}</Notice>
      {!data && !err && <Spinner />}

      {data && (
        <>
          <div className="card card-pad">
            <h2 className="section-title" style={{ marginBottom: 2 }}>{data.full_name || '—'}</h2>
            <div className="muted mono">{data.email}</div>
            <div className="muted" style={{ marginTop: 6, fontSize: 12 }}>
              <span className="badge">{data.role}</span>
              <span style={{ marginLeft: 8 }}>Last active {data.last_active ? fmtDate(data.last_active) : '—'}</span>
            </div>
            {mode === 'admin' && <AdminDevicePanel data={data} userId={userId} />}
          </div>

          <div className="tabs">
            {['activity', 'practice', 'videos', 'tools'].map((t) => (
              <button key={t} className={`tab${tab === t ? ' active' : ''}`} onClick={() => setTab(t)}>
                {TAB_LABELS[t]}
              </button>
            ))}
          </div>

          {tab === 'activity' && (
            <ActivityTab
              data={data} loading={loading}
              since={since} until={until}
              onSince={setSince} onUntil={setUntil}
            />
          )}
          {tab === 'practice' && <RepPracticeTab fetcher={() => api.repPractice(userId)} />}
          {tab === 'videos' && (
            <VideosSentView fetcher={sharesFetcher} playFetcher={(id) => api.playShare(id)} hideRepColumn />
          )}
          {tab === 'tools' && <RepToolsTab fetcher={(params) => api.repTools(userId, params)} />}
        </>
      )}
    </div>
  )
}

const TAB_LABELS = {
  activity: 'Activity',
  practice: 'Practice',
  videos: 'Videos sent',
  tools: 'Tools',
}

// ── Admin-only: client versions + "Send test push" ───────────────────────────
// Shows the user's last-seen extension/app versions and a button to send a test
// push to all their registered devices (POST /admin/users/:id/test-push).
function AdminDevicePanel({ data, userId }) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [err, setErr] = useState(null)

  const appVer = data.last_app_version
    ? `${data.last_app_version}${data.last_app_platform ? ` (${data.last_app_platform})` : ''}`
    : '—'

  const sendTest = async () => {
    setBusy(true); setErr(null); setResult(null)
    try {
      setResult(await adminApi.testPush(userId))
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ marginTop: 10, borderTop: '1px dashed var(--border)', paddingTop: 10 }}>
      <div className="muted" style={{ fontSize: 12 }}>
        Extension: <strong>{data.last_extension_version || '—'}</strong>
        <span style={{ marginLeft: 12 }}>App: <strong>{appVer}</strong></span>
      </div>
      <div className="row" style={{ gap: 8, marginTop: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <button className="btn btn-sm btn-navy" onClick={sendTest} disabled={busy}>
          {busy ? 'Sending…' : 'Send test push'}
        </button>
        {result && (
          <span className="muted" style={{ fontSize: 12 }}>
            {result.message}{result.device_count ? ` · ${result.device_count} device(s)` : ''}
          </span>
        )}
      </div>
      {err && <Notice kind="error">{err}</Notice>}
      {result?.results?.length > 0 && (
        <div className="scroll-list" style={{ marginTop: 8 }}>
          {result.results.map((r, i) => (
            <div key={i} className="row-between" style={{ fontSize: 12, padding: '2px 0' }}>
              <span className="mono muted">…{String(r.expo_push_token || '').slice(-10)} · {r.platform}</span>
              <span className={`badge ${r.status === 'ok' ? 'badge-green' : ''}`}>
                {r.status}{r.error ? ` · ${r.error}` : ''}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Activity tab (the original SalespersonDetail content, unchanged) ──────────
function ActivityTab({ data, loading, since, until, onSince, onUntil }) {
  const ranged = Boolean(since || until)
  const vehicles = data?.vehicles || []
  return (
    <>
      <div className="grid-2">
        <div className="stat">
          <div className="k">Generated</div>
          <div className="v">{data.generated}</div>
          <div className="sub">ads generated (all-time)</div>
        </div>
        <div className="stat">
          <div className="k">Posted</div>
          <div className="v">{data.posted}</div>
          <div className="sub">
            {data.posted_by_channel
              ? `🛒 ${data.posted_by_channel.marketplace} · 📘 ${data.posted_by_channel.fb_post} · 👥 ${data.posted_by_channel.fb_groups} · 🎬 ${data.posted_by_channel.fb_reel || 0}`
              : 'marketplace + FB post + groups + reels (all-time)'}
          </div>
        </div>
      </div>

      <div className="card card-pad">
        <div className="row-between" style={{ marginBottom: 6 }}>
          <div>
            <h2 className="section-title mb-0">Vehicles</h2>
            <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
              {ranged
                ? `${data.vehicles_posted} car${data.vehicles_posted === 1 ? '' : 's'} posted in range`
                : `${vehicles.length} car${vehicles.length === 1 ? '' : 's'} · ${data.vehicles_posted} posted`}
            </p>
          </div>
          <RangeControls since={since} until={until} onSince={onSince} onUntil={onUntil}
            onClear={() => { onSince(''); onUntil('') }} ranged={ranged} />
        </div>

        {loading && <div style={{ padding: 8 }}><Spinner /></div>}
        {!loading && vehicles.length === 0 && (
          <div className="empty">{ranged ? 'No cars posted in this range.' : 'No saved vehicles yet.'}</div>
        )}
        {!loading && vehicles.length > 0 && (
          <div className="scroll-list">
            {vehicles.map((v) => (
              <div key={v.listing_id} className="card list-row">
                <strong>{[v.year, v.make, v.model].filter(Boolean).join(' ') || '—'}</strong>
                <span className="row" style={{ gap: 8 }}>
                  {v.posted_at && <span className="muted" style={{ fontSize: 12 }}>{fmtDate(v.posted_at)}</span>}
                  <span className="mono muted">{formatPrice(v.price)}</span>
                  <ChannelBadges channels={v.channels} posted={v.posted} />
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card card-pad">
        <h2 className="section-title">Favorites</h2>
        <p className="muted" style={{ marginTop: 0, fontSize: 12 }}>
          most-used theme / format / voice across this person's generated ads
        </p>
        <div className="kv">
          <span className="muted">Favorite theme</span>
          <span>{data.favorite_theme || <span className="muted">—</span>}</span>
        </div>
        <div className="kv">
          <span className="muted">Favorite format</span>
          <span>{data.favorite_format || <span className="muted">—</span>}</span>
        </div>
        <div className="kv">
          <span className="muted">Favorite voice</span>
          <span>{data.favorite_voice ? voiceLabel(data.favorite_voice) : <span className="muted">—</span>}</span>
        </div>
      </div>
    </>
  )
}

// ── Practice tab ─────────────────────────────────────────────
// Skill levels + progress + trend (full history), per-scenario breakdown, and the
// session list (date, scenario, difficulty, car, overall + 5 skills, summary, 2
// tips). NO transcript — the backend never returns practice_turns.
function RepPracticeTab({ fetcher }) {
  const [data, setData] = useState(null)
  const [err, setErr] = useState(null)

  useEffect(() => {
    let cancelled = false
    setErr(null)
    fetcher()
      .then((d) => { if (!cancelled) setData(d) })
      .catch((e) => { if (!cancelled) setErr(errText(e)) })
    return () => { cancelled = true }
  }, [fetcher])

  if (err) return <Notice kind="error">{err}</Notice>
  if (!data) return <Spinner />

  const stats = data.stats
  const scenarios = Object.entries(stats.by_scenario || {})

  return (
    <div className="stack">
      {/* Skill levels + trend */}
      <div className="card card-pad">
        <h2 className="section-title">Skill levels</h2>
        <p className="muted" style={{ marginTop: 0, fontSize: 12 }}>
          level = mean of the last up-to-5 sessions · progress = recent vs early · full history ({stats.total} scored)
        </p>
        <div className="stack" style={{ gap: 10 }}>
          {[...SKILLS, 'overall'].map((k) => {
            const m = stats.metrics?.[k] || {}
            return (
              <div key={k} className="row-between" style={{ gap: 12, borderBottom: '1px dashed var(--border)', paddingBottom: 10 }}>
                <div style={{ minWidth: 190 }}>
                  <div style={{ fontWeight: 600 }}>{skillLabel(k)}</div>
                  <div className="row" style={{ gap: 8, marginTop: 2 }}>
                    <Level value={m.level ?? null} small />
                    <Progress value={m.progress ?? null} />
                  </div>
                </div>
                <Sparkline points={m.trend} color={k === 'overall' ? 'var(--orange)' : 'var(--blue)'} />
              </div>
            )
          })}
        </div>
      </div>

      {/* Per-scenario */}
      {scenarios.length > 0 && (
        <div className="card card-pad">
          <h2 className="section-title">By scenario</h2>
          <table>
            <thead>
              <tr>
                <th>Scenario</th>
                <th style={{ textAlign: 'right' }}>Sessions</th>
                <th>Difficulty</th>
                <th style={{ textAlign: 'right' }}>Overall level</th>
                <th>Progress</th>
              </tr>
            </thead>
            <tbody>
              {scenarios.map(([name, sc]) => (
                <tr key={name}>
                  <td><strong>{scenarioLabel(name)}</strong></td>
                  <td style={{ textAlign: 'right' }}>{sc.count}</td>
                  <td className="muted" style={{ fontSize: 12 }}>
                    {sc.difficulty_counts.easy || 0}E · {sc.difficulty_counts.medium || 0}M · {sc.difficulty_counts.hard || 0}H
                  </td>
                  <td style={{ textAlign: 'right' }}><Level value={sc.metrics.overall.level} small /></td>
                  <td><Progress value={sc.metrics.overall.progress} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Session list */}
      <div className="card">
        <div className="card-pad" style={{ paddingBottom: 8 }}>
          <h2 className="section-title mb-0">Sessions</h2>
          <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>newest first · no transcript</p>
        </div>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Scenario</th>
              <th>Car</th>
              <th style={{ textAlign: 'right' }}>Overall</th>
              <th>Skills (R·P·O·$·C)</th>
              <th>Summary &amp; tips</th>
            </tr>
          </thead>
          <tbody>
            {data.sessions.map((s) => (
              <tr key={s.id}>
                <td className="muted" style={{ whiteSpace: 'nowrap' }}>{fmtDate(s.date)}</td>
                <td>
                  <div>{scenarioLabel(s.scenario)}</div>
                  <div style={{ marginTop: 2 }}><Difficulty value={s.difficulty} /></div>
                </td>
                <td className="muted">{s.car || '—'}</td>
                <td style={{ textAlign: 'right' }}>
                  {s.status !== 'completed'
                    ? <span className="badge">{s.status}</span>
                    : s.overall != null ? <strong>{s.overall.toFixed(1)}</strong> : '—'}
                </td>
                <td className="mono muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{skillsInline(s.skills)}</td>
                <td style={{ maxWidth: 320 }}>
                  {s.summary && <div style={{ fontSize: 12 }}>{s.summary}</div>}
                  {s.tips?.length > 0 && (
                    <ul style={{ margin: '4px 0 0', paddingLeft: 16, fontSize: 12 }} className="muted">
                      {s.tips.map((t, i) => <li key={i}>{t}</li>)}
                    </ul>
                  )}
                  {!s.summary && !s.tips?.length && <span className="muted">—</span>}
                </td>
              </tr>
            ))}
            {data.sessions.length === 0 && (
              <tr><td colSpan={6}><div className="empty">No practice sessions yet.</div></td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── Tools tab ────────────────────────────────────────────────
function RepToolsTab({ fetcher }) {
  const [since, setSince] = useState('')
  const [until, setUntil] = useState('')
  const [data, setData] = useState(null)
  const [err, setErr] = useState(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async (s, u) => {
    setLoading(true); setErr(null)
    try {
      const params = {}
      if (s) params.since = s
      if (u) params.until = u
      setData(await fetcher(params))
    } catch (e) {
      setErr(errText(e))
    } finally {
      setLoading(false)
    }
  }, [fetcher])

  useEffect(() => { load(since, until) }, [since, until, load])

  const c = data?.counts || {}
  return (
    <div className="stack">
      <div className="row-between">
        <div className="muted">Tool use for <WindowLabel window={data?.window} /></div>
        <WindowControls since={since} until={until} onSince={setSince} onUntil={setUntil} />
      </div>

      <Notice kind="error">{err}</Notice>

      <div className="grid-auto">
        {TOOL_TILES.map((t) => (
          <div key={t.key} className="stat">
            <div className="k">{t.label}</div>
            <div className="v">{loading && !data ? '…' : (c[t.key] ?? 0)}</div>
          </div>
        ))}
      </div>

      <div className="card">
        <div className="card-pad" style={{ paddingBottom: 8 }}>
          <h2 className="section-title mb-0">Appointment preps</h2>
          <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>customer, cars, and whether it was practiced · no notes or briefing shown</p>
        </div>
        <table>
          <thead>
            <tr>
              <th>Customer</th>
              <th>Cars</th>
              <th>Date</th>
              <th>Practiced</th>
            </tr>
          </thead>
          <tbody>
            {loading && !data && <tr><td colSpan={4}><Spinner /></td></tr>}
            {!loading && data?.preps?.map((p) => (
              <tr key={p.id}>
                <td><strong>{p.customer_name || '—'}</strong></td>
                <td className="muted">{p.cars?.length ? p.cars.join(', ') : '—'}</td>
                <td className="muted">{fmtDate(p.date)}</td>
                <td>{p.practiced ? <span className="badge badge-green">Practiced</span> : <span className="badge">No</span>}</td>
              </tr>
            ))}
            {!loading && data?.preps?.length === 0 && (
              <tr><td colSpan={4}><div className="empty">No appointment preps in this window.</div></td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

const TOOL_TILES = [
  { key: 'lookups', label: 'Inventory lookups' },
  { key: 'cars_opened', label: 'Cars opened' },
  { key: 'talking_points_viewed', label: 'Talking points viewed' },
  { key: 'talking_points_copied', label: 'Talking points copied' },
  { key: 'alternatives', label: 'Alternatives' },
  { key: 'listing_clicks', label: 'Listing clicks' },
  { key: 'carfax_clicks', label: 'Carfax clicks' },
  { key: 'sticker_clicks', label: 'Sticker clicks' },
  { key: 'preps', label: 'Preps' },
  { key: 'practice', label: 'Practice sessions' },
]

function scenarioLabel(name) {
  if (!name) return '—'
  return name.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

// Compact inline skill scores in SKILLS order (rapport, product, objection, pay, close).
function skillsInline(skills) {
  if (!skills) return '—'
  return SKILLS.map((k) => {
    const v = skills[k]
    return v == null ? '–' : v.toFixed(1)
  }).join(' · ')
}

// Per-vehicle channel indicator (unchanged from the original view).
const CHANNEL_META = [
  { key: 'marketplace', label: '🛒 Marketplace' },
  { key: 'fb_post', label: '📘 Post' },
  { key: 'fb_groups', label: '👥 Groups' },
  { key: 'fb_reel', label: '🎬 Reel' },
]
function ChannelBadges({ channels, posted }) {
  const active = CHANNEL_META.filter((c) => (channels?.[c.key] || 0) > 0)
  if (active.length === 0) {
    return posted
      ? <span className="badge badge-blue">Posted</span>
      : <span className="badge">Not posted</span>
  }
  return (
    <span className="row" style={{ gap: 4 }}>
      {active.map((c) => (
        <span key={c.key} className="badge badge-blue">
          {c.label}{channels[c.key] > 1 ? ` ×${channels[c.key]}` : ''}
        </span>
      ))}
    </span>
  )
}

function daysAgoISO(n) {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d.toISOString().slice(0, 10)
}
const PRESETS = [7, 30, 90]
function RangeControls({ since, until, onSince, onUntil, onClear, ranged }) {
  return (
    <div className="row" style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
      {PRESETS.map((n) => (
        <button key={n}
          className={`btn btn-sm ${since === daysAgoISO(n) && !until ? 'btn-navy' : 'btn-ghost'}`}
          onClick={() => { onSince(daysAgoISO(n)); onUntil('') }}>
          {n}d
        </button>
      ))}
      <input className="input" type="date" style={{ width: 140 }} value={since}
        onChange={(e) => onSince(e.target.value)} aria-label="Posted since" />
      <span className="muted" style={{ fontSize: 12 }}>→</span>
      <input className="input" type="date" style={{ width: 140 }} value={until}
        onChange={(e) => onUntil(e.target.value)} aria-label="Posted until" />
      {ranged && <button className="btn btn-ghost btn-sm" onClick={onClear}>All time</button>}
    </div>
  )
}

function formatPrice(price) {
  if (price == null || price === '') return '—'
  const digits = String(price).replace(/[^\d.]/g, '')
  if (!digits) return String(price)
  const n = Number(digits)
  return isNaN(n) ? String(price) : `$${n.toLocaleString()}`
}
