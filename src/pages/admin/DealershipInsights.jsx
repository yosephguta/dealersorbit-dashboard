import { useState, useCallback, useMemo } from 'react'
import { adminApi } from '../../api'
import { useDealerships } from '../../components/shared'
import { Notice, errText } from '../../components/ui'
import PracticeOverview from '../../components/PracticeOverview'
import VideosSentView from '../../components/VideosSentView'
import InventoryManager from '../../components/InventoryManager'

// Admin dealership-insights console: pick a dealership, then see the SAME Practice /
// Videos Sent views a manager sees, plus Inventory management (imports, CSV, price
// types, window sticker) — all backed by the admin mirror routes (dealership_id in
// the path). The window-sticker template is admin-only (shown here, not to managers).
export default function DealershipInsights() {
  const { dealerships, err } = useDealerships()
  const [dealershipId, setDealershipId] = useState('')
  const [tab, setTab] = useState('practice')

  const practiceFetcher = useCallback((p) => adminApi.dealershipPractice(dealershipId, p), [dealershipId])
  const topCarsFetcher = useCallback((p) => adminApi.dealershipTopCars(dealershipId, p), [dealershipId])
  const sharesFetcher = useCallback((p) => adminApi.dealershipShares(dealershipId, p), [dealershipId])

  const invFetcher = useMemo(() => dealershipId ? ({
    summary: () => adminApi.invSummary(dealershipId),
    imports: () => adminApi.invImports(dealershipId),
    confirmSold: (id, mark) => adminApi.invConfirmSold(dealershipId, id, mark),
    priceLabels: () => adminApi.invPriceLabels(dealershipId),
    savePriceLabels: (labels) => adminApi.invSavePriceLabels(dealershipId, labels),
    csvPreview: (file) => adminApi.invCsvPreview(dealershipId, file),
    csvSaveMapping: (m) => adminApi.invCsvSaveMapping(dealershipId, m),
    csvImport: (file, m) => adminApi.invCsvImport(dealershipId, file, m),
    saveSticker: (t, c) => adminApi.invSaveSticker(dealershipId, t, c),
  }) : null, [dealershipId])

  const selected = dealerships.find((d) => String(d.id) === String(dealershipId)) || null

  const TABS = [
    ['practice', 'Practice'],
    ['videos', 'Videos Sent'],
    ['inventory', 'Inventory'],
  ]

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
        <div className="card card-pad"><div className="empty">Pick a dealership to see its activity and manage inventory.</div></div>
      )}

      {dealershipId && (
        <>
          <div className="tabs">
            {TABS.map(([t, label]) => (
              <button key={t} className={`tab${tab === t ? ' active' : ''}`} onClick={() => setTab(t)}>{label}</button>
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
          {tab === 'inventory' && (
            <InventoryManager
              key={`i-${dealershipId}`}
              fetcher={invFetcher}
              isAdmin
              dealership={selected}
            />
          )}
        </>
      )}
    </div>
  )
}
