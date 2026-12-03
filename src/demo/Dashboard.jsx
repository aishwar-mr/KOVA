import { useEffect, useRef } from 'react'
import { BarController, BarElement, CategoryScale, Chart, Legend, LinearScale, Tooltip } from 'chart.js'
import { APPROVALS, INTENSITY, MACHINES, TREND } from './data.js'
import { summary } from './logic.js'

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Legend, Tooltip)

const n1 = (x) => x.toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const n0 = (x) => Math.round(x).toLocaleString('en-IN')

export default function Dashboard({ filters, role, pending, resolve }) {
  const s = summary(filters)
  const top = [...MACHINES].sort((a, b) => b.foot - a.foot).slice(0, 5)
  return (
    <>
      <p className="note">Showing <b>{filters.machine}</b> · <b>{filters.shift}</b> · <b>{filters.period}</b> · grid factor 0.71 kgCO₂e/kWh. Filtered values are simulated.</p>
      <section className="cluster" aria-label="Net carbon footprint">
        <div className="net">
          <p className="lbl">Net carbon footprint · {filters.period.toLowerCase()}</p>
          <p className="big"><span data-testid="total">{n1(s.total)}</span> <small>tCO₂e</small></p>
          <p className="delta">↓ 8.3% vs previous period</p>
          <dl className="scopes">
            {[s.s1, s.s2, s.s3].map((v, i) => (
              <div key={i}><dt><i style={{ background: TREND.scopes[i].color }} />Scope {i + 1}</dt><dd>{n1(v)}</dd></div>
            ))}
          </dl>
        </div>
        <Gauge pct={s.efficiency} bench={s.benchmark} label="Fleet efficiency" sub={`benchmark ${s.benchmark}%`} />
        <Gauge pct={84} bench={90} label="Data completeness" sub={`${pending.length} pending`} />
      </section>

      <div className="stats">
        <Stat label="Energy consumed" value={n0(s.energy)} unit="kWh" note="▼ 5.1%" />
        <Stat label="Carbon intensity" value={INTENSITY} unit="tCO₂e/₹L" note="▼ 3.4%" />
        <Stat label="Avg efficiency" value={s.efficiency} unit="%" note="▲ 2.0%" />
        <Stat label="Below benchmark" value={s.below} unit="machines" note="● Attention" />
      </div>

      <div className="two">
        <section className="card">
          <h2>Emissions trend</h2><p className="muted">tCO₂e per month, split by scope (not filtered)</p>
          <Trend />
        </section>
        <section className="card">
          <h2>Top emitters</h2><p className="muted">Machine share of footprint</p>
          <table><tbody>
            {top.map((m) => (
              <tr key={m.name}><th scope="row">{m.name}</th>
                <td><i style={{ width: `${(m.foot / top[0].foot) * 100}%`, background: m.color }} /></td>
                <td>{n1(m.foot * s.mul)} t</td></tr>
            ))}
          </tbody></table>
          <a className="link" href="#/machines">View all</a>
        </section>
      </div>

      {role === 'admin' ? (
        <section>
          <h2 className="section">Pending your approval <span className="tag">{pending.length}</span><a className="link" href="#/approvals">Open queue</a></h2>
          <ul className="approvals" aria-live="polite">
            {APPROVALS.map((a) => pending.includes(a) && (
              <li key={a.id}>
                <div><b>{a.machine} · {a.val}</b><small>{a.who} · {a.shift} · {a.time}</small></div>
                <span>
                  <button className="ghost" onClick={() => resolve(a.id, 'rejected')}>Reject</button>
                  <button className="btn" onClick={() => resolve(a.id, 'approved')}>Approve</button>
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
  const color = pct >= bench ? '#2fbf78' : pct >= bench - 12 ? '#e0a82e' : '#e58a72'
  const angle = Math.PI * (1 - bench / 100)
  const arc = { d: 'M12 70 A54 54 0 0 1 120 70', fill: 'none', strokeWidth: 9, strokeLinecap: 'round' }
  return (
    <figure className="gauge">
      <svg viewBox="0 0 132 84" role="img" aria-label={`${label} ${pct}%, target ${bench}%`}>
        <path {...arc} stroke="rgba(255,255,255,.12)" />
        <path {...arc} stroke={color} strokeDasharray={`${(length * pct) / 100} ${length}`} />
        <circle cx={66 + 54 * Math.cos(angle)} cy={70 - 54 * Math.sin(angle)} r="3.4" fill="#fff" />
        <text x="66" y="62" textAnchor="middle">{pct}%</text>
      </svg>
      <figcaption>{label}<b>{sub}</b></figcaption>
    </figure>
  )
}

function Stat({ label, value, unit, note }) {
  return <div className="card stat"><p className="muted">{label}</p><p className="value">{value} <small>{unit}</small></p><p className="trend">{note}</p></div>
}

function Trend() {
  const canvas = useRef(null)
  useEffect(() => {
    const chart = new Chart(canvas.current, {
      type: 'bar',
      data: { labels: TREND.months, datasets: TREND.scopes.map((s) => ({ label: s.label, data: s.data, backgroundColor: s.color })) },
      options: {
        responsive: true, maintainAspectRatio: false, interaction: { intersect: false, mode: 'index' },
        animation: matchMedia('(prefers-reduced-motion: reduce)').matches ? false : undefined,
        plugins: { legend: { position: 'bottom', labels: { boxWidth: 9, boxHeight: 9, usePointStyle: true } } },
        scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, grid: { color: '#eef1ed' } } },
      },
    })
    return () => chart.destroy()
  }, [])
  return <div className="chart"><canvas ref={canvas} role="img" aria-label="Monthly emissions by scope, April to March, falling from 190 to 173 tCO2e" /></div>
}
