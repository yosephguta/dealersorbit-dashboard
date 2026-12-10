import { useState, useCallback } from 'react'
import { adminApi } from '../../api'
import { useDealerships } from '../../components/shared'
import { Notice, Spinner, errText } from '../../components/ui'
import PracticeOverview from '../../components/PracticeOverview'
import VideosSentView from '../../components/VideosSentView'

// Admin dealership-insights console: pick a dealership, then see the SAME Practice /
// Videos Sent / most-viewed-cars views a manager sees — backed by the admin mirror
// routes (dealership_id in the path). View-only: no add-on checkout / billing.
export default function DealershipInsights() {
  const { dealerships, err } = useDealerships()
  const [dealershipId, setDealershipId] = useState('')
  const [tab, setTab] = useState('practice')

  const practiceFetcher = useCallback((p) => adminApi.dealershipPractice(dealershipId, p), [dealershipId])
  const topCarsFetcher = useCallback((p) => adminApi.dealershipTopCars(dealershipId, p), [dealershipId])
  const sharesFetcher = useCallback((p) => adminApi.dealershipShares(dealershipId, p), [dealershipId])

  return (
    <div className="stack">
      <div className="card card-pad">
        <div className="row" style={{ gap: 12 }}>
          <div style={{ minWidth: 280 }}>
            <label className="field" style={{ marginBottom: 0 }}>
              <span>Dealership</span>
              <select className="select" value={dealershipId} onChange={(e) => setDealershipId(e.target.value)}>
                <option value="">Select a dealership…</option>
                {dealerships.map((d) => (
                  <option key={d.id} value={d.id}>{d.dealership_name}</option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </div>

      {err && <Notice kind="error">{errText(err)}</Notice>}

      {!dealershipId && (
        <div className="card card-pad"><div className="empty">Pick a dealership to see its practice and video activity.</div></div>
      )}

      {dealershipId && (
        <>
          <div className="tabs">
            {['practice', 'videos'].map((t) => (
              <button key={t} className={`tab${tab === t ? ' active' : ''}`} onClick={() => setTab(t)}>
                {t === 'practice' ? 'Practice' : 'Videos Sent'}
              </button>
            ))}
          </div>

          {/* key forces a remount (fresh state) when the dealership changes */}
          {tab === 'practice' && (
            <PracticeOverview
              key={`p-${dealershipId}`}
              fetcher={practiceFetcher}
              topCarsFetcher={topCarsFetcher}
              repLink={(id) => `/admin/users/${id}`}
            />
          )}
          {tab === 'videos' && (
            <VideosSentView
              key={`v-${dealershipId}`}
              fetcher={sharesFetcher}
              playFetcher={(id) => adminApi.playShare(id)}
            />
          )}
        </>
      )}
    </div>
  )
}
