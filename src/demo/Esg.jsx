import { useMemo } from 'react'
import { Plot, Trend } from './charts.jsx'
import { SCOPE_COLORS } from './config.js'
import { day, n1 } from './format.js'
import { breakdown, summary } from './logic.js'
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
    </>
  )
}

function Sources({ list }) {
  const [shown, more] = useLimit(list, 5)
  if (!list.length) return <p className="muted empty-scope">Nothing recorded for these filters.</p>
  return <><table><tbody>{shown.map((x) => <tr key={x.name}><th scope="row">{x.name}</th><td /><td>{n1(x.t)} t</td></tr>)}</tbody></table>{more}</>
}
