import { useEffect, useMemo, useRef } from 'react'
import { BarController, BarElement, CategoryScale, Chart, Legend, LinearScale, Tooltip } from 'chart.js'
import { SCOPE_COLORS } from './config.js'
import { summary } from './logic.js'

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Legend, Tooltip)

const n1 = (x) => x.toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const n0 = (x) => Math.round(x).toLocaleString('en-IN')
const day = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const month = (ym) => new Date(`${ym}-01`).toLocaleDateString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' })

export default function Dashboard({ data, model, filters, role, resolve }) {
  const s = useMemo(() => summary(data.rows, model, filters), [data, model, filters])
  const name = (id) => model.machines.find((m) => m.asset_id === id)?.name ?? 'Plant'
  const { pending } = data
  return (
    <>
      <p className="note"><b>Synthetic sample data</b> · {day(s.range.from)} to {day(s.range.to)}</p>
      <section className="cluster" aria-label="Net carbon footprint">
        <div className="net">
          <p className="lbl">Net carbon footprint · {filters.period.toLowerCase()}</p>
          <p className="big"><span data-testid="total">{n1(s.total)}</span> <small>tCO₂e</small></p>
          {s.delta !== null && <p className={s.delta > 0 ? 'delta up' : 'delta'}>{s.delta > 0 ? '↑' : '↓'} {n1(Math.abs(s.delta))}% vs previous period</p>}
          <dl className="scopes">
            {[s.s1, s.s2, s.s3].map((v, i) => (
              <div key={i}><dt><i style={{ background: SCOPE_COLORS[i] }} />Scope {i + 1}</dt><dd>{n1(v)}</dd></div>
            ))}
          </dl>
        </div>
        <Gauge pct={s.efficiency} bench={100} label="Fleet efficiency" sub="100% = benchmark" />
        <Gauge pct={s.completeness} bench={98} label="Data completeness" sub={`${pending.length} pending`} />
      </section>

      <div className="stats">
        <Stat label="Electricity used" value={n0(s.energy)} unit="kWh" />
        <Stat label="Carbon intensity (plant)" value={s.intensity === null ? 'n/a' : s.intensity.toFixed(2)} unit="tCO₂e/₹ lakh" />
        <Stat label="Avg efficiency" value={s.efficiency ?? 'n/a'} unit="%" />
        <Stat label="Below 92% of benchmark" value={s.below} unit="machines" />
      </div>

      <div className="two">
        <section className="card">
          <h2>Emissions trend</h2><p className="muted">tCO₂e per month, split by scope</p>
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
  const color = value >= bench - 2 ? '#2fbf78' : value >= bench - 15 ? '#e0a82e' : '#e58a72'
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

function Trend({ trend }) {
  const canvas = useRef(null)
  useEffect(() => {
    const chart = new Chart(canvas.current, {
      type: 'bar',
      data: { labels: trend.map((t) => month(t.month)), datasets: SCOPE_COLORS.map((color, i) => ({ label: `Scope ${i + 1}`, data: trend.map((t) => Number(t.scopes[i].toFixed(1))), backgroundColor: color })) },
      options: {
        responsive: true, maintainAspectRatio: false, interaction: { intersect: false, mode: 'index' },
        animation: matchMedia('(prefers-reduced-motion: reduce)').matches ? false : undefined,
        plugins: { legend: { position: 'bottom', labels: { boxWidth: 9, boxHeight: 9, usePointStyle: true } } },
        scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, grid: { color: '#eef1ed' } } },
      },
    })
    return () => chart.destroy()
  }, [trend])
  return <div className="chart"><canvas ref={canvas} role="img" aria-label={`Monthly emissions by scope: ${trend.map((t) => `${month(t.month)} ${n0(t.scopes.reduce((a, b) => a + b))} tonnes`).join(', ')}`} /></div>
}
