import { useMemo, useState } from 'react'
import { computeBatch } from '../lca/engine.js'
import { processView } from '../lca/process.js'
import { month, n0, n1 } from './format.js'

const COLORS = ['#2f6fb0', '#0e5e55', '#d9a21b', '#7b4b94', '#a3162b', '#d9822b', '#5f8f86', '#8a7a70', '#3a312d', '#b3a8a0', '#c4122f']

export default function Process({ data, lca, model }) {
  const products = Object.values(lca.prod)
  const [product, setProduct] = useState(products[0].product_id)
  const [batch, setBatch] = useState('')
  const orders = lca.orders.filter((w) => w.product_id === product).sort((a, b) => b.month.localeCompare(a.month))
  const wo = orders.find((w) => w.wo_id === batch) ?? orders[0]
  const { result, view } = useMemo(() => {
    if (!wo) return {}
    const computed = computeBatch(wo, lca, data.rows)
    return { result: computed, view: processView(computed, lca, model) }
  }, [wo, lca, data, model])
  if (!wo) return <p className="loading">No batches for this product.</p>
  const unit = (kg) => `${(kg / wo.good_units).toFixed(2)} per mattress`
  const parts = (lca.bomByProduct[product] ?? [])
  const segments = [{ name: 'Materials', kg: view.materials }, ...view.stages.map((s) => ({ name: s.stage, kg: s.kgco2e })), { name: 'Shared utilities', kg: view.shared }].filter((x) => x.kg > 0)
  // chemicals of a stage run in this plant, e.g. the foam recipe under Foaming
  const chemistry = (stage) => lca.chemicals.filter((c) => c.stage === stage && (c.material !== 'PU foam' || parts.some((b) => b.factor_id === 'pu_foam')))
  const bought = lca.chemicals.filter((c) => c.stage.startsWith('Bought in') && (c.material !== 'Rubberised coir' || parts.some((b) => b.factor_id === 'coir')))
  const chemicals = (list) => list.length > 0 && (
    <ul className="history">{list.map((c) => <li key={c.material + c.chemical}><span>{c.chemical}<small>{c.material} · {c.role} · CAS {c.cas}</small></span><b>{c.amount} {c.basis}</b></li>)}</ul>
  )
  return (
    <>
      <p className="note">Energy and kgCO₂e for each step of one batch.</p>
      <div className="row">
        <label className="inline">Product<select value={product} onChange={(e) => { setProduct(e.target.value); setBatch('') }}>{products.map((p) => <option key={p.product_id} value={p.product_id}>{p.name}</option>)}</select></label>
        <label className="inline">Batch<select value={wo.wo_id} onChange={(e) => setBatch(e.target.value)}>{orders.map((w) => <option key={w.wo_id} value={w.wo_id}>{month(w.month)} · {n0(w.good_units)} mattresses</option>)}</select></label>
      </div>
      <div className="card">
        <div className="stage-bar" role="img" aria-label="Share of the batch footprint by step">
          {segments.map((x, i) => <i key={x.name} style={{ width: `${(x.kg / result.total) * 100}%`, background: COLORS[i % COLORS.length] }} title={`${x.name} ${n0(x.kg)} kgCO₂e`} />)}
        </div>
        <ul className="legend">{segments.map((x, i) => <li key={x.name}><i style={{ background: COLORS[i % COLORS.length] }} />{x.name}</li>)}</ul>
      </div>
      <p className="card"><b data-testid="process-total">{n0(result.total)}</b> kgCO₂e for the batch · {unit(result.total)}</p>
      <details className="card stage">
        <summary><b>Materials received</b><span>{n0(view.materials)} kgCO₂e · {unit(view.materials)}</span></summary>
        <ul className="history">{parts.map((b) => <li key={b.part}><span>{b.part}<small>{b.material}</small></span><b>{b.mass_kg_per_unit} kg</b></li>)}</ul>
        <h3>Chemistry of bought-in materials</h3>
        {chemicals(bought)}
      </details>
      {view.stages.map((s, i) => (
        <details className="card stage" key={s.stage}>
          <summary><b>{i + 1}. {s.stage}</b><span>{n0(s.kgco2e)} kgCO₂e · {unit(s.kgco2e)}</span></summary>
          <ul className="history">{s.steps.map((x) => <li key={x.name}><span>{x.name}<small>{x.machine} · {n1(x.quantity)} {x.unit}</small></span><b>{n0(x.kgco2e)} kgCO₂e</b></li>)}</ul>
          {chemicals(chemistry(s.stage))}
        </details>
      ))}
      <p className="card"><b>Shared utilities</b> (compressed air, forklift and generator fuel): {n0(view.shared)} kgCO₂e · {unit(view.shared)}</p>
    </>
  )
}
