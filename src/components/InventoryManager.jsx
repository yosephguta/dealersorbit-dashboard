import { useState, useEffect, useCallback, useRef } from 'react'
import { Notice, Field, Spinner, errText, fmtDate } from './ui'
import { fmtPrice } from './practiceBits'

// Shared inventory-management view, driven by a `fetcher` object so the manager
// page (own dealership) and the admin Insights tab (dealership_id in the path)
// render identically. Sections: freshness + stale banner, awaiting-confirmation
// sold step, import history, CSV upload (preview → mapping → import → confirm),
// price-type approval, and (admin only) the window-sticker template.
//
// fetcher = {
//   summary(), imports(), confirmSold(importId, mark),
//   priceLabels(), savePriceLabels(labels),
//   csvPreview(file), csvSaveMapping(mapping), csvImport(file, mapping),
//   saveSticker(template, condition)   // admin only
// }

const PRICE_KINDS = ['msrp', 'discount', 'rebate', 'fee', 'conditional', 'final', 'unknown']
const KIND_LABELS = {
  msrp: 'MSRP', discount: 'Discount', rebate: 'Rebate', fee: 'Fee',
  conditional: 'Conditional offer', final: 'Final / advertised', unknown: 'Unknown',
}
const CSV_FIELDS = [
  ['vin', 'VIN'], ['stock_number', 'Stock #'], ['year', 'Year'], ['make', 'Make'],
  ['model', 'Model'], ['trim', 'Trim'], ['condition', 'Condition (new/used)'],
  ['mileage', 'Mileage'], ['exterior_color', 'Exterior color'],
  ['interior_color', 'Interior color'], ['carfax_url', 'Carfax URL'],
  ['photo_urls', 'Photo URLs'], ['listing_url', 'Listing URL'],
]
const STALE_DAYS = 3

// Days since a naive-UTC ISO string (append Z so the browser reads it as UTC).
function daysSince(iso) {
  if (!iso) return null
  const s = /[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`
  const then = new Date(s)
  if (isNaN(then)) return null
  return Math.floor((Date.now() - then.getTime()) / 86400000)
}

function carLine(c) {
  const parts = [c.year, c.make, c.model, c.trim].filter(Boolean).join(' ')
  const stk = c.stock_number ? ` · #${c.stock_number}` : ''
  return `${parts || c.vin || '—'}${stk}`
}

export default function InventoryManager({ fetcher, isAdmin = false, dealership = null }) {
  const [tab, setTab] = useState('imports')
  const [summary, setSummary] = useState(null)   // { inventory_updated_at }
  const [imports, setImports] = useState(null)    // { items }
  const [labels, setLabels] = useState(null)      // { labels, pricing_approved, has_unknown }
  const [err, setErr] = useState(null)

  const load = useCallback(async () => {
    setErr(null)
    try {
      const [s, im, pl] = await Promise.all([
        fetcher.summary(), fetcher.imports(), fetcher.priceLabels(),
      ])
      setSummary(s); setImports(im); setLabels(pl)
    } catch (e) {
      setErr(errText(e))
    }
  }, [fetcher])

  useEffect(() => { load() }, [load])

  const updatedAt = summary?.inventory_updated_at || dealership?.inventory_updated_at || null
  const age = daysSince(updatedAt)
  const stale = age !== null && age > STALE_DAYS
  const pricingApproved = labels?.pricing_approved ?? dealership?.pricing_approved ?? null

  const awaiting = (imports?.items || []).filter((i) => i.status === 'awaiting_confirmation')

  const TABS = [
    ['imports', 'Import & CSV'],
    ['prices', 'Price types'],
    ...(isAdmin ? [['sticker', 'Window sticker']] : []),
  ]

  return (
    <div className="stack">
      {/* Freshness line + stale reminder (always visible) */}
      <div className="card card-pad">
        {updatedAt ? (
          <div>
            <div style={{ fontSize: 15 }}>
              Inventory updated <strong>{fmtDate(updatedAt)}</strong>
              {age !== null && <span className="muted"> · {age === 0 ? 'today' : `${age} day${age === 1 ? '' : 's'} ago`}</span>}
            </div>
            {stale && (
              <div className="notice notice-warn" style={{ marginTop: 10, marginBottom: 0 }}>
                ⚠️ Your inventory was last updated {age} days ago. Run a scan from the DealersOrbit
                extension on your inventory page, or upload a CSV below.
              </div>
            )}
          </div>
        ) : (
          <div className="muted">
            No inventory imported yet. Run a scan from the DealersOrbit extension on your
            inventory page, or upload a CSV below.
          </div>
        )}
      </div>

      {pricingApproved === false && (
        <Notice kind="warn">
          Pricing isn’t approved for this dealership yet. Until you approve price labels, the
          advertised price keeps the card price seen at import. Set it under <strong>Price types</strong>.
        </Notice>
      )}

      {err && <Notice kind="error">{err}</Notice>}

      <div className="tabs">
        {TABS.map(([t, label]) => (
          <button key={t} className={`tab${tab === t ? ' active' : ''}`} onClick={() => setTab(t)}>{label}</button>
        ))}
      </div>

      {tab === 'imports' && (
        <ImportsTab
          imports={imports} awaiting={awaiting} fetcher={fetcher} onChanged={load}
        />
      )}
      {tab === 'prices' && (
        <PriceTypesTab labels={labels} fetcher={fetcher} onSaved={load} />
      )}
      {tab === 'sticker' && isAdmin && (
        <StickerTab dealership={dealership} fetcher={fetcher} />
      )}
    </div>
  )
}

// ── Imports & CSV ────────────────────────────────────────────────
function ImportsTab({ imports, awaiting, fetcher, onChanged }) {
  return (
    <div className="stack">
      {awaiting.map((imp) => (
        <ConfirmSoldCard key={imp.id} imp={imp} fetcher={fetcher} onDone={onChanged} />
      ))}

      <CsvUpload fetcher={fetcher} onImported={onChanged} />

      <div className="card">
        <div className="card-pad" style={{ paddingBottom: 0 }}>
          <h3 style={{ margin: '0 0 8px' }}>Import history</h3>
        </div>
        {imports === null ? <div className="card-pad"><Spinner /></div> : (
          <table>
            <thead>
              <tr>
                <th>When</th><th>Source</th><th>Who</th>
                <th style={{ textAlign: 'center' }}>New</th>
                <th style={{ textAlign: 'center' }}>Updated</th>
                <th style={{ textAlign: 'center' }}>Back in stock</th>
                <th style={{ textAlign: 'center' }}>No longer listed</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {(imports.items || []).map((r) => (
                <tr key={r.id}>
                  <td className="muted">{fmtDate(r.started_at)}</td>
                  <td><SourceBadge source={r.source} /></td>
                  <td>{r.started_by_name || <span className="muted">—</span>}</td>
                  <td style={{ textAlign: 'center' }}>{r.created}</td>
                  <td style={{ textAlign: 'center' }}>{r.updated}</td>
                  <td style={{ textAlign: 'center' }}>{r.reactivated || 0}</td>
                  <td style={{ textAlign: 'center' }}>{r.missing || 0}</td>
                  <td><ImportStatus status={r.status} /></td>
                </tr>
              ))}
              {imports.items?.length === 0 && (
                <tr><td colSpan={8}><div className="empty">No imports yet.</div></td></tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

function SourceBadge({ source }) {
  const map = { page_sync: 'Page sync', full_scan: 'Full scan', csv: 'CSV', feed: 'Feed' }
  return <span className="badge">{map[source] || source}</span>
}

function ImportStatus({ status }) {
  const map = {
    applied: ['badge-green', 'Applied'],
    sold_confirmed: ['badge-green', 'Sold confirmed'],
    sold_declined: ['badge-blue', 'Add/update only'],
    awaiting_confirmation: ['badge-amber', 'Awaiting confirmation'],
    blocked_sanity: ['badge-red', 'Blocked (sanity)'],
    abandoned: ['badge-red', 'Incomplete'],
    in_progress: ['badge-blue', 'In progress'],
  }
  const [cls, label] = map[status] || ['', status]
  return <span className={`badge ${cls}`}>{label}</span>
}

function ConfirmSoldCard({ imp, fetcher, onDone }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const cars = imp.missing_cars || []

  async function act(mark) {
    setErr(null); setBusy(true)
    try {
      await fetcher.confirmSold(imp.id, mark)
      await onDone()
    } catch (e) {
      setErr(errText(e)); setBusy(false)
    }
  }

  return (
    <div className="card card-pad" style={{ borderLeft: '4px solid var(--amber, #f5a623)' }}>
      <h3 style={{ margin: '0 0 6px' }}>Confirm sold cars</h3>
      <p style={{ margin: '0 0 10px' }}>{imp.summary_text}</p>
      {err && <Notice kind="error">{err}</Notice>}
      {cars.length > 0 && (
        <div className="card" style={{ maxHeight: 240, overflow: 'auto', marginBottom: 12 }}>
          <table>
            <tbody>
              {cars.map((c) => (
                <tr key={c.id}>
                  <td>{[c.year, c.make, c.model, c.trim].filter(Boolean).join(' ') || '—'}</td>
                  <td className="muted mono">{c.stock_number ? `#${c.stock_number}` : (c.vin || '')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="row" style={{ gap: 8 }}>
        <button className="btn btn-primary" disabled={busy} onClick={() => act(true)}>
          {busy ? 'Working…' : `Yes, mark ${cars.length} sold`}
        </button>
        <button className="btn btn-ghost" disabled={busy} onClick={() => act(false)}>
          No, just add &amp; update
        </button>
      </div>
    </div>
  )
}

function CsvUpload({ fetcher, onImported }) {
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)   // { headers, sample_rows, mapping, row_count }
  const [mapping, setMapping] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const [result, setResult] = useState(null)     // import summary
  const [savedMsg, setSavedMsg] = useState('')
  const inputRef = useRef(null)

  function reset() {
    setFile(null); setPreview(null); setMapping(null); setResult(null)
    setErr(null); setSavedMsg('')
    if (inputRef.current) inputRef.current.value = ''
  }

  async function onPick(e) {
    const f = e.target.files?.[0]
    if (!f) return
    setFile(f); setErr(null); setResult(null); setBusy(true)
    try {
      const p = await fetcher.csvPreview(f)
      setPreview(p)
      setMapping(p.mapping || { fields: {}, price_lines: [] })
      if (p.has_saved_mapping) setSavedMsg('Loaded your saved column mapping.')
    } catch (e) {
      setErr(errText(e)); setPreview(null)
    } finally {
      setBusy(false)
    }
  }

  function setField(our, header) {
    setMapping((m) => ({ ...m, fields: { ...(m.fields || {}), [our]: header || undefined } }))
  }
  function setPriceLine(i, patch) {
    setMapping((m) => {
      const pl = [...(m.price_lines || [])]
      pl[i] = { ...pl[i], ...patch }
      return { ...m, price_lines: pl }
    })
  }
  function removePriceLine(i) {
    setMapping((m) => ({ ...m, price_lines: (m.price_lines || []).filter((_, j) => j !== i) }))
  }
  function addPriceLine(header) {
    if (!header) return
    setMapping((m) => ({
      ...m,
      price_lines: [...(m.price_lines || []), { header, label: header, kind: 'unknown' }],
    }))
  }

  async function saveMapping() {
    setErr(null); setBusy(true); setSavedMsg('')
    try {
      await fetcher.csvSaveMapping(mapping)
      setSavedMsg('Mapping saved. Future uploads will reuse it.')
    } catch (e) { setErr(errText(e)) } finally { setBusy(false) }
  }

  async function runImport() {
    setErr(null); setBusy(true)
    try {
      const res = await fetcher.csvImport(file, mapping)
      setResult(res)
      // When the import is awaiting a sold decision, DON'T refresh the history yet —
      // otherwise the awaiting import also renders as a ConfirmSoldCard above and the
      // user sees the same prompt twice. Refresh after they confirm/decline.
      if (res.status !== 'awaiting_confirmation') await onImported()
    } catch (e) { setErr(errText(e)) } finally { setBusy(false) }
  }

  async function confirmResult(mark) {
    setBusy(true); setErr(null)
    try {
      await fetcher.confirmSold(result.import_id, mark)
      setResult({ ...result, status: mark ? 'sold_confirmed' : 'sold_declined' })
      await onImported()
    } catch (e) { setErr(errText(e)) } finally { setBusy(false) }
  }

  const headers = preview?.headers || []
  const usedHeaders = new Set([
    ...Object.values(mapping?.fields || {}).filter(Boolean),
    ...(mapping?.price_lines || []).map((p) => p.header),
  ])
  const addableHeaders = headers.filter((h) => !usedHeaders.has(h))

  return (
    <div className="card card-pad">
      <h3 style={{ margin: '0 0 8px' }}>Upload a CSV</h3>
      {!preview && (
        <>
          <p className="muted" style={{ marginTop: 0 }}>
            Upload a CSV export of your inventory. We’ll match the columns, you confirm, and it
            runs as a complete import (so it can mark cars sold). Max 5 MB / 2,000 rows.
          </p>
          <input ref={inputRef} className="input" type="file" accept=".csv,text/csv" onChange={onPick} disabled={busy} />
        </>
      )}

      {err && <Notice kind="error">{err}</Notice>}
      {busy && !preview && <Spinner label="Reading CSV…" />}

      {preview && !result && (
        <div className="stack">
          <div className="row-between">
            <div className="muted">{file?.name} · {preview.row_count} rows</div>
            <button className="btn btn-ghost btn-sm" onClick={reset} disabled={busy}>Choose a different file</button>
          </div>
          {savedMsg && <Notice kind="info">{savedMsg}</Notice>}

          <div>
            <h4 style={{ margin: '4px 0 8px' }}>Match columns</h4>
            <table>
              <thead><tr><th>Field</th><th>CSV column</th></tr></thead>
              <tbody>
                {CSV_FIELDS.map(([key, label]) => (
                  <tr key={key}>
                    <td>{label}</td>
                    <td>
                      <select className="select" value={mapping?.fields?.[key] || ''} onChange={(e) => setField(key, e.target.value)}>
                        <option value="">— none —</option>
                        {headers.map((h) => <option key={h} value={h}>{h}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div>
            <h4 style={{ margin: '4px 0 8px' }}>Price columns</h4>
            <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
              Every money column is stored as a price line. Set each one’s kind — the advertised
              price comes only from the label you approve under <strong>Price types</strong>, never by subtracting.
            </p>
            <table>
              <thead><tr><th>CSV column</th><th>Shown as</th><th>Kind</th><th></th></tr></thead>
              <tbody>
                {(mapping?.price_lines || []).map((p, i) => (
                  <tr key={`${p.header}-${i}`}>
                    <td className="mono">{p.header}</td>
                    <td><input className="input" value={p.label || ''} onChange={(e) => setPriceLine(i, { label: e.target.value })} /></td>
                    <td>
                      <select className="select" value={p.kind || 'unknown'} onChange={(e) => setPriceLine(i, { kind: e.target.value })}>
                        {PRICE_KINDS.map((k) => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}
                      </select>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button className="btn btn-ghost btn-sm" onClick={() => removePriceLine(i)}>Remove</button>
                    </td>
                  </tr>
                ))}
                {(mapping?.price_lines || []).length === 0 && (
                  <tr><td colSpan={4}><div className="empty">No price columns detected.</div></td></tr>
                )}
              </tbody>
            </table>
            {addableHeaders.length > 0 && (
              <div className="row" style={{ gap: 8, marginTop: 8, alignItems: 'center' }}>
                <span className="muted" style={{ fontSize: 13 }}>Add a price column:</span>
                <select className="select" style={{ maxWidth: 240 }} value="" onChange={(e) => addPriceLine(e.target.value)}>
                  <option value="">Choose a column…</option>
                  {addableHeaders.map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
              </div>
            )}
          </div>

          <SamplePreview preview={preview} />

          <div className="row" style={{ gap: 8 }}>
            <button className="btn btn-navy" onClick={saveMapping} disabled={busy}>Save mapping</button>
            <button className="btn btn-primary" onClick={runImport} disabled={busy}>
              {busy ? 'Importing…' : `Import ${preview.row_count} rows`}
            </button>
          </div>
        </div>
      )}

      {result && (
        <div className="stack">
          <Notice kind={result.sanity_blocked ? 'warn' : 'success'}>{result.summary_text}</Notice>
          {result.status === 'awaiting_confirmation' ? (
            <>
              {(result.missing_cars || []).length > 0 && (
                <div className="card" style={{ maxHeight: 220, overflow: 'auto' }}>
                  <table><tbody>
                    {result.missing_cars.map((c) => (
                      <tr key={c.id}>
                        <td>{[c.year, c.make, c.model, c.trim].filter(Boolean).join(' ') || '—'}</td>
                        <td className="muted mono">{c.stock_number ? `#${c.stock_number}` : (c.vin || '')}</td>
                      </tr>
                    ))}
                  </tbody></table>
                </div>
              )}
              <div className="row" style={{ gap: 8 }}>
                <button className="btn btn-primary" disabled={busy} onClick={() => confirmResult(true)}>
                  Yes, mark {(result.missing_cars || []).length} sold
                </button>
                <button className="btn btn-ghost" disabled={busy} onClick={() => confirmResult(false)}>
                  No, just add &amp; update
                </button>
              </div>
            </>
          ) : (
            <div className="row" style={{ gap: 8 }}>
              <span className="muted">
                {result.counts ? `${result.counts.created} new, ${result.counts.updated} updated.` : ''}
              </span>
              <button className="btn btn-ghost btn-sm" onClick={reset}>Upload another</button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function SamplePreview({ preview }) {
  const rows = (preview.sample_rows || []).slice(0, 5)
  const headers = preview.headers || []
  if (rows.length === 0) return null
  return (
    <details>
      <summary className="muted" style={{ cursor: 'pointer', fontSize: 13 }}>Preview first {rows.length} rows</summary>
      <div className="card" style={{ overflow: 'auto', marginTop: 8 }}>
        <table>
          <thead><tr>{headers.map((h) => <th key={h} style={{ whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>{headers.map((h) => <td key={h} style={{ whiteSpace: 'nowrap' }}>{String(r[h] ?? '')}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}

// ── Price types ──────────────────────────────────────────────────
function PriceTypesTab({ labels, fetcher, onSaved }) {
  // Local editable copy keyed by `${condition}::${normalized_label}`.
  const [rows, setRows] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    if (!labels) return
    setRows((labels.labels || []).map((l) => ({ ...l })))
  }, [labels])

  if (rows === null) return <div className="card card-pad"><Spinner /></div>

  function setKind(key, kind) {
    setRows((rs) => rs.map((r) => keyOf(r) === key ? { ...r, kind } : r))
  }
  function setAdvertised(condition, key) {
    setRows((rs) => rs.map((r) =>
      r.condition === condition ? { ...r, is_advertised: keyOf(r) === key } : r))
  }
  function keyOf(r) { return `${r.condition}::${r.normalized_label}` }

  async function save() {
    setBusy(true); setErr(null); setMsg('')
    try {
      const payload = rows.map((r) => ({
        condition: r.condition,
        normalized_label: r.normalized_label,
        kind: r.kind,
        is_advertised: !!r.is_advertised,
      }))
      const res = await fetcher.savePriceLabels(payload)
      setMsg(`Saved. Recomputed ${res.cars_recomputed} car${res.cars_recomputed === 1 ? '' : 's'}.` +
        (res.pricing_approved ? ' Pricing is now approved.' : ''))
      await onSaved()
    } catch (e) { setErr(errText(e)) } finally { setBusy(false) }
  }

  const conditions = ['new', 'used']
  const hasUnknown = rows.some((r) => r.kind === 'unknown')

  return (
    <div className="stack">
      <div className="card card-pad">
        <p style={{ marginTop: 0 }}>
          Set what each price label means, and pick the one line that is the advertised price for
          new and for used. The advertised price is shown to customers and used by videos — it’s
          taken straight from that line, never by subtracting anything.
        </p>
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>
          Conditional offers (like military or college grad) are shown to your team but never taken
          off the advertised price.
        </p>
      </div>

      {hasUnknown && (
        <Notice kind="warn">
          Some labels are still <strong>Unknown</strong> (highlighted below). Set a kind for each so
          imports can map them.
        </Notice>
      )}
      {err && <Notice kind="error">{err}</Notice>}
      {msg && <Notice kind="success">{msg}</Notice>}

      {conditions.map((cond) => {
        const condRows = rows.filter((r) => r.condition === cond)
        if (condRows.length === 0) return null
        return (
          <div className="card" key={cond}>
            <div className="card-pad" style={{ paddingBottom: 0 }}>
              <h3 style={{ margin: 0, textTransform: 'capitalize' }}>{cond} cars</h3>
            </div>
            <table>
              <thead>
                <tr>
                  <th>Label</th>
                  <th style={{ textAlign: 'right' }}>Example</th>
                  <th style={{ textAlign: 'center' }}>Cars</th>
                  <th>Kind</th>
                  <th style={{ textAlign: 'center' }}>Advertised price</th>
                </tr>
              </thead>
              <tbody>
                {condRows.map((r) => {
                  const key = keyOf(r)
                  const unknown = r.kind === 'unknown'
                  return (
                    <tr key={key} style={unknown ? { background: '#fff7ed' } : undefined}>
                      <td>
                        {r.display_label || r.normalized_label}
                        {unknown && <span className="badge badge-amber" style={{ marginLeft: 8 }}>unknown</span>}
                      </td>
                      <td style={{ textAlign: 'right' }}>{r.example_amount != null ? fmtPrice(r.example_amount) : '—'}</td>
                      <td style={{ textAlign: 'center' }} className="muted">{r.car_count}</td>
                      <td>
                        <select className="select" value={r.kind} onChange={(e) => setKind(key, e.target.value)}>
                          {PRICE_KINDS.map((k) => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}
                        </select>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <input
                          type="radio"
                          name={`adv-${cond}`}
                          checked={!!r.is_advertised}
                          onChange={() => setAdvertised(cond, key)}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <div className="card-pad" style={{ paddingTop: 10 }}>
              <button className="btn btn-ghost btn-sm" onClick={() => setAdvertised(cond, null)}>
                Clear advertised for {cond}
              </button>
            </div>
          </div>
        )
      })}

      {rows.length === 0 && (
        <div className="card card-pad"><div className="empty">No price labels seen yet. Import inventory first.</div></div>
      )}

      {rows.length > 0 && (
        <div className="row">
          <button className="btn btn-primary" onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Save price types'}
          </button>
        </div>
      )}
    </div>
  )
}

// ── Window sticker (admin only) ──────────────────────────────────
function StickerTab({ dealership, fetcher }) {
  const [template, setTemplate] = useState(dealership?.window_sticker_url_template || '')
  const [condition, setCondition] = useState(dealership?.window_sticker_condition || 'new')
  const [testVin, setTestVin] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const [msg, setMsg] = useState('')

  const hasPlaceholder = template.includes('{vin}')
  const isHttps = template.trim().toLowerCase().startsWith('https://')
  const testUrl = hasPlaceholder && testVin.trim()
    ? template.replace('{vin}', testVin.trim())
    : null

  async function save() {
    setBusy(true); setErr(null); setMsg('')
    try {
      await fetcher.saveSticker(template.trim(), condition || null)
      setMsg('Window sticker template saved.')
    } catch (e) { setErr(errText(e)) } finally { setBusy(false) }
  }

  return (
    <div className="card card-pad stack">
      <div>
        <h3 style={{ margin: '0 0 6px' }}>Window sticker</h3>
        <p className="muted" style={{ marginTop: 0 }}>
          A URL template with a <code>{'{vin}'}</code> placeholder. The app fills in each car’s VIN
          and opens it — the backend never fetches the sticker.
        </p>
      </div>
      {err && <Notice kind="error">{err}</Notice>}
      {msg && <Notice kind="success">{msg}</Notice>}

      <Field label="Template URL (must be https and contain {vin})">
        <input className="input" value={template} onChange={(e) => setTemplate(e.target.value)}
          placeholder="https://www.example.com/windowsticker?vin={vin}" />
      </Field>
      {template && !hasPlaceholder && <Notice kind="warn">The template must contain the {'{vin}'} placeholder.</Notice>}
      {template && !isHttps && <Notice kind="warn">The template URL must start with https://</Notice>}

      <Field label="Applies to">
        <select className="select" value={condition || ''} onChange={(e) => setCondition(e.target.value)}>
          <option value="new">New cars only</option>
          <option value="used">Used cars only</option>
          <option value="all">All cars</option>
        </select>
      </Field>

      <div className="card card-pad" style={{ background: 'var(--surface-2, #f8faff)' }}>
        <Field label="Test with a VIN">
          <input className="input" value={testVin} onChange={(e) => setTestVin(e.target.value)} placeholder="17-char VIN" />
        </Field>
        {testUrl ? (
          <a className="btn btn-ghost btn-sm" href={testUrl} target="_blank" rel="noopener noreferrer">Open filled-in URL ↗</a>
        ) : (
          <span className="muted" style={{ fontSize: 13 }}>Enter a template with {'{vin}'} and a VIN to test.</span>
        )}
      </div>

      <div className="row">
        <button className="btn btn-primary" onClick={save} disabled={busy || !hasPlaceholder || !isHttps}>
          {busy ? 'Saving…' : 'Save template'}
        </button>
      </div>
    </div>
  )
}
