import { useEffect, useMemo, useState } from 'react'
import { auditCsv, circularity, computeBatch, CUT_OFF, DECLARED_UNIT, fingerprint } from '../lca/engine.js'
import { month, n0, n1 } from './format.js'
import { useLimit } from './ShowMore.jsx'

const kg = (x) => (x >= 100 ? n0(x) : x.toFixed(x >= 10 ? 1 : 2))
const STAGE_COLOR = { Materials: '#2f6fb0', 'Process energy': '#0e5e55', 'Facility overhead': '#d9a21b' }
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
  const [listed, more] = useLimit(batches, 8)

  return (
    <>
      <p className="note">Cradle-to-gate carbon footprint per batch (one product, one month).</p>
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
            <thead><tr>{['Batch', 'Month', 'Units', 'kgCO₂e/unit', 'Data quality'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>
              {listed.map((b) => (
                <tr key={b.wo.wo_id} aria-selected={b === selected} onClick={() => setSelId(b.wo.wo_id)} tabIndex={0}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setSelId(b.wo.wo_id))}>
                  <th scope="row">{b.wo.product.name}<small>{b.wo.product.hsn_code}</small></th>
                  <td>{month(b.wo.month)}</td>
                  <td>{n0(b.wo.good_units)}</td>
                  <td><b>{b.perUnit.toFixed(2)}</b></td>
                  <td><span className={`dqr d${b.rating}`}>{b.rating}</span></td>
                </tr>
              ))}
            </tbody>
          </table></div>
          {more}
        </section>
        {selected && <Detail result={selected} lca={lca} />}
      </div>
    </>
  )
}

function Detail({ result, lca }) {
  const flow = useMemo(() => circularity(result.wo, lca), [result, lca])
  const [hash, setHash] = useState('')
  useEffect(() => { let ok = true; setHash(''); fingerprint(result.lineage).then((h) => ok && setHash(h)); return () => { ok = false } }, [result])
  const stages = ['Materials', 'Process energy', 'Facility overhead'].map((stage) => ({
    stage, kgco2e: result.parts.filter((p) => p.stage === stage).reduce((a, p) => a + p.kgco2e, 0),
  })).filter((s) => s.kgco2e > 0)
  const pct = (x) => (result.total ? (x / result.total) * 100 : 0)

  return (
    <section className="card lca-detail" aria-live="polite">
      <div className="lca-head">
        <div><h2>{result.wo.product.name}<small>{result.wo.wo_id} · {result.wo.product.hsn_code} · {month(result.wo.month)}</small></h2></div>
        <button className="ghost" onClick={() => download(`${result.wo.wo_id}-audit.csv`, auditCsv(result))}>Export audit CSV</button>
      </div>

      <div className="headline">
        <div><p className="muted">Cradle-to-gate</p><p className="value"><span data-testid="per-unit">{result.perUnit.toFixed(2)}</span> <small>kgCO₂e/unit</small></p></div>
        <div><p className="muted">Batch total · {n0(result.wo.good_units)} good, {n0(result.wo.scrap_units)} scrap</p><p className="value">{kg(result.total)} <small>kgCO₂e</small></p></div>
      </div>

      <h3>Stage breakdown</h3>
      <div className="stage-bar" role="img" aria-label={`Stages: ${stages.map((s) => `${s.stage} ${pct(s.kgco2e).toFixed(0)}%`).join(', ')}`}>
        {stages.map((s) => <i key={s.stage} style={{ width: `${pct(s.kgco2e)}%`, background: STAGE_COLOR[s.stage] }} title={`${s.stage} ${pct(s.kgco2e).toFixed(0)}%`} />)}
      </div>
      <ul className="legend">{stages.map((s) => <li key={s.stage}><i style={{ background: STAGE_COLOR[s.stage] }} />{s.stage} · {kg(s.kgco2e)} kgCO₂e · {pct(s.kgco2e).toFixed(0)}%</li>)}</ul>

      <h3>Material flow and circularity</h3>
      <div className="cross" data-testid="flow">
        {[['Input', `${n0(flow.input)} kg`], ['Product', `${n0(flow.product)} kg`], ['Factory scrap', `${n0(flow.waste)} kg`], ['Returned material', `${flow.recycledPct.toFixed(1)}%`]].map(([label, value]) => (
          <div key={label}><p className="muted">{label}</p><p>{value}</p></div>
        ))}
      </div>
      <p className="muted">Input = product + factory scrap. Returned material is recycled content in the input ({n0(flow.preConsumer)} kg pre-consumer, {n0(flow.postConsumer)} kg post-consumer); virgin material is the rest ({n0(flow.virgin)} kg). A recycler could recover about <b>{flow.recoverablePct.toFixed(0)}%</b> of the product's mass at end of life ({(flow.recoverable / result.wo.good_units).toFixed(2)} kg per mattress, MRC California recovery rates). Recycling it would add about <b>{(flow.eol / result.wo.good_units).toFixed(1)} kgCO₂e</b> per mattress (Scope 3 end-of-life estimate, MRC 2023 LCA, an international stand-in; not in the cradle-to-gate figure).</p>
      <div className="scroll"><table>
        <thead><tr>{['Part', 'Per mattress', 'Recycled content', 'Recoverable', 'Recovery route'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{flow.lines.map((l) => (
          <tr key={l.part}><th scope="row">{l.part}</th><td>{(l.product / result.wo.good_units).toFixed(2)} kg</td><td>{l.recycled_pct ? `${l.recycled_pct}% ${l.recycled_type}` : '0%'}</td><td>{l.recoverable_pct}%</td><td>{l.recovery}</td></tr>
        ))}</tbody>
      </table></div>

      <details className="tech">
      <summary><b>Technical details</b> · allocation, lineage, fingerprint</summary>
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
        <dt>Declared unit</dt><dd>{DECLARED_UNIT}</dd>
        <dt>Cut-off</dt><dd>{CUT_OFF}</dd>
        <dt>Biogenic carbon</dt><dd>{result.biogenic ? `${(result.biogenic / result.wo.good_units).toFixed(1)} kgCO₂ per mattress held in natural fibre and rubber; reported apart, not subtracted` : 'None in this product'}</dd>
        <dt>Conformance</dt><dd>Climate change only. Follows ISO 14044 on allocation and reproducibility, but is not an ISO 14044 or ISO 14067 conformant study (declared unit, no critical review); not for public comparisons.</dd>
        <dt>Allocation</dt><dd>Facility overhead by machine-hours</dd>
        <dt>Emission factors</dt><dd>{result.lineage.factors.map((f) => `${f}`).join(', ')}</dd>
        <dt>Readings used</dt><dd>{result.lineage.reading_refs.length} tagged readings</dd>
        <dt>Fingerprint (SHA-256)</dt><dd className="hash">{hash ? <span data-testid="hash">{hash}</span> : 'computing…'}</dd>
      </dl>
      </details>
    </section>
  )
}
