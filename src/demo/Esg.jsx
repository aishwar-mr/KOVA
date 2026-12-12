import { useMemo } from 'react'
import { Plot, stacked, Trend } from './charts.jsx'
import { SCOPE_COLORS } from './config.js'
import { day, month, n0, n1 } from './format.js'
import { breakdown, facility, SHEELA, summary } from './logic.js'
import { useLimit } from './ShowMore.jsx'

const ABOUT = ['Direct: fuel burned on site', 'Indirect: purchased electricity', 'Estimate, not added to Scope 1 + 2: materials, freight, commute']

export default function Esg({ data, model, filters }) {
  const { s, b } = useMemo(() => ({ s: summary(data.rows, model, filters), b: breakdown(data.rows, model, filters) }), [data, model, filters])
  const totals = [s.s1, s.s2, s.s3]
  const share = (v) => (s.total ? Math.round((v / s.total) * 100) : 0) // of Scope 1 + 2
  const doughnut = useMemo(() => ({ type: 'doughnut', data: { labels: ['Scope 1', 'Scope 2'], datasets: [{ data: [s.s1, s.s2].map((v) => Number(v.toFixed(1))), backgroundColor: SCOPE_COLORS.slice(0, 2), borderWidth: 0 }] }, options: { cutout: '62%' } }), [s])
  return (
    <>
      <p className="note">GHG Protocol scopes · {day(s.range.from)} to {day(s.range.to)}</p>
      <div className="three">
        {totals.map((total, i) => (
          <section className="card" key={i} aria-labelledby={`scope-${i + 1}`}>
            <h2 id={`scope-${i + 1}`}>Scope {i + 1} <span className="share">{i < 2 ? `${share(total)}%` : 'estimate'}</span></h2>
            <p className="muted">{ABOUT[i]}</p>
            <p className="scope-total" style={{ color: SCOPE_COLORS[i] }}><span data-testid={`scope-${i + 1}`}>{n1(total)}</span> <small>tCO₂e</small></p>
            {i < 2 && <div className="meter"><i style={{ width: `${share(total)}%`, background: SCOPE_COLORS[i] }} /></div>}
            <Sources list={b.sources[i]} />
          </section>
        ))}
      </div>
      <div className="two">
        <section className="card"><h2>Scope 1 and 2 composition</h2><p className="muted">Share of the factory footprint</p>
          <Plot config={doughnut} label={`Scope shares: ${totals.slice(0, 2).map((v, i) => `Scope ${i + 1} ${share(v)}%`).join(', ')}`} />
        </section>
        <section className="card"><h2>Scope 1 and 2 trend</h2><p className="muted">tCO₂e per month</p><Trend trend={s.trend} /></section>
      </div>
      <Facility data={data} model={model} />
    </>
  )
}

// BRSR Core energy and emissions from the main meters, against Sheela Foam's published figures. Always the financial year.
const BRSR = [
  ['Renewable electricity (GJ)', 'renewable', n0], ['Grid electricity (GJ)', 'grid', n0], ['Fuel (GJ)', 'fuel', n0], ['Total energy (GJ)', 'total', n0],
  ['Energy per ₹ crore turnover (GJ)', 'gjPerCrore', n1], ['Energy per t foam (GJ)', 'gjPerTonne', (v) => v.toFixed(2)],
  ['Scope 1 (tCO₂e)', 's1', n0], ['Scope 2, grid import (tCO₂e)', 's2', n0],
  ['Scope 1 + 2 per ₹ crore (tCO₂e)', 'tPerCrore', (v) => v.toFixed(2)], ['Scope 1 + 2 per t foam (tCO₂e)', 'tPerTonne', (v) => v.toFixed(3)],
  ['Water per t foam (kL)', 'waterPerTonne', (v) => v.toFixed(2)],
]

function Facility({ data, model }) {
  const f = useMemo(() => facility(data.rows, model), [data, model])
  const config = useMemo(() => f && ({ type: 'bar', data: { labels: f.months.map((m) => month(m.month)), datasets: [
    { label: 'Sub-metered', data: f.months.map((m) => Math.round(m.sub)), backgroundColor: '#0e5e55' },
    { label: 'Unmetered', data: f.months.map((m) => Math.max(0, Math.round(m.unmetered))), backgroundColor: '#d9a21b' },
  ] }, options: stacked() }), [f])
  if (!f) return <section className="card"><h2>Facility (main meter)</h2><p className="muted">No main-meter readings in plant.csv yet.</p></section>
  const period = `${month(f.months[0].month)} to ${month(f.months.at(-1).month)}`
  return (
    <div className="two">
      <section className="card" aria-labelledby="brsr">
        <h2 id="brsr">BRSR Core summary</h2>
        <p className="muted">{period} · {n0(f.foam)} t foam · ₹{n0(f.crore)} crore. Sheela Foam: FY 2024-25 BRSR, whole company (10 plants), as published.</p>
        <div className="scroll"><table data-testid="brsr">
          <thead><tr><th scope="col">Indicator</th><th scope="col">This plant</th><th scope="col">Sheela Foam</th></tr></thead>
          <tbody>{BRSR.map(([label, key, fmt]) => <tr key={key}><th scope="row">{label}</th><td>{f[key] === null ? 'n/a' : fmt(f[key])}</td><td>{fmt(SHEELA[key])}</td></tr>)}</tbody>
        </table></div>
      </section>
      <section className="card" aria-labelledby="meters">
        <h2 id="meters">Main meter and sub-meters</h2>
        <p className="muted">Plant electricity = grid main meter + own solar. The machine sub-meters explain <b data-testid="explained">{Math.round(f.explained * 100)}%</b>; the rest is lighting, offices, losses and missed readings. The footprint above charges each sub-metered kWh at the grid factor; the BRSR figure charges only grid import.</p>
        <Plot config={config} label={`Monthly plant electricity, kWh: ${f.months.map((m) => `${month(m.month)} ${n0(m.sub)} sub-metered, ${n0(m.unmetered)} unmetered`).join('; ')}`} />
      </section>
    </div>
  )
}

function Sources({ list }) {
  const [shown, more] = useLimit(list, 5)
  if (!list.length) return <p className="muted empty-scope">Nothing recorded for these filters.</p>
  return <><table><tbody>{shown.map((x) => <tr key={x.name}><th scope="row">{x.name}</th><td /><td>{n1(x.t)} t</td></tr>)}</tbody></table>{more}</>
}
