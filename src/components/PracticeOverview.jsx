import { useEffect, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Notice, Spinner, errText, fmtDate } from './ui'
import {
  SKILLS, skillLabel, Level, Progress, WindowControls, WindowLabel,
  Difficulty, carTitle, fmtPrice,
} from './practiceBits'

// Page 2 (Practice overview) + page 5 (Most-viewed cars) as one view, shared by
// the manager Practice page and the admin dealership-insights Practice tab.
// `fetcher(params)` → practice overview; `topCarsFetcher(params)` → most-viewed.
// `repLink(userId)` → the route to that rep's detail. `onAddPractice`/`onManage`
// are manager-only (add-on checkout / Stripe portal); omitted for admin (view-only).
// `addedFlag` shows a success note after a return from Stripe (?practice_added=1).
export default function PracticeOverview({
  fetcher, topCarsFetcher, repLink, onAddPractice, onManage, addedFlag,
}) {
  const nav = useNavigate()
  const [since, setSince] = useState('')
  const [until, setUntil] = useState('')
  const [data, setData] = useState(null)
  const [cars, setCars] = useState(null)
  const [err, setErr] = useState(null)
  const [loading, setLoading] = useState(true)
  const [checkoutBusy, setCheckoutBusy] = useState(false)

  const load = useCallback(async (s, u) => {
    setLoading(true); setErr(null)
    try {
      const params = {}
      if (s) params.since = s
      if (u) params.until = u
      const [ov, tc] = await Promise.all([fetcher(params), topCarsFetcher(params)])
      setData(ov); setCars(tc?.cars || [])
    } catch (e) {
      setErr(errText(e))
    } finally {
      setLoading(false)
    }
  }, [fetcher, topCarsFetcher])

  useEffect(() => { load(since, until) }, [since, until, load])

  async function startCheckout() {
    if (!onAddPractice) return
    setCheckoutBusy(true)
    try {
      const { url } = await onAddPractice()
      if (url) window.location.href = url   // off to Stripe Checkout
      else { setErr('Could not start checkout.'); setCheckoutBusy(false) }
    } catch (e) {
      setErr(errText(e)); setCheckoutBusy(false)
    }
  }

  const addon = data?.addon
  const hasAddon = addon?.has_addon

  return (
    <div className="stack">
      {addedFlag && (
        <Notice kind="success">Practice add-on activated — your team can now run up to 30 sessions a month.</Notice>
      )}
      <Notice kind="error">{err}</Notice>

      {/* ── Add-on header ── */}
      <div className="card card-pad">
        <div className="row-between">
          <div>
            <h2 className="section-title mb-0">Sales Practice</h2>
            {addon ? (
              hasAddon ? (
                <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
                  <span className="badge badge-green">Add-on active</span>
                  {addon.practice_addon_current_period_end && (
                    <span style={{ marginLeft: 8 }}>
                      {addon.practice_addon_status === 'active' ? 'Renews' : 'Access ends'}{' '}
                      {fmtDate(addon.practice_addon_current_period_end)}
                    </span>
                  )}
                  <span style={{ marginLeft: 8 }}>· {addon.monthly_limit} sessions/rep/month</span>
                </p>
              ) : (
                <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
                  <span className="badge">No add-on</span>
                  <span style={{ marginLeft: 8 }}>Reps get 3 free practice sessions. Add the add-on for 30/rep/month.</span>
                </p>
              )
            ) : <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>&nbsp;</div>}
          </div>
          <div className="row" style={{ gap: 8 }}>
            {hasAddon && onManage && (
              <button className="btn btn-ghost btn-sm" onClick={onManage}>Manage</button>
            )}
            {!hasAddon && onAddPractice && (
              <button className="btn btn-primary" disabled={checkoutBusy} onClick={startCheckout}>
                {checkoutBusy ? 'Opening…' : 'Add Practice — $199/mo'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Team skill levels ── */}
      <div className="card card-pad">
        <div className="row-between" style={{ marginBottom: 10 }}>
          <div>
            <h2 className="section-title mb-0">Team skill levels</h2>
            <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
              mean of reps' levels · full practice history (not the window)
            </p>
          </div>
          <WindowControls since={since} until={until} onSince={setSince} onUntil={setUntil} />
        </div>
        {loading && !data ? <Spinner /> : (
          <div className="grid-auto">
            {[...SKILLS, 'overall'].map((k) => (
              <div key={k} className="stat" style={k === 'overall' ? { borderColor: 'var(--orange)' } : undefined}>
                <div className="k">{skillLabel(k)}</div>
                <div style={{ marginTop: 6 }}><Level value={data?.team_levels?.[k] ?? null} /></div>
                {k !== 'overall' && data?.team_weakest_skill?.skill === k && (
                  <div style={{ marginTop: 4 }}><span className="badge badge-amber">Team weakest</span></div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Per-rep table ── */}
      <div className="card">
        <div className="card-pad" style={{ paddingBottom: 8 }}>
          <h2 className="section-title mb-0">Per rep</h2>
          <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
            sessions for <WindowLabel window={data?.window} /> · level &amp; progress use full history
          </p>
        </div>
        <table>
          <thead>
            <tr>
              <th>Salesperson</th>
              <th style={{ textAlign: 'right' }}>Sessions</th>
              <th style={{ textAlign: 'right' }}>Done / Aband.</th>
              <th style={{ textAlign: 'right' }}>{hasAddon ? 'Used / 30' : 'Free used'}</th>
              <th style={{ textAlign: 'right' }}>Level</th>
              <th>Progress</th>
              <th>Weakest skill</th>
              <th>Last practiced</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {loading && !data && <tr><td colSpan={9}><Spinner /></td></tr>}
            {data?.reps?.map((r) => (
              <tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => nav(repLink(r.id))}>
                <td>
                  <strong>{r.full_name || '—'}</strong>
                  <div className="muted mono">{r.email}</div>
                </td>
                <td style={{ textAlign: 'right' }}>{r.sessions}</td>
                <td style={{ textAlign: 'right' }} className="muted">{r.completed} / {r.abandoned}</td>
                <td style={{ textAlign: 'right' }}>
                  {hasAddon
                    ? `${r.used_this_month} / ${r.limit}`
                    : `${Math.min(r.free_used ?? 0, r.free_limit ?? 3)} / ${r.free_limit ?? 3}`}
                </td>
                <td style={{ textAlign: 'right' }}><Level value={r.overall_level} small /></td>
                <td><Progress value={r.overall_progress} /></td>
                <td>
                  {r.weakest_skill
                    ? <span className="muted">{skillLabel(r.weakest_skill.skill)} <span className="mono">({r.weakest_skill.level.toFixed(1)})</span></span>
                    : <span className="muted">—</span>}
                </td>
                <td className="muted">{r.last_practiced ? fmtDate(r.last_practiced) : '—'}</td>
                <td style={{ textAlign: 'right' }}><span className="muted" aria-hidden>›</span></td>
              </tr>
            ))}
            {data?.reps?.length === 0 && (
              <tr><td colSpan={9}><div className="empty">No salespeople in this dealership yet.</div></td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* ── Most-viewed cars (page 5) ── */}
      <TopCars cars={cars} loading={loading && !cars} />
    </div>
  )
}

// Page 5 — most-viewed cars. Ranked server-side by car_detail_open + prep
// appearances in the window. Shown as a section of the Practice page.
export function TopCars({ cars, loading }) {
  return (
    <div className="card">
      <div className="card-pad" style={{ paddingBottom: 8 }}>
        <h2 className="section-title mb-0">Most-viewed cars</h2>
        <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
          ranked by detail views + appearances in appointment preps (this window)
        </p>
      </div>
      <table>
        <thead>
          <tr>
            <th>Vehicle</th>
            <th>Stock #</th>
            <th style={{ textAlign: 'right' }}>Price</th>
            <th>Condition</th>
            <th style={{ textAlign: 'right' }}>Views</th>
            <th style={{ textAlign: 'right' }}>In preps</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {loading && <tr><td colSpan={7}><Spinner /></td></tr>}
          {!loading && cars?.map((c) => (
            <tr key={c.inventory_id}>
              <td><strong>{carTitle(c)}</strong></td>
              <td className="mono muted">{c.stock_number || '—'}</td>
              <td style={{ textAlign: 'right' }} className="mono">{fmtPrice(c.price)}</td>
              <td className="muted">{c.condition || '—'}</td>
              <td style={{ textAlign: 'right' }}>{c.detail_opens}</td>
              <td style={{ textAlign: 'right' }}>{c.prep_appearances}</td>
              <td>
                {c.active
                  ? <span className="badge badge-green">Active</span>
                  : <span className="badge">Inactive</span>}
              </td>
            </tr>
          ))}
          {!loading && cars?.length === 0 && (
            <tr><td colSpan={7}><div className="empty">No car views or preps in this window.</div></td></tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
