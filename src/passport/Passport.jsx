import { Fragment, useEffect, useMemo, useState } from 'react'
import Qr from './Qr.jsx'
import { labelPdf, qrPng, qrSvg, save } from './labelFiles.js'
import { chemicalsFor, consumerFields, EVENT_LABELS, fullFields, history, materialPassport, urls } from './passport.js'
import { fingerprint, passportJsonld } from './jsonld.js'
import { request } from '../ai/ai.js'
import { computeBatch } from '../lca/engine.js'
import { csvObjects } from '../data/parse.js'
import { n0 } from '../demo/format.js'

const Fields = ({ rows }) => <dl className="lin">{rows.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>

// Life story of one mattress, oldest first, read from the database. Shown on both passport views.
function useHistory(serial) {
  const [events, setEvents] = useState(null)
  const [tick, setTick] = useState(0)
  useEffect(() => { let on = true; history(serial).then((e) => on && setEvents(e)); return () => { on = false } }, [serial, tick])
  return [events, () => setTick((n) => n + 1)]
}

const Timeline = ({ events }) => {
  if (!events) return <p className="muted">Loading life story…</p>
  if (!events.length) return <p className="muted">Made in the plant. Nothing recorded since.</p>
  return <ol className="history">{events.map((e, i) => (
    <li key={i}><span>{EVENT_LABELS[e.type] ?? e.type}{e.note ? <small>{e.note}</small> : null}</span><b>{e.at}</b></li>
  ))}</ol>
}

// Public view: needs only units, products and passport. No sign-in, no plant data.
export function Consumer({ serial, base }) {
  const [s, setS] = useState({})
  const [events] = useHistory(serial)
  const [fp, setFp] = useState('')
  useEffect(() => {
    Promise.all(['units', 'products', 'passport'].map((n) => fetch(new URL(`${n}.csv`, base)).then((r) => { if (!r.ok) throw new Error(n); return r.text() }).then(csvObjects)))
      .then(([units, products, pass]) => {
        const u = units.find((x) => x.serial === serial)
        setS({ ready: true, u, product: products.find((p) => p.product_id === u?.product_id), pp: pass.find((p) => p.product_id === u?.product_id) })
      }, () => setS({ error: true }))
  }, [serial, base])
  useEffect(() => {
    if (!s.ready || !s.u || !s.product || !s.pp) return
    const ld = passportJsonld({ serial: s.u.serial, pp: s.pp, product: s.product, events: events ?? [], id: location.href })
    fingerprint(ld).then(setFp)
  }, [s, events])
  if (s.error) return <p className="loading" role="alert">Could not load the passport.</p>
  if (!s.ready) return <p className="loading" role="status">Loading passport…</p>
  if (!s.u || !s.product || !s.pp) return <p className="loading" role="alert">No mattress found for serial {serial}.</p>
  const ld = passportJsonld({ serial: s.u.serial, pp: s.pp, product: s.product, events: events ?? [], id: location.href })
  return (
    <main className="content public">
      {/* Machine-readable passport in a standard schema (schema.org/GS1). React 19 hoists this to <head>. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
      <h1><small>Digital product passport</small>{s.product.name}</h1>
      <div className="card"><p className="muted">Serial {s.u.serial}</p><Fields rows={consumerFields(s.pp, s.product)} /></div>
      <div className="card"><h2>Life story</h2><Timeline events={events} /></div>
      <p className="muted"><button className="ghost" onClick={() => save(`${s.u.serial}.jsonld`, new Blob([JSON.stringify(ld, null, 2)], { type: 'application/ld+json' }))}>Download passport data (JSON-LD)</button></p>
      {fp && <p className="muted" data-testid="fingerprint">Data fingerprint (SHA-256): <code>{fp.slice(0, 16)}…</code><br />Re-hash the downloaded JSON-LD to check this copy has not been altered.</p>}
    </main>
  )
}

const files = (url, name) => (
  <span className="row save">
    <button className="ghost" onClick={async () => save(`${name}.png`, await qrPng(url))}>PNG</button>
    <button className="ghost" onClick={async () => save(`${name}.svg`, new Blob([await qrSvg(url)], { type: 'image/svg+xml' }))}>SVG</button>
  </span>
)

// Admin view: everything, plus both QR codes and print labels.
export default function Passport({ data, lca, serial: initial, units, tags = [], showConsent }) {
  const serial = initial || units[0]?.serial
  const [events, reload] = useHistory(serial)
  const u = units.find((x) => x.serial === serial)
  const wo = lca.orders.find((w) => w.wo_id === u?.wo_id)
  const pp = lca.passport?.[u?.product_id]
  const result = useMemo(() => (wo ? computeBatch(wo, lca, data.rows) : null), [wo, lca, data])
  if (!u || !pp || !lca.prod[u.product_id]) return <p className="loading" role="alert">No passport for this serial.</p>
  const product = lca.prod[u.product_id]
  const parts = lca.bomByProduct[u.product_id] ?? []
  const steps = lca.steps.filter((s) => s.product_id === u.product_id)
  const links = urls(u.serial, location.href)
  return (
    <>
      <div className="row">
        <label className="inline">Serial<select value={serial} onChange={(e) => { location.hash = `#/passport/${e.target.value}` }}>{units.map((x) => <option key={x.serial}>{x.serial}</option>)}</select></label>
        <button className="btn" onClick={() => print()}>Print labels</button>
        <button className="ghost" onClick={() => save(`${u.serial}-label.pdf`, labelPdf({ serial: u.serial, product: product.name, consumerUrl: links.consumer, fullUrl: links.full }))}>Save label as PDF</button>
      </div>
      <p className="muted">Print labels opens the print window. “Save label as PDF” downloads an A6 label with both QR codes.</p>
      <div className="split">
      <div className="card labels">
        <figure><Qr url={links.consumer} label="Consumer QR (public)" /><figcaption><b>Consumer QR (public)</b><small>{u.serial}</small>{files(links.consumer, `${u.serial}-consumer`)}</figcaption></figure>
        <figure><Qr url={links.full} label="Full passport QR (sign-in)" /><figcaption><b>Full passport QR (sign-in)</b><small>{u.serial}</small>{files(links.full, `${u.serial}-full`)}</figcaption></figure>
      </div>
      <div className="card"><h2>{product.name}</h2><Fields rows={fullFields(pp, product)} /></div>
      </div>
      {showConsent && (() => {
        const tag = tags.find((t) => t.serial === u.serial)
        return <div className="card"><h3>Tracking consent (admin only)</h3>
          <p data-testid="passport-consent">{tag ? <><b>{tag.consentStatus}</b> · {tag.channel} · letter {tag.letter} · tag {tag.device}</> : 'No tag fitted to this mattress.'}</p>
          <p className="muted">Consent is collected in store or by email, never on this site.</p></div>
      })()}
      <div className="card"><h3>Bill of materials</h3>
        <ul className="history">{parts.map((b) => <li key={b.part}><span>{b.part}<small>{b.material}</small></span><b>{b.mass_kg_per_unit} kg</b></li>)}</ul></div>
      {result && <div className="card"><h3>Cradle-to-gate footprint</h3>
        <p><b data-testid="passport-co2">{result.perUnit.toFixed(2)}</b> kgCO₂e per mattress</p>
        <p className="muted">Batch {wo.wo_id}. Materials are included and are a Scope 3 estimate.</p></div>}
      <div className="card"><h3>Recycling record</h3>
        <h4>Process route applied</h4>
        <ol className="history">{steps.map((s) => <li key={s.seq}><span>{s.stage}<small>{s.sub_process}</small></span><b>{s.asset_id}</b></li>)}</ol>
        <h4>Materials and recovery</h4>
        <ul className="history">{parts.map((b) => <li key={b.part}><span>{b.part}<small>{b.material} · {b.recovery}</small></span><b>{n0(b.recycled_pct)}% recycled{Number(b.recycled_pct) ? ` (${b.recycled_type})` : ''} · {n0(b.recoverable_pct)}% recoverable where recycled</b></li>)}</ul>
        <h4>Dyes and chemicals</h4>
        <ul className="history">{chemicalsFor(lca.chemicals, parts, steps).map((c) => <li key={c.material + c.stage + c.chemical}><span>{c.chemical}<small>{c.material} · {c.stage} · CAS {c.cas}</small></span><b>{c.amount} {c.basis}</b></li>)}</ul></div>
      <div className="card"><h3>Life story</h3>
        <Timeline events={events} />
        {showConsent && <AddEvent serial={u.serial} done={reload} />}</div>
      <MaterialPassport serial={u.serial} product={product.name} parts={parts} events={events} />
    </>
  )
}

// At end of life the plant hands the recycler a material passport: what it recovers and into what.
function MaterialPassport({ serial, product, parts, events }) {
  const end = (events ?? []).find((e) => e.type === 'collected' || e.type === 'recycled')
  if (!end) return null
  const materials = materialPassport(parts)
  const doc = { serial, product, status: EVENT_LABELS[end.type], collected_at: end.at, materials }
  return (
    <div className="card"><h3>Material passport <small>handover to recycler</small></h3>
      <p className="muted">Created when this mattress was {EVENT_LABELS[end.type].toLowerCase()} ({end.at}).</p>
      <ul className="history">{materials.map((m) => (
        <li key={m.part}><span>{m.part}<small>{m.material}{m.recycled_into ? ` → ${m.recycled_into}` : ''} · {m.route}</small></span><b>{m.recovered_kg} kg of {m.mass_kg} kg ({m.recoverable_pct}%)</b></li>
      ))}</ul>
      <div className="row"><button className="ghost" onClick={() => save(`${serial}-material-passport.json`, new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }))}>Download material passport</button></div>
    </div>
  )
}

// Admin-only: record one thing that happened to this mattress after it left the plant.
function AddEvent({ serial, done }) {
  const [type, setType] = useState('sold')
  const [at, setAt] = useState(() => new Date().toISOString().slice(0, 10))
  const [note, setNote] = useState('')
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const add = () => {
    setBusy(true); setProblem('')
    request({ mode: 'event', event: { serial, type, at, note } })
      .then(() => { setNote(''); done() }, (e) => setProblem(e.message))
      .finally(() => setBusy(false))
  }
  return (
    <div className="stack">
      <h4>Add to the life story</h4>
      <div className="row">
        <label className="inline">Event<select value={type} onChange={(e) => setType(e.target.value)}>{Object.entries(EVENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="inline">Date<input type="date" value={at} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setAt(e.target.value)} /></label>
      </div>
      <input aria-label="Note" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional), e.g. cover zip replaced" />
      {problem && <p className="problem" role="alert">{problem}</p>}
      <div className="row"><button className="btn" disabled={busy} onClick={add}>Record event</button></div>
    </div>
  )
}
