import { useMemo } from 'react'
import { day, n0, n1 } from './format.js'
import { summary } from './logic.js'

export default function Machines({ data, model, filters }) {
  const { s, used } = useMemo(() => {
    const summed = summary(data.rows, model, filters)
    const { from, to } = summed.range
    const totals = {}
    for (const r of data.rows) {
      if (r.date >= from && r.date <= to && (!filters.shift || r.shift === filters.shift) && (!filters.job || r.job_id === filters.job)) {
        totals[`${r.asset_id}|${r.activity_type}`] = (totals[`${r.asset_id}|${r.activity_type}`] ?? 0) + r.quantity
      }
    }
    return { s: summed, used: totals }
  }, [data, model, filters])
  return (
    <>
      <p className="note"><b>Synthetic sample data</b> · {day(s.range.from)} to {day(s.range.to)} · the black tick marks the sample benchmark (100%)</p>
      <div className="two">
        {s.machines.map((m) => {
          const unit = model.factors.find((f) => f.activity_type === m.activity_type).unit
          const gap = m.efficiency === null ? null : m.efficiency - 100
          const level = gap === null ? 'none' : gap >= -8 ? 'good' : gap >= -17 ? 'watch' : 'poor'
          return (
            <article className="card machine" key={m.asset_id}>
              <header>
                <i style={{ background: m.color }} />
                <div><h2>{m.name}</h2><p className="muted">{m.type} · {m.asset_id}</p></div>
                <span className={`gap ${level}`}>{gap === null ? 'no output data' : `${gap > 0 ? '+' : ''}${gap}% vs sample benchmark`}</span>
              </header>
              <div className="figures">
                <div><p className="value" style={{ color: m.color }}>{n1(m.t)} <small>tCO₂e</small></p><p className="muted">{n0(used[`${m.asset_id}|${m.activity_type}`] ?? 0)} {unit}</p></div>
                <div>
                  <p className="muted spread"><span>Efficiency</span><b>{m.efficiency === null ? 'n/a' : `${m.efficiency}%`}</b></p>
                  {/* scale runs to 120% so that machines above benchmark stay visible */}
                  <div className="meter marked"><i className={level} style={{ width: `${Math.min(120, m.efficiency ?? 0) / 1.2}%` }} /><span style={{ left: `${100 / 1.2}%` }} /></div>
                </div>
              </div>
            </article>
          )
        })}
      </div>
    </>
  )
}
