import { useMemo } from 'react'
import { Trend } from './charts.jsx'
import { SCOPE_COLORS } from './config.js'
import { day, n0, n1 } from './format.js'
import { summary } from './logic.js'
import { computeBatch } from '../lca/engine.js'
import { Plot } from './charts.jsx'

export default function Dashboard({ data, model, filters, role, resolve, lca }) {
  const s = useMemo(() => summary(data.rows, model, filters), [data, model, filters])
  const stages = useMemo(() => ({ type: 'bar', data: { labels: s.stages.map((x) => x.name), datasets: [{ label: 'tCO₂e', data: s.stages.map((x) => Number(x.t.toFixed(2))), backgroundColor: '#0e5e55' }] },
    options: { indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true }, y: { grid: { display: false } } } } }), [s])
  // Product footprint: the batches whose month falls in the period, materials included.
  const products = useMemo(() => {
    if (!lca || lca.error) return null
    const from = s.range.from.slice(0, 7), to = s.range.to.slice(0, 7)
    return Object.values(lca.prod).map((p) => {
      const results = lca.orders.filter((w) => w.product_id === p.product_id && w.month >= from && w.month <= to).map((w) => computeBatch(w, lca, data.rows))
      const units = results.reduce((a, r) => a + r.wo.good_units, 0)
      const materials = results.reduce((a, r) => a + r.parts.filter((x) => x.stage === 'Materials').reduce((b, x) => b + x.kgco2e, 0), 0)
      const all = results.reduce((a, r) => a + r.total, 0)
      return { name: p.name, units, perUnit: units ? all / units : null, materials: units ? materials / units : 0, factory: units ? (all - materials) / units : 0 }
    })
  }, [lca, data, s])
  const name = (id) => model.machines.find((m) => m.asset_id === id)?.name ?? 'Plant'
  const { pending } = data
  return (
    <>
      <p className="note"><b>Synthetic sample data</b> · {day(s.range.from)} to {day(s.range.to)}</p>
      <section className="cluster" aria-label="Net carbon footprint">
        <div className="net">
          <p className="lbl">Factory footprint, Scope 1 + 2 · {filters.period.toLowerCase()}</p>
          <p className="big"><span data-testid="total" data-exact={s.total}>{n1(s.total)}</span> <small>tCO₂e</small></p>
          {s.delta !== null && <p className={s.delta > 0 ? 'delta up' : 'delta'}>{s.delta > 0 ? '↑' : '↓'} {n1(Math.abs(s.delta))}% vs previous period</p>}
          <dl className="scopes">
            {[s.s1, s.s2].map((v, i) => (
              <div key={i}><dt><i style={{ background: SCOPE_COLORS[i] }} />Scope {i + 1}</dt><dd>{n1(v)}</dd></div>
            ))}
          </dl>
          <p className="lbl s3"><i style={{ background: SCOPE_COLORS[2] }} />Scope 3 estimate, not included above: <b data-testid="scope3">{n1(s.s3)}</b> tCO₂e (materials, freight, commute; placeholder-based, not for reporting)</p>
        </div>
        <Gauge pct={s.efficiency} bench={100} label="Fleet efficiency" sub="100% = sample benchmark" />
        <Gauge pct={s.completeness} bench={98} label="Data completeness" sub={`${pending.length} pending`} />
      </section>

      <div className="stats">
        <Stat label="Electricity used" value={n0(s.energy)} unit="kWh" />
        <Stat label="Intensity, Scope 1+2" value={s.intensity === null ? 'n/a' : s.intensity.toFixed(2)} unit="tCO₂e/₹ lakh" />
        <Stat label="Avg efficiency" value={s.efficiency ?? 'n/a'} unit="%" />
        <Stat label="Below 92% of sample benchmark" value={s.below} unit="machines" />
      </div>

      <div className="two">
        <section className="card">
          <h2>Energy by source</h2>
          <p className="muted">Counts electricity, gas, diesel and LPG used on site (Scope 1 and 2). Fuels are converted to kWh with their calorific values. Materials, water, freight and commuting are not energy here.</p>
          <div className="scroll"><table>
            <thead><tr>{['Source', 'Used', 'kWh', 'tCO₂e'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>{s.mix.map((m) => (
              <tr key={m.activity_type}><th scope="row">{m.label}<small>{m.kwh_per_unit === 1 ? 'Scope 2' : `Scope 1 · ${m.kwh_per_unit} kWh per ${m.unit}`}</small></th>
                <td>{n0(m.amount)} {m.unit}</td><td>{n0(m.kwh)}</td><td>{n1(m.t)}</td></tr>
            ))}</tbody>
          </table></div>
        </section>
        <section className="card">
          <h2>Carbon by process stage</h2><p className="muted">tCO₂e, Scope 1 and 2</p>
          {s.stages.length ? <Plot config={stages} label={`Carbon by stage: ${s.stages.map((x) => `${x.name} ${n1(x.t)} tonnes`).join(', ')}`} tall /> : <p className="loading">No readings match these filters.</p>}
        </section>
      </div>

      <section className="card">
        <h2>Carbon by product</h2>
        <p className="muted">Cradle-to-gate kgCO₂e per mattress for the period's batches. <b>A product footprint includes materials</b> (a Scope 3 estimate), so it is larger than the factory share. These figures rest on placeholder and international stand-in emission factors. Machine, shift and job filters do not apply.</p>
        {products ? (
          <div className="scroll"><table>
            <thead><tr>{['Product', 'Mattresses', 'Per mattress', 'of which materials', 'of which factory'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>{products.map((p) => (
              <tr key={p.name}><th scope="row">{p.name}</th><td>{n0(p.units)}</td><td><b>{p.perUnit === null ? 'n/a' : p.perUnit.toFixed(1)}</b></td><td>{p.materials.toFixed(1)}</td><td>{p.factory.toFixed(1)}</td></tr>
            ))}</tbody>
          </table></div>
        ) : <p className="loading">Loading product data…</p>}
      </section>

      <div className="two">
        <section className="card">
          <h2>Emissions trend</h2><p className="muted">tCO₂e per month, Scope 1 and 2</p>
          <Trend trend={s.trend} />
        </section>
        <section className="card">
          <h2>Top emitters</h2><p className="muted">Machine footprint in the period</p>
          <table><tbody>
            {s.top.map((m) => (
              <tr key={m.asset_id}><th scope="row">{m.name}</th>
                <td><i style={{ width: `${s.top[0].t ? (m.t / s.top[0].t) * 100 : 0}%`, background: m.color }} /></td>
                <td>{n1(m.t)} t</td></tr>
            ))}
          </tbody></table>
          <a className="link" href="#/machines">View all</a>
        </section>
      </div>

      {role === 'admin' ? (
        <section>
          <h2 className="section">Pending your approval <span className="tag">{pending.length}</span><a className="link" href="#/approvals">Open queue</a></h2>
          <ul className="approvals" aria-live="polite">
            {pending.map(({ id, by, at, row }) => (
              <li key={id}>
                <div><b>{name(row.asset_id)} · {n1(row.quantity)} {row.unit}</b><small>{by} · Shift {row.shift} · {at}</small></div>
                <span>
                  <button className="ghost" onClick={() => resolve(id, 'rejected')}>Reject</button>
                  <button className="btn" onClick={() => resolve(id, 'approved')}>Approve</button>
                </span>
              </li>
            ))}
            {pending.length === 0 && <li>All entries reviewed. Use “Reset demo data” to start again.</li>}
          </ul>
        </section>
      ) : (
        <section className="card due">
          <div><h2>Shift B meter readings are due</h2><p className="muted">Submit machine kWh, output count and any fuel bills before 22:00.</p></div>
          <a className="btn" href="#/input">Enter data</a>
        </section>
      )}
    </>
  )
}

function Gauge({ pct, bench, label, sub }) {
  const length = Math.PI * 54
  const value = Math.min(100, pct ?? 0)
  const color = value >= bench - 2 ? '#5fd3bf' : value >= bench - 15 ? '#d9a21b' : '#ff7a80'
  const arc = { d: 'M12 70 A54 54 0 0 1 120 70', fill: 'none', strokeWidth: 9, strokeLinecap: 'round' }
  const shown = pct === null ? 'n/a' : `${pct}%`
  return (
    <figure className="gauge">
      <svg viewBox="0 0 132 84" role="img" aria-label={`${label} ${shown}`}>
        <path {...arc} stroke="rgba(255,255,255,.12)" />
        <path {...arc} stroke={color} strokeDasharray={`${(length * value) / 100} ${length}`} />
        <text x="66" y="62" textAnchor="middle">{shown}</text>
      </svg>
      <figcaption>{label}<b>{sub}</b></figcaption>
    </figure>
  )
}

function Stat({ label, value, unit }) {
  return <div className="card stat"><p className="muted">{label}</p><p className="value">{value} <small>{unit}</small></p></div>
}
