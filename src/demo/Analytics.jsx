import { useMemo } from 'react'
import { Plot, scopeSets, stacked } from './charts.jsx'
import { SHIFTS } from './config.js'
import { month, n1 } from './format.js'
import { breakdown, summary } from './logic.js'

export default function Analytics({ data, model, filters }) {
  const view = useMemo(() => {
    const b = breakdown(data.rows, model, filters)
    const s = summary(data.rows, model, filters)
    const rated = s.machines.filter((m) => m.efficiency !== null)
    const labels = b.production.map((m) => month(m.month))
    const line = { borderColor: '#0e5e55', backgroundColor: '#0e5e55', borderWidth: 2.5, pointRadius: 2 }
    const y = (title, extra) => ({ title: { display: true, text: title }, grid: { color: '#f1ebe4' }, ...extra })
    return {
      b, rated,
      production: { type: 'bar', data: { labels, datasets: [
        { type: 'line', label: `Energy (${b.energyUnit})`, data: b.production.map((m) => Math.round(m.energy)), yAxisID: 'energy', ...line },
        { label: `Output (${b.outputUnit})`, data: b.production.map((m) => Math.round(m.output)), backgroundColor: '#bcd9d3', yAxisID: 'y' },
      ] }, options: { scales: { y: y(b.outputUnit, { beginAtZero: true }), energy: y(b.energyUnit, { position: 'right', beginAtZero: true, grid: { display: false } }) } } },
      intensity: { type: 'line', data: { labels, datasets: [{ label: `kgCO₂e per ${b.outputUnit}`, data: b.production.map((m) => Number(m.intensity.toPrecision(3))), ...line }] }, options: { scales: { y: y('kgCO₂e', { beginAtZero: true }) } } },
      efficiency: { type: 'bar', data: { labels: rated.map((m) => m.name), datasets: [{ label: 'Efficiency (% of sample benchmark)', data: rated.map((m) => m.efficiency),
        backgroundColor: rated.map((m) => (m.efficiency >= 92 ? '#0e5e55' : m.efficiency >= 83 ? '#d9822b' : '#a3162b')) }] },
        options: { indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, suggestedMax: 100, ticks: { callback: (v) => `${v}%` } }, y: { grid: { display: false } } } } },
      shift: { type: 'bar', data: { labels: SHIFTS.map(([, name]) => name), datasets: scopeSets(b.shifts).slice(0, 2) }, options: stacked() },
      machine: { type: 'bar', data: { labels: b.machineScopes.map((m) => m.name), datasets: scopeSets(b.machineScopes.map((m) => m.t)).slice(0, 2) }, options: stacked(true) },
    }
  }, [data, model, filters])
  const { b } = view
  const scope = filters.machine ? 'selected machine' : 'finished mattresses against all machine electricity'
  const card = (title, sub, config, label, tall) => (
    <section className="card"><h2>{title}</h2><p className="muted">{sub}</p>
      {config.data.labels.length ? <Plot config={config} label={label} tall={tall} /> : <p className="loading">No readings match these filters.</p>}
    </section>
  )
  return (
    <>
      <p className="note"><b>Synthetic sample data.</b> Monthly charts show up to 12 months; the others follow the period filter.</p>
      <div className="two">
        {card('Production vs energy', `Monthly, ${scope}`, view.production, `Monthly output and energy: ${b.production.map((m) => `${month(m.month)} ${Math.round(m.output)} ${b.outputUnit}, ${Math.round(m.energy)} ${b.energyUnit}`).join('; ')}`)}
        {card('Carbon intensity', `kgCO₂e per unit of output, ${scope}`, view.intensity, `Monthly carbon intensity: ${b.production.map((m) => `${month(m.month)} ${m.intensity.toPrecision(3)}`).join(', ')}`)}
        {card('Efficiency vs sample benchmark', '100% = sample benchmark', view.efficiency, `Efficiency: ${view.rated.map((m) => `${m.name} ${m.efficiency}%`).join(', ')}`)}
        {card('Emissions by shift', 'tCO₂e; plant-level bills have no shift', view.shift, `Emissions by shift: ${b.shifts.map((s, i) => `${SHIFTS[i][1]} ${n1(s[0] + s[1])} tonnes`).join(', ')}`)}
      </div>
      {card('Footprint by machine and scope', 'tCO₂e in the period', view.machine, `Footprint by machine: ${b.machineScopes.map((m) => `${m.name} ${n1(m.t[0] + m.t[1])} tonnes`).join(', ')}`, true)}
    </>
  )
}
