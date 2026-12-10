import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { managerApi } from '../../api'
import { Notice, Spinner, errText, fmtDate } from '../../components/ui'
import { Level, fmtPct, WindowControls, WindowLabel } from '../../components/practiceBits'

// STEP 1 — Manager landing screen: the team roster, now with the step-A columns.
// Generated/Posted/overall level are all-time; practice sessions and videos-sent
// counts follow the selected window (default = this calendar month, UTC). The
// manager themselves is intentionally excluded server-side (see manager.py).
export default function TeamRoster() {
  const nav = useNavigate()
  const [since, setSince] = useState('')   // '' → backend default = this calendar month
  const [until, setUntil] = useState('')
  const [data, setData] = useState(null)
  const [err, setErr] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    setLoading(true); setErr(null)
    const params = {}
    if (since) params.since = since
    if (until) params.until = until
    managerApi.team(params)
      .then((d) => { if (!cancelled) setData(d) })
      .catch((e) => { if (!cancelled) setErr(errText(e)) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [since, until])

  const addon = data?.has_addon

  if (data === null && !err) return <Spinner />

  return (
    <div className="stack">
      <div className="row-between">
        <div className="muted">
          {data?.count ?? 0} {data?.count === 1 ? 'salesperson' : 'salespeople'}
          {data && <> · counts for <WindowLabel window={data.window} /></>}
        </div>
        <WindowControls since={since} until={until} onSince={setSince} onUntil={setUntil} />
      </div>

      <Notice kind="error">{err}</Notice>

      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Salesperson</th>
              <th style={{ textAlign: 'right' }}>Generated</th>
              <th style={{ textAlign: 'right' }}>Posted</th>
              <th style={{ textAlign: 'right' }}>Practice</th>
              <th style={{ textAlign: 'right' }}>Level</th>
              <th style={{ textAlign: 'right' }}>Videos</th>
              <th style={{ textAlign: 'right' }}>Open / Watch</th>
              <th>Last active</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={9}><Spinner /></td></tr>}
            {!loading && data?.team?.map((u) => (
              <tr key={u.id} style={{ cursor: 'pointer' }} onClick={() => nav(`/manager/team/${u.id}`)}>
                <td>
                  <strong>{u.full_name || '—'}</strong>
                  <div className="muted mono">{u.email}</div>
                </td>
                <td style={{ textAlign: 'right' }}>{u.generated}</td>
                <td style={{ textAlign: 'right' }}>{u.posted}</td>
                <td style={{ textAlign: 'right' }}>
                  {u.practice_sessions}
                  {addon && (
                    <div className="muted" style={{ fontSize: 11 }}>
                      {u.practice_used_this_month}/{u.practice_limit} this month
                    </div>
                  )}
                </td>
                <td style={{ textAlign: 'right' }}>
                  <Level value={u.overall_level} small />
                </td>
                <td style={{ textAlign: 'right' }}>{u.videos_sent}</td>
                <td style={{ textAlign: 'right' }} className="muted">
                  {u.videos_sent ? `${fmtPct(u.open_rate)} / ${fmtPct(u.watch_rate)}` : '—'}
                </td>
                <td className="muted">{u.last_active ? fmtDate(u.last_active) : '—'}</td>
                <td style={{ textAlign: 'right' }}><span className="muted" aria-hidden>›</span></td>
              </tr>
            ))}
            {!loading && data?.team?.length === 0 && (
              <tr><td colSpan={9}><div className="empty">No salespeople in this dealership yet.</div></td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
