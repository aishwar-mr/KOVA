import { useMemo } from 'react'
import { Plot, Trend } from './charts.jsx'
import { SCOPE_COLORS } from './config.js'
import { day, n1 } from './format.js'
import { breakdown, summary } from './logic.js'

const ABOUT = ['Direct: fuel burned on site', 'Indirect: purchased electricity', 'Estimate, not added to Scope 1 + 2: materials, freight, commute']

export default function Esg({ data, model, filters }) {
  const { s, b } = useMemo(() => ({ s: summary(data.rows, model, filters), b: breakdown(data.rows, model, filters) }), [data, model, filters])
  const totals = [s.s1, s.s2, s.s3]
  const share = (v) => (s.total ? Math.round((v / s.total) * 100) : 0) // of Scope 1 + 2
  const doughnut = useMemo(() => ({ type: 'doughnut', data: { labels: ['Scope 1', 'Scope 2'], datasets: [{ data: [s.s1, s.s2].map((v) => Number(v.toFixed(1))), backgroundColor: SCOPE_COLORS.slice(0, 2), borderWidth: 0 }] }, options: { cutout: '62%' } }), [s])
  return (
    <>
      <p className="note"><b>Synthetic sample data</b> · GHG Protocol scopes, location-based · {day(s.range.from)} to {day(s.range.to)}. Electricity and diesel use Indian factors; the others are international stand-ins or placeholders.</p>
      <div className="three">
        {totals.map((total, i) => (
          <section className="card" key={i} aria-labelledby={`scope-${i + 1}`}>
            <h2 id={`scope-${i + 1}`}>Scope {i + 1} <span className="share">{i < 2 ? `${share(total)}%` : 'estimate'}</span></h2>
            <p className="muted">{ABOUT[i]}</p>
            <p className="scope-total" style={{ color: SCOPE_COLORS[i] }}><span data-testid={`scope-${i + 1}`}>{n1(total)}</span> <small>tCO₂e</small></p>
            {i < 2 && <div className="meter"><i style={{ width: `${share(total)}%`, background: SCOPE_COLORS[i] }} /></div>}
            {b.sources[i].length ? (
              <table><tbody>{b.sources[i].map((x) => <tr key={x.name}><th scope="row">{x.name}{x.placeholder && <sup title="Placeholder emission factor">*</sup>}</th><td /><td>{n1(x.t)} t</td></tr>)}</tbody></table>
            ) : <p className="muted empty-scope">Nothing recorded for these filters.</p>}
          </section>
        ))}
      </div>
      {b.sources.flat().some((x) => x.placeholder) && <p className="note">* Uses a placeholder emission factor with no source. Do not rely on these values.</p>}
      <div className="two">
        <section className="card"><h2>Scope 1 and 2 composition</h2><p className="muted">Share of the factory footprint</p>
          <Plot config={doughnut} label={`Scope shares: ${totals.slice(0, 2).map((v, i) => `Scope ${i + 1} ${share(v)}%`).join(', ')}`} />
        </section>
        <section className="card"><h2>Scope 1 and 2 trend</h2><p className="muted">tCO₂e per month</p><Trend trend={s.trend} /></section>
      </div>
    </>
  )
}
