import { Fragment, useEffect, useMemo, useState } from 'react'
import Qr from './Qr.jsx'
import { labelPdf, qrPng, qrSvg, save } from './labelFiles.js'
import { chemicalsFor, consumerFields, fullFields, urls } from './passport.js'
import { computeBatch } from '../lca/engine.js'
import { csvObjects } from '../data/parse.js'
import { n0 } from '../demo/format.js'

const Fields = ({ rows }) => <dl className="lin">{rows.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>

// Public view: needs only units, products and passport. No sign-in, no plant data.
export function Consumer({ serial, base }) {
  const [s, setS] = useState({})
  useEffect(() => {
    Promise.all(['units', 'products', 'passport'].map((n) => fetch(new URL(`${n}.csv`, base)).then((r) => { if (!r.ok) throw new Error(n); return r.text() }).then(csvObjects)))
      .then(([units, products, pass]) => {
        const u = units.find((x) => x.serial === serial)
        setS({ ready: true, u, product: products.find((p) => p.product_id === u?.product_id), pp: pass.find((p) => p.product_id === u?.product_id) })
      }, () => setS({ error: true }))
  }, [serial, base])
  if (s.error) return <p className="loading" role="alert">Could not load the passport.</p>
  if (!s.ready) return <p className="loading" role="status">Loading passport…</p>
  if (!s.u || !s.product || !s.pp) return <p className="loading" role="alert">No mattress found for serial {serial}.</p>
  return (
    <main className="content public">
      <h1><small>Digital product passport</small>{s.product.name}</h1>
      <div className="card"><p className="muted">Serial {s.u.serial}</p><Fields rows={consumerFields(s.pp, s.product)} /></div>
      <p className="note">Sample data for a fictitious plant.</p>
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
      <p className="note"><b>Static site.</b> All data files are public: the two views separate what is shown, not what can be reached. Certificate numbers are fictitious.</p>
      <div className="row">
        <label className="inline">Serial<select value={serial} onChange={(e) => { location.hash = `#/passport/${e.target.value}` }}>{units.map((x) => <option key={x.serial}>{x.serial}</option>)}</select></label>
        <button className="btn" onClick={() => print()}>Print labels</button>
        <button className="ghost" onClick={() => save(`${u.serial}-label.pdf`, labelPdf({ serial: u.serial, product: product.name, consumerUrl: links.consumer, fullUrl: links.full }))}>Save label as PDF</button>
      </div>
      <p className="muted">Print opens your browser's print window: choose “Save as PDF” as the destination to keep a copy. “Save label as PDF” downloads an A6 label with both QR codes directly. The QR codes can also be saved alone as PNG or SVG.</p>
      <div className="card labels">
        <figure><Qr url={links.consumer} label="Consumer QR (public)" /><figcaption><b>Consumer QR (public)</b><small>{u.serial}</small>{files(links.consumer, `${u.serial}-consumer`)}</figcaption></figure>
        <figure><Qr url={links.full} label="Full passport QR (sign-in)" /><figcaption><b>Full passport QR (sign-in)</b><small>{u.serial}</small>{files(links.full, `${u.serial}-full`)}</figcaption></figure>
      </div>
      {showConsent && (() => {
        const tag = tags.find((t) => t.serial === u.serial)
        return <div className="card"><h3>Tracking consent (admin only)</h3>
          <p data-testid="passport-consent">{tag ? <><b>{tag.consentStatus}</b> · {tag.channel} · letter {tag.letter} · tag {tag.device}</> : 'No tag fitted to this mattress.'}</p>
          <p className="muted">Consent is collected in store or by email, never on this site.</p></div>
      })()}
      <div className="card"><h2>{product.name}</h2><Fields rows={fullFields(pp, product)} /></div>
      <div className="card"><h3>Bill of materials</h3>
        <ul className="history">{parts.map((b) => <li key={b.part}><span>{b.part}<small>{b.material}</small></span><b>{b.mass_kg_per_unit} kg</b></li>)}</ul></div>
      {result && <div className="card"><h3>Cradle-to-gate footprint</h3>
        <p><b data-testid="passport-co2">{result.perUnit.toFixed(2)}</b> kgCO₂e per mattress</p>
        <p className="muted">Batch {wo.wo_id}. Materials are included and are a Scope 3 estimate.</p></div>}
      <div className="card"><h3>Recycling record</h3>
        <h4>Process route applied</h4>
        <ol className="history">{steps.map((s) => <li key={s.seq}><span>{s.stage}<small>{s.sub_process}</small></span><b>{s.asset_id}</b></li>)}</ol>
        <h4>Materials and recovery</h4>
        <ul className="history">{parts.map((b) => <li key={b.part}><span>{b.part}<small>{b.material} · {b.recovery}</small></span><b>{n0(b.recycled_pct)}% recycled · {n0(b.recoverable_pct)}% recoverable</b></li>)}</ul>
        <h4>Dyes and chemicals</h4>
        <ul className="history">{chemicalsFor(lca.chemicals, parts, steps).map((c) => <li key={c.material + c.stage + c.chemical}><span>{c.chemical}<small>{c.material} · {c.stage} · CAS {c.cas}</small></span><b>{c.amount} {c.basis}</b></li>)}</ul></div>
    </>
  )
}
