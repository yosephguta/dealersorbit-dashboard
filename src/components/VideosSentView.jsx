import { useEffect, useState, useCallback } from 'react'
import { Modal, Notice, Spinner, errText, fmtDate } from './ui'
import { fmtPct, WindowControls, WindowLabel } from './practiceBits'

// Page 3 — Videos Sent. Every share link from the team in the window + a per-rep
// summary, shared by the manager Videos Sent page and the admin dealership tab.
// `fetcher(params)` → shares list; `playFetcher(shareId)` → fresh presigned URL (or
// video_expired). `hideRepColumn` is set when this is scoped to one rep already.
export default function VideosSentView({ fetcher, playFetcher, hideRepColumn }) {
  const [since, setSince] = useState('')
  const [until, setUntil] = useState('')
  const [data, setData] = useState(null)
  const [err, setErr] = useState(null)
  const [loading, setLoading] = useState(true)
  const [playing, setPlaying] = useState(null)   // the share row being played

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

  const perRep = (data?.per_rep || []).filter((r) => r.sent > 0)
  const colCount = hideRepColumn ? 6 : 7

  return (
    <div className="stack">
      <div className="row-between">
        <div className="muted">
          {data ? <>{data.shares.length} share{data.shares.length === 1 ? '' : 's'} · <WindowLabel window={data.window} /></> : '—'}
        </div>
        <WindowControls since={since} until={until} onSince={setSince} onUntil={setUntil} />
      </div>

      <Notice kind="error">{err}</Notice>

      {/* ── Per-rep summary ── */}
      {!hideRepColumn && perRep.length > 0 && (
        <div className="grid-auto">
          {perRep.map((r) => (
            <div key={r.rep_id} className="stat">
              <div className="k">{r.rep_name || `Rep #${r.rep_id}`}</div>
              <div className="v">{r.sent}</div>
              <div className="sub">sent · {fmtPct(r.open_rate)} open · {fmtPct(r.watch_rate)} watch</div>
            </div>
          ))}
        </div>
      )}

      {/* ── Shares table ── */}
      <div className="card">
        <table>
          <thead>
            <tr>
              {!hideRepColumn && <th>Rep</th>}
              <th>Customer</th>
              <th>Vehicle</th>
              <th>Sent</th>
              <th>Expires</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {loading && !data && <tr><td colSpan={colCount}><Spinner /></td></tr>}
            {!loading && data?.shares?.map((s) => (
              <tr key={s.id}>
                {!hideRepColumn && <td>{s.rep_name || <span className="muted">—</span>}</td>}
                <td><strong>{s.customer_name || '—'}</strong></td>
                <td>{s.vehicle}</td>
                <td className="muted">{fmtDate(s.sent)}</td>
                <td className="muted">{fmtDate(s.expires)}</td>
                <td>
                  <StatusBadge status={s.status} watchCount={s.watch_count} />
                  {s.revoked && <span className="badge badge-red" style={{ marginLeft: 4 }}>Revoked</span>}
                  {!s.revoked && s.expired && <span className="badge" style={{ marginLeft: 4 }}>Expired</span>}
                  {s.last_activity && (
                    <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>last {fmtDate(s.last_activity)}</div>
                  )}
                </td>
                <td style={{ textAlign: 'right' }}>
                  <button className="btn btn-ghost btn-sm" onClick={() => setPlaying(s)}>Play</button>
                </td>
              </tr>
            ))}
            {!loading && data?.shares?.length === 0 && (
              <tr><td colSpan={colCount}><div className="empty">No videos sent in this window.</div></td></tr>
            )}
          </tbody>
        </table>
      </div>

      {playing && (
        <PlayModal share={playing} playFetcher={playFetcher} onClose={() => setPlaying(null)} />
      )}
    </div>
  )
}

function StatusBadge({ status, watchCount }) {
  if (status === 'watched') return <span className="badge badge-green">Watched{watchCount > 1 ? ` ×${watchCount}` : ''}</span>
  if (status === 'opened') return <span className="badge badge-blue">Opened</span>
  return <span className="badge">Not opened</span>
}

// Fetches a FRESH presigned URL every time it opens (never a stored URL — those go
// stale after 7 days). If the file is past its 90-day retention, the backend returns
// video_expired and we show "Video no longer available".
function PlayModal({ share, playFetcher, onClose }) {
  const [state, setState] = useState({ loading: true })

  useEffect(() => {
    let cancelled = false
    playFetcher(share.id)
      .then((d) => { if (!cancelled) setState({ loading: false, ...d }) })
      .catch((e) => { if (!cancelled) setState({ loading: false, error: errText(e) }) })
    return () => { cancelled = true }
  }, [share.id, playFetcher])

  return (
    <Modal title={`${share.customer_name || 'Customer'} · ${share.vehicle}`} onClose={onClose} maxWidth={520}>
      <div className="modal-body">
        {state.loading && <Spinner label="Loading video…" />}
        {!state.loading && state.error && <Notice kind="error">{state.error}</Notice>}
        {!state.loading && !state.error && (state.video_expired || !state.video_url) ? (
          <div className="empty">Video no longer available.</div>
        ) : null}
        {!state.loading && !state.error && state.video_url && !state.video_expired && (
          <video
            src={state.video_url}
            controls
            autoPlay
            playsInline
            style={{ width: '100%', borderRadius: 8, background: '#000', maxHeight: '70vh' }}
          />
        )}
      </div>
    </Modal>
  )
}
