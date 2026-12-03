import { useEffect, useMemo, useState } from 'react'
import { auditCsv, computeBatch, fingerprint } from '../lca/engine.js'
import { month, n0, n1 } from './format.js'

const kg = (x) => (x >= 100 ? n0(x) : x.toFixed(x >= 10 ? 1 : 2))
const STAGE_COLOR = { Materials: '#2f7f9e', 'Process energy': '#157a52', 'Facility overhead': '#c0851a' }
const KEY_LABEL = { machine_hours: 'Machine-hours', mass: 'Output mass', economic: 'Economic value' }

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }))
  const a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  URL.revokeObjectURL(url)
}

export default function Lca({ data, lca }) {
  const [product, setProduct] = useState('')
  const [selId, setSelId] = useState(null)

  const batches = useMemo(() => {
    const orders = lca.orders.filter((w) => !product || w.product_id === product)
    return orders.map((wo) => computeBatch(wo, lca, data.rows)).sort((a, b) => b.wo.month.localeCompare(a.wo.month) || a.wo.product.name.localeCompare(b.wo.product.name))
  }, [lca, data, product])

  const selected = batches.find((b) => b.wo.wo_id === selId) ?? batches[0]

  return (
    <>
      <p className="note"><b>Synthetic sample data.</b> Cradle-to-gate product carbon footprint per batch (one product · one month), built from the approved ledger. CBAM scope follows Regulation (EU) 2023/956 Annex I.</p>
      <div className="lca">
        <section className="card lca-list">
          <div className="lca-head">
            <h2>Batches</h2>
            <label className="inline">Product
              <select value={product} onChange={(e) => { setProduct(e.target.value); setSelId(null) }}>
                <option value="">All products</option>
                {Object.values(lca.prod).map((p) => <option key={p.product_id} value={p.product_id}>{p.name}</option>)}
              </select>
            </label>
          </div>
          <div className="scroll"><table className="queue batches">
            <thead><tr>{['Batch', 'Month', 'Units', 'kgCO₂e/unit', 'DQR', 'CBAM'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>
              {batches.map((b) => (
                <tr key={b.wo.wo_id} aria-selected={b === selected} onClick={() => setSelId(b.wo.wo_id)} tabIndex={0}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setSelId(b.wo.wo_id))}>
                  <th scope="row">{b.wo.product.name}<small>{b.wo.cn_code}</small></th>
                  <td>{month(b.wo.month)}</td>
                  <td>{n0(b.wo.good_units)}</td>
                  <td><b>{b.perUnit.toFixed(2)}</b></td>
                  <td><span className={`dqr d${b.rating}`}>{b.rating}</span></td>
                  <td>{b.covered ? <span className="cov yes">in scope</span> : <span className="cov no">out</span>}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </section>
        {selected && <Detail result={selected} />}
      </div>
    </>
  )
}

function Detail({ result }) {
  const [hash, setHash] = useState('')
  useEffect(() => { let ok = true; setHash(''); fingerprint(result.lineage).then((h) => ok && setHash(h)); return () => { ok = false } }, [result])
  const stages = ['Materials', 'Process energy', 'Facility overhead'].map((stage) => ({
    stage, kgco2e: result.parts.filter((p) => p.stage === stage).reduce((a, p) => a + p.kgco2e, 0),
  })).filter((s) => s.kgco2e > 0)
  const pct = (x) => (result.total ? (x / result.total) * 100 : 0)

  return (
    <section className="card lca-detail" aria-live="polite">
      <div className="lca-head">
        <div><h2>{result.wo.product.name}<small>{result.wo.wo_id} · {result.wo.cn_code} · {month(result.wo.month)}</small></h2></div>
        <button className="ghost" onClick={() => download(`${result.wo.wo_id}-audit.csv`, auditCsv(result))}>Export audit CSV</button>
      </div>

      <div className="headline">
        <div><p className="muted">Cradle-to-gate</p><p className="value"><span data-testid="per-unit">{result.perUnit.toFixed(2)}</span> <small>kgCO₂e/unit</small></p></div>
        <div><p className="muted">CBAM embedded (direct only)</p>
          <p className="value">{result.covered ? <>{result.cbamPerUnit.toFixed(2)} <small>kgCO₂e/unit</small></> : <span className="out-note">Not in CBAM scope</span>}</p></div>
        <div><p className="muted">Batch total · {n0(result.wo.good_units)} good, {n0(result.wo.scrap_units)} scrap</p><p className="value">{kg(result.total)} <small>kgCO₂e</small></p></div>
      </div>

      <h3>Stage breakdown</h3>
      <div className="stage-bar" role="img" aria-label={`Stages: ${stages.map((s) => `${s.stage} ${pct(s.kgco2e).toFixed(0)}%`).join(', ')}`}>
        {stages.map((s) => <i key={s.stage} style={{ width: `${pct(s.kgco2e)}%`, background: STAGE_COLOR[s.stage] }} title={`${s.stage} ${pct(s.kgco2e).toFixed(0)}%`} />)}
      </div>
      <ul className="legend">{stages.map((s) => <li key={s.stage}><i style={{ background: STAGE_COLOR[s.stage] }} />{s.stage} · {kg(s.kgco2e)} kg · {pct(s.kgco2e).toFixed(0)}%</li>)}</ul>

      <h3>Allocation cross-check</h3>
      <p className="muted">Per-unit footprint if facility overhead were shared by each key. A wide spread means the allocation choice matters.</p>
      <div className="cross">
        {Object.entries(result.perUnitUnder).map(([key, v]) => (
          <div key={key} className={key === result.lineage.allocation ? 'picked' : ''}><p className="muted">{KEY_LABEL[key]}{key === result.lineage.allocation && ' ·  used'}</p><p>{v.toFixed(2)}</p></div>
        ))}
        <div><p className="muted">Spread</p><p className={result.spreadPct > 15 ? 'warn-text' : ''}>{result.spreadPct.toFixed(0)}%</p></div>
      </div>

      <h3>Lineage <span className={`dqr d${result.rating}`}>Data quality {result.rating}</span></h3>
      <dl className="lin">
        <dt>Boundary</dt><dd>Cradle-to-gate (materials + process + facility overhead)</dd>
        <dt>Allocation</dt><dd>Facility overhead by machine-hours</dd>
        <dt>Emission factors</dt><dd>{result.lineage.factors.join(', ')}</dd>
        <dt>Readings used</dt><dd>{result.lineage.reading_refs.length} tagged readings</dd>
        <dt>Fingerprint (SHA-256)</dt><dd className="hash">{hash ? <span data-testid="hash">{hash}</span> : 'computing…'}</dd>
      </dl>
      <p className="muted">* Materials and some factors are placeholders or secondary proxies. Figures are illustrative, not an ISO 14067 verified result.</p>
    </section>
  )
}
